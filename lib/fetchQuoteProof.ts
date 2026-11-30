/**
 * Live quote + short sparkline for mid-reel proof overlay.
 * FMP first (mega-caps on free/cheap plans); Yahoo chart API fallback
 * when FMP returns 402 / empty for smaller tickers (e.g. FUFU).
 */
import axios from "axios";

export type QuoteProof = {
  symbol: string;
  name?: string;
  price: number;
  change: number;
  changePercent: number;
  /** Oldest → newest closes for sparkline (~30 sessions). */
  spark: number[];
  marketCap?: number;
  dayLow?: number;
  dayHigh?: number;
  yearLow?: number;
  yearHigh?: number;
  volume?: number;
};

function fmpKey(): string | undefined {
  const k = process.env.FMP_API_KEY?.trim();
  return k || undefined;
}

function num(v: unknown): number | undefined {
  return typeof v === "number" && Number.isFinite(v) ? v : undefined;
}

async function fetchQuoteFromFmp(sym: string, apiKey: string): Promise<QuoteProof | null> {
  const [quoteRes, histRes] = await Promise.all([
    axios.get("https://financialmodelingprep.com/stable/quote", {
      params: { symbol: sym, apikey: apiKey },
      timeout: 12_000,
      validateStatus: (s) => s < 500,
    }),
    axios.get("https://financialmodelingprep.com/stable/historical-price-eod/light", {
      params: { symbol: sym, apikey: apiKey },
      timeout: 12_000,
      validateStatus: (s) => s < 500,
    }),
  ]);

  if (quoteRes.status === 402 || histRes.status === 402) {
    console.warn(`⚠️  FMP plan blocks ${sym} (402) — trying Yahoo fallback`);
    return null;
  }
  if (quoteRes.status !== 200) {
    console.warn(`⚠️  FMP quote HTTP ${quoteRes.status} for ${sym}`);
    return null;
  }

  const quote = Array.isArray(quoteRes.data) ? quoteRes.data[0] : quoteRes.data;
  if (!quote || typeof quote.price !== "number") {
    console.warn(`⚠️  No FMP quote for ${sym}`);
    return null;
  }

  const hist: { price?: number }[] = Array.isArray(histRes.data) ? histRes.data : [];
  const spark = hist
    .slice(0, 30)
    .map((d) => d.price)
    .filter((p): p is number => typeof p === "number" && Number.isFinite(p))
    .reverse();

  const changePercent =
    typeof quote.changePercentage === "number"
      ? quote.changePercentage
      : typeof quote.changesPercentage === "number"
        ? quote.changesPercentage
        : 0;
  const change = typeof quote.change === "number" ? quote.change : 0;

  return {
    symbol: String(quote.symbol || sym).toUpperCase(),
    name: typeof quote.name === "string" ? quote.name : undefined,
    price: quote.price,
    change,
    changePercent,
    spark:
      spark.length >= 2
        ? spark
        : [quote.previousClose, quote.price].filter(
            (p): p is number => typeof p === "number" && Number.isFinite(p)
          ),
    marketCap: num(quote.marketCap),
    dayLow: num(quote.dayLow),
    dayHigh: num(quote.dayHigh),
    yearLow: num(quote.yearLow),
    yearHigh: num(quote.yearHigh),
    volume: num(quote.volume),
  };
}

/** Unofficial Yahoo chart endpoint — works for many symbols FMP free tier blocks. */
async function fetchQuoteFromYahoo(sym: string): Promise<QuoteProof | null> {
  try {
    const res = await axios.get(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}`, {
      params: { interval: "1d", range: "3mo" },
      headers: { "User-Agent": "Mozilla/5.0 ReelGen/1.0" },
      timeout: 12_000,
    });

    const result = res.data?.chart?.result?.[0];
    const meta = result?.meta;
    if (!meta || typeof meta.regularMarketPrice !== "number") {
      console.warn(`⚠️  No Yahoo quote for ${sym}`);
      return null;
    }

    const closes: number[] = (result?.indicators?.quote?.[0]?.close || []).filter(
      (p: unknown): p is number => typeof p === "number" && Number.isFinite(p)
    );
    const spark = closes.slice(-30);
    const price = meta.regularMarketPrice;
    const changePercent =
      typeof meta.regularMarketChangePercent === "number" ? meta.regularMarketChangePercent : 0;
    const prev =
      typeof meta.chartPreviousClose === "number"
        ? meta.chartPreviousClose
        : typeof meta.previousClose === "number"
          ? meta.previousClose
          : price;
    const change = price - prev;

    console.log(`📈 Yahoo fallback quote for ${sym}: $${price}`);
    return {
      symbol: String(meta.symbol || sym).toUpperCase(),
      name: typeof meta.longName === "string" ? meta.longName : meta.shortName,
      price,
      change,
      changePercent,
      spark: spark.length >= 2 ? spark : [prev, price],
      dayLow: num(meta.regularMarketDayLow),
      dayHigh: num(meta.regularMarketDayHigh),
      yearLow: num(meta.fiftyTwoWeekLow),
      yearHigh: num(meta.fiftyTwoWeekHigh),
      volume: num(meta.regularMarketVolume),
      // Yahoo chart meta often omits marketCap
    };
  } catch (err) {
    console.warn(
      `⚠️  Yahoo quote failed for ${sym}:`,
      err instanceof Error ? err.message : err
    );
    return null;
  }
}

export async function fetchQuoteProof(symbol: string): Promise<QuoteProof | null> {
  const sym = symbol.replace(/^\$/, "").trim().toUpperCase();
  if (!sym || !/^[A-Z.]{1,6}$/.test(sym)) return null;

  const apiKey = fmpKey();
  if (apiKey) {
    try {
      const fromFmp = await fetchQuoteFromFmp(sym, apiKey);
      if (fromFmp) return fromFmp;
    } catch (err) {
      console.warn(
        `⚠️  FMP quote error for ${sym}:`,
        err instanceof Error ? err.message : err
      );
    }
  }

  return fetchQuoteFromYahoo(sym);
}

export function formatProofPrice(price: number): string {
  if (!Number.isFinite(price)) return "—";
  if (price >= 1000) {
    return `$${price.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
  }
  if (price >= 1) {
    return `$${price.toFixed(2)}`;
  }
  return `$${price.toFixed(4)}`;
}

export function formatProofChange(changePercent: number): string {
  const sign = changePercent > 0 ? "+" : "";
  return `${sign}${changePercent.toFixed(2)}%`;
}

export function formatMarketCap(cap: number): string {
  if (!Number.isFinite(cap) || cap <= 0) return "—";
  if (cap >= 1e12) return `$${(cap / 1e12).toFixed(2)}T`;
  if (cap >= 1e9) return `$${(cap / 1e9).toFixed(1)}B`;
  if (cap >= 1e6) return `$${(cap / 1e6).toFixed(0)}M`;
  return `$${cap.toLocaleString("en-US")}`;
}

export function formatVolume(vol: number): string {
  if (!Number.isFinite(vol) || vol <= 0) return "—";
  if (vol >= 1e9) return `${(vol / 1e9).toFixed(2)}B`;
  if (vol >= 1e6) return `${(vol / 1e6).toFixed(1)}M`;
  if (vol >= 1e3) return `${(vol / 1e3).toFixed(0)}K`;
  return vol.toLocaleString("en-US");
}

export function formatRange(low?: number, high?: number): string {
  if (low == null || high == null) return "—";
  return `${formatProofPrice(low)} – ${formatProofPrice(high)}`;
}
