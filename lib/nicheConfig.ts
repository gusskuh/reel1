/**
 * Reel niches: Stocks News uses FMP; all others map to GNews top-headlines categories.
 * @see https://docs.gnews.io/
 */
export const GNEWS_CATEGORY_ORDER = [
  "general",
  "world",
  "nation",
  "business",
  "technology",
  "entertainment",
  "sports",
  "science",
  "health",
] as const;

export type GNewsCategory = (typeof GNEWS_CATEGORY_ORDER)[number];

export const ALL_NICHES = ["financial", ...GNEWS_CATEGORY_ORDER] as const;
export type Niche = (typeof ALL_NICHES)[number];

export function isValidNiche(value: string): value is Niche {
  return (ALL_NICHES as readonly string[]).includes(value);
}

export function isGNewsCategory(niche: Niche): niche is GNewsCategory {
  return niche !== "financial";
}

export const NICHE_OPTIONS: { value: Niche; label: string }[] = [
  { value: "financial", label: "Stocks News" },
  ...GNEWS_CATEGORY_ORDER.map((c) => ({
    value: c,
    label: c.charAt(0).toUpperCase() + c.slice(1),
  })),
];

export function nicheDisplayLabel(niche: Niche): string {
  const hit = NICHE_OPTIONS.find((o) => o.value === niche);
  return hit?.label ?? niche;
}

/** Default stock-search hint per niche (topic-shaped; used after story-specific queries). */
export const SCENE_KEYWORDS: Record<Niche, string> = {
  financial: "financial district skyline",
  general: "city skyline building exterior",
  world: "international city skyline",
  nation: "us capitol building exterior",
  business: "corporate skyscraper exterior",
  technology: "data center server room",
  entertainment: "concert stage lights empty",
  sports: "empty stadium lights arena",
  science: "laboratory science equipment",
  health: "hospital building exterior",
};
