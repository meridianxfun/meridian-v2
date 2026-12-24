interface Env {
  IMAGES_KV: KVNamespace;
}

const ALLOWED_MIMES = new Set(["image/webp", "image/png", "image/jpeg"]);
const MAX_BYTES = 350_000; // 350 KB cap (plenty for 512x512 HD WebP/JPEG/PNG)

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  try {
    const body = (await request.json()) as { dataUrl?: string };
    const dataUrl = String(body?.dataUrl || "");
    const match = dataUrl.match(/^data:(image\/(?:webp|png|jpeg));base64,([A-Za-z0-9+/=]+)$/);
    if (!match) {
      return Response.json({ error: "Invalid image format" }, { status: 400 });
    }
    const mime = match[1];
    const b64 = match[2];
    if (!ALLOWED_MIMES.has(mime)) {
      return Response.json({ error: "Unsupported MIME type" }, { status: 400 });
    }

    const binStr = atob(b64);
    if (binStr.length > MAX_BYTES) {
      return Response.json({ error: "Image too large (max 350 KB)" }, { status: 413 });
    }
    const bytes = new Uint8Array(binStr.length);
    for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);

    const hashBuf = await crypto.subtle.digest("SHA-256", bytes);
    const id = Array.from(new Uint8Array(hashBuf).slice(0, 8))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");

    await env.IMAGES_KV.put(`img:${id}`, bytes.buffer, {
      metadata: { mime },
    });

    const origin = new URL(request.url).origin;
    return Response.json({
      id,
      url: `${origin}/api/img/${id}`,
    });
  } catch (err: any) {
    return Response.json({ error: err?.message || "Upload failed" }, { status: 500 });
  }
};
