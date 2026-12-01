/**
 * Authorize + token exchange must use the same redirect_uri.
 * On localhost, ignore prod TIKTOK_REDIRECT_URI so OAuth returns to local + keeps the reel.
 */
export function resolveTikTokRedirectUri(req: Request): string {
  const url = new URL(req.url);
  const localCallback = `${url.origin}/api/tiktok/callback`;
  const host = url.hostname;
  const isLocal =
    host === "localhost" || host === "127.0.0.1" || host === "[::1]";

  if (isLocal) return localCallback;

  const fromEnv = process.env.TIKTOK_REDIRECT_URI?.trim();
  return fromEnv || localCallback;
}
