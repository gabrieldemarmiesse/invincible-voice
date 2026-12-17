/// <reference lib="webworker" />
// Runs Pocket TTS (wasm/pocket-tts) off the main thread, one 80 ms frame per step, yielding to
// the event loop between frames so that a stop arrives while a long text is still generating.
import init, { PocketTts } from "./pkg/pocket_tts_wasm.js";
import wasmUrl from "./pkg/pocket_tts_wasm_bg.wasm?url";
import type { WorkerReply, WorkerRequest } from "./protocol";

declare const self: DedicatedWorkerGlobalScope;

let model: PocketTts | null = null;
const ready = init({ module_or_path: wasmUrl });

const post = (reply: WorkerReply, transfer: Transferable[] = []) =>
  self.postMessage(reply, transfer);
const yieldToEvents = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

async function speak(id: number, text: string) {
  if (!model) throw new Error("model_not_loaded");
  model.start(text);
  // Ends with the text, or once a stop has dropped what was left of it.
  for (let frame = model.step(); frame; frame = model.step()) {
    post({ type: "frame", id, pcm: frame }, [frame.buffer]);
    await yieldToEvents();
  }
  post({ type: "done", id });
}

self.onmessage = async ({ data }: MessageEvent<WorkerRequest>) => {
  const { id } = data;
  try {
    await ready;
    switch (data.type) {
      case "load":
        model?.free();
        model = null;
        model = new PocketTts(
          data.language,
          new Uint8Array(data.weights),
          new Uint8Array(data.tokenizer),
        );
        post({ type: "done", id });
        break;
      case "voice":
        if (!model) throw new Error("model_not_loaded");
        model.setVoice(new Uint8Array(data.voice));
        post({ type: "done", id });
        break;
      case "clone": {
        if (!model) throw new Error("model_not_loaded");
        const voice = model.exportVoice(data.pcm);
        post({ type: "cloned", id, voice: voice.buffer as ArrayBuffer }, [voice.buffer]);
        break;
      }
      case "speak":
        await speak(id, data.text);
        break;
      case "stop":
        model?.stop();
        post({ type: "done", id });
        break;
    }
  } catch (e) {
    post({
      type: "error",
      id,
      message: e instanceof Error ? e.message : String(e),
      // A trap, as Rust ends on when memory runs out, or a buffer the browser could not allocate.
      fatal: e instanceof WebAssembly.RuntimeError || e instanceof RangeError,
    });
  }
};
