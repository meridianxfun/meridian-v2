import {
  ADDR_RE,
  OAUTH_PROVIDERS,
  isSocialPlatform,
  randomUrlSafe,
  sha256Base64Url,
  type SocialClaimsEnv,
} from "./_shared";

export const onRequestGet: PagesFunction<SocialClaimsEnv> = async ({ request, env }) => {
  const url = new URL(request.url);
  const rawPlatform = (url.searchParams.get("platform") || "").toLowerCase();
  const wallet = (url.searchParams.get("wallet") || "").trim();

  if (!isSocialPlatform(rawPlatform)) {
    return Response.json(
      { error: "Invalid platform. Expected x, kick, twitch, or github." },
      { status: 400 }
    );
  }
  if (wallet && !ADDR_RE.test(wallet)) {
    return Response.json({ error: "Invalid wallet address." }, { status: 400 });
  }

  const provider = OAUTH_PROVIDERS[rawPlatform];
  const clientId = env[provider.clientIdEnv] as string | undefined;

  if (!clientId) {
    return Response.json(
      {
        error: "oauth_not_configured",
        platform: rawPlatform,
        message: `${provider.label} OAuth is not configured yet on this deployment. Add ${provider.clientIdEnv} & ${provider.clientSecretEnv} in Cloudflare Pages Secrets, or use EIP-191 wallet proof verification.`,
      },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }

  const state = randomUrlSafe(24);
  const codeVerifier = randomUrlSafe(48);
  const redirectUri = `${url.origin}/api/social-claims/callback`;

  await env.IMAGES_KV.put(
    `oauth_state:${state}`,
    JSON.stringify({
      platform: rawPlatform,
      wallet: wallet ? wallet.toLowerCase() : "",
      codeVerifier,
      redirectUri,
      createdAt: Date.now(),
    }),
    { expirationTtl: 600 }
  );

  const authUrl = new URL(provider.authorizeUrl);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("client_id", clientId);
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("scope", provider.scope);
  authUrl.searchParams.set("state", state);

  if (provider.usePkce) {
    const codeChallenge = await sha256Base64Url(codeVerifier);
    authUrl.searchParams.set("code_challenge", codeChallenge);
    authUrl.searchParams.set("code_challenge_method", "S256");
  }

  return Response.redirect(authUrl.toString(), 302);
};
