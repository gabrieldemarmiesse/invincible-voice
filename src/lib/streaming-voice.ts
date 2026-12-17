import { authFetch } from "@/lib/auth-fetch";
import type { Lang } from "@/lib/languages";
import { POCKET_LANGUAGE_BY_CODE, POCKET_SAMPLE_RATE } from "@/lib/pocket-tts/models";

/** PCM chunks can split a 16-bit sample across network packets. */
export class PcmDecoder {
  private remainder = new Uint8Array(0);

  decode(chunk: Uint8Array): Float32Array {
    const bytes = new Uint8Array(this.remainder.length + chunk.length);
    bytes.set(this.remainder);
    bytes.set(chunk, this.remainder.length);
    const count = Math.floor(bytes.length / 2);
    const samples = new Float32Array(count);
    const view = new DataView(bytes.buffer);
    for (let i = 0; i < count; i++) samples[i] = view.getInt16(i * 2, true) / 32768;
    this.remainder = bytes.slice(count * 2);
    return samples;
  }

  get incomplete() { return this.remainder.length !== 0; }
}

/** Roughly how fast the text is spoken, to plan how much audio to buffer before playing. */
const CHARS_PER_SECOND = 14;
/** On-device speech starts once this much audio is ready, more when generation is slower. */
const MIN_LOCAL_BUFFER_SECONDS = 1.5;
/**
 * The speed measured on the first frames overstates the rest: each sentence starts with a pause
 * in generation, while its text is prompted.
 */
const LOCAL_SPEED_MARGIN = 0.8;

/**
 * Seconds of audio to hold before playing on-device speech, so that playback never catches up
 * with generation: none of the text's estimated duration is missing at the end when audio is
 * generated faster than real time, and the shortfall is buffered up front when it is slower.
 */
export function localBufferSeconds(text: string, generated: number, elapsed: number): number {
  const estimated = Math.max(1, text.length / CHARS_PER_SECOND);
  const speed = elapsed > 0 ? (LOCAL_SPEED_MARGIN * generated) / elapsed : 0;
  const shortfall = speed >= 1 ? 0 : estimated * (1 - speed);
  return Math.min(estimated, MIN_LOCAL_BUFFER_SECONDS + shortfall);
}

type PcmSource = {
  rate: number;
  chunks: AsyncIterable<Float32Array>;
  /** Called with the seconds generated and elapsed so far: play once it returns true. */
  ready: (generated: number, elapsed: number) => boolean;
  close?: () => Promise<void>;
};

async function remoteSource(text: string, signal: AbortSignal): Promise<PcmSource> {
  const response = await authFetch("/api/tts", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ text, stream: true }),
    signal,
  });
  if (!response.ok) throw new Error(await response.text());
  const rate = Number(response.headers.get("x-audio-sample-rate"));
  if (!response.body || ![24000, 48000].includes(rate) ||
      !response.headers.get("content-type")?.includes("audio/pcm")) {
    throw new Error("invalid_audio");
  }
  const reader = response.body.getReader();
  const decoder = new PcmDecoder();
  async function* chunks() {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      yield decoder.decode(value);
    }
    if (decoder.incomplete) throw new Error("invalid_audio");
  }
  return {
    rate,
    chunks: chunks(),
    ready: () => true,
    async close() {
      await reader.cancel().catch(() => {});
      reader.releaseLock();
    },
  };
}

async function localSource(text: string, lang: Lang, signal: AbortSignal): Promise<PcmSource> {
  // Loaded on first use only: the module brings the worker and the model with it.
  const { speakLocally } = await import("@/lib/pocket-tts/client");
  const speech = await speakLocally(POCKET_LANGUAGE_BY_CODE[lang], text, signal);
  // Safari cannot iterate over a stream directly.
  const reader = speech.getReader();
  async function* chunks() {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      yield value;
    }
  }
  return {
    rate: POCKET_SAMPLE_RATE,
    chunks: chunks(),
    ready: (generated, elapsed) => generated >= localBufferSeconds(text, generated, elapsed),
  };
}

/**
 * Created inside the click handler to unlock audio on iPad/Safari before fetching. With `local`,
 * speech is generated on this device by Pocket TTS, in the language of `lang`.
 */
export function createVoicePlayer(options: { local?: boolean; lang?: Lang } = {}) {
  const context = new AudioContext();
  const resumed = context.resume();
  // Handle rejection immediately, even if stop is pressed before play awaits it.
  void resumed.catch(() => {});
  const controller = new AbortController();
  const nodes = new Set<AudioBufferSourceNode>();
  let stopped = false;
  let nextTime = 0;

  const stop = () => {
    if (stopped) return;
    stopped = true;
    controller.abort();
    for (const node of nodes) { node.stop(); node.disconnect(); }
    nodes.clear();
    void context.close().catch(() => {});
  };
  const check = () => {
    if (stopped) throw new DOMException("Stopped", "AbortError");
  };
  const wait = async () => {
    await new Promise((resolve) => setTimeout(resolve, 30));
    check();
  };

  return {
    stop,
    async play(text: string, onStarted: () => void) {
      let source: PcmSource | undefined;
      try {
        await resumed;
        check();
        source = options.local
          ? await localSource(text, options.lang ?? "fr", controller.signal)
          : await remoteSource(text, controller.signal);
        check();
        const rate = source.rate;
        const schedule = (samples: Float32Array) => {
          const buffer = context.createBuffer(1, samples.length, rate);
          buffer.getChannelData(0).set(samples);
          const node = context.createBufferSource();
          node.buffer = buffer;
          node.connect(context.destination);
          nodes.add(node);
          node.onended = () => { nodes.delete(node); node.disconnect(); };
          nextTime = Math.max(nextTime, context.currentTime + 0.08);
          node.start(nextTime);
          nextTime += buffer.duration;
        };
        const held: Float32Array[] = [];
        let generated = 0;
        let firstAt = 0;
        let started = false;
        const start = () => {
          started = true;
          for (const samples of held.splice(0)) schedule(samples);
          onStarted();
        };
        for await (const samples of source.chunks) {
          check();
          if (!samples.length) continue;
          if (started) {
            schedule(samples);
            // Keep a bounded queue while preserving the provider's original chunk order.
            while (nextTime - context.currentTime > 2 && !options.local) await wait();
            continue;
          }
          const now = performance.now() / 1000;
          if (!generated) firstAt = now - samples.length / rate;
          generated += samples.length / rate;
          held.push(samples);
          if (source.ready(generated, now - firstAt)) start();
        }
        check();
        if (!started && held.length) start();
        if (!started) throw new Error("invalid_audio");
        // Generation completion is not playback completion.
        while (context.currentTime < nextTime) await wait();
      } finally {
        await source?.close?.();
        stop();
      }
    },
  };
}

export type VoicePlayer = ReturnType<typeof createVoicePlayer>;
