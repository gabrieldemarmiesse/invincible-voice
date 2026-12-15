/* tslint:disable */
/* eslint-disable */

export class PocketTts {
    free(): void;
    [Symbol.dispose](): void;
    /**
     * Clones a voice from mono audio at `sampleRate`, and returns its state as the
     * `.safetensors` bytes `pocket-tts export-voice` writes, to keep and pass to `setVoice`.
     */
    exportVoice(audio: Float32Array | number[]): Uint8Array;
    /**
     * `language` is one of the embedded configs (`french`, `german`, `english`), `weights` its
     * `model.safetensors` and `tokenizer_json` its `tokenizer.json`.
     */
    constructor(language: string, weights: Uint8Array | number[], tokenizer_json: Uint8Array | number[]);
    /**
     * Speaks with a voice state from `exportVoice` or from the voice catalog of the checkpoint.
     */
    setVoice(bytes: Uint8Array | number[]): void;
    /**
     * Splits `text` into the chunks it is generated in, and returns how many there are. Drops a
     * generation in progress.
     */
    start(text: string): number;
    /**
     * The next frame of audio, or `undefined` once the whole text is spoken. An error drops the
     * rest of the generation.
     */
    step(): Float32Array | undefined;
    stop(): void;
    /**
     * Whether the weights hold the speaker encoder, which only the gated checkpoint has.
     */
    readonly canCloneVoices: boolean;
    readonly sampleRate: number;
}

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly __wbg_pockettts_free: (a: number, b: number) => void;
    readonly pockettts_canCloneVoices: (a: number) => number;
    readonly pockettts_exportVoice: (a: number, b: number, c: number) => [number, number, number, number];
    readonly pockettts_new: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number, number];
    readonly pockettts_sampleRate: (a: number) => number;
    readonly pockettts_setVoice: (a: number, b: number, c: number) => [number, number];
    readonly pockettts_start: (a: number, b: number, c: number) => [number, number, number];
    readonly pockettts_step: (a: number) => [number, number, number, number];
    readonly pockettts_stop: (a: number) => void;
    readonly __wbindgen_exn_store: (a: number) => void;
    readonly __externref_table_alloc: () => number;
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __wbindgen_malloc: (a: number, b: number) => number;
    readonly __wbindgen_free: (a: number, b: number, c: number) => void;
    readonly __externref_table_dealloc: (a: number) => void;
    readonly __wbindgen_realloc: (a: number, b: number, c: number, d: number) => number;
    readonly __wbindgen_start: () => void;
}

export type SyncInitInput = BufferSource | WebAssembly.Module;

/**
 * Instantiates the given `module`, which can either be bytes or
 * a precompiled `WebAssembly.Module`.
 *
 * @param {{ module: SyncInitInput }} module - Passing `SyncInitInput` directly is deprecated.
 *
 * @returns {InitOutput}
 */
export function initSync(module: { module: SyncInitInput } | SyncInitInput): InitOutput;

/**
 * If `module_or_path` is {RequestInfo} or {URL}, makes a request and
 * for everything else, calls `WebAssembly.instantiate` directly.
 *
 * @param {{ module_or_path: InitInput | Promise<InitInput> }} module_or_path - Passing `InitInput` directly is deprecated.
 *
 * @returns {Promise<InitOutput>}
 */
export default function __wbg_init (module_or_path?: { module_or_path: InitInput | Promise<InitInput> } | InitInput | Promise<InitInput>): Promise<InitOutput>;
