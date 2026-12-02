/**
 * The tile bank and the curated examples that answer when the model gives nothing.
 */

import examplesData from "./data/examples.json";
import tilesData from "./data/tiles.json";
import { URDU_FULL_STOP } from "./text";
import type { Candidate } from "./engine";

export type BankTile = { tile_id: string; category: string; english: string; urdu: string };
export type Label = { urdu: string; english: string };

const tiles = tilesData as BankTile[];
const byId = new Map(tiles.map((tile) => [tile.tile_id, tile]));
const examples = examplesData as { tiles: string[]; candidates: Candidate[] }[];

const CUSTOMIZABLE = new Set(["personalization", "personal"]);
const MAX_LABEL = 60;
const MIN_JACCARD = 0.5;

function checkedLabel(text: string): string {
  const trimmed = text.trim();
  if (!trimmed || Array.from(trimmed).length > MAX_LABEL) throw new Error("A personal word must have 1 to 60 characters.");
  for (const ch of trimmed) {
    if (ch !== "‌" && /^[\p{Cc}\p{Cf}]$/u.test(ch)) throw new Error("A personal word contains a hidden character.");
  }

  return trimmed;
}

/**
 * The tiles of a selection in selection order, with the labels of personal tiles replaced.
 */
export function resolveTiles(ids: string[], custom: Record<string, Label> = {}): BankTile[] {
  const unknown = ids.filter((id) => !byId.has(id));
  const misplaced = Object.keys(custom).filter((id) => !byId.has(id) || !CUSTOMIZABLE.has(byId.get(id)!.category));
  if (unknown.length || misplaced.length) throw new Error(`Unknown tiles: ${[...new Set([...unknown, ...misplaced])].sort().join(", ")}`);

  return ids.map((id) => {
    const tile = byId.get(id)!;
    const label = custom[id];

    return label ? { ...tile, urdu: checkedLabel(label.urdu), english: checkedLabel(label.english) } : tile;
  });
}

/**
 * Candidates from the curated examples, used while the model is not loaded or when it returns nothing.
 * An example applies when one of the two tile sets contains the other and their overlap is large
 * enough. When none applies, the labels of the selection are read out in order.
 */
export function exampleCandidates(selected: BankTile[], n: number, exclude: string[]): Candidate[] {
  const chosen = new Set(selected.map((tile) => tile.tile_id));
  const scored: { score: number; order: number; candidates: Candidate[] }[] = [];

  examples.forEach((example, order) => {
    const set = new Set(example.tiles);
    const inChosen = [...set].every((id) => chosen.has(id));
    const inSet = [...chosen].every((id) => set.has(id));
    if (!inChosen && !inSet) return;
    const both = [...chosen].filter((id) => set.has(id)).length;
    const score = both / new Set([...chosen, ...set]).size;
    if (score >= MIN_JACCARD) scored.push({ score, order, candidates: example.candidates });
  });
  scored.sort((a, b) => b.score - a.score || a.order - b.order);

  const seen = new Set(exclude);
  const out: Candidate[] = [];
  for (const { candidates } of scored) {
    for (const candidate of candidates) {
      if (seen.has(candidate.urdu)) continue;
      seen.add(candidate.urdu);
      out.push(candidate);
    }
  }
  if (out.length === 0) {
    const readout: Candidate = {
      urdu: selected.map((tile) => tile.urdu).join(" ") + URDU_FULL_STOP,
      english: selected.map((tile) => tile.english).join(" ") + ".",
      style: "urdu",
    };
    if (!seen.has(readout.urdu)) out.push(readout);
  }

  return out.slice(0, n);
}
