import { getAppOriginFromRequest } from "@/lib/appOrigin";

/**
 * Authorize + token exchange must use the same redirect_uri.
 * Never trust req.url.origin alone on Render/etc — that is often localhost:$PORT.
 * Local/dev: callback on the browser-facing host. Prod: TIKTOK_REDIRECT_URI or public app URL.
 */
function hostnameIsLocal(hostname: string): boolean {
  return (
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "[::1]"
  );
}

function clientFacingHostname(req: Request): string {
  const raw =
    req.headers.get("x-forwarded-host") ||
    req.headers.get("host") ||
    "";
  const first = raw.split(",")[0]?.trim() || "";
  return first.split(":")[0] || "";
}

function uriLooksLocal(uri: string): boolean {
  try {
    return hostnameIsLocal(new URL(uri).hostname);
  } catch {
    return false;
  }
}

function isDeployedRuntime(): boolean {
  return (
    process.env.RENDER === "true" ||
    !!process.env.RENDER_EXTERNAL_URL ||
    process.env.NODE_ENV === "production"
  );
}

function publicOriginFallback(req: Request): string {
  const fromApp = getAppOriginFromRequest(req);
  if (fromApp && !uriLooksLocal(fromApp)) return fromApp.replace(/\/$/, "");

  const fromEnv = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/$/, "");
  if (fromEnv && !uriLooksLocal(fromEnv)) return fromEnv;

  const renderExt = process.env.RENDER_EXTERNAL_URL?.trim().replace(/\/$/, "");
  if (renderExt && !uriLooksLocal(renderExt)) return renderExt;

  return (
    fromApp ||
    fromEnv ||
    renderExt ||
    new URL(req.url).origin
  ).replace(/\/$/, "");
}

export function resolveTikTokRedirectUri(req: Request): string {
  const host = clientFacingHostname(req);
  const isLocalClient = hostnameIsLocal(host);
  const deployed = isDeployedRuntime();

  // Real local/dev laptop: always return to this origin (keeps the reel in session).
  if (isLocalClient && !deployed) {
    const origin =
      getAppOriginFromRequest(req) || new URL(req.url).origin;
    return `${origin.replace(/\/$/, "")}/api/tiktok/callback`;
  }

  const fromEnv = process.env.TIKTOK_REDIRECT_URI?.trim();
  if (fromEnv && !uriLooksLocal(fromEnv)) return fromEnv;

  return `${publicOriginFallback(req)}/api/tiktok/callback`;
}
