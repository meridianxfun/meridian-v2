import {
  OAUTH_PROVIDERS,
  isSocialPlatform,
  normalizeHandle,
  randomUrlSafe,
  type SocialClaimsEnv,
  type SocialPlatform,
} from "./_shared";

interface StoredOAuthState {
  platform: SocialPlatform;
  wallet: string;
  codeVerifier: string;
  redirectUri: string;
  createdAt: number;
}

async function fetchVerifiedHandle(
  platform: SocialPlatform,
  accessToken: string,
  clientId: string
): Promise<string> {
  const provider = OAUTH_PROVIDERS[platform];
  const headers: Record<string, string> = {
    Authorization: `Bearer ${accessToken}`,
    Accept: "application/json",
    "User-Agent": "MERIDIAN-SocialClaims/1.0",
  };
  if (platform === "twitch") {
    headers["Client-Id"] = clientId;
  }

  const res = await fetch(provider.userInfoUrl, { headers });
  if (!res.ok) {
    throw new Error(`${provider.label} userinfo fetch failed (${res.status})`);
  }
  const data = (await res.json()) as any;

  if (platform === "x") {
    return normalizeHandle(String(data?.data?.username || ""));
  }
  if (platform === "kick") {
    const user = Array.isArray(data?.data) ? data.data[0] : data?.data || data;
    return normalizeHandle(String(user?.name || user?.username || ""));
  }
  if (platform === "twitch") {
    const user = Array.isArray(data?.data) ? data.data[0] : null;
    return normalizeHandle(String(user?.login || ""));
  }
  if (platform === "github") {
    return normalizeHandle(String(data?.login || ""));
  }
  return "";
}

export const onRequestGet: PagesFunction<SocialClaimsEnv> = async ({ request, env }) => {
  const url = new URL(request.url);
  const state = (url.searchParams.get("state") || "").trim();
  const code = (url.searchParams.get("code") || "").trim();
  const oauthError = url.searchParams.get("error");

  if (oauthError) {
    return Response.redirect(
      `${url.origin}/claims?oauthError=${encodeURIComponent(oauthError)}`,
      302
    );
  }
  if (!state || !code) {
    return Response.redirect(`${url.origin}/claims?oauthError=missing_code_or_state`, 302);
  }

  const stateKey = `oauth_state:${state}`;
  const rawState = await env.IMAGES_KV.get(stateKey);
  if (!rawState) {
    return Response.redirect(`${url.origin}/claims?oauthError=state_expired`, 302);
  }
  // Consume state once to prevent replay
  await env.IMAGES_KV.delete(stateKey);

  let parsed: StoredOAuthState;
  try {
    parsed = JSON.parse(rawState) as StoredOAuthState;
  } catch {
    return Response.redirect(`${url.origin}/claims?oauthError=invalid_state`, 302);
  }

  if (!isSocialPlatform(parsed.platform)) {
    return Response.redirect(`${url.origin}/claims?oauthError=invalid_platform`, 302);
  }

  const provider = OAUTH_PROVIDERS[parsed.platform];
  const clientId = String(env[provider.clientIdEnv] || "");
  const clientSecret = String(env[provider.clientSecretEnv] || "");
  if (!clientId || !clientSecret) {
    return Response.redirect(`${url.origin}/claims?oauthError=oauth_not_configured`, 302);
  }

  try {
    const tokenParams = new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: parsed.redirectUri,
      client_id: clientId,
    });
    if (provider.usePkce) {
      tokenParams.set("code_verifier", parsed.codeVerifier);
    }

    const tokenHeaders: Record<string, string> = {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    };

    if (parsed.platform === "x") {
      tokenHeaders.Authorization = `Basic ${btoa(`${clientId}:${clientSecret}`)}`;
    } else {
      tokenParams.set("client_secret", clientSecret);
    }

    const tokenRes = await fetch(provider.tokenUrl, {
      method: "POST",
      headers: tokenHeaders,
      body: tokenParams.toString(),
    });
    if (!tokenRes.ok) {
      throw new Error(`Token exchange failed (${tokenRes.status})`);
    }
    const tokenJson = (await tokenRes.json()) as { access_token?: string };
    const accessToken = tokenJson.access_token;
    if (!accessToken) {
      throw new Error("Missing access_token in OAuth response");
    }

    const verifiedHandle = await fetchVerifiedHandle(parsed.platform, accessToken, clientId);
    if (!verifiedHandle) {
      throw new Error("Could not extract verified username");
    }

    const claimToken = randomUrlSafe(24);
    await env.IMAGES_KV.put(
      `oauth_claim:${claimToken}`,
      JSON.stringify({
        platform: parsed.platform,
        handle: verifiedHandle,
        wallet: parsed.wallet,
        verifiedAt: Date.now(),
      }),
      { expirationTtl: 3600 }
    );

    const dest = new URL(`${url.origin}/claims`);
    dest.searchParams.set("verified", "1");
    dest.searchParams.set("platform", parsed.platform);
    dest.searchParams.set("handle", verifiedHandle);
    dest.searchParams.set("claimToken", claimToken);
    return Response.redirect(dest.toString(), 302);
  } catch (err: any) {
    return Response.redirect(
      `${url.origin}/claims?oauthError=${encodeURIComponent(err?.message || "oauth_failed")}`,
      302
    );
  }
};
