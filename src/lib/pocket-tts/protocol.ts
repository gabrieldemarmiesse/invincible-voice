import type { PocketLanguage } from "./models";

export type WorkerRequest =
  | {
      type: "load";
      id: number;
      language: PocketLanguage;
      weights: ArrayBuffer;
      tokenizer: ArrayBuffer;
    }
  | { type: "voice"; id: number; voice: ArrayBuffer }
  /** Mono audio at the model's sample rate. */
  | { type: "clone"; id: number; pcm: Float32Array }
  | { type: "speak"; id: number; text: string }
  | { type: "stop"; id: number };

export type WorkerReply =
  | { type: "loaded"; id: number; sampleRate: number; canClone: boolean }
  | { type: "cloned"; id: number; voice: ArrayBuffer }
  | { type: "frame"; id: number; pcm: Float32Array }
  | { type: "done"; id: number }
  | { type: "error"; id: number; message: string };
