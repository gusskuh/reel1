import OpenAI from "openai";
import dotenv from "dotenv";
import { MAX_REEL_DURATION_SEC } from "../lib/reelLimits";
import type { Niche } from "../lib/nicheConfig";
import { nicheDisplayLabel } from "../lib/nicheConfig";

dotenv.config();

const client = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});
const SCRIPT_MODEL = process.env.OPENAI_SCRIPT_MODEL?.trim() || "gpt-6.2-sol";

export type ScriptNiche = Niche;

/** Appended to every niche prompt so TTS + video stay within the cap. */
const LENGTH_RULE = `\n\nSpoken length: at most ${MAX_REEL_DURATION_SEC} seconds (~75 words). Do not exceed.`;

export async function generateReelScript(
  input: { title: string; content: string },
  niche: ScriptNiche = "financial"
): Promise<string> {
  const label = nicheDisplayLabel(niche);

  const prompt =
    niche === "financial"
      ? `
You write high-retention faceless finance TikTok/Reels scripts (~${MAX_REEL_DURATION_SEC} seconds spoken).

Structure (follow this order; do not label the sections out loud):
1) HOOK (first sentence): Name the company/ticker/event + the shock or dollar/percent stakes. Never open with "Big news from…", "In today's market…", or "Analysts say…".
2) WHAT HAPPENED (1–2 sentences): The concrete fact from the article.
3) WHY IT MATTERS (1–2 sentences): Why a normal viewer or trader should care — plain English.
4) CLOSE: One punchy takeaway or a yes/no question ("buying, holding, or sitting this out?"). Do NOT give personalized investment advice.

Rules:
- Sound urgent and clear, like a sharp news creator — not a sell-side note.
- Skip filler: price-target raises, "maintains overweight", "expected to report" unless that IS the story.
- Use numbers only if they appear in the article. Do not invent prices, IPO dates, or market-cap figures.
- No hashtags, no "subscribe", no disclaimer speech (disclaimer is on-screen separately).

News title: ${input.title}

Content:
${input.content}
`
      : `
You write high-retention faceless news TikTok/Reels scripts for ${label} (~${MAX_REEL_DURATION_SEC} seconds).

Structure (do not label sections out loud):
1) HOOK: Specific, concrete first line — who/what + why it matters now.
2) WHAT HAPPENED: The core fact from the article.
3) WHY IT MATTERS: One clear implication for a general audience.
4) CLOSE: Short takeaway or question to spark comments.

Stay accurate — not sensationalized. No hashtags. No invented facts.

News title: ${input.title}

Content:
${input.content}
`;

  const completion = await client.chat.completions.create({
    model: SCRIPT_MODEL,
    messages: [{ role: "user", content: prompt + LENGTH_RULE }],
    // Luna may spend many tokens on reasoning before the script text
    max_completion_tokens: Number(process.env.OPENAI_SCRIPT_MAX_TOKENS || "1200"),
  });

  const script = completion.choices[0]?.message?.content?.trim();
  if (!script || script === "No script generated.") {
    return "No script generated.";
  }

  return script;
}
