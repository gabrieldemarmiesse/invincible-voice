//! Port of `weights.rs` of the pocket-tts binary for bytes held in memory: the checkpoint of a
//! language (`flow_lm.*` and `mimi.*` in one file) and the voice states `export-voice` writes.

use anyhow::{Context, Result, bail};
use safetensors::{Dtype, tensor::TensorView};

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

pub fn read_f32(tensor: &TensorView) -> Result<Vec<f32>> {
    if tensor.dtype() != Dtype::F32 {
        bail!("unsupported dtype {:?}, expected F32", tensor.dtype())
    }
    Ok(tensor.data().as_chunks::<4>().0.iter().map(|b| f32::from_le_bytes(*b)).collect())
}

pub fn read_i64(tensor: &TensorView) -> Result<Vec<i64>> {
    if tensor.dtype() != Dtype::I64 {
        bail!("unsupported dtype {:?}, expected I64", tensor.dtype())
    }
    Ok(tensor.data().as_chunks::<8>().0.iter().map(|b| i64::from_le_bytes(*b)).collect())
}
