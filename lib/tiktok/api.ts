/**
 * TikTok Open API: token exchange, refresh, chunked video upload.
 */
import axios from "axios";
import fs from "fs";
import type { TikTokToken, VideoMetadata } from "./types";
import { TIKTOK_BASE_URL } from "./constants";

function formBody(params: Record<string, string>): URLSearchParams {
  const body = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    body.set(k, v);
  }
  return body;
}

export async function exchangeAuthorizationCode(
  code: string,
  clientKey: string,
  clientSecret: string,
  redirectUri: string,
  codeVerifier?: string
): Promise<TikTokToken> {
  const body: Record<string, string> = {
    client_key: clientKey,
    client_secret: clientSecret,
    code,
    grant_type: "authorization_code",
    redirect_uri: redirectUri,
  };
  if (codeVerifier) body.code_verifier = codeVerifier;

  const response = await axios.post(
    `${TIKTOK_BASE_URL}/v2/oauth/token/`,
    formBody(body),
    {
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
    }
  );

  // v2 token API returns fields at the top level (not nested under data)
  const d = response.data?.data?.access_token
    ? response.data.data
    : response.data;
  if (!d?.access_token) {
    throw new Error(
      `Token exchange failed: ${JSON.stringify(response.data ?? {})}`
    );
  }

  return {
    access_token: d.access_token,
    refresh_token: d.refresh_token,
    expires_in: d.expires_in,
    token_type: d.token_type,
    scope: d.scope,
    obtained_at_ms: Date.now(),
  };
}

export async function refreshAccessToken(
  refreshToken: string,
  clientKey: string,
  clientSecret: string
): Promise<TikTokToken> {
  const response = await axios.post(
    `${TIKTOK_BASE_URL}/v2/oauth/token/`,
    formBody({
      client_key: clientKey,
      client_secret: clientSecret,
      grant_type: "refresh_token",
      refresh_token: refreshToken,
    }),
    {
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
    }
  );

  const d = response.data?.data?.access_token
    ? response.data.data
    : response.data;
  if (!d?.access_token) {
    throw new Error(
      `Token refresh failed: ${JSON.stringify(response.data ?? {})}`
    );
  }

  return {
    access_token: d.access_token,
    refresh_token: d.refresh_token ?? refreshToken,
    expires_in: d.expires_in,
    token_type: d.token_type,
    scope: d.scope,
    obtained_at_ms: Date.now(),
  };
}

/** Access token if still valid; otherwise refresh when refresh_token present. */
export async function ensureValidAccessToken(
  token: TikTokToken,
  clientKey: string,
  clientSecret: string,
  skewMs = 120_000
): Promise<TikTokToken> {
  const obtained = token.obtained_at_ms ?? 0;
  const ttlSec = token.expires_in;
  if (
    ttlSec &&
    obtained &&
    Date.now() < obtained + ttlSec * 1000 - skewMs
  ) {
    return token;
  }
  if (token.refresh_token) {
    return refreshAccessToken(token.refresh_token, clientKey, clientSecret);
  }
  throw new Error("TikTok token expired; connect TikTok again.");
}

export async function fetchUserInfoBasic(accessToken: string): Promise<{
  display_name?: string;
  open_id?: string;
  avatar_url?: string;
}> {
  const res = await axios.get(`${TIKTOK_BASE_URL}/v2/user/info/`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    params: { fields: "display_name,avatar_url,open_id" },
  });
  const u = res.data?.data?.user;
  return {
    display_name: u?.display_name,
    open_id: u?.open_id,
    avatar_url: u?.avatar_url,
  };
}

/** TikTok FILE_UPLOAD chunking rules (Media Transfer Guide). */
function tiktokChunkPlan(videoSize: number): {
  chunkSize: number;
  totalChunkCount: number;
} {
  const MAX = 64 * 1024 * 1024; // 64 MB
  // Under/equal 64MB: single chunk with chunk_size === video_size
  if (videoSize <= MAX) {
    return { chunkSize: videoSize, totalChunkCount: 1 };
  }
  const totalChunkCount = Math.ceil(videoSize / MAX);
  const chunkSize = Math.floor(videoSize / totalChunkCount);
  return { chunkSize, totalChunkCount };
}

function tiktokAxiosErrorMessage(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data;
    const code = data?.error?.code as string | undefined;
    const apiMsg = data?.error?.message as string | undefined;
    if (code === "spam_risk_too_many_pending_share") {
      return "TikTok limit: you already have too many unpublished API drafts (max 5 per 24h). Open TikTok inbox, post or discard old drafts, then try again.";
    }
    if (code || apiMsg) return `TikTok API: ${code || "error"}${apiMsg ? ` — ${apiMsg}` : ""}`;
    if (typeof data === "object") return `TikTok API: ${JSON.stringify(data)}`;
    return `TikTok request failed (${error.response?.status ?? "no status"}): ${error.message}`;
  }
  return error instanceof Error ? error.message : String(error);
}

function assertTikTokOk(payload: unknown, step: string): void {
  const body = payload as {
    error?: { code?: string; message?: string };
    data?: unknown;
  };
  const code = body?.error?.code;
  if (code && code !== "ok") {
    if (code === "spam_risk_too_many_pending_share") {
      throw new Error(
        "TikTok limit: you already have too many unpublished API drafts (max 5 per 24h). Open TikTok inbox, post or discard old drafts, then try again."
      );
    }
    throw new Error(
      `TikTok ${step} failed: ${code}${body.error?.message ? ` — ${body.error.message}` : ""}`
    );
  }
}

async function fetchPublishStatus(
  accessToken: string,
  publishId: string
): Promise<{ status?: string; share_id?: string; fail_reason?: string }> {
  const res = await axios.post(
    `${TIKTOK_BASE_URL}/v2/post/publish/status/fetch/`,
    { publish_id: publishId },
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json; charset=UTF-8",
      },
    }
  );
  assertTikTokOk(res.data, "status");
  return (res.data?.data ?? {}) as {
    status?: string;
    share_id?: string;
    fail_reason?: string;
  };
}

/**
 * Upload MP4 to TikTok inbox (draft) via FILE_UPLOAD.
 * Inbox init accepts only source_info (no Direct Post post_info).
 */
export async function uploadVideoToTikTok(
  accessToken: string,
  videoPath: string,
  _metadata: VideoMetadata,
  options?: { log?: (msg: string) => void }
): Promise<{ publishId: string; shareUrl: string }> {
  const log = options?.log ?? (() => {});

  if (!fs.existsSync(videoPath)) {
    throw new Error(`Video file not found: ${videoPath}`);
  }

  const fileBuffer = fs.readFileSync(videoPath);
  const videoSize = fileBuffer.length;
  if (videoSize <= 0) {
    throw new Error("Video file is empty on server.");
  }
  const { chunkSize, totalChunkCount } = tiktokChunkPlan(videoSize);

  log(
    `Init inbox upload: size=${videoSize}, chunk_size=${chunkSize}, chunks=${totalChunkCount}`
  );

  let initResponse;
  try {
    initResponse = await axios.post(
      `${TIKTOK_BASE_URL}/v2/post/publish/inbox/video/init/`,
      {
        source_info: {
          source: "FILE_UPLOAD",
          video_size: videoSize,
          chunk_size: chunkSize,
          total_chunk_count: totalChunkCount,
        },
      },
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json; charset=UTF-8",
        },
      }
    );
  } catch (error) {
    log(`TikTok init error: ${tiktokAxiosErrorMessage(error)}`);
    throw new Error(tiktokAxiosErrorMessage(error));
  }

  assertTikTokOk(initResponse.data, "init");

  const publishId = initResponse.data?.data?.publish_id as string | undefined;
  const uploadUrl = initResponse.data?.data?.upload_url as string | undefined;

  if (!uploadUrl || !publishId) {
    throw new Error(
      `No upload URL from TikTok: ${JSON.stringify(initResponse.data ?? {})}`
    );
  }

  log(`Upload initialized. Publish ID: ${publishId}`);

  for (let i = 0; i < totalChunkCount; i++) {
    const start = i * chunkSize;
    const end =
      i === totalChunkCount - 1
        ? videoSize
        : Math.min(start + chunkSize, videoSize);
    const chunk = fileBuffer.subarray(start, end);

    try {
      await axios.put(uploadUrl, chunk, {
        headers: {
          "Content-Type": "video/mp4",
          "Content-Range": `bytes ${start}-${end - 1}/${videoSize}`,
          "Content-Length": String(end - start),
        },
        maxContentLength: Infinity,
        maxBodyLength: Infinity,
        validateStatus: (s) => s === 200 || s === 201 || s === 206,
      });
    } catch (error) {
      log(`TikTok chunk ${i + 1}/${totalChunkCount} error: ${tiktokAxiosErrorMessage(error)}`);
      throw new Error(tiktokAxiosErrorMessage(error));
    }
  }

  log("Chunks uploaded; waiting for TikTok processing…");

  let shareId = publishId;
  let lastStatus = "";
  for (let attempt = 0; attempt < 20; attempt++) {
    const data = await fetchPublishStatus(accessToken, publishId);
    lastStatus = data.status || "";
    log(`Status poll ${attempt + 1}: ${lastStatus || "(empty)"}`);

    if (data.share_id) shareId = data.share_id;

    if (
      lastStatus === "FAILED" ||
      lastStatus === "SEND_TO_USER_INBOX_FAILED" ||
      lastStatus === "PUBLISH_COMPLETE" ||
      lastStatus === "SEND_TO_USER_INBOX"
    ) {
      if (lastStatus.includes("FAILED")) {
        throw new Error(
          `TikTok processing failed${data.fail_reason ? `: ${data.fail_reason}` : ` (${lastStatus})`}`
        );
      }
      break;
    }

    await new Promise((r) => setTimeout(r, 1500));
  }

  if (
    lastStatus &&
    lastStatus !== "SEND_TO_USER_INBOX" &&
    lastStatus !== "PUBLISH_COMPLETE"
  ) {
    log(`Upload finished with status=${lastStatus}; inbox may still be processing.`);
  }

  const shareUrl = `https://www.tiktok.com/t/${shareId}`;
  return { publishId, shareUrl };
}
