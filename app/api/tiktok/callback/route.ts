import { NextResponse } from "next/server";
import { exchangeAuthorizationCode } from "@/lib/tiktok/api";
import { getAppOriginFromRequest } from "@/lib/appOrigin";
import { resolveTikTokRedirectUri } from "@/lib/tiktok/redirectUri";

export const runtime = "nodejs";
import {
  TIKTOK_OAUTH_STATE_COOKIE,
  TIKTOK_PKCE_COOKIE,
  TIKTOK_TOKEN_COOKIE,
  serializeTokenCookie,
  stateCookieOptions,
  tokenCookieOptions,
  getSessionSecret,
} from "@/lib/tiktok/webSession";

function clearOauthCookies(res: NextResponse) {
  res.cookies.set(TIKTOK_OAUTH_STATE_COOKIE, "", {
    ...stateCookieOptions,
    maxAge: 0,
  });
  res.cookies.set(TIKTOK_PKCE_COOKIE, "", {
    ...stateCookieOptions,
    maxAge: 0,
  });
}

function readCookie(cookieHeader: string | null, name: string): string | undefined {
  const match = cookieHeader?.match(new RegExp(`${name}=([^;]+)`));
  return match?.[1]?.trim();
}

function callbackOrigin(req: Request): string {
  return (
    getAppOriginFromRequest(req) ||
    process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/$/, "") ||
    new URL(req.url).origin
  );
}

export async function GET(req: Request) {
  try {
    getSessionSecret();
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Missing session secret";
    return NextResponse.json({ error: msg }, { status: 500 });
  }

  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const oauthError = url.searchParams.get("error");
  const origin = callbackOrigin(req);

  if (oauthError) {
    const res = NextResponse.redirect(
      `${origin}/?tiktok_error=${encodeURIComponent(oauthError)}`
    );
    clearOauthCookies(res);
    return res;
  }

  const cookieHeader = req.headers.get("cookie");
  const storedState = readCookie(cookieHeader, TIKTOK_OAUTH_STATE_COOKIE);
  const codeVerifier = readCookie(cookieHeader, TIKTOK_PKCE_COOKIE);

  if (!code || !state || !storedState || state !== storedState) {
    const res = NextResponse.redirect(`${origin}/?tiktok_error=invalid_state`);
    clearOauthCookies(res);
    return res;
  }

  const clientKey = process.env.TIKTOK_CLIENT_KEY;
  const clientSecret = process.env.TIKTOK_CLIENT_SECRET;
  const redirectUri = resolveTikTokRedirectUri(req);

  if (!clientKey || !clientSecret) {
    return NextResponse.json(
      { error: "TikTok client credentials not configured." },
      { status: 501 }
    );
  }

  try {
    const token = await exchangeAuthorizationCode(
      code,
      clientKey,
      clientSecret,
      redirectUri,
      codeVerifier
    );

    const res = NextResponse.redirect(`${origin}/?tiktok=connected`);
    res.cookies.set(
      TIKTOK_TOKEN_COOKIE,
      serializeTokenCookie(token),
      tokenCookieOptions
    );
    clearOauthCookies(res);
    return res;
  } catch (e) {
    const msg =
      e instanceof Error ? e.message : "token_exchange_failed";
    const res = NextResponse.redirect(
      `${origin}/?tiktok_error=${encodeURIComponent(msg)}`
    );
    clearOauthCookies(res);
    return res;
  }
}
