//! The noise the flow head starts from: Gaussian with standard deviation `sqrt(temperature)`.

use rand::SeedableRng;
use rand_distr::{Distribution, Normal};

/// Fixed, as in the pocket-tts binary: a given text and voice always give the same audio.
const SEED: u64 = 42;

pub struct NoiseRng {
    rng: rand::rngs::StdRng,
    normal: Normal<f32>,
}

impl NoiseRng {
    pub fn new(temperature: f32) -> anyhow::Result<Self> {
        Ok(Self {
            rng: rand::rngs::StdRng::seed_from_u64(SEED),
            normal: Normal::new(0.0, temperature.max(0.0).sqrt())?,
        })
    }
}

impl ptts::flow_lm::Rng for NoiseRng {
    fn sample(&mut self) -> f32 {
        self.normal.sample(&mut self.rng)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use ptts::flow_lm::Rng as _;

    #[test]
    fn std_is_the_square_root_of_the_temperature() {
        let mut rng = NoiseRng::new(0.25).unwrap();
        let n = 20000;
        let var = (0..n).map(|_| rng.sample().powi(2)).sum::<f32>() / n as f32;
        assert!((var - 0.25).abs() < 0.02, "{var}");
    }
}
