/**
 * The page side of the suggestion model: starts the worker that downloads and runs it, reports the
 * download progress, and sends requests to it.
 */

import { CACHE } from "./assets";
import type { Candidate } from "./engine";
import type { FromWorker, ToWorker } from "./protocol";

export type ModelState =
  | { status: "checking" }
  | { status: "consent"; bytes: number }
  | { status: "loading"; loaded: number; total: number }
  | { status: "ready" }
  | { status: "failed"; message: string };

const MODEL_URL = process.env.NEXT_PUBLIC_MODEL_URL ?? "";
const RUNTIME_URL = "/ort";
const REQUEST_TIMEOUT_MS = 30_000;

let worker: Worker | null = null;
let preparing = false;
let state: ModelState = { status: "checking" };
let nextId = 1;
const listeners = new Set<() => void>();
const pending = new Map<number, { resolve: (c: Candidate[]) => void; reject: (e: Error) => void }>();

function set(next: ModelState) {
  state = next;
  listeners.forEach((listener) => listener());
}

async function filesAreStored(): Promise<boolean> {
  try {
    const cache = await caches.open(CACHE);

    return Boolean(await cache.match(`${MODEL_URL}/model.int8.onnx`)) && Boolean(await cache.match(`${RUNTIME_URL}/ort-wasm-simd-threaded.wasm`));
  } catch {
    return false;
  }
}

async function downloadSize(): Promise<number> {
  const [meta, runtime] = await Promise.all([
    fetch(`${MODEL_URL}/meta.json`).then((response) => response.json()),
    fetch(`${RUNTIME_URL}/manifest.json`).then((response) => response.json()),
  ]);

  return (Object.values(meta.bytes) as number[]).reduce((sum, size) => sum + size, 0) + runtime.wasm;
}

/**
 * Find out whether the model files are already stored on this device. When they are, load the model.
 * When they are not, ask the user before anything is downloaded.
 */
export async function prepareModel(): Promise<void> {
  if (preparing || typeof window === "undefined") return;
  preparing = true;
  set({ status: "checking" });

  if (!MODEL_URL) {
    preparing = false;
    set({ status: "failed", message: "NEXT_PUBLIC_MODEL_URL is not set." });
    return;
  }

  if (await filesAreStored()) {
    startModel();
    return;
  }
  try {
    set({ status: "consent", bytes: await downloadSize() });
  } catch {
    preparing = false;
    set({ status: "failed", message: "The model files could not be reached. Check the connection and try again." });
  }
}

/**
 * Start the download after the user agreed. The request for persistent storage comes with it, so that
 * the browser asks for it after the user's tap and not before.
 */
export function acceptDownload(): void {
  navigator.storage?.persist?.().catch(() => undefined);
  startModel();
}

/**
 * Try again after a failure.
 */
export function retryModel(): void {
  preparing = false;
  worker = null;
  void prepareModel();
}

function startModel(): void {
  if (worker) return;
  set({ status: "loading", loaded: 0, total: 1 });

  worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
  const fail = (message: string) => {
    worker?.terminate();
    worker = null;
    preparing = false;
    set({ status: "failed", message });
  };
  worker.onmessage = (event: MessageEvent<FromWorker>) => {
    const message = event.data;
    if (message.type === "progress") set({ status: "loading", loaded: message.loaded, total: message.total });
    else if (message.type === "ready") set({ status: "ready" });
    else if (message.type === "failed") fail("The model could not be downloaded or started. Check the connection and try again.");
    else {
      const request = pending.get(message.id);
      pending.delete(message.id);
      if (message.type === "result") request?.resolve(message.candidates);
      else request?.reject(new Error(message.message));
    }
  };
  worker.onerror = () => fail("The model could not be started.");
  worker.postMessage({ type: "init", modelUrl: MODEL_URL, runtimeUrl: RUNTIME_URL } satisfies ToWorker);
}

export const modelState = (): ModelState => state;

export function subscribeModel(listener: () => void): () => void {
  listeners.add(listener);

  return () => listeners.delete(listener);
}

/**
 * Candidates from the model for the Urdu labels of a selection, or null while the model is not ready.
 */
export function modelCandidates(labels: string[], n: number, exclude: string[]): Promise<Candidate[]> | null {
  if (!worker || state.status !== "ready") return null;
  const id = nextId++;

  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error("The model did not answer in time."));
    }, REQUEST_TIMEOUT_MS);
    pending.set(id, {
      resolve: (candidates) => {
        clearTimeout(timer);
        resolve(candidates);
      },
      reject: (error) => {
        clearTimeout(timer);
        reject(error);
      },
    });
    worker!.postMessage({ type: "suggest", id, labels, n, exclude } satisfies ToWorker);
  });
}
