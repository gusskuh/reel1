import { OpenAI } from "openai";
import { fetchBackgroundVideo } from "./fetchBackgroundVideo";
import { MAX_REEL_SCENES } from "../lib/reelLimits";
import type { Niche } from "../lib/nicheConfig";
import {
  buildStoryKeywordPool,
  safeBrollQueries,
  sceneSearchCandidates,
  topicVisualQueries,
} from "../lib/stockVisualQueries";
import dotenv from "dotenv";
dotenv.config();

const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
const SCENE_MODEL = process.env.OPENAI_SCENE_MODEL?.trim() || "gpt-6.2-sol";
/** Luna can burn hundreds of tokens on reasoning — keep headroom for JSON. */
const SCENE_MAX_TOKENS = Number(process.env.OPENAI_SCENE_MAX_TOKENS || "2048");

export type SceneVideoContext = {
  title?: string;
  content?: string;
  tickerSymbol?: string;
  niche?: Niche;
};

type SceneRow = { text: string; keywords: string[] };

function splitScriptIntoScenes(script: string, keywords: string[]): SceneRow[] {
  const parts = script
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const chunks =
    parts.length > 0
      ? parts.slice(0, MAX_REEL_SCENES)
      : [script.trim()].filter(Boolean);
  const kw =
    keywords.length > 0
      ? keywords
      : ["stock market chart", "wall street", "candlestick chart"];
  return chunks.map((text, i) => ({
    text,
    keywords: [kw[i % kw.length], kw[(i + 1) % kw.length]].filter(Boolean),
  }));
}

function normalizeScenes(parsed: any, script: string): SceneRow[] {
  const raw =
    parsed?.scenes ||
    parsed?.Scenes ||
    parsed?.scene ||
    parsed?.segments ||
    [];
  if (!Array.isArray(raw)) return [];
  return raw
    .map((s: any) => ({
      text: String(s?.text || s?.narration || s?.script || "").trim(),
      keywords: Array.isArray(s?.keywords)
        ? s.keywords.map(String)
        : s?.keyword
          ? [String(s.keyword)]
          : [],
    }))
    .filter((s: SceneRow) => s.text.length > 0)
    .slice(0, MAX_REEL_SCENES);
}

async function requestSceneJson(prompt: string, model: string) {
  const response = await client.chat.completions.create({
    model,
    response_format: { type: "json_object" },
    messages: [{ role: "user", content: prompt }],
    max_completion_tokens: SCENE_MAX_TOKENS,
  });
  const choice = response.choices[0];
  const content = choice?.message?.content || "";
  const usage = response.usage as any;
  console.log(
    `🧠 Scene model=${model} finish=${choice?.finish_reason} ` +
      `out=${usage?.completion_tokens ?? "?"} reason=${usage?.completion_tokens_details?.reasoning_tokens ?? 0} ` +
      `contentLen=${content.length}`
  );
  if (!content) {
    console.warn(
      "⚠️  Empty scene JSON from model",
      choice?.message?.refusal || choice?.finish_reason
    );
  }
  return content;
}

export async function generateSceneVideos(
  script: string,
  defaultKeyword = "stock market chart",
  context: SceneVideoContext = {}
) {
  const niche = context.niche ?? "financial";
  const tickerHint = context.tickerSymbol
    ? `Ticker/symbol for this story: ${context.tickerSymbol}.`
    : "";
  const titleHint = context.title ? `Headline: ${context.title}` : "";

  const poolSize = MAX_REEL_SCENES * 2;
  const prompt = `
You pick stock-footage search terms for a short news reel.

STEP 1 — "storyKeywords": read the WHOLE narration and headline, then list ${poolSize} short search terms
for what this story is ABOUT, most relevant first:
- The main companies / products / people's organizations / places (e.g. "tesla", "tesla car", "tesla factory").
- Their sector and related things (e.g. EV story: "electric car", "ev charging"; robot deal: "humanoid robot", "robot factory").
- The market action, if any (e.g. "stock chart going up", "stock exchange trading floor", "wall street").
- Concrete, filmable nouns only. NO emotions or moods (happy, excited), NO nature (plants, trees, wind turbines, sunset),
  NO lifestyle or staged office people (handshake, smiling team) unless the story is literally about that.
- No news-brand names (reuters, cnn, bbc). All lowercase, 1–4 words each, no hashtags.

STEP 2 — "scenes": split the narration into short visual scenes (max 5 seconds each), at most ${MAX_REEL_SCENES} scenes.
For each scene give "text" (the narration snippet) and "keywords": 2–3 terms copied EXACTLY from storyKeywords
that best fit that line. Never invent new terms here. Vary picks across scenes.

${titleHint}
${tickerHint}
Niche: ${niche}

Narration:
${script}

Return JSON: {"storyKeywords": ["..."], "scenes": [{"text": "...", "keywords": ["...", "..."]}]}
`;

  let parsed: any = {};
  let content = await requestSceneJson(prompt, SCENE_MODEL);
  // If Luna burns the budget on reasoning, retry once with a cheap non-reasoning model
  if (!content.trim()) {
    console.warn("⚠️  Retrying scene split with gpt-4o-mini");
    content = await requestSceneJson(prompt, "gpt-4o-mini");
  }

  try {
    parsed = JSON.parse(content || "{}");
  } catch (error) {
    console.error("❌ Failed to parse scenes JSON:", error, content.slice(0, 200));
    parsed = {};
  }

  let scenes = normalizeScenes(parsed, script);
  const storyKeywords = Array.isArray(parsed.storyKeywords)
    ? parsed.storyKeywords.map(String)
    : Array.isArray(parsed.story_keywords)
      ? parsed.story_keywords.map(String)
      : [];

  const topicQueries = topicVisualQueries({
    title: context.title,
    content: context.content,
    tickerSymbol: context.tickerSymbol,
    niche,
  });
  console.log(`🎯 Topic visual bank (${topicQueries.length}): ${topicQueries.slice(0, 6).join(" | ")}`);

  let pool = buildStoryKeywordPool(
    storyKeywords,
    `${context.title || ""} ${context.content || ""} ${script}`
  );

  if (scenes.length === 0) {
    console.warn("⚠️  Model returned no scenes — splitting script locally");
    if (!pool.length) pool = safeBrollQueries(niche, 0, 8);
    scenes = splitScriptIntoScenes(script, pool);
  }

  if (scenes.length === 0) {
    throw new Error("No scenes generated from script");
  }

  console.log(`🧩 Story keyword pool (${pool.length}): ${pool.join(" | ")}`);

  // Same reel: never reuse the same stock clip id across scenes
  const usedClipIds = new Set<string>();

  for (const [i, scene] of scenes.entries()) {
    const raw: string[] = Array.isArray(scene.keywords) ? scene.keywords.map(String) : [];
    // Primary (story/topic) then safe on-topic defaults — always ends finance-relevant
    const candidates = sceneSearchCandidates({
      scenePicks: raw,
      pool,
      sceneIndex: i,
      topicQueries,
      defaultKeyword,
      niche,
    }).slice(0, 12);
    let saved: string | null = null;
    for (const query of candidates) {
      console.log(`🎥 Scene ${i + 1} — trying stock: "${query}"`);
      try {
        saved = await fetchBackgroundVideo(query, `scene_${i + 1}.mp4`, {
          excludeIds: usedClipIds,
          // Score against the query only — pool/title hints used to inflate fries/beach to 2.5+
          relevanceHints: [query],
        });
        if (saved) break;
      } catch (error) {
        console.warn(`⚠️  Scene ${i + 1} query failed:`, query, error);
      }
    }
    // Last resort: rotate the predefined safe list until something downloads
    if (!saved) {
      const emergency = safeBrollQueries(niche, i + 3, 8);
      console.warn(
        `⚠️  Scene ${i + 1} low/no match — falling back to safe B-roll: ${emergency.slice(0, 3).join(" | ")}`
      );
      for (const query of emergency) {
        console.log(`🎥 Scene ${i + 1} — safe fallback: "${query}"`);
        try {
          saved = await fetchBackgroundVideo(query, `scene_${i + 1}.mp4`, {
            excludeIds: usedClipIds,
            relevanceHints: [query],
          });
          if (saved) break;
        } catch (error) {
          console.warn(`⚠️  Scene ${i + 1} safe fallback failed:`, query, error);
        }
      }
    }
    if (!saved) {
      console.warn(`⚠️  No stock clip for scene ${i + 1} after primary + safe fallbacks`);
    }
  }

  return scenes;
}
