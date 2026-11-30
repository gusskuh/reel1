/**
 * Topic-locked stock-footage queries so B-roll matches the story
 * (company / sector / place) instead of random candlestick filler.
 */
import type { Niche } from "./nicheConfig";
import { SCENE_KEYWORDS } from "./nicheConfig";

/** Known tickers → concrete no-people B-roll searches (best first). */
const TICKER_VISUALS: Record<string, string[]> = {
  AAPL: ["apple park campus exterior", "iphone product closeup", "apple store glass facade"],
  MSFT: ["microsoft campus exterior", "windows laptop screen", "cloud data center servers"],
  GOOG: ["googleplex campus exterior", "android phone screen", "search engine computer screen"],
  GOOGL: ["googleplex campus exterior", "android phone screen", "search engine computer screen"],
  AMZN: ["amazon warehouse logistics", "amazon delivery truck", "e-commerce shipping boxes"],
  META: ["meta headquarters exterior", "virtual reality headset", "social media phone screen"],
  NVDA: ["nvidia graphics card closeup", "gpu circuit board", "ai data center servers"],
  TSLA: ["tesla factory exterior", "electric car charging", "tesla vehicle exterior"],
  AMD: ["computer processor chip", "semiconductor wafer factory", "circuit board closeup"],
  INTC: ["intel chip processor", "semiconductor factory", "circuit board manufacturing"],
  NFLX: ["streaming tv screen", "movie theater exterior", "television living room"],
  DIS: ["disney castle exterior", "theme park roller coaster", "movie studio lot"],
  BA: ["boeing airplane factory", "commercial jet takeoff", "aircraft assembly hangar"],
  JPM: ["wall street bank building", "new york stock exchange", "manhattan financial district"],
  BAC: ["bank building exterior", "atm machine closeup", "wall street skyline"],
  GS: ["goldman sachs building", "wall street bull", "manhattan financial district"],
  XOM: ["oil refinery exterior", "oil pump jack field", "petroleum storage tanks"],
  CVX: ["oil refinery sunset", "offshore oil platform", "gas station pumps"],
  COP: ["oil drilling rig", "energy refinery exterior", "pipeline industrial"],
  BTC: ["bitcoin cryptocurrency coins", "bitcoin chart screen", "crypto trading screen"],
  ETH: ["ethereum cryptocurrency", "blockchain network animation", "crypto trading screen"],
  COIN: ["cryptocurrency trading screen", "bitcoin coins closeup", "crypto exchange app"],
  PYPL: ["mobile payment phone", "digital wallet app", "credit card tap payment"],
  V: ["credit card swipe", "payment terminal closeup", "visa card closeup"],
  MA: ["credit card payment", "pos terminal store", "mastercard closeup"],
  UBER: ["uber car city street", "rideshare app phone", "city traffic night"],
  ABNB: ["vacation rental interior", "travel suitcase airport", "city apartment balcony"],
  NKE: ["nike sneakers closeup", "athletic shoes store", "running shoes product"],
  SBUX: ["starbucks coffee shop", "coffee cup closeup", "cafe exterior storefront"],
  WMT: ["walmart store exterior", "supermarket aisle shelves", "retail warehouse shelves"],
  COST: ["warehouse club store", "bulk shopping carts", "retail warehouse aisle"],
  TSM: ["semiconductor wafer", "chip manufacturing factory", "silicon wafer closeup"],
  AVGO: ["semiconductor chip", "circuit board closeup", "electronics factory"],
  ORCL: ["oracle campus building", "enterprise data center", "database server racks"],
  CRM: ["salesforce tower exterior", "cloud software office", "saas laptop screen"],
  SHOP: ["online shopping cart", "ecommerce website laptop", "shipping package delivery"],
  SQ: ["mobile payment terminal", "square card reader", "pos payment phone"],
  PLTR: ["data analytics dashboard", "military technology screen", "big data visualization"],
  SMCI: ["server rack data center", "ai computing cluster", "gpu server room"],
  ARM: ["arm processor chip", "mobile chip circuit", "semiconductor design"],
  QCOM: ["qualcomm chipset", "smartphone internals", "5g antenna tower"],
  MU: ["memory chip closeup", "dram semiconductor", "electronics manufacturing"],
  IBM: ["ibm headquarters building", "mainframe data center", "enterprise server room"],
  SPY: ["new york stock exchange", "s&p 500 chart screen", "wall street trading floor empty"],
  QQQ: ["nasdaq market tower", "tech stock chart", "silicon valley skyline"],
  IWM: ["small business storefront", "american main street", "stock market chart"],
  DIA: ["dow jones chart screen", "wall street bull statue", "nyse building exterior"],
};

/** Title/content phrase → visual searches when ticker map misses. */
const TOPIC_VISUALS: { match: RegExp; queries: string[] }[] = [
  { match: /\b(bitcoin|btc|crypto|ethereum|eth|solana|blockchain)\b/i, queries: ["bitcoin cryptocurrency coins", "crypto trading chart", "blockchain digital network"] },
  { match: /\b(ai|artificial intelligence|chatgpt|openai|llm|gpu)\b/i, queries: ["ai data center servers", "neural network visualization", "gpu circuit board"] },
  { match: /\b(fed|federal reserve|interest rate|powell|fomc)\b/i, queries: ["federal reserve building", "washington dc capitol", "interest rate chart"] },
  { match: /\b(oil|crude|petroleum|opec|gasoline|energy)\b/i, queries: ["oil refinery exterior", "oil pump jack", "offshore oil platform"] },
  { match: /\b(bank|banking|lender|mortgage|credit)\b/i, queries: ["bank building exterior", "wall street skyline", "atm machine closeup"] },
  { match: /\b(semiconductor|chip|chipmaker|wafer|foundry)\b/i, queries: ["semiconductor wafer factory", "computer chip closeup", "circuit board manufacturing"] },
  { match: /\b(ev|electric vehicle|battery|charging)\b/i, queries: ["electric car charging station", "ev battery pack", "electric vehicle exterior"] },
  { match: /\b(ipo|debut|goes public|public offering)\b/i, queries: ["new york stock exchange", "wall street bull", "trading floor empty"] },
  { match: /\b(earnings|revenue|profit|guidance)\b/i, queries: ["financial earnings chart", "quarterly report document", "stock price graph"] },
  { match: /\b(inflation|cpi|consumer price)\b/i, queries: ["grocery store prices", "shopping cart supermarket", "inflation chart graph"] },
  { match: /\b(housing|mortgage|real estate|home sales)\b/i, queries: ["suburban house exterior", "real estate for sale", "apartment building city"] },
  { match: /\b(airline|airport|boeing|airbus|flight)\b/i, queries: ["commercial jet takeoff", "airport runway plane", "aircraft cabin empty"] },
  { match: /\b(retail|store|shopping|consumer)\b/i, queries: ["shopping mall interior", "retail store shelves", "checkout counter empty"] },
  { match: /\b(pharma|drug|fda|biotech|vaccine)\b/i, queries: ["pharmaceutical laboratory", "medicine bottles closeup", "biotech lab equipment"] },
  { match: /\b(china|beijing|shanghai|chinese)\b/i, queries: ["shanghai skyline night", "beijing cityscape", "chinese stock exchange"] },
  { match: /\b(europe|eu|ecb|eurozone)\b/i, queries: ["european central bank", "frankfurt skyline", "euro currency closeup"] },
  { match: /\b(gold|silver|precious metal)\b/i, queries: ["gold bars closeup", "gold bullion stack", "precious metal trading"] },
  { match: /\b(war|military|defense|geopolit)\b/i, queries: ["military ship ocean", "fighter jet flyby", "defense satellite dish"] },
  { match: /\b(tariff|trade war|customs|import)\b/i, queries: ["cargo ship port containers", "shipping containers crane", "freight truck highway"] },
  { match: /\b(layoff|job cut|hiring|unemployment)\b/i, queries: ["empty office cubicles", "corporate building exterior", "job fair empty hall"] },
];

const NICHE_FALLBACKS: Record<Niche, string[]> = {
  financial: [
    "stock market chart screen",
    "wall street bull statue",
    "new york stock exchange building",
    "financial district skyline",
    "trading desk monitors empty",
  ],
  general: ["city skyline news", "modern building exterior", "urban street time lapse"],
  world: ["world map globe spin", "international city skyline", "united nations building"],
  nation: ["us capitol building", "washington dc monuments", "american flag building"],
  business: ["corporate skyscraper exterior", "modern office building", "business district skyline"],
  technology: ["data center servers", "circuit board closeup", "smartphone technology"],
  entertainment: ["concert stage lights empty", "cinema theater exterior", "neon city nightlife"],
  sports: ["empty stadium lights", "sports arena exterior", "olympic track empty"],
  science: ["laboratory equipment", "space telescope observatory", "microscope science"],
  health: ["hospital building exterior", "medical laboratory", "pharmacy shelves"],
};

function unique(queries: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const q of queries) {
    const t = q.trim().replace(/\s+/g, " ");
    if (!t) continue;
    const key = t.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(t);
  }
  return out;
}

/** Story-level visual queries from ticker + headline (before niche filler). */
export function topicVisualQueries(opts: {
  title?: string;
  content?: string;
  tickerSymbol?: string;
  niche?: Niche;
}): string[] {
  const { title = "", content = "", tickerSymbol, niche = "financial" } = opts;
  const blob = `${title} ${content}`;
  const out: string[] = [];

  const sym = tickerSymbol?.replace(/^\$/, "").trim().toUpperCase();
  if (sym && TICKER_VISUALS[sym]) {
    out.push(...TICKER_VISUALS[sym]);
  }

  for (const row of TOPIC_VISUALS) {
    if (row.match.test(blob)) out.push(...row.queries);
  }

  // Soft company-name pulls from title (2+ letter tokens, skip filler)
  const stop = new Set([
    "the", "a", "an", "and", "or", "to", "of", "in", "on", "for", "as", "at",
    "is", "are", "was", "after", "before", "with", "from", "says", "said",
    "stock", "stocks", "shares", "market", "markets", "news", "report",
    "reports", "up", "down", "rise", "rises", "fall", "falls", "hits",
  ]);
  const titleTokens = title
    .replace(/[^a-zA-Z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 3 && !stop.has(t.toLowerCase()));
  if (titleTokens[0]) {
    const name = titleTokens.slice(0, 2).join(" ");
    out.push(`${name} headquarters exterior`, `${name} product`, `${name} building`);
  }

  out.push(...(NICHE_FALLBACKS[niche] || NICHE_FALLBACKS.financial));
  out.push(SCENE_KEYWORDS[niche]);
  return unique(out);
}

/**
 * Per-scene search order: each keyword phrase as its own query → topic bank → niche defaults.
 * Do not mash multiple multi-word keywords into one search (APIs miss those).
 */
export function sceneSearchCandidates(
  sceneKeywords: string[],
  topicQueries: string[],
  defaultKeyword: string
): string[] {
  const cleaned = sceneKeywords
    .map((k) => k.trim().replace(/\s+/g, " "))
    .filter(Boolean)
    // Cap length — stock search hates essay queries
    .map((k) => (k.split(" ").length > 5 ? k.split(" ").slice(0, 4).join(" ") : k));

  return unique([...cleaned, ...topicQueries, defaultKeyword, ...NICHE_FALLBACKS.financial]);
}
