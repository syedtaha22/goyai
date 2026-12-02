import type { Candidate } from "./engine";

export type ToWorker =
  | { type: "init"; modelUrl: string; runtimeUrl: string }
  | { type: "suggest"; id: number; labels: string[]; n: number; exclude: string[] };

export type FromWorker =
  | { type: "progress"; loaded: number; total: number }
  | { type: "ready" }
  | { type: "failed"; message: string }
  | { type: "result"; id: number; candidates: Candidate[] }
  | { type: "error"; id: number; message: string };
