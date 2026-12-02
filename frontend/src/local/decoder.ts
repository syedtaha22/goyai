/**
 * Beam search and English continuation over a model that runs one decoding step at a time.
 */

export type StepResult<Cache> = {
  /** Logits of the last position, one row of `vocab` values for each batch row. */
  logits: Float32Array;
  cache: Cache;
};

export interface Stepper<Cache> {
  /**
   * Run the model on new tokens.
   * @param tokens One list of token ids for each batch row, all of the same length.
   * @param rows For each batch row, the row of the cache to continue. Ignored without a cache.
   * @param cache The cache of earlier steps, or null for a fresh prompt.
   */
  step(tokens: number[][], rows: number[], cache: Cache | null): Promise<StepResult<Cache>>;
}

export type BeamOptions = {
  vocab: number;
  eos: number;
  beams: number;
  maxNew: number;
  lengthAlpha: number;
};

type Hypothesis = { score: number; tokens: number[] };

/**
 * The log-probabilities of the best `k` entries of a row of logits, best first.
 */
function topK(logits: Float32Array, offset: number, vocab: number, k: number): { values: number[]; indices: number[] } {
  let max = -Infinity;
  for (let i = 0; i < vocab; i++) max = Math.max(max, logits[offset + i]);
  let sum = 0;
  for (let i = 0; i < vocab; i++) sum += Math.exp(logits[offset + i] - max);
  const logSum = Math.log(sum) + max;

  const values: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i < vocab; i++) {
    const value = logits[offset + i];
    if (values.length === k && value <= values[k - 1]) continue;
    let at = values.length;
    while (at > 0 && values[at - 1] < value) at -= 1;
    values.splice(at, 0, value);
    indices.splice(at, 0, i);
    if (values.length > k) {
      values.pop();
      indices.pop();
    }
  }

  return { values: values.map((v) => v - logSum), indices };
}

/**
 * Beam search from a prompt.
 * @returns Up to twice the beam width of generated token lists, without the prompt, best first.
 */
export async function beamSearch<Cache>(
  model: Stepper<Cache>,
  prompt: number[],
  { vocab, eos, beams, maxNew, lengthAlpha }: BeamOptions,
): Promise<number[][]> {
  let { logits, cache } = await model.step([prompt], [0], null);
  let active: Hypothesis[] = [{ score: 0, tokens: [] }];
  const finished: Hypothesis[] = [];

  for (let step = 0; step < maxNew; step++) {
    const expansions: { score: number; tokens: number[]; row: number }[] = [];
    active.forEach((hypothesis, row) => {
      const { values, indices } = topK(logits, row * vocab, vocab, beams);
      values.forEach((logProb, i) => {
        expansions.push({ score: hypothesis.score + logProb, tokens: [...hypothesis.tokens, indices[i]], row });
      });
    });
    expansions.sort((a, b) => b.score - a.score);

    active = [];
    const parents: number[] = [];
    for (const { score, tokens, row } of expansions) {
      if (tokens[tokens.length - 1] === eos) {
        finished.push({ score: score / tokens.length ** lengthAlpha, tokens: tokens.slice(0, -1) });
      } else {
        active.push({ score, tokens });
        parents.push(row);
      }
      if (active.length === beams) break;
    }
    if (finished.length >= beams || active.length === 0 || step === maxNew - 1) break;

    ({ logits, cache } = await model.step(
      active.map((hypothesis) => [hypothesis.tokens[hypothesis.tokens.length - 1]]),
      parents,
      cache,
    ));
  }

  finished.sort((a, b) => b.score - a.score);
  const unfinished = active.map((h) => ({ score: h.score / h.tokens.length ** lengthAlpha, tokens: h.tokens }));

  return [...finished, ...unfinished].slice(0, beams * 2).map((h) => h.tokens);
}

/**
 * Greedy English continuation of a prompt that ends with the marker between the two sentences.
 * @returns The ids of the English pieces offset by the number of Urdu pieces, without the end token.
 */
export async function writeEnglish<Cache>(
  model: Stepper<Cache>,
  prompt: number[],
  { vocab, firstEnglish, end, maxNew }: { vocab: number; firstEnglish: number; end: number; maxNew: number },
): Promise<number[]> {
  let { logits, cache } = await model.step([prompt], [0], null);
  const written: number[] = [];

  for (let i = 0; i < maxNew; i++) {
    let best = firstEnglish;
    for (let t = firstEnglish + 1; t < vocab; t++) if (logits[t] > logits[best]) best = t;
    if (logits[end] > logits[best]) break;

    written.push(best);
    ({ logits, cache } = await model.step([[best]], [0], cache));
  }

  return written;
}
