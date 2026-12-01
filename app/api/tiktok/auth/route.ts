import { NextResponse } from "next/server";
import { randomBytes } from "crypto";

export const runtime = "nodejs";
import { TIKTOK_AUTH_URL, TIKTOK_SCOPES } from "@/lib/tiktok/constants";
import { generateTikTokPkcePair } from "@/lib/tiktok/pkce";
import { resolveTikTokRedirectUri } from "@/lib/tiktok/redirectUri";
import {
  TIKTOK_OAUTH_STATE_COOKIE,
  TIKTOK_PKCE_COOKIE,
  stateCookieOptions,
} from "@/lib/tiktok/webSession";

export async function GET(req: Request) {
  const clientKey = process.env.TIKTOK_CLIENT_KEY;
  if (!clientKey) {
    return NextResponse.json(
      { error: "TikTok is not configured (TIKTOK_CLIENT_KEY missing)." },
      { status: 501 }
    );
  }

  const redirectUri = resolveTikTokRedirectUri(req);
  const state = randomBytes(24).toString("hex");
  const { verifier, challenge } = generateTikTokPkcePair();

  const auth = new URL(TIKTOK_AUTH_URL);
  auth.searchParams.set("client_key", clientKey);
  auth.searchParams.set("scope", TIKTOK_SCOPES);
  auth.searchParams.set("response_type", "code");
  auth.searchParams.set("redirect_uri", redirectUri);
  auth.searchParams.set("state", state);
  auth.searchParams.set("code_challenge", challenge);
  auth.searchParams.set("code_challenge_method", "S256");

  const res = NextResponse.redirect(auth.toString());
  res.cookies.set(TIKTOK_OAUTH_STATE_COOKIE, state, stateCookieOptions);
  res.cookies.set(TIKTOK_PKCE_COOKIE, verifier, stateCookieOptions);
  return res;
}
