/**
 * The suggestion model: a decoder-only transformer that runs in this process through ONNX Runtime.
 * It reads the Urdu labels of the selected pictures and writes the sentences, each followed by its
 * English translation for the first few.
 */

import type * as Ort from "onnxruntime-web";
import { beamSearch, writeEnglish, type Stepper } from "./decoder";
import { cleanUrdu, comparisonKey, countLetters } from "./text";
import { Tokenizer, type Vocabulary } from "./tokenizer";

export type Meta = {
  layers: number;
  heads: number;
  head_dim: number;
  max_len: number;
  vocab: number;
  urdu_vocab: number;
  english_vocab: number;
  sep: number;
  bytes: Record<string, number>;
};

export type Candidate = { urdu: string; english: string | null; style: "urdu" | "code_mixed" };

const TILE_JOIN = " + ";
const MIN_BEAMS = 4;
const MAX_BEAMS = 12;
const CACHE_SIZE = 256;
const ENGLISH_FOR = 4;
const MARKER_PIECE = 2;
const MAX_ENGLISH = 30;
const MAX_NEW = 40;
const LENGTH_ALPHA = 0.7;

type Cache = Ort.Tensor[];

class OrtStepper implements Stepper<Cache> {
  constructor(
    private readonly ort: typeof Ort,
    private readonly session: Ort.InferenceSession,
    private readonly meta: Meta,
  ) {}

  async step(tokens: number[][], rows: number[], cache: Cache | null) {
    const { ort, meta } = this;
    const length = tokens[0].length;
    const feeds: Record<string, Ort.Tensor> = {
      tokens: new ort.Tensor("int64", BigInt64Array.from(tokens.flat(), BigInt), [tokens.length, length]),
      beam_idx: new ort.Tensor("int64", BigInt64Array.from(cache ? rows : [0], BigInt), [cache ? rows.length : 1]),
    };
    for (let layer = 0; layer < meta.layers; layer++) {
      for (const [slot, kind] of ["k", "v"].entries()) {
        feeds[`past_${kind}_${layer}`] =
          cache?.[2 * layer + slot] ??
          new ort.Tensor("float32", new Float32Array(0), [1, meta.heads, 0, meta.head_dim]);
      }
    }
    const output = await this.session.run(feeds);
    const names = Array.from({ length: meta.layers }, (_, layer) => [`present_k_${layer}`, `present_v_${layer}`]).flat();

    return { logits: output.logits.data as Float32Array, cache: names.map((name) => output[name]) };
  }
}

export class TransformerEngine {
  private readonly stepper: OrtStepper;
  private readonly decoded = new Map<string, [string, string | null][]>();

  private constructor(
    ort: typeof Ort,
    session: Ort.InferenceSession,
    private readonly meta: Meta,
    private readonly urdu: Tokenizer,
    private readonly english: Tokenizer,
  ) {
    this.stepper = new OrtStepper(ort, session, meta);
  }

  /**
   * Create an engine from a runtime, the model file and the vocabularies.
   */
  static async create(
    ort: typeof Ort,
    model: Uint8Array,
    meta: Meta,
    urduVocabulary: Vocabulary,
    englishVocabulary: Vocabulary,
  ): Promise<TransformerEngine> {
    const session = await ort.InferenceSession.create(model, { executionProviders: ["wasm"], graphOptimizationLevel: "all" });

    return new TransformerEngine(ort, session, meta, new Tokenizer(urduVocabulary), new Tokenizer(englishVocabulary));
  }

  private async beam(labels: string[], beams: number): Promise<[string, string | null][]> {
    const { meta, urdu } = this;
    const prompt = [urdu.bos, ...urdu.encode(labels.join(TILE_JOIN)), meta.sep];
    const room = meta.max_len - prompt.length;
    if (room < 2) throw new Error("the tile selection is too long for the model");

    const marker = meta.urdu_vocab + MARKER_PIECE;
    const outputs = await beamSearch(this.stepper, prompt, {
      vocab: meta.vocab,
      eos: marker,
      beams,
      maxNew: Math.min(MAX_NEW, room),
      lengthAlpha: LENGTH_ALPHA,
    });

    const sentences: string[] = [];
    for (const tokens of outputs) {
      const text = urdu.decode(tokens.filter((t) => t < meta.urdu_vocab));
      if (text && !sentences.includes(text)) sentences.push(text);
    }

    const result: [string, string | null][] = [];
    for (const [i, text] of sentences.entries()) {
      let english: string | null = null;
      if (i < ENGLISH_FOR) {
        const englishPrompt = [...prompt, ...urdu.encode(text), marker];
        const left = meta.max_len - englishPrompt.length;
        const ids =
          left > 1
            ? await writeEnglish(this.stepper, englishPrompt, {
                vocab: meta.vocab,
                firstEnglish: meta.urdu_vocab,
                end: urdu.eos,
                maxNew: Math.min(MAX_ENGLISH, left),
              })
            : [];
        english = this.english.decode(ids.map((t) => t - meta.urdu_vocab)).trim() || null;
      }
      result.push([text, english]);
    }

    return result;
  }

  private async decode(labels: string[], beams: number) {
    const key = JSON.stringify([labels, beams]);
    const hit = this.decoded.get(key);
    if (hit) {
      this.decoded.delete(key);
      this.decoded.set(key, hit);
      return hit;
    }
    const sentences = await this.beam(labels, beams);
    this.decoded.set(key, sentences);
    if (this.decoded.size > CACHE_SIZE) this.decoded.delete(this.decoded.keys().next().value as string);

    return sentences;
  }

  /**
   * Candidate sentences for the Urdu labels of a selection, best first, without the excluded ones.
   */
  async candidates(labels: string[], n: number, exclude: string[]): Promise<Candidate[]> {
    const beams = Math.min(MAX_BEAMS, Math.max(MIN_BEAMS, n + 1 + exclude.length));
    const seen = new Set(exclude.map(comparisonKey));
    const out: Candidate[] = [];

    for (const [sentence, english] of await this.decode(labels, beams)) {
      const urdu = cleanUrdu(sentence);
      if (urdu === null || seen.has(comparisonKey(urdu))) continue;
      seen.add(comparisonKey(urdu));
      out.push({ urdu, english, style: countLetters(urdu).latin > 0 ? "code_mixed" : "urdu" });
      if (out.length === n) break;
    }

    return out;
  }
}
