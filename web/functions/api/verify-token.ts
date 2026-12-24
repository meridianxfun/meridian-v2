interface Env {
  ASSETS: Fetcher;
}

const ADDR_RE = /^0x[a-fA-F0-9]{40}$/;
const COMPILER_VERSION = "v0.8.24+commit.e11b9ed9";
const CONTRACT_NAME = "src/DeepToken.sol:DeepToken";

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  try {
    const body = (await request.json()) as { address?: string };
    const address = String(body?.address || "").trim();
    if (!ADDR_RE.test(address)) {
      return Response.json({ error: "Invalid token address" }, { status: 400 });
    }

    const assetRes = await env.ASSETS.fetch(new URL("/deep-token-std-input.json", request.url));
    if (!assetRes.ok) {
      return Response.json({ error: "Standard input asset missing" }, { status: 500 });
    }
    const standardInput = await assetRes.text();

    const form = new FormData();
    form.append("compiler_version", COMPILER_VERSION);
    form.append("contract_name", CONTRACT_NAME);
    form.append("autodetect_constructor_args", "true");
    form.append("license_type", "mit");
    form.append(
      "files[0]",
      new Blob([standardInput], { type: "application/json" }),
      "input.json"
    );

    const verifyRes = await fetch(
      `https://explorer.inkonchain.com/api/v2/smart-contracts/${address}/verification/via/standard-input`,
      { method: "POST", body: form }
    );
    const text = await verifyRes.text();
    let parsed: unknown = text;
    try {
      parsed = JSON.parse(text);
    } catch {}

    return Response.json(
      { ok: verifyRes.ok, status: verifyRes.status, result: parsed },
      { status: verifyRes.ok ? 200 : 502, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err: any) {
    return Response.json(
      { error: err?.message || "Verification request failed" },
      { status: 500 }
    );
  }
};
