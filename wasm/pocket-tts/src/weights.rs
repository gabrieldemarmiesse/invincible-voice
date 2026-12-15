//! Port of `weights.rs` of the pocket-tts binary for bytes held in memory: the checkpoint of a
//! language (`flow_lm.*` and `mimi.*` in one file) and the voice states `export-voice` writes.

use anyhow::{Context, Result, bail};

const SPEAKER_SINK: &str = "flow_lm.condition_provider.conditioners.speaker_wavs.sink";

/// pocket-tts key names to xn-ptts ones.
fn remap_key(name: &str) -> Option<String> {
    let name = ptts::loader::remap_key(name)?;
    // pocket-tts prepends `bos_before_voice` to the voice prompt, which xn-ptts models as the
    // sink of the `speaker_wavs` conditioning, see `Config::to_ptts`.
    if name == "flow_lm.bos_before_voice" {
        return Some(SPEAKER_SINK.to_string());
    }
    Some(name)
}

/// The weights of a language checkpoint, as xn-ptts loads them.
pub fn load(bundle: Vec<u8>) -> Result<xn::nn::Path<xn::CpuDevice>> {
    let vb = xn::nn::VB::from_bytes_with_key_map(vec![bundle], xn::CPU, remap_key)
        .context("cannot read the model weights")?;
    Ok(vb.root())
}

pub fn bytes_to_f32(dtype: safetensors::Dtype, bytes: &[u8]) -> Result<Vec<f32>> {
    Ok(match dtype {
        safetensors::Dtype::F32 => bytes
            .as_chunks::<4>()
            .0
            .iter()
            .map(|b| f32::from_le_bytes(*b))
            .collect(),
        safetensors::Dtype::BF16 => bytes
            .as_chunks::<2>()
            .0
            .iter()
            .map(|b| f32::from_bits((u16::from_le_bytes([b[0], b[1]]) as u32) << 16))
            .collect(),
        safetensors::Dtype::F16 => bytes
            .as_chunks::<2>()
            .0
            .iter()
            .map(|b| half::f16::from_le_bytes([b[0], b[1]]).to_f32())
            .collect(),
        other => bail!("unsupported dtype {other:?}, expected a float"),
    })
}

pub fn bytes_to_i64(dtype: safetensors::Dtype, bytes: &[u8]) -> Result<Vec<i64>> {
    Ok(match dtype {
        safetensors::Dtype::I64 => bytes
            .as_chunks::<8>()
            .0
            .iter()
            .map(|b| i64::from_le_bytes(*b))
            .collect(),
        safetensors::Dtype::I32 => bytes
            .as_chunks::<4>()
            .0
            .iter()
            .map(|b| i32::from_le_bytes(*b) as i64)
            .collect(),
        other => bail!("dtype {other:?}, expected an integer"),
    })
}
