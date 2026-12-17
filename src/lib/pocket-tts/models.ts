/**
 * The Pocket TTS checkpoints the browser runs (the 6-layer, ~100M-parameter model of each
 * language), pinned to the revisions of pocket-tts's own configs (pocket_tts/config/*.yaml,
 * embedded in wasm/pocket-tts/configs). Shared by /api/pocket-tts, which signs the gated files,
 * and the client, which caches every file under its pinned name.
 */

export const POCKET_LANGUAGES = [
  "english",
  "french",
  "german",
  "spanish",
  "portuguese",
  "italian",
  "dutch",
] as const;
export type PocketLanguage = (typeof POCKET_LANGUAGES)[number];

/** The Pocket TTS model of each language code, those of the app (`Lang`) among them. */
export const POCKET_LANGUAGE_BY_CODE = {
  en: "english",
  fr: "french",
  de: "german",
  es: "spanish",
  pt: "portuguese",
  it: "italian",
  nl: "dutch",
} as const satisfies Record<string, PocketLanguage>;

export const POCKET_SAMPLE_RATE = 24000;

export type PocketFile = {
  repo: "kyutai/pocket-tts" | "kyutai/pocket-tts-without-voice-cloning";
  revision: string;
  path: string;
};

/** The weights with the speaker encoder, needed for voice cloning, are only in the gated repo. */
const GATED = "kyutai/pocket-tts";
const PUBLIC = "kyutai/pocket-tts-without-voice-cloning";
/** `get_predefined_voice` of pocket-tts: the catalog voices, for the released weights. */
const VOICES_REVISION = "0fc18535ef60b43603130f82832a2b6dbbe6b04b";

const MODELS: Record<PocketLanguage, { weights: string; tokenizer: string; defaultVoice: string }> =
  {
    english: {
      weights: "db04f0e653473e5c7333c69686ac92b7460b0c1d",
      tokenizer: "00eac05ed3d16bdc3f6b5d598874019c34a89214",
      defaultVoice: "alba",
    },
    french: {
      weights: "3e82814a68665eec246ff649b14c71331f955c06",
      tokenizer: "8843db76457a91db32077edf8dfcd1c0e3e755fd",
      defaultVoice: "estelle",
    },
    german: {
      weights: "3e82814a68665eec246ff649b14c71331f955c06",
      tokenizer: "4e1e0a3e611c51c0b4ed8174fc10f32a54644303",
      defaultVoice: "juergen",
    },
    spanish: {
      weights: "3e82814a68665eec246ff649b14c71331f955c06",
      tokenizer: "4e1e0a3e611c51c0b4ed8174fc10f32a54644303",
      defaultVoice: "lola",
    },
    portuguese: {
      weights: "3e82814a68665eec246ff649b14c71331f955c06",
      tokenizer: "4e1e0a3e611c51c0b4ed8174fc10f32a54644303",
      defaultVoice: "rafael",
    },
    italian: {
      weights: "3e82814a68665eec246ff649b14c71331f955c06",
      tokenizer: "4e1e0a3e611c51c0b4ed8174fc10f32a54644303",
      defaultVoice: "giovanni",
    },
    dutch: {
      weights: "3e82814a68665eec246ff649b14c71331f955c06",
      tokenizer: "4e1e0a3e611c51c0b4ed8174fc10f32a54644303",
      defaultVoice: "daan",
    },
  };

export type PocketFiles = { weights: PocketFile; tokenizer: PocketFile; voice: PocketFile };

export function pocketFiles(language: PocketLanguage): PocketFiles {
  const model = MODELS[language];
  return {
    weights: {
      repo: GATED,
      revision: model.weights,
      path: `languages/${language}/model.safetensors`,
    },
    tokenizer: {
      repo: PUBLIC,
      revision: model.tokenizer,
      path: `languages/${language}/tokenizer.json`,
    },
    voice: {
      repo: PUBLIC,
      revision: VOICES_REVISION,
      path: `languages/${language}/embeddings/${model.defaultVoice}.safetensors`,
    },
  };
}

/** The URL a file is cached under: pinned, so a cached file never goes stale. */
export function pocketFileKey(file: PocketFile): string {
  return `https://huggingface.co/${file.repo}/resolve/${file.revision}/${file.path}`;
}

/** Approximate download of a language the first time, for the settings page. */
export const POCKET_DOWNLOAD_MB = 220;
