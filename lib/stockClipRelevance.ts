/**
 * Rank stock clips by title/tags/URL slug vs the search query.
 * We can't watch the video first — metadata is the cheap filter that
 * stops "wind turbine" / fries / beach winning a finance search.
 */

const STOP = new Set([
  "a", "an", "the", "and", "or", "of", "to", "in", "on", "for", "with", "from",
  "at", "by", "is", "are", "video", "stock", "footage", "clip", "free", "hd",
]);

/** Always wrong for market/tech B-roll unless the query itself is about that subject. */
const LIFESTYLE_OFFTOPIC =
  /\b(beach|ocean|sand|surf|vacation|cat|cats|kitten|dog|dogs|puppy|leaf|leaves|autumn|yellow tree|forest|jungle|flower|garden|yoga|wedding|fashion runway|pizza|burger|french fries|fries|potato|snack|restaurant|cooking|kitchen|food|meal|coffee latte)\b/i;

/** Query topic → tags that mean the clip is the wrong world. */
const MISMATCH_RULES: { whenQuery: RegExp; badClip: RegExp }[] = [
  {
    whenQuery: /\b(wall street|nyse|nasdaq|trading floor|stock exchange|bank|finance|market|nvidia|gpu|chip|semiconductor|ai|earnings|interest|jobs report)\b/i,
    badClip: LIFESTYLE_OFFTOPIC,
  },
  {
    whenQuery: /\b(robot|humanoid|android|automation|ai robot)\b/i,
    badClip: /\b(wind|turbine|solar|beach|forest|cooking|food|yoga|wedding|fries|potato)\b/i,
  },
  {
    whenQuery: /\b(crypto|bitcoin|ethereum|blockchain)\b/i,
    badClip: /\b(wind|turbine|farm|agriculture|soccer|football stadium|beach|fries)\b/i,
  },
  {
    whenQuery: /\b(oil|refinery|petroleum|gas|energy crude)\b/i,
    badClip: /\b(yoga|wedding|fashion runway|cooking|beach vacation|fries)\b/i,
  },
  {
    whenQuery: /\b(semiconductor|chip|chips|gpu|wafer|nvidia|processor|ai chip)\b/i,
    badClip: /\b(french fries|fries|potato|tortilla|snack|food|restaurant|cooking|kitchen|beach|wind|turbine|forest|farm)\b/i,
  },
  {
    whenQuery: /\b(tesla|ev|electric car|charging)\b/i,
    badClip: /\b(wind farm only|sailing|yacht|horse|farm animal|beach|fries)\b/i,
  },
];

export function tokenizeRelevance(text: string): string[] {
  const lowered = text.toLowerCase();
  const words = lowered
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 3 && !STOP.has(t));
  // Keep compact alnum tokens for symbols like "c3.ai" -> "c3ai".
  const compact = lowered.replace(/[^a-z0-9]/g, "").trim();
  if (compact.length >= 3 && !STOP.has(compact)) words.push(compact);
  return [...new Set(words)];
}

export function allowPeopleForQuery(query: string): boolean {
  return /\b(wall street|trading floor|traders?|commuters?|crowd|protesters?|humanoid|robot|android|ceo|speaker|interview)\b/i.test(
    query
  );
}

function clipBlob(
  meta: { title?: string; tags?: string | string[]; url?: string; description?: string }
): string {
  return [
    meta.title || "",
    meta.description || "",
    meta.url || "",
    Array.isArray(meta.tags) ? meta.tags.join(" ") : meta.tags || "",
  ]
    .join(" ")
    .toLowerCase();
}

/** Food "chips" must not win AI/semiconductor chip searches. */
function isFoodChipFalsePositive(query: string, blob: string): boolean {
  if (!/\b(chip|chips)\b/i.test(query)) return false;
  if (/\b(french fries|fries|potato|tortilla|snack|food|restaurant|cooking|kitchen)\b/i.test(blob)) {
    return true;
  }
  // Tags say "chips" but no tech context → likely food
  if (
    /\bchips?\b/i.test(blob) &&
    !/\b(gpu|cpu|semiconductor|circuit|processor|nvidia|wafer|pcb|electronics|computer|server|ai|graphics)\b/i.test(
      blob
    )
  ) {
    return true;
  }
  return false;
}

export function scoreClipRelevance(
  query: string,
  meta: { title?: string; tags?: string | string[]; url?: string; description?: string },
  extraHints: string[] = []
): number {
  const blob = clipBlob(meta);
  if (!blob.trim()) return 0;

  for (const rule of MISMATCH_RULES) {
    if (rule.whenQuery.test(query) && rule.badClip.test(blob)) {
      return -100;
    }
  }
  if (isFoodChipFalsePositive(query, blob)) return -100;

  const queryTokens = tokenizeRelevance(query);
  if (!queryTokens.length) return 0;

  let queryHits = 0;
  let bonus = 0;
  for (const t of queryTokens) {
    if (!blob.includes(t)) continue;
    queryHits += 1;
    if (t.length >= 6) bonus += 1.5;
  }

  // Must match the search query itself — hints alone used to inflate fries/beach to 2.5+
  if (queryHits === 0) return 0;

  // Hints are a tiny tie-breaker only (max +1), never the main score
  let hintBonus = 0;
  const hintTokens = new Set(extraHints.flatMap((h) => tokenizeRelevance(h)));
  for (const t of hintTokens) {
    if (queryTokens.includes(t)) continue;
    if (blob.includes(t)) {
      hintBonus += 0.25;
      if (hintBonus >= 1) break;
    }
  }

  return queryHits + bonus + hintBonus;
}

/** Keep clips that aren't hard mismatches; prefer higher scores. */
export function rankByRelevance<T>(
  items: T[],
  query: string,
  getMeta: (item: T) => { title?: string; tags?: string | string[]; url?: string; description?: string },
  extraHints: string[] = [],
  minScore = 0.5
): T[] {
  const scored = items
    .map((item) => ({ item, score: scoreClipRelevance(query, getMeta(item), extraHints) }))
    .filter((r) => r.score >= minScore)
    .sort((a, b) => b.score - a.score);

  if (scored.length) return scored.map((r) => r.item);

  // Soft fallback: keep only positive query overlap (never score 0 / -100)
  const soft = items
    .map((item) => ({ item, score: scoreClipRelevance(query, getMeta(item), extraHints) }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score);
  return soft.map((r) => r.item);
}
