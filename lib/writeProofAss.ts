/**
 * Ticker proof cards as ASS — burns via libass.
 * Beat 1 (open): price + % + sparkline
 * Beat 2 (after mid): market cap / day range / 52w / volume
 */
import fs from "fs";
import type { QuoteProof } from "./fetchQuoteProof";
import {
  formatMarketCap,
  formatProofChange,
  formatProofPrice,
  formatRange,
  formatVolume,
} from "./fetchQuoteProof";

function escapeAss(text: string): string {
  return text.replace(/\\/g, "\\\\").replace(/\{/g, "\\{").replace(/\}/g, "\\}");
}

function secondsToAssTime(sec: number): string {
  const s = Math.max(0, sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const whole = Math.floor(s % 60);
  const cs = Math.round((s - Math.floor(s)) * 100);
  return `${h}:${String(m).padStart(2, "0")}:${String(whole).padStart(2, "0")}.${String(cs).padStart(2, "0")}`;
}

function sparklinePath(values: number[], width: number, height: number): string {
  if (values.length < 2) return "";
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const padY = 6;
  const usableH = Math.max(12, height - padY * 2);
  const step = width / (values.length - 1);
  const pts = values.map((v, i) => {
    const x = Math.round(i * step);
    const y = Math.round(padY + usableH - ((v - min) / span) * usableH);
    return { x, y };
  });
  let d = `m ${pts[0].x} ${pts[0].y}`;
  for (let i = 1; i < pts.length; i++) {
    d += ` l ${pts[i].x} ${pts[i].y}`;
  }
  return d;
}

export type ProofAssLayout = {
  playResX: number;
  playResY: number;
};

/** Opening card + second beat just after mid-reel. */
export function proofWindows(durationSec: number): { start: number; end: number }[] {
  const holdOpen = Math.min(5.2, Math.max(4.2, durationSec * 0.18));
  const open = { start: 0, end: Math.min(durationSec * 0.35, holdOpen) };

  const holdMid = Math.min(5.5, Math.max(4.2, durationSec * 0.2));
  const midStart = Math.min(
    Math.max(durationSec * 0.55, open.end + 2.5),
    Math.max(0, durationSec - holdMid - 0.4)
  );
  const mid = {
    start: midStart,
    end: Math.min(durationSec - 0.15, midStart + holdMid),
  };

  const windows = [open];
  if (mid.end > mid.start + 1.5 && mid.start >= open.end + 1.5) {
    windows.push(mid);
  }
  return windows;
}

function panelBox(W: number, H: number): {
  cx: number;
  cardW: number;
  cardH: number;
  cardTop: number;
  cardLeft: number;
  panelPath: string;
} {
  const cx = Math.round(W / 2);
  const cardW = Math.round(W * 0.92);
  const cardH = Math.round(H * 0.4);
  const cardTop = Math.round(H * 0.22);
  const cardLeft = Math.round((W - cardW) / 2);
  const panelPath = `m 0 0 l ${cardW} 0 l ${cardW} ${cardH} l 0 ${cardH}`;
  return { cx, cardW, cardH, cardTop, cardLeft, panelPath };
}

/** Open: live price + day change + sparkline. */
function priceCardEvents(opts: {
  start: number;
  end: number;
  W: number;
  H: number;
  symLabel: string;
  nameLabel: string;
  priceLabel: string;
  changeLabel: string;
  spark: string;
}): string {
  const { start, end, W, H, symLabel, nameLabel, priceLabel, changeLabel, spark } = opts;
  const { cx, cardW, cardH, cardTop, cardLeft, panelPath } = panelBox(W, H);
  const chartW = Math.round(cardW * 0.84);
  const chartH = Math.round(cardH * 0.3);
  const chartX = cx - Math.round(chartW / 2);
  const chartY = cardTop + Math.round(cardH * 0.66);
  const t0 = secondsToAssTime(start);
  const t1 = secondsToAssTime(end);

  return `Dialogue: 0,${t0},${t1},ProofPanel,,0,0,0,,{\\an7\\pos(${cardLeft},${cardTop})\\p1\\c&H101018&\\alpha&H22&\\bord0\\shad0}${panelPath}{\\p0}
Dialogue: 1,${t0},${t1},ProofSym,,0,0,0,,{\\an8\\pos(${cx},${cardTop + Math.round(cardH * 0.12)})\\b1}${symLabel}
${nameLabel ? `Dialogue: 1,${t0},${t1},ProofName,,0,0,0,,{\\an8\\pos(${cx},${cardTop + Math.round(cardH * 0.26)})}${nameLabel}` : ""}
Dialogue: 2,${t0},${t1},ProofPrice,,0,0,0,,{\\an8\\pos(${cx},${cardTop + Math.round(cardH * 0.44)})}${priceLabel}
Dialogue: 2,${t0},${t1},ProofChange,,0,0,0,,{\\an8\\pos(${cx},${cardTop + Math.round(cardH * 0.56)})}${changeLabel}
${spark ? `Dialogue: 3,${t0},${t1},ProofSpark,,0,0,0,,{\\an7\\pos(${chartX},${chartY})\\p1\\bord3\\shad0}${spark}{\\p0}` : ""}
Dialogue: 1,${t0},${t1},ProofHint,,0,0,0,,{\\an2\\pos(${cx},${cardTop + cardH - 10})}last ~30 sessions
`;
}

/** After mid: different stats — market cap, ranges, volume. */
function statsCardEvents(opts: {
  start: number;
  end: number;
  W: number;
  H: number;
  symLabel: string;
  marketCapLabel: string;
  dayRangeLabel: string;
  yearRangeLabel: string;
  volumeLabel: string;
}): string {
  const {
    start,
    end,
    W,
    H,
    symLabel,
    marketCapLabel,
    dayRangeLabel,
    yearRangeLabel,
    volumeLabel,
  } = opts;
  const { cx, cardH, cardTop, cardLeft, panelPath } = panelBox(W, H);
  const t0 = secondsToAssTime(start);
  const t1 = secondsToAssTime(end);

  const row = (frac: number) => cardTop + Math.round(cardH * frac);
  // Label left-ish / value centered rows via stacked lines
  return `Dialogue: 0,${t0},${t1},ProofPanel,,0,0,0,,{\\an7\\pos(${cardLeft},${cardTop})\\p1\\c&H101018&\\alpha&H22&\\bord0\\shad0}${panelPath}{\\p0}
Dialogue: 1,${t0},${t1},ProofSym,,0,0,0,,{\\an8\\pos(${cx},${row(0.1)})\\b1}${symLabel}
Dialogue: 1,${t0},${t1},ProofHint,,0,0,0,,{\\an8\\pos(${cx},${row(0.22)})}KEY STATS
Dialogue: 1,${t0},${t1},ProofStatLabel,,0,0,0,,{\\an8\\pos(${cx},${row(0.36)})}Market Cap
Dialogue: 2,${t0},${t1},ProofStatValue,,0,0,0,,{\\an8\\pos(${cx},${row(0.46)})}${marketCapLabel}
Dialogue: 1,${t0},${t1},ProofStatLabel,,0,0,0,,{\\an8\\pos(${cx},${row(0.58)})}Day  ${dayRangeLabel}
Dialogue: 1,${t0},${t1},ProofStatLabel,,0,0,0,,{\\an8\\pos(${cx},${row(0.7)})}52W  ${yearRangeLabel}
Dialogue: 1,${t0},${t1},ProofStatLabel,,0,0,0,,{\\an8\\pos(${cx},${row(0.84)})}Vol  ${volumeLabel}
`;
}

export function writeProofAss(
  assPath: string,
  proof: QuoteProof,
  durationSec: number,
  layout: ProofAssLayout
): void {
  const { playResX: W, playResY: H } = layout;
  const windows = proofWindows(durationSec);
  if (!windows.length) return;

  const up = proof.changePercent >= 0;
  const accent = up ? "&H0000D47A" : "&H005555FF";
  const accentPrimary = up ? "&H0000E8A0" : "&H006666FF";
  const muted = "&H00B0B0B0";
  const white = "&H00FFFFFF";
  const scale = W / 720;

  const priceLabel = escapeAss(formatProofPrice(proof.price));
  const changeLabel = escapeAss(formatProofChange(proof.changePercent));
  const symLabel = escapeAss(proof.symbol);
  const nameLabel = proof.name
    ? escapeAss(proof.name.length > 32 ? `${proof.name.slice(0, 30)}…` : proof.name)
    : "";

  const marketCapLabel = escapeAss(
    proof.marketCap != null ? formatMarketCap(proof.marketCap) : "—"
  );
  const dayRangeLabel = escapeAss(formatRange(proof.dayLow, proof.dayHigh));
  const yearRangeLabel = escapeAss(formatRange(proof.yearLow, proof.yearHigh));
  const volumeLabel = escapeAss(proof.volume != null ? formatVolume(proof.volume) : "—");

  const chartW = Math.round(W * 0.92 * 0.84);
  const chartH = Math.round(H * 0.4 * 0.3);
  const spark = sparklinePath(proof.spark, chartW, chartH);

  const open = windows[0];
  let events = priceCardEvents({
    start: open.start,
    end: open.end,
    W,
    H,
    symLabel,
    nameLabel,
    priceLabel,
    changeLabel,
    spark,
  });

  if (windows[1]) {
    const mid = windows[1];
    events += statsCardEvents({
      start: mid.start,
      end: mid.end,
      W,
      H,
      symLabel,
      marketCapLabel,
      dayRangeLabel,
      yearRangeLabel,
      volumeLabel,
    });
  }

  const header = `[Script Info]
ScriptType: v4.00+
WrapStyle: 0
ScaledBorderAndShadow: yes
PlayResX: ${W}
PlayResY: ${H}

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: ProofPanel,Arial,20,${white},&H000000FF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,5,0,0,0,1
Style: ProofSym,Arial,${Math.round(68 * scale)},${white},&H000000FF,&H00000000,&H80000000,1,0,0,0,100,100,0,0,1,3,0,5,20,20,0,1
Style: ProofName,Arial,${Math.round(28 * scale)},${muted},&H000000FF,&H00000000,&H80000000,0,0,0,0,100,100,0,0,1,2,0,5,20,20,0,1
Style: ProofPrice,Arial,${Math.round(58 * scale)},${white},&H000000FF,&H00000000,&H80000000,1,0,0,0,100,100,0,0,1,3,0,5,20,20,0,1
Style: ProofChange,Arial,${Math.round(46 * scale)},${accentPrimary},&H000000FF,&H00000000,&H80000000,1,0,0,0,100,100,0,0,1,3,0,5,20,20,0,1
Style: ProofSpark,Arial,24,${accent},&H000000FF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,4,0,7,0,0,0,1
Style: ProofHint,Arial,${Math.round(22 * scale)},${muted},&H000000FF,&H00000000,&H80000000,0,0,0,0,100,100,0,0,1,1,0,5,20,20,0,1
Style: ProofStatLabel,Arial,${Math.round(28 * scale)},${muted},&H000000FF,&H00000000,&H80000000,0,0,0,0,100,100,0,0,1,2,0,5,20,20,0,1
Style: ProofStatValue,Arial,${Math.round(48 * scale)},${white},&H000000FF,&H00000000,&H80000000,1,0,0,0,100,100,0,0,1,3,0,5,20,20,0,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
${events}`;

  fs.writeFileSync(assPath, header, "utf8");
  const ranges = windows.map((w) => `${w.start.toFixed(1)}–${w.end.toFixed(1)}s`).join(", ");
  console.log(
    `📊 Proof cards ${proof.symbol}: price+spark then stats (mkt/day/52w/vol) @ ${ranges}`
  );
}
