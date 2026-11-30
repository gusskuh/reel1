import { OpenAI } from "openai";
import { fetchBackgroundVideo } from "./fetchBackgroundVideo";
import { MAX_REEL_SCENES } from "../lib/reelLimits";
import type { Niche } from "../lib/nicheConfig";
import { sceneSearchCandidates, topicVisualQueries } from "../lib/stockVisualQueries";
import dotenv from "dotenv";
dotenv.config();

const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

export type SceneVideoContext = {
  title?: string;
  content?: string;
  tickerSymbol?: string;
  niche?: Niche;
};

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

  const prompt = `
Split this narration into short visual scenes (max 5 seconds each).
Use at most ${MAX_REEL_SCENES} scenes total (~30 seconds of video).
For each scene, return JSON with "text" (narration snippet) and "keywords" (3 to 5 short stock-footage search terms).

CRITICAL — B-roll must MATCH THE SPOKEN LINE (what pro finance TikToks do):
- Pull the concrete noun from THAT scene's narration first: if it says "humanoid robots", search "humanoid robot" / "robot walking" — NOT a generic factory.
- If it says Wall Street / traders / markets, prefer "wall street" / "trading floor" / "nyse" — NOT wind turbines, nature, or random energy B-roll.
- Good examples: "humanoid robot", "tesla robotoptimus", "nvidia gpu closeup", "wall street traders", "federal reserve building", "bitcoin coins".
- Company / product / place names ARE allowed as search terms.
- Prefer no staged lifestyle humans (handshake, smiling office). Exception: trading floors, robots/humanoids, crowds when the line is about that.
- Avoid news-brand names (reuters, cnn, bbc) and vague filler ("motivation", "success").
- Each scene's keywords should be visually distinct but locked to that sentence's subject.
- All lowercase, no hashtags.

${titleHint}
${tickerHint}
Niche: ${niche}

Narration:
${script}

Return JSON: {"scenes": [{"text": "...", "keywords": ["term1", "term2", "term3"]}, ...]}
Each scene needs 3–5 keywords.
`;

  const response = await client.chat.completions.create({
    model: "gpt-4o-mini",
    response_format: { type: "json_object" },
    messages: [{ role: "user", content: prompt }],
  });

  const content = response.choices[0]?.message?.content || "{}";
  let parsed;
  try {
    parsed = JSON.parse(content);
  } catch (error) {
    console.error("❌ Failed to parse scenes JSON:", error);
    throw new Error("Invalid JSON response from OpenAI");
  }

  const scenes = (parsed.scenes || []).slice(0, MAX_REEL_SCENES);

  if (scenes.length === 0) {
    throw new Error("No scenes generated from script");
  }

  const topicQueries = topicVisualQueries({
    title: context.title,
    content: context.content,
    tickerSymbol: context.tickerSymbol,
    niche,
  });
  console.log(`🎯 Topic visual bank (${topicQueries.length}): ${topicQueries.slice(0, 6).join(" | ")}`);

  // Same reel: never reuse the same stock clip id across scenes
  const usedClipIds = new Set<string>();

  for (const [i, scene] of scenes.entries()) {
    const raw =
      Array.isArray(scene.keywords) && scene.keywords.length
        ? scene.keywords
        : scene.keyword
          ? [String(scene.keyword)]
          : [];
    // Cap how many API tries per scene so a miss doesn't burn the whole job
    const candidates = sceneSearchCandidates(raw, topicQueries, defaultKeyword).slice(0, 10);
    let saved: string | null = null;
    for (const query of candidates) {
      console.log(`🎥 Scene ${i + 1} — trying stock: "${query}"`);
      try {
        saved = await fetchBackgroundVideo(query, `scene_${i + 1}.mp4`, {
          excludeIds: usedClipIds,
          relevanceHints: [...raw, scene.text || "", context.title || ""].filter(Boolean),
        });
        if (saved) break;
      } catch (error) {
        console.warn(`⚠️  Scene ${i + 1} query failed:`, query, error);
      }
    }
    if (!saved) {
      console.warn(`⚠️  No stock clip for scene ${i + 1} after ${candidates.length} queries`);
    }
  }

  return scenes;
}
