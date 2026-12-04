import axios from "axios";
import fs, { createWriteStream } from "fs";
import path from "path";
import https from "https";
import { pipeline } from "stream/promises";
import dotenv from "dotenv";
import {
  allowPeopleForQuery,
  rankByRelevance,
  scoreClipRelevance,
} from "../lib/stockClipRelevance";
dotenv.config();

const PEXELS_API_KEY = process.env.PEXELS_API_KEY;
const PIXABAY_API_KEY = process.env.PIXABAY_API_KEY;
const COVERR_API_KEY = process.env.COVERR_API_KEY;
const MIN_RELEVANCE_TO_USE = Number(process.env.STOCK_MIN_RELEVANCE || "1");

interface VideoFile {
  id?: number;
  link: string;
  width: number;
  height: number;
  file_type?: string;
  quality?: string;
}

interface PexelsVideo {
  id: number;
  url: string;
  image: string;
  video_files: VideoFile[];
}

export type StockClipSource = "pexels" | "pixabay" | "coverr";

export type FetchStockVideoOptions = {
  /** Clip ids already used this reel — format `pexels:123` / `pixabay:456` / `coverr:abc` */
  excludeIds?: Set<string>;
  /** Scene keywords / nouns — used to rank title/tag matches before download. */
  relevanceHints?: string[];
};

const httpsAgent = new https.Agent({
  rejectUnauthorized: false,
});

function clipKey(source: StockClipSource, id: string | number): string {
  return `${source}:${id}`;
}

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Staged “business people” stock is what we want to avoid. */
const PEOPLE_HINT =
  /\b(person|people|human|man|men|woman|women|girl|boy|face|portrait|crowd|worker|workers|businessman|businesswoman|handshake|team meeting|office worker|smiling|model|hands?|walking people|journalist|reporter|anchor)\b/i;

const NO_PEOPLE_FINANCE_QUERIES = [
  "stock market chart",
  "candlestick chart",
  "financial graph animation",
  "trading screen data",
  "wall street bull statue",
  "new york stock exchange building",
  "bitcoin chart",
  "nasdaq numbers display",
];

/**
 * Strip people words unless the scene explicitly wants people/robots/trading floor.
 * Only fall back to a generic finance query if nothing usable remains.
 */
function preferNoPeopleQuery(query: string): string {
  if (allowPeopleForQuery(query)) return query;
  if (!PEOPLE_HINT.test(query)) return query;
  const cleaned = query
    .replace(PEOPLE_HINT, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (cleaned.length >= 4) {
    console.log(`🧹 Stripped people terms: "${query}" → "${cleaned}"`);
    return cleaned;
  }
  const fallback =
    NO_PEOPLE_FINANCE_QUERIES[Math.floor(Math.random() * NO_PEOPLE_FINANCE_QUERIES.length)];
  console.log(`🧹 Query was people-only; using fallback: "${fallback}"`);
  return fallback;
}

function pixabayTagsSuggestPeople(tags: string | undefined): boolean {
  if (!tags) return false;
  return PEOPLE_HINT.test(tags.replace(/,/g, " "));
}

function coverrTagsSuggestPeople(
  tags: string[] | undefined,
  title?: string,
  description?: string
): boolean {
  const blob = [...(tags || []), title || "", description || ""].join(" ");
  return PEOPLE_HINT.test(blob);
}

/** Prefer smallest portrait file so ffmpeg decodes less (RAM on 512MB hosts). */
function pickSmallestPortraitFile(files: VideoFile[]): VideoFile | null {
  if (!files.length) return null;
  const portrait = files.filter((f) => f.width > 0 && f.height > 0 && f.width < f.height);
  const pool = portrait.length ? portrait : files;
  return [...pool].sort((a, b) => a.width * a.height - b.width * b.height)[0] ?? null;
}

async function downloadToFile(videoUrl: string, filename: string): Promise<string> {
  const outputPath = path.resolve(filename);
  const partPath = `${outputPath}.part`;

  const response = await axios.get(videoUrl, {
    responseType: "stream",
    httpsAgent,
    timeout: 120_000,
    maxContentLength: 45 * 1024 * 1024,
    maxBodyLength: 45 * 1024 * 1024,
  });

  try {
    await pipeline(response.data, createWriteStream(partPath));
    fs.renameSync(partPath, outputPath);
  } catch (e) {
    try {
      if (fs.existsSync(partPath)) fs.unlinkSync(partPath);
    } catch {
      /* ignore */
    }
    throw e;
  }

  return outputPath;
}

async function fetchFromPexels(
  query: string,
  filename: string,
  excludeIds?: Set<string>,
  relevanceHints: string[] = []
): Promise<string | null> {
  if (!PEXELS_API_KEY) return null;

  const allowPeople = allowPeopleForQuery(query);
  const q = preferNoPeopleQuery(query);
  console.log(`🎥 Searching Pexels for: "${q}"...`);

  const res = await axios.get("https://api.pexels.com/videos/search", {
    headers: { Authorization: PEXELS_API_KEY },
    params: {
      query: q,
      orientation: "portrait",
      size: "medium",
      per_page: 15,
      page: 1,
    },
    httpsAgent,
  });

  const raw: PexelsVideo[] = res.data.videos || [];
  const filtered = raw.filter((v) => {
    if (!allowPeople && PEOPLE_HINT.test(v.url || "")) return false;
    return true;
  });
  const videos = rankByRelevance(
    filtered,
    q,
    (v) => ({ url: v.url, title: v.url }),
    relevanceHints,
    0.5
  );

  for (const selected of videos) {
    const key = clipKey("pexels", selected.id);
    if (excludeIds?.has(key)) continue;

    const file = pickSmallestPortraitFile(selected.video_files || []);
    if (!file?.link) continue;

    const rel = scoreClipRelevance(q, { url: selected.url }, relevanceHints);
    if (rel < MIN_RELEVANCE_TO_USE) continue;
    console.log(
      `📦 Pexels #${selected.id} (rel ${rel.toFixed(1)}, ${file.width}×${file.height}) → ${filename}`
    );
    const outputPath = await downloadToFile(file.link, filename);
    excludeIds?.add(key);
    console.log(`✅ Saved background video: ${outputPath}`);
    return outputPath;
  }

  console.log("⚠️  No unused Pexels matches.");
  return null;
}

/**
 * Pixabay Videos API — free key from https://pixabay.com/api/docs/
 * No orientation filter; we prefer portrait when available.
 */
async function fetchFromPixabay(
  query: string,
  filename: string,
  excludeIds?: Set<string>,
  relevanceHints: string[] = []
): Promise<string | null> {
  if (!PIXABAY_API_KEY) return null;

  const allowPeople = allowPeopleForQuery(query);
  const q = preferNoPeopleQuery(query);
  console.log(`🎥 Searching Pixabay for: "${q}"...`);

  const res = await axios.get("https://pixabay.com/api/videos/", {
    params: {
      key: PIXABAY_API_KEY,
      q,
      video_type: "film",
      safesearch: "true",
      per_page: 20,
      page: 1,
    },
    httpsAgent,
    timeout: 30_000,
  });

  type PixabayHit = {
    id: number;
    tags?: string;
    videos?: Record<string, { url?: string; width?: number; height?: number }>;
  };

  const hits: PixabayHit[] = res.data.hits || [];
  const poolHits = allowPeople
    ? hits
    : hits.filter((h) => !pixabayTagsSuggestPeople(h.tags));
  if (!poolHits.length) {
    console.log("⚠️  Pixabay results were people-tagged; skipping.");
    return null;
  }

  const byRelevance = rankByRelevance(
    poolHits,
    q,
    (h) => ({ tags: h.tags }),
    relevanceHints,
    0.5
  );
  // Prefer portrait among equally relevant
  const ranked = [
    ...byRelevance.filter((h) => {
      const med = h.videos?.medium || h.videos?.small || h.videos?.tiny;
      return med && (med.height || 0) > (med.width || 0);
    }),
    ...byRelevance,
  ];

  const seen = new Set<number>();
  for (const hit of ranked) {
    if (seen.has(hit.id)) continue;
    seen.add(hit.id);
    const key = clipKey("pixabay", hit.id);
    if (excludeIds?.has(key)) continue;

    const variants = ["tiny", "small", "medium", "large"]
      .map((k) => hit.videos?.[k])
      .filter(Boolean) as { url?: string; width?: number; height?: number }[];

    const portrait = variants.filter((v) => (v.width || 0) > 0 && (v.height || 0) > (v.width || 0));
    const pool = portrait.length ? portrait : variants;
    const file = [...pool].sort(
      (a, b) => (a.width || 0) * (a.height || 0) - (b.width || 0) * (b.height || 0)
    )[0];
    if (!file?.url) continue;

    const rel = scoreClipRelevance(q, { tags: hit.tags }, relevanceHints);
    if (rel < MIN_RELEVANCE_TO_USE) continue;
    console.log(
      `📦 Pixabay #${hit.id} (rel ${rel.toFixed(1)}, ${file.width}×${file.height}) → ${filename}`
    );
    const outputPath = await downloadToFile(file.url, filename);
    excludeIds?.add(key);
    console.log(`✅ Saved background video: ${outputPath}`);
    return outputPath;
  }

  console.log("⚠️  No unused Pixabay matches.");
  return null;
}

/**
 * Coverr Free Videos API — https://api.coverr.co/docs/
 * Key: Profile → API on coverr.co (COVERR_API_KEY).
 */
async function fetchFromCoverr(
  query: string,
  filename: string,
  excludeIds?: Set<string>,
  relevanceHints: string[] = []
): Promise<string | null> {
  if (!COVERR_API_KEY) return null;

  const allowPeople = allowPeopleForQuery(query);
  const q = preferNoPeopleQuery(query);
  console.log(`🎥 Searching Coverr for: "${q}"...`);

  const res = await axios.get("https://api.coverr.co/videos", {
    headers: { "x-api-key": COVERR_API_KEY },
    params: {
      query: q,
      page: 0,
      page_size: 20,
      urls: true,
      // Prefer vertical; fall back below if empty
      filter: "is_vertical:true,is_premium:false",
      sort: "popular",
    },
    httpsAgent,
    timeout: 30_000,
  });

  type CoverrHit = {
    id: string;
    title?: string;
    description?: string;
    tags?: string[];
    is_vertical?: boolean;
    urls?: { mp4?: string; mp4_download?: string; mp4_preview?: string };
  };

  let hits: CoverrHit[] = res.data.hits || [];
  if (!hits.length) {
    // Retry without vertical filter — Coverr library is mostly landscape
    const res2 = await axios.get("https://api.coverr.co/videos", {
      headers: { "x-api-key": COVERR_API_KEY },
      params: {
        query: q,
        page: 0,
        page_size: 20,
        urls: true,
        filter: "is_premium:false",
        sort: "popular",
      },
      httpsAgent,
      timeout: 30_000,
    });
    hits = res2.data.hits || [];
  }

  const usable = allowPeople
    ? hits
    : hits.filter((h) => !coverrTagsSuggestPeople(h.tags, h.title, h.description));

  const ranked = rankByRelevance(
    usable,
    q,
    (h) => ({ title: h.title, tags: h.tags, description: h.description }),
    relevanceHints,
    0.5
  );

  for (const hit of ranked) {
    const key = clipKey("coverr", hit.id);
    if (excludeIds?.has(key)) continue;
    const videoUrl = hit.urls?.mp4_download || hit.urls?.mp4 || hit.urls?.mp4_preview;
    if (!videoUrl) continue;

    const rel = scoreClipRelevance(
      q,
      { title: hit.title, tags: hit.tags, description: hit.description },
      relevanceHints
    );
    if (rel < MIN_RELEVANCE_TO_USE) continue;
    console.log(`📦 Coverr #${hit.id} (rel ${rel.toFixed(1)}) → ${filename}`);
    const outputPath = await downloadToFile(videoUrl, filename);
    excludeIds?.add(key);
    console.log(`✅ Saved background video: ${outputPath}`);
    return outputPath;
  }

  console.log("⚠️  No unused Coverr matches.");
  return null;
}

type ProviderFn = () => Promise<string | null>;

function resolveStockProviders(
  query: string,
  filename: string,
  excludeIds?: Set<string>,
  relevanceHints: string[] = []
): ProviderFn[] {
  const raw = (process.env.STOCK_VIDEO_SOURCE || "all").trim().toLowerCase();
  // "both" kept as alias for all free sources
  const token =
    raw === "both" || raw === "all" || raw === ""
      ? "pexels,pixabay,coverr"
      : raw;
  const wanted = new Set(
    token
      .split(/[,+\s]+/)
      .map((s) => s.trim())
      .filter(Boolean)
  );

  const available: { name: string; run: ProviderFn }[] = [];
  if (wanted.has("pexels") && PEXELS_API_KEY) {
    available.push({
      name: "pexels",
      run: () => fetchFromPexels(query, filename, excludeIds, relevanceHints),
    });
  }
  if (wanted.has("pixabay") && PIXABAY_API_KEY) {
    available.push({
      name: "pixabay",
      run: () => fetchFromPixabay(query, filename, excludeIds, relevanceHints),
    });
  }
  if (wanted.has("coverr") && COVERR_API_KEY) {
    available.push({
      name: "coverr",
      run: () => fetchFromCoverr(query, filename, excludeIds, relevanceHints),
    });
  }

  if (!available.length) {
    console.warn(
      "⚠️  No stock video providers ready. Set PEXELS_API_KEY / PIXABAY_API_KEY / COVERR_API_KEY and STOCK_VIDEO_SOURCE."
    );
    return [];
  }

  return shuffle(available).map((p) => p.run);
}

/**
 * Fetch a short stock video matching a query.
 * STOCK_VIDEO_SOURCE: `all` | `coverr` | `pexels` | `pixabay` | `coverr,pixabay` …
 */
export async function fetchBackgroundVideo(
  query: string,
  filename = "background.mp4",
  options?: FetchStockVideoOptions
): Promise<string | null> {
  const hints = options?.relevanceHints || [];
  const providers = resolveStockProviders(query, filename, options?.excludeIds, hints);
  if (!providers.length) return null;

  try {
    for (const run of providers) {
      const saved = await run();
      if (saved) return saved;
    }
    return null;
  } catch (err) {
    console.error("❌ Failed to fetch video:", err);
    return null;
  }
}
