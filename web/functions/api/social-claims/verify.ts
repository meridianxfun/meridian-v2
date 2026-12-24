import { verifyMessage, type Address, type Hex } from "viem";
import {
  ADDR_RE,
  HANDLE_RE,
  getConfiguredProviders,
  isSocialPlatform,
  normalizeHandle,
  type SocialClaimsEnv,
  type SocialPlatform,
} from "./_shared";

interface ClaimBindingRecord {
  platform: SocialPlatform;
  handle: string;
  wallet: string;
  status: "oauth_verified" | "signature_verified_pending_oauth";
  signature: string;
  message: string;
  updatedAt: number;
}

export const onRequestGet: PagesFunction<SocialClaimsEnv> = async ({ request, env }) => {
  const url = new URL(request.url);
  const rawPlatform = (url.searchParams.get("platform") || "").toLowerCase();
  const rawHandle = normalizeHandle(url.searchParams.get("handle") || "");

  const providers = getConfiguredProviders(env);

  if (!rawPlatform || !rawHandle) {
    return Response.json(
      { providers, claim: null },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  if (!isSocialPlatform(rawPlatform) || !HANDLE_RE.test(rawHandle)) {
    return Response.json({ error: "Invalid platform or handle" }, { status: 400 });
  }

  const raw = await env.IMAGES_KV.get(`social_claim:${rawPlatform}:${rawHandle}`);
  if (!raw) {
    return Response.json(
      { providers, claim: null },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    return Response.json(
      { providers, claim: JSON.parse(raw) as ClaimBindingRecord },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch {
    return Response.json(
      { providers, claim: null },
      { headers: { "Cache-Control": "no-store" } }
    );
  }
};

export const onRequestPost: PagesFunction<SocialClaimsEnv> = async ({ request, env }) => {
  try {
    const body = (await request.json()) as {
      platform?: string;
      handle?: string;
      wallet?: string;
      message?: string;
      signature?: string;
      claimToken?: string;
    };

    const platform = String(body.platform || "").toLowerCase();
    const handle = normalizeHandle(String(body.handle || ""));
    const wallet = String(body.wallet || "").trim();
    const message = String(body.message || "");
    const signature = String(body.signature || "").trim();
    const claimToken = String(body.claimToken || "").trim();

    if (!isSocialPlatform(platform)) {
      return Response.json({ error: "Invalid platform" }, { status: 400 });
    }
    if (!HANDLE_RE.test(handle)) {
      return Response.json({ error: "Invalid social handle" }, { status: 400 });
    }
    if (!ADDR_RE.test(wallet)) {
      return Response.json({ error: "Invalid wallet address" }, { status: 400 });
    }
    if (!message || !signature.startsWith("0x")) {
      return Response.json({ error: "Missing signed message or signature" }, { status: 400 });
    }

    // Verify EIP-191 wallet ownership signature cryptographically
    const validSig = await verifyMessage({
      address: wallet as Address,
      message,
      signature: signature as Hex,
    });
    if (!validSig) {
      return Response.json({ error: "Invalid EIP-191 wallet signature" }, { status: 401 });
    }

    // Check if an OAuth-verified session token matches this exact platform & handle
    let status: ClaimBindingRecord["status"] = "signature_verified_pending_oauth";
    if (claimToken) {
      const oauthRaw = await env.IMAGES_KV.get(`oauth_claim:${claimToken}`);
      if (oauthRaw) {
        try {
          const oauthData = JSON.parse(oauthRaw) as { platform: string; handle: string };
          if (oauthData.platform === platform && normalizeHandle(oauthData.handle) === handle) {
            status = "oauth_verified";
            await env.IMAGES_KV.delete(`oauth_claim:${claimToken}`);
          }
        } catch {}
      }
    }

    const record: ClaimBindingRecord = {
      platform,
      handle,
      wallet: wallet.toLowerCase(),
      status,
      signature,
      message,
      updatedAt: Date.now(),
    };

    await env.IMAGES_KV.put(`social_claim:${platform}:${handle}`, JSON.stringify(record));

    return Response.json(
      { ok: true, claim: record },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err: any) {
    return Response.json(
      { error: err?.message || "Failed to verify claim" },
      { status: 500 }
    );
  }
};
