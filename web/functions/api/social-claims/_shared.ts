export type SocialPlatform = "x" | "kick" | "twitch" | "github";

export interface SocialClaimsEnv {
  IMAGES_KV: KVNamespace;
  X_CLIENT_ID?: string;
  X_CLIENT_SECRET?: string;
  KICK_CLIENT_ID?: string;
  KICK_CLIENT_SECRET?: string;
  TWITCH_CLIENT_ID?: string;
  TWITCH_CLIENT_SECRET?: string;
  GITHUB_CLIENT_ID?: string;
  GITHUB_CLIENT_SECRET?: string;
}

export interface OAuthProviderConfig {
  platform: SocialPlatform;
  label: string;
  authorizeUrl: string;
  tokenUrl: string;
  userInfoUrl: string;
  scope: string;
  usePkce: boolean;
  clientIdEnv: keyof SocialClaimsEnv;
  clientSecretEnv: keyof SocialClaimsEnv;
}

export const OAUTH_PROVIDERS: Record<SocialPlatform, OAuthProviderConfig> = {
  x: {
    platform: "x",
    label: "X",
    authorizeUrl: "https://x.com/i/oauth2/authorize",
    tokenUrl: "https://api.x.com/2/oauth2/token",
    userInfoUrl: "https://api.x.com/2/users/me",
    scope: "users.read tweet.read",
    usePkce: true,
    clientIdEnv: "X_CLIENT_ID",
    clientSecretEnv: "X_CLIENT_SECRET",
  },
  kick: {
    platform: "kick",
    label: "Kick",
    authorizeUrl: "https://id.kick.com/oauth/authorize",
    tokenUrl: "https://id.kick.com/oauth/token",
    userInfoUrl: "https://api.kick.com/public/v1/users",
    scope: "user:read",
    usePkce: true,
    clientIdEnv: "KICK_CLIENT_ID",
    clientSecretEnv: "KICK_CLIENT_SECRET",
  },
  twitch: {
    platform: "twitch",
    label: "Twitch",
    authorizeUrl: "https://id.twitch.tv/oauth2/authorize",
    tokenUrl: "https://id.twitch.tv/oauth2/token",
    userInfoUrl: "https://api.twitch.tv/helix/users",
    scope: "user:read:email",
    usePkce: false,
    clientIdEnv: "TWITCH_CLIENT_ID",
    clientSecretEnv: "TWITCH_CLIENT_SECRET",
  },
  github: {
    platform: "github",
    label: "GitHub",
    authorizeUrl: "https://github.com/login/oauth/authorize",
    tokenUrl: "https://github.com/login/oauth/access_token",
    userInfoUrl: "https://api.github.com/user",
    scope: "read:user",
    usePkce: false,
    clientIdEnv: "GITHUB_CLIENT_ID",
    clientSecretEnv: "GITHUB_CLIENT_SECRET",
  },
};

export const ADDR_RE = /^0x[a-fA-F0-9]{40}$/;
export const HANDLE_RE = /^[a-zA-Z0-9_.-]{1,39}$/;

export function isSocialPlatform(v: string): v is SocialPlatform {
  return v === "x" || v === "kick" || v === "twitch" || v === "github";
}

export function normalizeHandle(raw: string): string {
  return raw.trim().replace(/^@+/, "").toLowerCase();
}

export function randomUrlSafe(byteLength = 32): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return base64UrlEncode(bytes);
}

export function base64UrlEncode(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export async function sha256Base64Url(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const hash = await crypto.subtle.digest("SHA-256", data);
  return base64UrlEncode(new Uint8Array(hash));
}

export function getConfiguredProviders(env: SocialClaimsEnv): Record<SocialPlatform, boolean> {
  return {
    x: Boolean(env.X_CLIENT_ID),
    kick: Boolean(env.KICK_CLIENT_ID),
    twitch: Boolean(env.TWITCH_CLIENT_ID),
    github: Boolean(env.GITHUB_CLIENT_ID),
  };
}
