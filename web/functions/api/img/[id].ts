interface Env {
  IMAGES_KV: KVNamespace;
}

export const onRequestGet: PagesFunction<Env> = async ({ params, env }) => {
  const id = String(params.id || "").replace(/[^a-f0-9]/gi, "");
  if (!id || id.length > 32) {
    return new Response("Not found", { status: 404 });
  }
  const { value, metadata } = await env.IMAGES_KV.getWithMetadata<{ mime?: string }>(
    `img:${id}`,
    "arrayBuffer"
  );
  if (!value) {
    return new Response("Not found", { status: 404 });
  }
  return new Response(value, {
    headers: {
      "Content-Type": metadata?.mime || "image/webp",
      "Cache-Control": "public, max-age=31536000, immutable",
      "Access-Control-Allow-Origin": "*",
    },
  });
};
