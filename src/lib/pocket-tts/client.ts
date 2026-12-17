// Pocket TTS on this device: the voice of accounts without an ElevenLabs or Gradium voice.
// Model files are downloaded once through short-lived signed URLs (/api/pocket-tts) and kept in
// the Cache API under their pinned Hugging Face URL, so later loads, and offline use, need no
// network. A cloned voice is kept on the device as its audio sample, and as the voice state
// (the flow LM's KV cache after the voice prompt) of each language it has been used in, so the
// speaker encoder runs once per language.
import { authFetch } from "@/lib/auth-fetch";
import { supabase } from "@/integrations/supabase/client";
import {
  pocketFileKey,
  pocketFiles,
  POCKET_SAMPLE_RATE,
  type PocketFile,
  type PocketLanguage,
} from "./models";
import type { WorkerReply, WorkerRequest } from "./protocol";

const CACHE_NAME = "pocket-tts-v1";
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

/** False when the browser refuses, usually because its storage quota is reached. */
async function storeBytes(key: string, bytes: ArrayBuffer): Promise<boolean> {
  const cache = await openCache();
  if (!cache) return false;
  try {
    await cache.put(key, new Response(bytes));
    return true;
  } catch (e) {
    console.warn("pocket-tts: could not cache", key, e);
    return false;
  }
}

async function readWithProgress(
  response: Response,
  onProgress?: (p: DownloadProgress) => void,
): Promise<ArrayBuffer> {
  if (!response.body) return response.arrayBuffer();
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  const total = Number(response.headers.get("content-length") ?? 0);
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.length;
    onProgress?.({ loaded: size, total: Math.max(total, size) });
  }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, at);
    at += chunk.length;
  }
  return bytes.buffer;
}

/** A model file, from the cache, or downloaded from `url` when it is not its public one. */
async function fileBytes(
  file: PocketFile,
  url?: () => Promise<string>,
  onProgress?: (p: DownloadProgress) => void,
): Promise<ArrayBuffer> {
  const key = pocketFileKey(file);
  const hit = await cachedBytes(key);
  if (hit) return hit;
  try {
    const response = await fetch(url ? await url() : key);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const bytes = await readWithProgress(response, onProgress);
    // When it cannot be kept, the next load downloads it again.
    await storeBytes(key, bytes);
    return bytes;
  } catch (e) {
    console.error("pocket-tts: download failed", key, e);
    throw new Error("local_voice_download");
  }
}

async function signedWeightsUrl(language: PocketLanguage): Promise<string> {
  const r = await authFetch(`/api/pocket-tts?lang=${language}`);
  if (!r.ok) throw new Error(`/api/pocket-tts: HTTP ${r.status}`);
  return ((await r.json()) as { url: string }).url;
}

// One worker for the page, holding the model of one language at a time.
let worker: Worker | null = null;
let nextId = 1;
const pending = new Map<
  number,
  {
    resolve: (r: WorkerReply) => void;
    reject: (e: Error) => void;
    onFrame?: ((pcm: Float32Array) => void) | undefined;
  }
>();
let loaded: PocketLanguage | null = null;
let voiceKey: string | null = null;
// Loads, clones and speech go one after the other: the model is a single state machine.
let queue: Promise<unknown> = Promise.resolve();

/** After a crash, usually out of memory: start over with a fresh worker next time. */
function crashed() {
  worker?.terminate();
  worker = null;
  loaded = null;
  voiceKey = null;
  for (const entry of pending.values()) entry.reject(new Error("local_voice_crashed"));
  pending.clear();
}

function getWorker(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
  worker.onmessage = ({ data }: MessageEvent<WorkerReply>) => {
    const entry = pending.get(data.id);
    if (!entry) return;
    if (data.type === "frame") {
      entry.onFrame?.(data.pcm);
      return;
    }
    if (data.type === "error" && data.fatal) {
      console.error("pocket-tts: crashed", data.message);
      crashed();
      return;
    }
    pending.delete(data.id);
    if (data.type === "error") entry.reject(new Error(data.message));
    else entry.resolve(data);
  };
  worker.onerror = crashed;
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
): Promise<WorkerReply> {
  const id = nextId++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject, onFrame });
    getWorker().postMessage({ ...request, id }, transfer);
  });
}

async function clone(pcm: Float32Array): Promise<ArrayBuffer> {
  const reply = await send({ type: "clone", pcm });
  if (reply.type !== "cloned") throw new Error("local_voice_clone");
  return reply.voice;
}

function exclusive<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(task, task);
  queue = run.catch(() => undefined);
  return run;
}

async function ensureModel(language: PocketLanguage, onProgress?: (p: DownloadProgress) => void) {
  if (loaded === language) return;
  const files = pocketFiles(language);
  const [weights, tokenizer] = await Promise.all([
    // Nearly all of the download, so its progress stands for the whole.
    fileBytes(files.weights, () => signedWeightsUrl(language), onProgress),
    fileBytes(files.tokenizer),
    // Not needed yet, but then the language also speaks without network.
    fileBytes(files.voice),
  ]);
  // The worker drops the previous model first, even if this one then fails to load.
  loaded = null;
  voiceKey = null;
  await send({ type: "load", language, weights, tokenizer }, [weights, tokenizer]);
  loaded = language;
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
  const sample = userId ? await cachedBytes(sampleKey(userId)) : null;
  const file = pocketFiles(language).voice;
  const key = userId && sample ? stateKey(userId, language) : pocketFileKey(file);
  if (voiceKey === key) return;
  let state: ArrayBuffer;
  if (sample) {
    const cached = await cachedBytes(key);
    state = cached ?? (await clone(new Float32Array(sample)));
    if (!cached) await storeBytes(key, state);
  } else {
    state = await fileBytes(file);
  }
  await send({ type: "voice", voice: state }, [state]);
  voiceKey = key;
}

/**
 * Speaks `text` on the device, until `signal` aborts. Resolves once the model is loaded, with the
 * audio in 80 ms frames as they are generated.
 */
export function speakLocally(
  language: PocketLanguage,
  text: string,
  signal: AbortSignal,
): Promise<ReadableStream<Float32Array>> {
  return new Promise((begun, failed) => {
    // Holds the queue until the whole text is generated or stopped.
    exclusive(async () => {
      await ensureModel(language);
      await ensureVoice(language);
      if (signal.aborted) throw new DOMException("Stopped", "AbortError");
      let controller!: ReadableStreamDefaultController<Float32Array>;
      begun(new ReadableStream({ start: (c) => void (controller = c) }));
      const stop = () => void send({ type: "stop" }).catch(() => undefined);
      signal.addEventListener("abort", stop, { once: true });
      try {
        await send({ type: "speak", text }, [], (pcm) => controller.enqueue(pcm));
        controller.close();
      } catch (e) {
        controller.error(e);
      } finally {
        signal.removeEventListener("abort", stop);
      }
    }).catch(failed);
  });
}

/** Decodes a recording or file to mono at the model's sample rate. */
async function decodeSample(file: Blob): Promise<Float32Array> {
  const context = new OfflineAudioContext(1, 1, POCKET_SAMPLE_RATE);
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
  if (pcm.length < POCKET_SAMPLE_RATE * 5) throw new Error("sample_too_short");
  await exclusive(async () => {
    await ensureModel(language, onProgress);
    const state = await clone(pcm);
    // The previous voice stays until the new one is made and kept.
    if (!(await storeBytes(sampleKey(userId), pcm.buffer as ArrayBuffer)))
      throw new Error("local_voice_storage");
    voiceKey = null;
    await deleteFiles((url) => url !== sampleKey(userId) && url.startsWith(`${LOCAL}/${userId}/`));
    await storeBytes(stateKey(userId, language), state);
  });
}

async function deleteFiles(matches: (url: string) => boolean) {
  const cache = await openCache();
  for (const request of (await cache?.keys()) ?? []) {
    if (matches(request.url)) await cache?.delete(request);
  }
}

export async function deleteOwnLocalVoice(): Promise<void> {
  const userId = await currentUserId();
  if (!userId) return;
  await exclusive(async () => {
    await deleteFiles((url) => url.startsWith(`${LOCAL}/${userId}/`));
    voiceKey = null;
  });
}
