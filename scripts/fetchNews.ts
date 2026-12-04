import axios from "axios";
import dotenv from "dotenv";
import {
  pickWeightedTop,
  scoreViralFinanceHeadline,
} from "../lib/viralNewsScore";
import { preferUnseenStories, rememberStoryPick } from "../lib/recentStoryPicks";
dotenv.config();

export interface NewsItem {
  title: string;
  date: string;
  content: string;
  /** Raw symbol from the API when present (validated later — may still be a venue). */
  symbol?: string;
  publisher?: string;
}

interface ApiNewsItem {
  title: string;
  text?: string;
  content?: string;
  description?: string;
  publishedDate?: string;
  date?: string;
  site?: string;
  publisher?: string;
  symbol?: string;
  ticker?: string;
  stock?: string;
  stockSymbol?: string;
}

function normalizeItem(selectedItem: ApiNewsItem): NewsItem {
  const content =
    selectedItem.text ||
    selectedItem.content ||
    selectedItem.description ||
    (selectedItem as any).body ||
    (selectedItem as any).article ||
    "No content available";
  const rawSymbol =
    selectedItem.symbol ||
    selectedItem.ticker ||
    selectedItem.stock ||
    selectedItem.stockSymbol ||
    (typeof (selectedItem as any).tickers === "string"
      ? (selectedItem as any).tickers
      : undefined);

  return {
    title: selectedItem.title,
    date: selectedItem.publishedDate || selectedItem.date || "N/A",
    content,
    publisher: selectedItem.publisher || selectedItem.site,
    ...(rawSymbol ? { symbol: String(rawSymbol).trim() } : {}),
  };
}

async function fetchFmpArticles(): Promise<NewsItem[]> {
  const url = `https://financialmodelingprep.com/stable/fmp-articles?page=0&limit=50&apikey=${process.env.FMP_API_KEY}`;
  const res = await axios.get<ApiNewsItem[] | { "Error Message": string }>(url, {
    timeout: 20_000,
  });

  if (res.data && typeof res.data === "object" && "Error Message" in res.data) {
    return [];
  }

  const newsItems = res.data as ApiNewsItem[];
  if (!Array.isArray(newsItems)) return [];
  return newsItems.filter((n) => n.title).map(normalizeItem);
}

/**
 * Hotter market stories via GNews (business + targeted search).
 * FMP stock-latest is often paywalled; this fills the “NVIDIA / IPO” gap.
 */
async function fetchGNewsFinanceCandidates(): Promise<NewsItem[]> {
  const apiKey = process.env.G_NEWS_IO?.trim();
  if (!apiKey) return [];

  const out: NewsItem[] = [];

  try {
    const business = await axios.get("https://gnews.io/api/v4/top-headlines", {
      params: {
        category: "business",
        country: "us",
        lang: "en",
        max: 15,
        apikey: apiKey,
      },
      timeout: 20_000,
    });
    for (const a of business.data?.articles || []) {
      if (!a?.title) continue;
      out.push({
        title: a.title,
        date: a.publishedAt || "N/A",
        content: [a.description, a.content].filter(Boolean).join("\n\n") || a.title,
        publisher: a.source?.name,
      });
    }
  } catch (e) {
    console.warn("GNews business headlines failed:", e);
  }

  // One search for mega-story keywords (avoid a second call if rate-limited)
  try {
    await new Promise((r) => setTimeout(r, 1100));
    const search = await axios.get("https://gnews.io/api/v4/search", {
      params: {
        q: 'NVIDIA OR "OpenAI" OR Anthropic OR IPO OR Tesla OR "Federal Reserve" OR Apple OR earnings',
        lang: "en",
        country: "us",
        max: 12,
        sortby: "publishedAt",
        apikey: apiKey,
      },
      timeout: 20_000,
    });
    for (const a of search.data?.articles || []) {
      if (!a?.title) continue;
      out.push({
        title: a.title,
        date: a.publishedAt || "N/A",
        content: [a.description, a.content].filter(Boolean).join("\n\n") || a.title,
        publisher: a.source?.name,
      });
    }
  } catch (e) {
    console.warn("GNews finance search failed:", e);
  }

  return out;
}

function dedupeByTitle(items: NewsItem[]): NewsItem[] {
  const seen = new Set<string>();
  const out: NewsItem[] = [];
  for (const item of items) {
    const key = item.title.toLowerCase().replace(/\s+/g, " ").trim();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

/**
 * Pick one high-potential finance story (not random mid-cap PT notes).
 */
export async function fetchMarketNews(): Promise<NewsItem | null> {
  try {
    const [fmp, gnews] = await Promise.all([
      fetchFmpArticles().catch(() => [] as NewsItem[]),
      fetchGNewsFinanceCandidates().catch(() => [] as NewsItem[]),
    ]);

    const rawPool = dedupeByTitle([...gnews, ...fmp]);
    const pool = await preferUnseenStories(rawPool);
    if (!pool.length) return null;

    const picked = pickWeightedTop(pool, (item) =>
      scoreViralFinanceHeadline(item.title, {
        symbol: item.symbol,
        publisher: item.publisher,
      })
    );

    if (picked) {
      await rememberStoryPick(picked.title);
      console.log(
        `📰 Picked finance story (score ${scoreViralFinanceHeadline(picked.title, {
          symbol: picked.symbol,
          publisher: picked.publisher,
        })}): ${picked.title}${pool.length < rawPool.length ? " [rotated]" : ""}`
      );
    }

    return picked;
  } catch (error) {
    console.warn("fetchMarketNews failed:", error);
    return null;
  }
}
