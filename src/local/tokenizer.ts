/**
 * SentencePiece byte-pair-encoding tokenizer that reads the vocabulary exported as JSON with the model.
 */

export type Vocabulary = {
  pieces: [string, number, number][];
  unk: number;
  bos: number;
  eos: number;
};

const SPACE = "▁";
const NORMAL = 1;

export class Tokenizer {
  readonly unk: number;
  readonly bos: number;
  readonly eos: number;
  private readonly ids = new Map<string, number>();
  private readonly scores: number[] = [];
  private readonly texts: string[] = [];
  private readonly types: number[] = [];

  constructor(vocabulary: Vocabulary) {
    this.unk = vocabulary.unk;
    this.bos = vocabulary.bos;
    this.eos = vocabulary.eos;
    vocabulary.pieces.forEach(([piece, score, type], id) => {
      this.ids.set(piece, id);
      this.texts.push(piece);
      this.scores.push(score);
      this.types.push(type);
    });
  }

  /**
   * The id of a piece, or undefined when the vocabulary has no such piece.
   */
  pieceId(piece: string): number | undefined {
    return this.ids.get(piece);
  }

  /**
   * Token ids of a text. The text is normalized the way SentencePiece does it: compatibility
   * decomposition, collapsed spaces, a dummy space in front, and a visible mark for each space.
   */
  encode(text: string): number[] {
    const normalized = text.normalize("NFKC").replace(/\s+/g, " ").trim();
    if (!normalized) return [];
    let symbols = Array.from(SPACE + normalized.replace(/ /g, SPACE));

    // Merge the adjacent pair whose joined piece has the best score, leftmost first, until none is
    // a piece of the vocabulary.
    for (;;) {
      let best = -1;
      let bestScore = -Infinity;
      for (let i = 0; i + 1 < symbols.length; i++) {
        const id = this.ids.get(symbols[i] + symbols[i + 1]);
        if (id === undefined || this.types[id] !== NORMAL) continue;
        if (this.scores[id] > bestScore) {
          bestScore = this.scores[id];
          best = i;
        }
      }
      if (best < 0) break;
      symbols = [...symbols.slice(0, best), symbols[best] + symbols[best + 1], ...symbols.slice(best + 2)];
    }

    return symbols.map((symbol) => this.ids.get(symbol) ?? this.unk);
  }

  /**
   * The text of token ids. Control tokens are skipped.
   */
  decode(ids: number[]): string {
    const text = ids
      .filter((id) => this.types[id] === NORMAL || this.types[id] === 4)
      .map((id) => this.texts[id])
      .join("")
      .replaceAll(SPACE, " ");

    return text.startsWith(" ") ? text.slice(1) : text;
  }
}
