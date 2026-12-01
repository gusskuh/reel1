import { createHash, randomBytes } from "crypto";

/**
 * TikTok desktop/localhost PKCE: challenge = hex(SHA256(verifier)), method S256.
 * @see https://developers.tiktok.com/docs/login-kit-desktop
 */
export function generateTikTokPkcePair(): { verifier: string; challenge: string } {
  // 64 hex chars — within TikTok's 43–128 unreserved-char range
  const verifier = randomBytes(32).toString("hex");
  const challenge = createHash("sha256").update(verifier, "utf8").digest("hex");
  return { verifier, challenge };
}
