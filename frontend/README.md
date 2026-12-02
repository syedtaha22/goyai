# Goyai frontend

Next.js app with the tile board (`/`) and the sentence review screen (`/review`). The model that
writes the sentences runs in the browser, so the app needs no server.

## Setup

```bash
cd frontend
npm install
cp .env.example .env.local
```

The model files are in the `onnx/` folder of the
[Hugging Face repository](https://huggingface.co/syedtaha22/urdu-english-words2sentence-19m/tree/main/onnx),
and `NEXT_PUBLIC_MODEL_URL` holds the address of that folder. Set it in `.env.local` for development
and in the environment variables of the host for a deployment. It is read when the app is built, so a
change needs a new build.

## Run

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). `npm run dev` and `npm run build` first run
`scripts/copy-runtime.mjs`, which copies the WebAssembly runtime of ONNX Runtime into `public/ort/`
and lists the pictograms for the service worker.

## Checks

```bash
npm run lint
npm run build
```

## Deploy

The pages are static, so Vercel or any static host can serve the app. On Vercel, set the root
directory to `frontend` and set `NEXT_PUBLIC_MODEL_URL`.

## Structure

- `src/app/page.tsx`: the tile board.
- `src/app/review/page.tsx`: suggested sentences, editing and speaking.
- `src/app/layout.tsx`: the page shell, with the model gate and the service worker.
- `src/components/`: the tiles, the category tabs, the personal word editor, `ModelGate.tsx` (loads
  the model before the app opens) and `ServiceWorker.tsx`.
- `src/services/suggestions.ts`: the sentences for a selection, including the mapping from board
  tile ids to tile bank ids.
- `src/local/`: the model in the browser. `tokenizer.ts` is the SentencePiece tokenizer, `decoder.ts`
  the beam search, `engine.ts` the model, `worker.ts` the web worker that runs it, `client.ts` its
  interface for the page, `protocol.ts` the messages between them, `assets.ts` the download into the
  browser cache, `text.ts` the cleaning of sentences, and `bank.ts` with `data/` the tile bank and the
  example sentences.
- `src/data/`: the tile and category definitions. Pictograms are in `public/pictograms/`.
- `public/sw.js`: the service worker that stores the app, so that it opens offline.
- `scripts/`: `copy-runtime.mjs`, and the scripts that download and convert the pictograms.
