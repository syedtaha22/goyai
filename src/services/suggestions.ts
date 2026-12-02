import type { Tile } from "@/types/aac";
import { exampleCandidates, resolveTiles, type Label } from "@/local/bank";
import { modelCandidates } from "@/local/client";
import type { Candidate } from "@/local/engine";

// Tiles whose id on the board differs from their id in the tile bank.
const BANK_TILE_IDS: Record<string, string> = {
  person_me: "person_i_me",
  action_dislike: "action_do_not_like",
  food_icecream: "food_ice_cream",
  social_dont_know: "social_i_do_not_know",
  personal_comfort_item: "personalization_comfort_item",
  personal_favorite_activity: "personalization_favorite_activity",
  personal_favorite_food: "personalization_favorite_food",
  personal_favorite_person: "personalization_favorite_person",
  personal_favorite_toy: "personalization_favorite_toy",
  personal_sibling_name: "personalization_sibling_name",
  personal_specific_place: "personalization_specific_place",
  personal_teacher_name: "personalization_teacher_name",
  personal_therapist_name: "personalization_therapist_name",
};

const MAX_EXCLUDED = 20;
const CANDIDATES_PER_REQUEST = 3;

export type Suggestion = Candidate;

export type SuggestionResult = {
  suggestions: Suggestion[];
  source: "llm" | "fallback";
  model: string | null;
  latencyMs: number;
};

type SuggestionOptions = {
  mode?: "default" | "different";
  exclude?: string[];
  signal?: AbortSignal;
};

export function bankTileId(tile: Tile): string {
  return BANK_TILE_IDS[tile.id] ?? tile.id;
}

/**
 * Candidate sentences for the selected tiles, written by the model on this device. While the model is
 * not loaded, the curated examples answer.
 */
export async function fetchSuggestions(
  tiles: Tile[],
  { exclude = [], signal }: SuggestionOptions = {},
): Promise<SuggestionResult> {
  const started = performance.now();
  const custom: Record<string, Label> = Object.fromEntries(
    tiles
      .filter((tile) => tile.category === "personal" && tile.customLabel)
      .map((tile) => [bankTileId(tile), { urdu: tile.urdu, english: tile.english }]),
  );
  const selected = resolveTiles(tiles.map(bankTileId), custom);
  const skipped = exclude.slice(-MAX_EXCLUDED);

  const pending = modelCandidates(selected.map((tile) => tile.urdu), CANDIDATES_PER_REQUEST, skipped);
  let candidates: Candidate[] = [];
  let source: "llm" | "fallback" = "llm";
  if (pending) candidates = await pending;
  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
  if (candidates.length === 0) {
    source = "fallback";
    candidates = exampleCandidates(selected, CANDIDATES_PER_REQUEST, skipped);
  }

  return {
    suggestions: candidates,
    source,
    model: source === "llm" ? "syedtaha22/urdu-english-words2sentence-19m" : null,
    latencyMs: Math.round(performance.now() - started),
  };
}
