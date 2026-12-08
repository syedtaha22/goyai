// Copies the WebAssembly runtime of ONNX Runtime into public/ort/ and lists the pictograms for the
// service worker.
import fs from "fs";
import path from "path";

const root = process.cwd();
const runtime = path.join(root, "node_modules", "onnxruntime-web", "dist");
const target = path.join(root, "public", "ort");

fs.mkdirSync(target, { recursive: true });
for (const file of ["ort-wasm-simd-threaded.mjs", "ort-wasm-simd-threaded.wasm"]) {
  fs.copyFileSync(path.join(runtime, file), path.join(target, file));
}

fs.writeFileSync(
  path.join(target, "manifest.json"),
  JSON.stringify({ wasm: fs.statSync(path.join(target, "ort-wasm-simd-threaded.wasm")).size }) + "\n",
);

// The list of pictograms, which the service worker stores so that every category opens offline.
const pictograms = path.join(root, "public", "pictograms");
const listed = [];
for (const category of fs.readdirSync(pictograms, { withFileTypes: true })) {
  if (!category.isDirectory()) continue;
  for (const file of fs.readdirSync(path.join(pictograms, category.name))) {
    listed.push(`/pictograms/${category.name}/${file}`);
  }
}
fs.writeFileSync(path.join(pictograms, "manifest.json"), JSON.stringify(listed) + "\n");
