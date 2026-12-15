// Pocket TTS on this device: the voice of accounts without an ElevenLabs or Gradium voice.
// Model files are downloaded once through short-lived signed URLs (/api/pocket-tts) and kept in
// the Cache API under their pinned Hugging Face URL, so later loads, and offline use, need no
// network. A cloned voice is kept on the device as its audio sample, and as the voice state
// (the flow LM's KV cache after the voice prompt) of each language it has been used in, so the
// speaker encoder runs once per language.
import { authFetch } from "@/lib/auth-fetch";
import { supabase } from "@/integrations/supabase/client";
import { pocketFileKey, pocketFiles, type PocketFiles, type PocketLanguage } from "./models";
import type { WorkerReply, WorkerRequest } from "./protocol";

const CACHE_NAME = "pocket-tts-v1";
const SAMPLE_RATE = 24000;
const LOCAL = "https://pocket-tts.invalid/users";

export type DownloadProgress = { loaded: number; total: number };

async function openCache(): Promise<Cache | null> {
  if (typeof caches === "undefined") return null;
  try {
    return await caches.open(CACHE_NAME);
  } catch {
    return null;
  }
}

async function cachedBytes(key: string): Promise<ArrayBuffer | null> {
  const hit = await (await openCache())?.match(key).catch(() => undefined);
  return hit ? hit.arrayBuffer() : null;
}

async function storeBytes(key: string, bytes: ArrayBuffer | Blob) {
  await (await openCache())?.put(key, new Response(bytes)).catch((e) => {
    // Usually the storage quota: the next use downloads again.
    console.warn("pocket-tts: could not cache", key, e);
  });
}

async function readWithProgress(
  response: Response,
  onChunk: (n: number) => void,
): Promise<ArrayBuffer> {
  if (!response.body) return response.arrayBuffer();
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.length;
    onChunk(value.length);
  }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, at);
    at += chunk.length;
  }
  return bytes.buffer;
}

/** The files of a language, from the cache or downloaded once. */
async function languageFiles(
  language: PocketLanguage,
  onProgress?: (p: DownloadProgress) => void,
): Promise<Record<keyof PocketFiles, ArrayBuffer>> {
  const files = pocketFiles(language);
  const names = Object.keys(files) as Array<keyof PocketFiles>;
  const found = await Promise.all(names.map((name) => cachedBytes(pocketFileKey(files[name]))));
  if (found.every(Boolean)) return Object.fromEntries(names.map((n, i) => [n, found[i]!])) as never;

  const r = await authFetch(`/api/pocket-tts?lang=${language}`);
  const body = (await r.json().catch(() => ({}))) as {
    files?: Record<keyof PocketFiles, { key: string; url: string }>;
    error?: string;
  };
  if (!r.ok || !body.files) throw new Error("local_voice_download");
  const signed = body.files;

  const responses = await Promise.all(
    names.map((name, i) => (found[i] ? null : fetch(signed[name].url))),
  );
  let total = 0;
  for (const response of responses) {
    if (response && !response.ok) throw new Error("local_voice_download");
    total += Number(response?.headers.get("content-length") ?? 0);
  }
  let loaded = 0;
  const bytes = await Promise.all(
    names.map(async (name, i) => {
      const response = responses[i];
      if (!response) return found[i]!;
      const data = await readWithProgress(response, (n) => {
        loaded += n;
        onProgress?.({ loaded, total: Math.max(total, loaded) });
      });
      await storeBytes(pocketFileKey(files[name]), data);
      return data;
    }),
  );
  return Object.fromEntries(names.map((n, i) => [n, bytes[i]])) as never;
}

// One worker for the page, holding the model of one language at a time.
let worker: Worker | null = null;
let nextId = 1;
const pending = new Map<
  number,
  { resolve: (r: WorkerReply) => void; reject: (e: Error) => void }
>();
const frameListeners = new Map<number, (pcm: Float32Array) => void>();
let loaded: { language: PocketLanguage; canClone: boolean } | null = null;
let voiceKey: string | null = null;
// Loads, clones and speech go one after the other: the model is a single state machine.
let queue: Promise<unknown> = Promise.resolve();

function getWorker(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
  worker.onmessage = ({ data }: MessageEvent<WorkerReply>) => {
    if (data.type === "frame") {
      frameListeners.get(data.id)?.(data.pcm);
      return;
    }
    const entry = pending.get(data.id);
    if (!entry) return;
    pending.delete(data.id);
    frameListeners.delete(data.id);
    if (data.type === "error") entry.reject(new Error(data.message));
    else entry.resolve(data);
  };
  worker.onerror = (e) => {
    // A crash, usually out of memory: start over with a fresh worker next time.
    for (const entry of pending.values()) entry.reject(new Error("local_voice_crashed"));
    pending.clear();
    frameListeners.clear();
    worker?.terminate();
    worker = null;
    loaded = null;
    voiceKey = null;
  };
  return worker;
}

type Request = WorkerRequest extends infer R
  ? R extends { id: number }
    ? Omit<R, "id">
    : never
  : never;

function send(
  request: Request,
  transfer: Transferable[] = [],
  onFrame?: (pcm: Float32Array) => void,
) {
  const id = nextId++;
  const promise = new Promise<WorkerReply>((resolve, reject) =>
    pending.set(id, { resolve, reject }),
  );
  if (onFrame) frameListeners.set(id, onFrame);
  getWorker().postMessage({ ...request, id }, transfer);
  return { id, promise };
}

function exclusive<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(task, task);
  queue = run.catch(() => undefined);
  return run;
}

async function ensureModel(language: PocketLanguage, onProgress?: (p: DownloadProgress) => void) {
  if (loaded?.language === language) return loaded;
  const files = await languageFiles(language, onProgress);
  const reply = await send(
    { type: "load", language, weights: files.weights, tokenizer: files.tokenizer },
    [files.weights, files.tokenizer],
  ).promise;
  if (reply.type !== "loaded") throw new Error("local_voice_load");
  loaded = { language, canClone: reply.canClone };
  voiceKey = null;
  return loaded;
}

async function currentUserId(): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  return data.session?.user.id ?? null;
}

const sampleKey = (userId: string) => `${LOCAL}/${userId}/sample.f32`;
const stateKey = (userId: string, language: PocketLanguage) =>
  `${LOCAL}/${userId}/${language}.safetensors`;

/** The voice state to speak `language` with: the user's own voice when there is one. */
async function ensureVoice(language: PocketLanguage) {
  const userId = await currentUserId();
  const own = userId ? await cachedBytes(sampleKey(userId)) : null;
  const key =
    own && userId ? stateKey(userId, language) : pocketFileKey(pocketFiles(language).voice);
  if (voiceKey === key) return;
  let state = await cachedBytes(key);
  if (!state && own && userId) {
    const reply = await send({ type: "clone", pcm: new Float32Array(own) }).promise;
    if (reply.type !== "cloned") throw new Error("local_voice_clone");
    state = reply.voice;
    await storeBytes(key, state.slice(0));
  }
  if (!state) throw new Error("local_voice_download");
  await send({ type: "voice", voice: state }, [state]).promise;
  voiceKey = key;
}

export type LocalSpeech = {
  sampleRate: number;
  chunks: AsyncIterable<Float32Array>;
  stop: () => void;
};

/** Speaks `text` on the device. Audio comes in 80 ms frames as they are generated. */
export async function speakLocally(
  language: PocketLanguage,
  text: string,
  signal: AbortSignal,
): Promise<LocalSpeech> {
  const queued: Float32Array[] = [];
  let wake: (() => void) | null = null;
  let finished = false;
  let failure: Error | null = null;
  let speechId: number | null = null;
  const notify = () => {
    wake?.();
    wake = null;
  };
  let begun = () => {};
  const begin = new Promise<void>((resolve) => (begun = resolve));

  const started = exclusive(async () => {
    await ensureModel(language);
    await ensureVoice(language);
    if (signal.aborted) throw new DOMException("Stopped", "AbortError");
    const { id, promise } = send({ type: "speak", text }, [], (pcm) => {
      queued.push(pcm);
      notify();
    });
    speechId = id;
    begun();
    // Holds the queue until the whole text is spoken or stopped.
    await promise.then(
      () => undefined,
      (e: Error) => {
        failure = e;
      },
    );
    finished = true;
    notify();
  });

  const stop = () => {
    if (speechId !== null && !finished) void send({ type: "stop" }).promise.catch(() => undefined);
    finished = true;
    notify();
  };
  signal.addEventListener("abort", stop, { once: true });

  // Wait until loading is over and generation has begun, so that load errors surface here.
  await Promise.race([started, begin]);

  async function* chunks() {
    for (;;) {
      if (queued.length) {
        yield queued.shift()!;
        continue;
      }
      if (failure) throw failure;
      if (finished) return;
      await new Promise<void>((resolve) => (wake = resolve));
    }
  }

  return { sampleRate: SAMPLE_RATE, chunks: chunks(), stop };
}

/** Decodes a recording or file to mono at the model's sample rate. */
async function decodeSample(file: Blob): Promise<Float32Array> {
  const context = new OfflineAudioContext(1, 1, SAMPLE_RATE);
  const buffer = await context.decodeAudioData(await file.arrayBuffer());
  const mono = new Float32Array(buffer.length);
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < data.length; i++) mono[i] += data[i] / buffer.numberOfChannels;
  }
  return mono;
}

export async function hasOwnLocalVoice(): Promise<boolean> {
  const userId = await currentUserId();
  return !!userId && !!(await (await openCache())?.match(sampleKey(userId)).catch(() => undefined));
}

/**
 * Clones the user's voice from an audio file, on this device, and keeps it for every language.
 * Downloads the model of `language` first when needed, which is where the first state is made.
 */
export async function createOwnLocalVoice(
  file: Blob,
  language: PocketLanguage,
  onProgress?: (p: DownloadProgress) => void,
): Promise<void> {
  const userId = await currentUserId();
  if (!userId) throw new Error("unauthorized");
  const pcm = await decodeSample(file);
  if (pcm.length < SAMPLE_RATE * 5) throw new Error("sample_too_short");
  await exclusive(async () => {
    const model = await ensureModel(language, onProgress);
    if (!model.canClone) throw new Error("local_voice_clone");
    const reply = await send({ type: "clone", pcm: pcm.slice() }).promise;
    if (reply.type !== "cloned") throw new Error("local_voice_clone");
    await deleteStates(userId);
    await storeBytes(sampleKey(userId), pcm.buffer as ArrayBuffer);
    await storeBytes(stateKey(userId, language), reply.voice);
    voiceKey = null;
  });
}

async function deleteStates(userId: string) {
  const cache = await openCache();
  if (!cache) return;
  for (const request of await cache.keys()) {
    if (request.url.startsWith(`${LOCAL}/${userId}/`)) await cache.delete(request);
  }
}

export async function deleteOwnLocalVoice(): Promise<void> {
  const userId = await currentUserId();
  if (!userId) return;
  await exclusive(async () => {
    await deleteStates(userId);
    voiceKey = null;
  });
}

/** Downloads a language ahead of time, for use without network later. */
export function prepareLocalVoice(
  language: PocketLanguage,
  onProgress?: (p: DownloadProgress) => void,
) {
  return exclusive(() => ensureModel(language, onProgress).then(() => ensureVoice(language)));
}
