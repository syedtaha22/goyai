# Goyai

An LLM-accelerated Augmentative and Alternative Communication (AAC) tile board for Urdu-speaking users with severe motor-speech impairment.

## About

People who cannot speak intelligibly often use AAC boards, where every word takes a separate physical selection. English-language studies show that large language models can cut that effort a lot by predicting the full sentence a user is building. No published system does this for Urdu or any other South Asian language.

Goyai is a tablet-based tile board that:

- lets users pick one to three icon or word tiles (needs, people, feelings, actions)
- suggests a short ranked list of complete Urdu sentences, including Urdu-English code-mixed ones
- speaks a sentence with Urdu text-to-speech only after the user taps to confirm it

The research question is whether the motor-action savings reported for English AAC users carry over to Urdu, including code-mixed input, and whether users still feel the messages are in their own words.

See [proposal.pdf](proposal.pdf) for the full proposal.

The tablet interface is a Next.js app. The suggestion model runs in the browser, so the app needs no server.

## Setup

```bash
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

The pages are static, so Vercel or any static host can serve the app. On Vercel, set `NEXT_PUBLIC_MODEL_URL`.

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

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).
