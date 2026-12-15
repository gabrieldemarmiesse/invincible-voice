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

/** The discussion languages of the app (and any ISO code) to a Pocket TTS model. */
const BY_CODE: Record<string, PocketLanguage> = {
  en: "english",
  fr: "french",
  de: "german",
  es: "spanish",
  pt: "portuguese",
  it: "italian",
  nl: "dutch",
};

export function pocketLanguage(code: string): PocketLanguage | null {
  if (BY_CODE[code]) return BY_CODE[code];
  return (POCKET_LANGUAGES as readonly string[]).includes(code) ? (code as PocketLanguage) : null;
}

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

const MODELS: Record<
  PocketLanguage,
  { weights: string; tokenizer: string; defaultVoice: string; voiceName: string }
> = {
  english: {
    weights: "db04f0e653473e5c7333c69686ac92b7460b0c1d",
    tokenizer: "00eac05ed3d16bdc3f6b5d598874019c34a89214",
    defaultVoice: "alba",
    voiceName: "Alba",
  },
  french: {
    weights: "3e82814a68665eec246ff649b14c71331f955c06",
    tokenizer: "8843db76457a91db32077edf8dfcd1c0e3e755fd",
    defaultVoice: "estelle",
    voiceName: "Estelle",
  },
  german: {
    weights: "3e82814a68665eec246ff649b14c71331f955c06",
    tokenizer: "4e1e0a3e611c51c0b4ed8174fc10f32a54644303",
    defaultVoice: "juergen",
    voiceName: "Jürgen",
  },
  spanish: {
    weights: "3e82814a68665eec246ff649b14c71331f955c06",
    tokenizer: "4e1e0a3e611c51c0b4ed8174fc10f32a54644303",
    defaultVoice: "lola",
    voiceName: "Lola",
  },
  portuguese: {
    weights: "3e82814a68665eec246ff649b14c71331f955c06",
    tokenizer: "4e1e0a3e611c51c0b4ed8174fc10f32a54644303",
    defaultVoice: "rafael",
    voiceName: "Rafael",
  },
  italian: {
    weights: "3e82814a68665eec246ff649b14c71331f955c06",
    tokenizer: "4e1e0a3e611c51c0b4ed8174fc10f32a54644303",
    defaultVoice: "giovanni",
    voiceName: "Giovanni",
  },
  dutch: {
    weights: "3e82814a68665eec246ff649b14c71331f955c06",
    tokenizer: "4e1e0a3e611c51c0b4ed8174fc10f32a54644303",
    defaultVoice: "daan",
    voiceName: "Daan",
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

export function defaultVoiceName(language: PocketLanguage): string {
  return MODELS[language].voiceName;
}

/** The URL a file is cached under: pinned, so a cached file never goes stale. */
export function pocketFileKey(file: PocketFile): string {
  return `https://huggingface.co/${file.repo}/resolve/${file.revision}/${file.path}`;
}

/** Approximate download of a language the first time, for the settings page. */
export const POCKET_DOWNLOAD_MB = 220;
