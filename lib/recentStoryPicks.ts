/**
 * Remember recent headline picks so regenerating rotates instead of looping one winner.
 * Persistence:
 *  1) Upstash Redis when configured (shared across CI / Render / local)
 *  2) else data/recent-story-picks.json on disk
 * Must NOT use process.cwd() during pipeline — runReelPipeline chdirs into tmp/<uuid>.
 */
import fs from "fs";
import path from "path";
import { Redis } from "@upstash/redis";

const MAX_RECENT = 30;
/** Long enough that daily CI doesn't re-pick the same mega-name every other day. */
const TTL_MS = 7 * 24 * 60 * 60 * 1000;
const REDIS_KEY = "reelgen:recent_story_picks";

type Entry = { key: string; at: number; company?: string };

/** Mega names — skip another story about the same company while TTL is hot. */
const COMPANY_MARKERS = [
  "tesla",
  "nvidia",
  "apple",
  "microsoft",
  "amazon",
  "google",
  "alphabet",
  "meta",
  "facebook",
  "amd",
  "intel",
  "broadcom",
  "palantir",
  "bitcoin",
  "openai",
  "anthropic",
  "coinbase",
  "robinhood",
];

function useRedis(): boolean {
  return !!(
    process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN
  );
}

const globalRedis = globalThis as unknown as { __reelgenStoryRedis?: Redis };
function getRedis(): Redis | null {
  if (!useRedis()) return null;
  if (!globalRedis.__reelgenStoryRedis) {
    globalRedis.__reelgenStoryRedis = Redis.fromEnv();
  }
  return globalRedis.__reelgenStoryRedis;
}

function resolveStableDataRoot(): string {
  if (process.env.REELGEN_DATA_DIR) return process.env.REELGEN_DATA_DIR;
  if (process.env.VERCEL) return path.join("/tmp", "reelgen");

  const cwd = process.cwd();
  // Pipeline workDir = <dataRoot>/tmp/<uuid>
  const m = cwd.match(/^(.*)[/\\]tmp[/\\][0-9a-fA-F-]{8,}[/\\]?$/);
  if (m?.[1]) return m[1];

  return cwd;
}

function storePath(): string {
  return path.join(resolveStableDataRoot(), "data", "recent-story-picks.json");
}

function normalizeKey(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function companyFromTitle(title: string): string | undefined {
  const t = normalizeKey(title);
  return COMPANY_MARKERS.find((c) => t.includes(c));
}

function prune(entries: Entry[]): Entry[] {
  const now = Date.now();
  return entries
    .filter((e) => e && typeof e.key === "string" && typeof e.at === "number")
    .filter((e) => now - e.at < TTL_MS)
    .slice(-MAX_RECENT);
}

function readEntriesFromFile(): Entry[] {
  try {
    const p = storePath();
    if (!fs.existsSync(p)) return [];
    const text = fs.readFileSync(p, "utf8").replace(/^\uFEFF/, "");
    const raw = JSON.parse(text);
    if (!Array.isArray(raw)) return [];
    return prune(raw as Entry[]);
  } catch (err) {
    console.warn("⚠️  Could not read recent story picks file:", err);
    return [];
  }
}

function writeEntriesToFile(entries: Entry[]): void {
  try {
    const p = storePath();
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, JSON.stringify(prune(entries), null, 0), "utf8");
    console.log(`💾 Recent story picks → ${p} (${entries.length})`);
  } catch (err) {
    console.warn("⚠️  Could not persist recent story picks file:", err);
  }
}

async function readEntries(): Promise<Entry[]> {
  const r = getRedis();
  if (r) {
    try {
      const raw = await r.get<Entry[]>(REDIS_KEY);
      if (Array.isArray(raw)) {
        const pruned = prune(raw);
        console.log(`💾 Recent story picks ← Redis (${pruned.length})`);
        return pruned;
      }
    } catch (err) {
      console.warn("⚠️  Redis recent story picks read failed, using file:", err);
    }
  }
  return readEntriesFromFile();
}

async function writeEntries(entries: Entry[]): Promise<void> {
  const pruned = prune(entries);
  const r = getRedis();
  if (r) {
    try {
      // Keep a bit past TTL so prune still works on read
      await r.set(REDIS_KEY, pruned, { ex: Math.ceil((TTL_MS * 1.2) / 1000) });
      console.log(`💾 Recent story picks → Redis (${pruned.length})`);
    } catch (err) {
      console.warn("⚠️  Redis recent story picks write failed:", err);
    }
  }
  // Always mirror to disk (local + GHA cache restore/save)
  writeEntriesToFile(pruned);
}

export async function rememberStoryPick(title: string): Promise<void> {
  const key = normalizeKey(title);
  if (!key) return;
  const company = companyFromTitle(title);
  const next = (await readEntries()).filter((e) => e.key !== key);
  next.push({ key, at: Date.now(), ...(company ? { company } : {}) });
  await writeEntries(next);
}

/** Drop recently used titles / same mega-company; if empty, fall back to full list. */
export async function preferUnseenStories<T extends { title: string }>(
  pool: T[]
): Promise<T[]> {
  const used = await readEntries();
  if (!used.length) {
    console.log("🔁 No recent story picks in store — full candidate pool");
    return pool;
  }

  const usedKeys = new Set(used.map((e) => e.key));
  const usedCompanies = new Set(
    used.map((e) => e.company).filter((c): c is string => Boolean(c))
  );

  const fresh = pool.filter((item) => {
    const key = normalizeKey(item.title);
    if (usedKeys.has(key)) return false;
    const co = companyFromTitle(item.title);
    if (co && usedCompanies.has(co)) return false;
    return true;
  });

  if (fresh.length) {
    console.log(
      `🔁 Skipping ${pool.length - fresh.length} recent title/company match(es); ${fresh.length} left`
    );
    return fresh;
  }

  console.log("🔁 All candidates were recent — resetting rotation");
  await writeEntries([]);
  return pool;
}
