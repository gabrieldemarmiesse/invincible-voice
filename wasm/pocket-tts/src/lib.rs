//! Pocket TTS in the browser, on the code of the pocket-tts Rust binary (`rust/src/model.rs` of
//! kyutai-labs/pocket-tts): voice cloning from audio, voice states as `export-voice` writes them,
//! and generation one 80 ms frame per call, so the Web Worker running it can hear a cancel
//! between frames.

mod config;
#[allow(dead_code)]
mod defaults;
mod rng;
#[allow(dead_code)]
mod text;
mod tokenizer;
mod weights;

use anyhow::{Context, Result, bail};
use config::{Config, FlowType};
use ptts::flow_lm::{FlowLMState, StepInput};
use ptts::mimi::MimiDecoderState;
use ptts::transformer::{LayerAttentionState, StreamingMHAState, StreamingTransformerState};
use ptts::tts_model::{MimiEnc, TTSModel, TTSState};
use rng::NoiseRng;
use std::collections::{HashMap, VecDeque};
use std::sync::Arc;
use text::{TextOptions, prepare_text_prompt, split_into_best_sentences};
use tokenizer::{SharedTokenizer, Tokenizer};
use wasm_bindgen::prelude::*;
use xn::{Tensor, WithDTypeF};

type Q = xn::Unquantized<f32, xn::CpuDevice>;
type T = Tensor<f32, xn::CpuDevice>;

const TOKENS_PER_SECOND_ESTIMATE: f64 = 3.0;
const GEN_SECONDS_PADDING: f64 = 2.0;
/// EOS is ignored on the first frames: before speech starts, the EOS logit of some voices can
/// cross the threshold, and a short text then ends before the word is spoken.
const MIN_FRAMES_BEFORE_EOS: usize = 6;
/// The longest voice sample used, as `get_state_for_audio_prompt(truncate=True)` keeps.
const MAX_PROMPT_SECONDS: usize = 30;

fn js_error(e: anyhow::Error) -> JsError {
    JsError::new(&format!("{e:#}"))
}

/// The chunk being generated.
struct Chunk {
    state: TTSState<Q>,
    mimi_state: MimiDecoderState<f32, xn::CpuDevice>,
    previous: Option<T>,
    step: usize,
    max_gen_len: usize,
    frames_after_eos: usize,
    eos_step: Option<usize>,
    fade_in: bool,
}

#[wasm_bindgen]
pub struct PocketTts {
    config: Config,
    model: TTSModel<Q>,
    encoder: Option<MimiEnc<Q>>,
    tokenizer: Arc<Tokenizer>,
    text_options: TextOptions,
    rng: NoiseRng,
    num_layers: usize,
    num_kv_heads: usize,
    head_dim: usize,
    voice: Option<StreamingTransformerState<f32, xn::CpuDevice>>,
    pending: VecDeque<String>,
    chunk: Option<Chunk>,
}

#[wasm_bindgen]
impl PocketTts {
    /// `language` is one of the embedded configs (`french`, `german`, `english`), `weights` its
    /// `model.safetensors` and `tokenizer_json` its `tokenizer.json`.
    #[wasm_bindgen(constructor)]
    pub fn new(language: &str, weights: Vec<u8>, tokenizer_json: &[u8]) -> Result<PocketTts, JsError> {
        Self::load(language, weights, tokenizer_json).map_err(js_error)
    }

    fn load(language: &str, weights: Vec<u8>, tokenizer_json: &[u8]) -> Result<Self> {
        let Some((_, yaml)) = config::CONFIGS.iter().find(|(name, _)| *name == language) else {
            bail!("unknown language {language}")
        };
        let config = Config::parse(yaml)?;
        let tokenizer = Arc::new(Tokenizer::from_bytes(config.flow_lm.lookup_table.n_bins, tokenizer_json)?);
        let decode_steps = match config.flow_type() {
            FlowType::Drifting | FlowType::Pointwise => 1,
            FlowType::Lsd | FlowType::FlowMatching => defaults::DEFAULT_SAMPLER_DECODE_STEPS,
        };
        let ptts_config = config.to_ptts(decode_steps, config.default_eos_threshold)?;
        let vb = weights::load(weights)?;
        let model = TTSModel::<Q>::load(
            &vb,
            Box::new(SharedTokenizer(tokenizer.clone())),
            &ptts_config,
            &HashMap::new(),
        )?;
        let has_encoder = vb.contains("mimi.encoder.model.0.conv.weight")
            && vb.contains(ptts::loader::SPEAKER_PROJ_WEIGHT);
        let encoder = if has_encoder { Some(MimiEnc::<Q>::load(&vb, &ptts_config)?) } else { None };
        let transformer = &config.flow_lm.transformer;
        Ok(Self {
            num_layers: transformer.num_layers,
            num_kv_heads: transformer.num_kv_heads(),
            head_dim: transformer.head_dim(),
            text_options: TextOptions::from_config(&config),
            rng: NoiseRng::new(config.default_temperature, None)?,
            config,
            model,
            encoder,
            tokenizer,
            voice: None,
            pending: VecDeque::new(),
            chunk: None,
        })
    }

    #[wasm_bindgen(getter, js_name = sampleRate)]
    pub fn sample_rate(&self) -> usize {
        self.config.mimi.sample_rate
    }

    /// Whether the weights hold the speaker encoder, which only the gated checkpoint has.
    #[wasm_bindgen(getter, js_name = canCloneVoices)]
    pub fn can_clone_voices(&self) -> bool {
        self.encoder.is_some()
    }

    /// Clones a voice from mono audio at `sampleRate`, and returns its state as the
    /// `.safetensors` bytes `pocket-tts export-voice` writes, to keep and pass to `setVoice`.
    #[wasm_bindgen(js_name = exportVoice)]
    pub fn export_voice(&self, audio: &[f32]) -> Result<Vec<u8>, JsError> {
        self.voice_from_audio(audio).and_then(|state| self.serialize_voice(&state)).map_err(js_error)
    }

    /// Speaks with a voice state from `exportVoice` or from the voice catalog of the checkpoint.
    #[wasm_bindgen(js_name = setVoice)]
    pub fn set_voice(&mut self, bytes: &[u8]) -> Result<(), JsError> {
        self.voice = Some(self.import_voice(bytes).map_err(js_error)?);
        Ok(())
    }

    /// Splits `text` into the chunks it is generated in, and returns how many there are. Drops a
    /// generation in progress.
    pub fn start(&mut self, text: &str) -> Result<usize, JsError> {
        self.stop();
        if self.voice.is_none() {
            return Err(JsError::new("no voice: call setVoice first"));
        }
        let chunks = split_into_best_sentences(
            self.tokenizer.as_ref(),
            text,
            defaults::MAX_TOKEN_PER_CHUNK,
            &self.text_options,
        )
        .map_err(js_error)?;
        self.pending = chunks.into();
        Ok(self.pending.len())
    }

    /// The next frame of audio, or `undefined` once the whole text is spoken. An error drops the
    /// rest of the generation.
    pub fn step(&mut self) -> Result<Option<Vec<f32>>, JsError> {
        let result = self.next_frame();
        if result.is_err() {
            self.stop();
        }
        result.map_err(js_error)
    }

    pub fn stop(&mut self) {
        self.pending.clear();
        self.chunk = None;
    }
}

impl PocketTts {
    fn voice_from_audio(&self, audio: &[f32]) -> Result<StreamingTransformerState<f32, xn::CpuDevice>> {
        let Some(encoder) = self.encoder.as_ref() else {
            bail!("these weights have no voice cloning: load those of kyutai/pocket-tts")
        };
        let sample_rate = self.sample_rate();
        let audio = &audio[..audio.len().min(MAX_PROMPT_SECONDS * sample_rate)];
        let audio = end_on_pause(audio, sample_rate);
        if audio.is_empty() {
            bail!("the voice sample is empty")
        }
        let len = audio.len();
        let audio = Tensor::from_vec(audio, (1, 1, len), self.model.device())?;
        let conditioning = encoder.encode_audio(&audio)?;
        let frames = conditioning.dim(1usize)?;
        let mut state = self.model.init_flow_lm_state(1, self.model.voice_prompt_len(frames))?;
        self.model.prompt_audio(&mut state, &conditioning)?;
        Ok(state.flow_lm_state.transformer_state)
    }

    /// As `VoiceState::export` of the binary: per attention layer, `{module}/cache` of shape
    /// `[2, batch, time, kv_heads, dim]` and `{module}/offset`.
    fn serialize_voice(&self, voice: &StreamingTransformerState<f32, xn::CpuDevice>) -> Result<Vec<u8>> {
        let mut tensors: Vec<(String, safetensors::Dtype, Vec<usize>, Vec<u8>)> = Vec::new();
        for (i, layer) in voice.layer_states.iter().enumerate() {
            let LayerAttentionState::FlowLm(state) = layer else {
                bail!("layer {i} has no flow LM attention state")
            };
            let (b, _, h, d) = state.k_cache.dims4()?;
            let t = state.current_end;
            let mut bytes = Vec::with_capacity(2 * b * t * h * d * 4);
            for cache in [&state.k_cache, &state.v_cache] {
                let values = cache.narrow(1, 0..t)?.contiguous()?.to_vec()?;
                bytes.extend(values.iter().flat_map(|v| v.to_f32().to_le_bytes()));
            }
            let module = format!("transformer.layers.{i}.self_attn");
            tensors.push((format!("{module}/cache"), safetensors::Dtype::F32, vec![2, b, t, h, d], bytes));
            let offset: Vec<u8> = (0..b).flat_map(|_| (t as i64).to_le_bytes()).collect();
            tensors.push((format!("{module}/offset"), safetensors::Dtype::I64, vec![b], offset));
        }
        let views = tensors
            .iter()
            .map(|(name, dtype, shape, bytes)| {
                Ok((name.clone(), safetensors::tensor::TensorView::new(*dtype, shape.clone(), bytes)?))
            })
            .collect::<Result<Vec<_>, safetensors::SafeTensorError>>()?;
        Ok(safetensors::tensor::serialize(views, None)?)
    }

    /// As `TtsModel::import_state` of the binary.
    fn import_voice(&self, bytes: &[u8]) -> Result<StreamingTransformerState<f32, xn::CpuDevice>> {
        let file = safetensors::SafeTensors::deserialize(bytes).context("not a voice .safetensors")?;
        let mut layer_states = Vec::with_capacity(self.num_layers);
        for i in 0..self.num_layers {
            let module = format!("transformer.layers.{i}.self_attn");
            let cache_name = format!("{module}/cache");
            let cache = file
                .tensor(&cache_name)
                .with_context(|| format!("not a voice state of this model: it has no {cache_name}"))?;
            let shape = cache.shape().to_vec();
            let [2, b, capacity, h, d] = shape[..] else {
                bail!("{cache_name} has shape {shape:?}, expected [2, batch, time, heads, dim]")
            };
            if b != 1 || h != self.num_kv_heads || d != self.head_dim {
                bail!(
                    "{cache_name} has shape {shape:?}, this model needs [2, 1, _, {}, {}]",
                    self.num_kv_heads,
                    self.head_dim
                )
            }
            let cache = weights::bytes_to_f32(cache.dtype(), cache.data())?;
            // States written before the offset was stored hold the position in the length of
            // `current_end`.
            let used = if let Ok(offset) = file.tensor(&format!("{module}/offset")) {
                weights::bytes_to_i64(offset.dtype(), offset.data())?.first().copied().unwrap_or(0) as usize
            } else if let Ok(current_end) = file.tensor(&format!("{module}/current_end")) {
                current_end.shape().first().copied().unwrap_or(0)
            } else {
                capacity
            };
            if used > capacity {
                bail!("{module}/offset is {used}, past the {capacity} cached positions")
            }
            let per_position = h * d;
            let plane = capacity * per_position;
            let take = |start: usize| -> Result<T> {
                let data = cache[start..start + used * per_position].to_vec();
                Ok(Tensor::from_vec(data, (1, used, h, d), self.model.device())?)
            };
            layer_states.push(LayerAttentionState::FlowLm(StreamingMHAState {
                k_cache: take(0)?,
                v_cache: take(plane)?,
                current_end: used,
            }));
        }
        Ok(StreamingTransformerState { layer_states })
    }

    fn voice_len(&self) -> usize {
        match self.voice.as_ref().and_then(|v| v.layer_states.first()) {
            Some(LayerAttentionState::FlowLm(state)) => state.current_end,
            _ => 0,
        }
    }

    /// As `generate_short_text` of the binary, up to the text prompt.
    fn start_chunk(&self, chunk: &str) -> Result<Chunk> {
        let Some(voice) = self.voice.as_ref() else { bail!("no voice") };
        let (text, frames_after_eos_guess) = prepare_text_prompt(chunk, &self.text_options)?;
        let frames_after_eos =
            self.config.model_recommended_frames_after_eos.unwrap_or(frames_after_eos_guess + 2);
        let tokens = self.tokenizer.encode(&text)?;
        let gen_len_sec = tokens.len() as f64 / TOKENS_PER_SECOND_ESTIMATE + GEN_SECONDS_PADDING;
        let max_gen_len = (gen_len_sec * self.config.mimi.frame_rate).ceil() as usize;
        let seq_budget = self.voice_len() + tokens.len() + max_gen_len;
        let mut state = TTSState {
            flow_lm_state: FlowLMState { transformer_state: voice.with_seq_budget(seq_budget)?, conditions: None },
        };
        self.model.prompt_text(&mut state, &tokens)?;
        Ok(Chunk {
            state,
            mimi_state: self.model.init_mimi_state(1)?,
            previous: None,
            step: 0,
            max_gen_len,
            frames_after_eos,
            eos_step: None,
            fade_in: true,
        })
    }

    fn next_frame(&mut self) -> Result<Option<Vec<f32>>> {
        loop {
            if self.chunk.is_none() {
                let Some(text) = self.pending.pop_front() else { return Ok(None) };
                self.chunk = Some(self.start_chunk(&text)?);
            }
            if let Some(pcm) = self.chunk_frame()? {
                return Ok(Some(pcm));
            }
            self.chunk = None;
        }
    }

    /// As one iteration of `autoregressive_generation` and `decode_worker` of the binary: the
    /// next frame of the current chunk, or `None` at its end.
    fn chunk_frame(&mut self) -> Result<Option<Vec<f32>>> {
        let sample_rate = self.sample_rate();
        let Some(chunk) = self.chunk.as_mut() else { return Ok(None) };
        if chunk.step >= chunk.max_gen_len {
            log::warn!("Maximum generation length reached without EOS, this very often indicates an error.");
            return Ok(None);
        }
        let input = match &chunk.previous {
            None => StepInput::Bos { batch: 1 },
            Some(latent) => StepInput::Latent(latent),
        };
        let (latent, is_eos) = self.model.generate_step(&mut chunk.state, input, &mut self.rng)?;
        let step = chunk.step;
        chunk.step += 1;
        if is_eos && chunk.eos_step.is_none() && step >= MIN_FRAMES_BEFORE_EOS {
            chunk.eos_step = Some(step);
        }
        if chunk.eos_step.is_some_and(|eos| step >= eos + chunk.frames_after_eos) {
            return Ok(None);
        }
        let audio = self.model.decode_latent(&latent, &mut chunk.mimi_state)?;
        chunk.previous = Some(latent);
        let mut pcm = audio.to_vec()?;
        // A fresh Mimi decoder state puts a small step in its first samples, heard as a click
        // at the start of every chunk: fade the first 5 ms in.
        if chunk.fade_in {
            let fade_len = sample_rate / 200;
            let n = fade_len.min(pcm.len());
            for (i, sample) in pcm[..n].iter_mut().enumerate() {
                *sample *= if fade_len > 1 { i as f32 / (fade_len - 1) as f32 } else { 0.0 };
            }
            chunk.fade_in = false;
        }
        Ok(Some(pcm))
    }
}

/// `audio::end_on_pause` of the binary: end a voice prompt on exactly 80 ms of silence. A prompt
/// that stops on speech makes the model continue that utterance, and one that ends on a long
/// silence delays the onset.
fn end_on_pause(wav: &[f32], sample_rate: usize) -> Vec<f32> {
    let (pause_sec, fade_sec, floor_db) = (0.08, 0.02, 35.0f32);
    let frame = ((0.02 * sample_rate as f64) as usize).max(1);
    let n = wav.len() / frame;
    if n == 0 {
        return wav.to_vec();
    }
    let db: Vec<f32> = wav[..n * frame]
        .chunks_exact(frame)
        .map(|chunk| {
            let rms = (chunk.iter().map(|v| v * v).sum::<f32>() / frame as f32).sqrt();
            20.0 * (rms + 1e-12).log10()
        })
        .collect();
    let max_db = db.iter().copied().fold(f32::NEG_INFINITY, f32::max);
    let last_loud = db.iter().rposition(|&d| d > max_db - floor_db).unwrap_or(0);
    let end = (last_loud + 1) * frame;
    let mut out = wav[..end].to_vec();
    let fade = ((fade_sec * sample_rate as f64) as usize).min(end);
    for i in 0..fade {
        let gain = if fade == 1 { 1.0 } else { 1.0 - i as f32 / (fade - 1) as f32 };
        out[end - fade + i] *= gain;
    }
    out.extend(std::iter::repeat_n(0.0, (pause_sec * sample_rate as f64) as usize));
    out
}
