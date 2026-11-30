/**
 * Remember recent headline picks so regenerating rotates instead of looping one winner.
 * Must NOT use process.cwd() during pipeline — runReelPipeline chdirs into tmp/<uuid>.
 */
import fs from "fs";
import path from "path";

const MAX_RECENT = 20;
const TTL_MS = 36 * 60 * 60 * 1000; // ~1.5 days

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

function readEntries(): Entry[] {
  try {
    const p = storePath();
    if (!fs.existsSync(p)) return [];
    // Strip BOM (PowerShell Set-Content -Encoding utf8 often adds one)
    const text = fs.readFileSync(p, "utf8").replace(/^\uFEFF/, "");
    const raw = JSON.parse(text);
    if (!Array.isArray(raw)) return [];
    const now = Date.now();
    return raw
      .filter((e): e is Entry => e && typeof e.key === "string" && typeof e.at === "number")
      .filter((e) => now - e.at < TTL_MS);
  } catch (err) {
    console.warn("⚠️  Could not read recent story picks:", err);
    return [];
  }
}

function writeEntries(entries: Entry[]): void {
  try {
    const p = storePath();
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, JSON.stringify(entries.slice(-MAX_RECENT), null, 0), "utf8");
    console.log(`💾 Recent story picks → ${p} (${entries.length})`);
  } catch (err) {
    console.warn("⚠️  Could not persist recent story picks:", err);
  }
}

export function rememberStoryPick(title: string): void {
  const key = normalizeKey(title);
  if (!key) return;
  const company = companyFromTitle(title);
  const next = readEntries().filter((e) => e.key !== key);
  next.push({ key, at: Date.now(), ...(company ? { company } : {}) });
  writeEntries(next);
}

/** Drop recently used titles / same mega-company; if empty, fall back to full list. */
export function preferUnseenStories<T extends { title: string }>(pool: T[]): T[] {
  const used = readEntries();
  if (!used.length) return pool;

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
  writeEntries([]);
  return pool;
}
