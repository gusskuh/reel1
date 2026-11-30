/**
 * Score headlines for short-form “viral finance” potential.
 * Higher = mega-cap / IPO / AI / Fed / dramatic market move — not mid-cap PT changes.
 */

const MEGA_OR_HOT = [
  "nvidia",
  "nvda",
  "apple",
  "aapl",
  "tesla",
  "tsla",
  "microsoft",
  "msft",
  "amazon",
  "amzn",
  "google",
  "alphabet",
  "googl",
  "meta",
  "facebook",
  "amd",
  "intel",
  "intc",
  "broadcom",
  "avgo",
  "palantir",
  "pltr",
  "robinhood",
  "hood",
  "coinbase",
  "coin",
  "bitcoin",
  "crypto",
  "openai",
  "anthropic",
  "softbank",
  "berkshire",
  "jpmorgan",
  "goldman",
  "federal reserve",
  "powell",
  "nasdaq",
  "s&p",
  "dow jones",
  "wall street",
];

const EVENT_BOOST =
  /\b(ipo|spac|acquisition|acquires|merger|takeover|buyout|layoff|layoffs|ban|lawsuit|settlement|record high|all[- ]time high|soars?|surges?|plunges?|crashes?|tumbles?|beats? estimates|misses estimates|guidance|rate cut|rate hike|tariff|sanctions?|breakthrough|chip|ai\b)\b/i;

const BORING_PENALTY =
  /\b(price target|raises? target|lowers? target|maintains? (a )?(buy|hold|sell)|initiates coverage|reiterates|overweight|underweight|neutral rating|ceo buys shares|dividend hike)\b/i;

export function scoreViralFinanceHeadline(
  title: string,
  opts?: { symbol?: string; publisher?: string }
): number {
  const t = `${title} ${opts?.symbol || ""}`.toLowerCase();
  let score = 0;

  for (const term of MEGA_OR_HOT) {
    if (t.includes(term)) score += 8;
  }

  if (EVENT_BOOST.test(title)) score += 12;
  if (BORING_PENALTY.test(title)) score -= 18;

  // Prefer recognizable wire / major outlets when present
  const pub = (opts?.publisher || "").toLowerCase();
  if (
    /reuters|bloomberg|cnbc|wsj|wall street journal|financial times|yahoo finance|marketwatch|techcrunch/.test(
      pub
    )
  ) {
    score += 4;
  }

  // Tiny tickers / obscure names rarely go viral on TikTok
  const sym = (opts?.symbol || "").toUpperCase();
  if (sym && !["NVDA", "AAPL", "TSLA", "MSFT", "AMZN", "GOOGL", "GOOG", "META", "AMD", "PLTR", "HOOD", "COIN", "NFLX", "AVGO"].includes(sym)) {
    score -= 3;
  }

  return score;
}

/** Weighted pick among top-scoring items (still some variety). */
export function pickWeightedTop<T>(
  items: T[],
  scoreFn: (item: T) => number,
  topN = 6
): T | null {
  if (!items.length) return null;
  const ranked = [...items]
    .map((item) => ({ item, score: scoreFn(item) }))
    .sort((a, b) => b.score - a.score);

  const floor = ranked[0]?.score ?? 0;
  // Prefer clearly better stories; if everything is dull, still pick from best available
  const pool = ranked
    .filter((r) => r.score >= floor - 8)
    .slice(0, topN);

  const weights = pool.map((r) => Math.max(1, r.score + 20));
  const total = weights.reduce((a, b) => a + b, 0);
  let roll = Math.random() * total;
  for (let i = 0; i < pool.length; i++) {
    roll -= weights[i];
    if (roll <= 0) return pool[i].item;
  }
  return pool[0]?.item ?? null;
}
