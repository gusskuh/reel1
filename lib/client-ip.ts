import { isIP } from "node:net";

/**
 * Derive the client IP for guest quotas from data the client cannot forge.
 *
 * Render fronts every web service with Cloudflare. Observed behaviour
 * (Arcjet's Render header tests, Render community threads):
 * - X-Forwarded-For is NOT reset: a client-supplied value is kept and the real
 *   client IP plus proxy hops are appended after it. So the LEFTMOST entry is
 *   attacker-controlled. Normal request:  "<client>, <cloudflare>, <10.x internal>"
 *   Spoofed request:                     "<fake>, <client>, <cloudflare>, <10.x internal>"
 *   The real client is therefore the 3rd entry from the RIGHT, not the leftmost
 *   and not the rightmost (the rightmost is an internal proxy address).
 * - CF-Connecting-IP and True-Client-IP are set by Cloudflare to the real client
 *   IP; a client-supplied True-Client-IP is overwritten.
 *
 * On Render we prefer CF-Connecting-IP, then True-Client-IP, then the 3rd
 * X-Forwarded-For entry from the right. If none is usable we return one shared
 * bucket, so a forged header can never mint a fresh quota.
 */

const UNKNOWN_CLIENT = "unknown-client";

function cleanIp(value: string | null | undefined): string | null {
  if (!value) return null;
  let v = value.trim();
  if (v.startsWith("[")) {
    // [::1]:1234
    const end = v.indexOf("]");
    if (end > 0) v = v.slice(1, end);
  } else if (/^\d{1,3}(\.\d{1,3}){3}:\d+$/.test(v)) {
    v = v.slice(0, v.lastIndexOf(":"));
  }
  if (v.toLowerCase().startsWith("::ffff:") && isIP(v.slice(7)) === 4) {
    v = v.slice(7);
  }
  return isIP(v) ? v.toLowerCase() : null;
}

function forwardedChain(req: Request): string[] {
  const raw = req.headers.get("x-forwarded-for");
  if (!raw) return [];
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

export function isRenderRuntime(): boolean {
  return process.env.RENDER === "true" || !!process.env.RENDER_SERVICE_ID;
}

export function getClientIp(req: Request): string {
  if (isRenderRuntime()) {
    const cf = cleanIp(req.headers.get("cf-connecting-ip"));
    if (cf) return cf;
    const tci = cleanIp(req.headers.get("true-client-ip"));
    if (tci) return tci;
    const chain = forwardedChain(req);
    if (chain.length >= 3) {
      const fromRight = cleanIp(chain[chain.length - 3]);
      if (fromRight) return fromRight;
    }
    // Never fall back to the leftmost (client-controlled) entry on Render.
    return UNKNOWN_CLIENT;
  }

  if (process.env.NODE_ENV === "production") {
    // Unknown proxy in front: the rightmost entry is the one appended by the
    // closest proxy, which the client cannot choose.
    const chain = forwardedChain(req);
    const last = chain.length ? cleanIp(chain[chain.length - 1]) : null;
    return last ?? UNKNOWN_CLIENT;
  }

  // Local development: no proxy, so trust the headers only for convenience.
  const chain = forwardedChain(req);
  return (
    (chain.length ? cleanIp(chain[0]) : null) ??
    cleanIp(req.headers.get("x-real-ip")) ??
    "127.0.0.1"
  );
}

/** Stable owner id for a guest, used to authorize replacing their own reel. */
export function guestOwnerId(ip: string): string {
  return `guest:${ip.trim().toLowerCase()}`;
}

export function userOwnerId(userId: string): string {
  return `user:${userId}`;
}
