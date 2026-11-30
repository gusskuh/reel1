/**
 * Rank stock clips by title/tags/URL slug vs the search query.
 * We can't watch the video first — metadata is the cheap filter that
 * stops "wind turbine" winning a "Wall Street" search.
 */

const STOP = new Set([
  "a", "an", "the", "and", "or", "of", "to", "in", "on", "for", "with", "from",
  "at", "by", "is", "are", "video", "stock", "footage", "clip", "free", "hd",
]);

/** Query topic → tags that mean the clip is the wrong world. */
const MISMATCH_RULES: { whenQuery: RegExp; badClip: RegExp }[] = [
  {
    whenQuery: /\b(wall street|nyse|nasdaq|trading floor|stock exchange|bank|finance|market)\b/i,
    badClip: /\b(wind|turbine|solar|renewable|forest|jungle|ocean wave|waterfall|farm field|agriculture|beach|mountain hiking)\b/i,
  },
  {
    whenQuery: /\b(robot|humanoid|android|automation|ai robot)\b/i,
    badClip: /\b(wind|turbine|solar|beach|forest|cooking|food|yoga|wedding)\b/i,
  },
  {
    whenQuery: /\b(crypto|bitcoin|ethereum|blockchain)\b/i,
    badClip: /\b(wind|turbine|farm|agriculture|soccer|football stadium)\b/i,
  },
  {
    whenQuery: /\b(oil|refinery|petroleum|gas|energy crude)\b/i,
    badClip: /\b(yoga|wedding|fashion runway|cooking|beach vacation)\b/i,
  },
  {
    whenQuery: /\b(semiconductor|chip|gpu|wafer|nvidia|processor)\b/i,
    badClip: /\b(wind|turbine|forest|beach|farm|restaurant)\b/i,
  },
  {
    whenQuery: /\b(tesla|ev|electric car|charging)\b/i,
    badClip: /\b(wind farm only|sailing|yacht|horse|farm animal)\b/i,
  },
];

export function tokenizeRelevance(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 3 && !STOP.has(t));
}

export function allowPeopleForQuery(query: string): boolean {
  return /\b(wall street|trading floor|traders?|commuters?|crowd|protesters?|humanoid|robot|android|ceo|speaker|interview)\b/i.test(
    query
  );
}

export function scoreClipRelevance(
  query: string,
  meta: { title?: string; tags?: string | string[]; url?: string; description?: string },
  extraHints: string[] = []
): number {
  const blob = [
    meta.title || "",
    meta.description || "",
    meta.url || "",
    Array.isArray(meta.tags) ? meta.tags.join(" ") : meta.tags || "",
  ]
    .join(" ")
    .toLowerCase();

  if (!blob.trim()) return 0;

  for (const rule of MISMATCH_RULES) {
    if (rule.whenQuery.test(query) && rule.badClip.test(blob)) {
      return -100;
    }
  }

  const want = new Set([
    ...tokenizeRelevance(query),
    ...extraHints.flatMap((h) => tokenizeRelevance(h)),
  ]);
  if (!want.size) return 0;

  let hits = 0;
  for (const t of want) {
    if (blob.includes(t)) hits += 1;
  }

  // Strong tokens (longer / rarer) count more when present
  let bonus = 0;
  for (const t of want) {
    if (t.length >= 6 && blob.includes(t)) bonus += 1.5;
  }

  return hits + bonus;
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

  // Soft fallback: drop only hard mismatches (score -100), keep rest unordered-ish
  const soft = items
    .map((item) => ({ item, score: scoreClipRelevance(query, getMeta(item), extraHints) }))
    .filter((r) => r.score > -50)
    .sort((a, b) => b.score - a.score);
  return soft.map((r) => r.item);
}
