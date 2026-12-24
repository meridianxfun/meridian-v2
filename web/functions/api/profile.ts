interface Env {
  IMAGES_KV: KVNamespace;
}

interface StoredProfile {
  address: string;
  name: string;
  handle: string;
  bio: string;
  avatarUrl: string;
  updatedAt: number;
}

const ADDR_RE = /^0x[a-fA-F0-9]{40}$/;

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const url = new URL(request.url);
  const rawAddr = (url.searchParams.get("address") || "").trim();
  if (!ADDR_RE.test(rawAddr)) {
    return Response.json({ error: "Invalid address" }, { status: 400 });
  }
  const key = `profile:${rawAddr.toLowerCase()}`;
  const raw = await env.IMAGES_KV.get(key);
  if (!raw) {
    return Response.json({ profile: null }, { headers: { "Cache-Control": "no-store" } });
  }
  try {
    return Response.json(
      { profile: JSON.parse(raw) as StoredProfile },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch {
    return Response.json({ profile: null }, { headers: { "Cache-Control": "no-store" } });
  }
};

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  try {
    const body = (await request.json()) as Partial<StoredProfile>;
    const rawAddr = String(body?.address || "").trim();
    if (!ADDR_RE.test(rawAddr)) {
      return Response.json({ error: "Invalid address" }, { status: 400 });
    }
    const name = String(body?.name || "").trim().slice(0, 32);
    const handle = String(body?.handle || "")
      .trim()
      .replace(/^@+/, "")
      .replace(/[^a-zA-Z0-9_.-]/g, "")
      .slice(0, 20);
    const bio = String(body?.bio || "").trim().slice(0, 140);
    const rawAvatar = String(body?.avatarUrl || "").trim();
    const avatarUrl =
      rawAvatar.startsWith("https://") || rawAvatar.startsWith("/api/img/")
        ? rawAvatar.slice(0, 300)
        : "";

    const profile: StoredProfile = {
      address: rawAddr.toLowerCase(),
      name,
      handle,
      bio,
      avatarUrl,
      updatedAt: Date.now(),
    };

    await env.IMAGES_KV.put(`profile:${profile.address}`, JSON.stringify(profile));
    return Response.json({ profile });
  } catch (err: any) {
    return Response.json({ error: err?.message || "Failed to save profile" }, { status: 500 });
  }
};
