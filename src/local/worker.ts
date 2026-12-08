/// <reference lib="webworker" />
/**
 * Web worker that loads the suggestion model and answers requests, so that decoding never blocks the
 * page.
 */

import * as ort from "onnxruntime-web/wasm";
import { fetchCached } from "./assets";
import { TransformerEngine, type Meta } from "./engine";
import type { FromWorker, ToWorker } from "./protocol";
import type { Vocabulary } from "./tokenizer";

const post = (message: FromWorker) => self.postMessage(message);
const json = async <T>(bytes: Promise<Uint8Array>): Promise<T> => JSON.parse(new TextDecoder().decode(await bytes));

let engine: TransformerEngine | null = null;

async function init(modelUrl: string, runtimeUrl: string) {
  const meta = await json<Meta>(fetchCached(`${modelUrl}/meta.json`));
  const runtime: { wasm: number } = await json(fetchCached(`${runtimeUrl}/manifest.json`));
  const files = [
    ["model.int8.onnx", meta.bytes["model.int8.onnx"]],
    ["tokenizer.json", meta.bytes["tokenizer.json"]],
    ["english_tokenizer.json", meta.bytes["english_tokenizer.json"]],
  ] as const;
  const total = files.reduce((sum, [, size]) => sum + size, runtime.wasm);
  const received: Record<string, number> = {};
  const report = (name: string) => (bytes: number) => {
    received[name] = bytes;
    post({ type: "progress", loaded: Object.values(received).reduce((a, b) => a + b, 0), total });
  };

  const [wasm, model, urdu, english] = await Promise.all([
    fetchCached(`${runtimeUrl}/ort-wasm-simd-threaded.wasm`, report("wasm")),
    fetchCached(`${modelUrl}/${files[0][0]}`, report("model")),
    json<Vocabulary>(fetchCached(`${modelUrl}/${files[1][0]}`, report("urdu"))),
    json<Vocabulary>(fetchCached(`${modelUrl}/${files[2][0]}`, report("english"))),
  ]);

  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmPaths = { mjs: `${runtimeUrl}/ort-wasm-simd-threaded.mjs` };
  ort.env.wasm.wasmBinary = wasm.buffer as ArrayBuffer;
  engine = await TransformerEngine.create(ort, model, meta, urdu, english);
  // One decode compiles the kernels, so the first request is as fast as the others.
  await engine.candidates(["x"], 1, []).catch(() => undefined);
}

self.onmessage = async (event: MessageEvent<ToWorker>) => {
  const message = event.data;
  if (message.type === "init") {
    try {
      await init(message.modelUrl, message.runtimeUrl);
      post({ type: "ready" });
    } catch (error) {
      post({ type: "failed", message: error instanceof Error ? error.message : String(error) });
    }
    return;
  }

  try {
    if (!engine) throw new Error("The model is not loaded.");
    post({ type: "result", id: message.id, candidates: await engine.candidates(message.labels, message.n, message.exclude) });
  } catch (error) {
    post({ type: "error", id: message.id, message: error instanceof Error ? error.message : String(error) });
  }
};
