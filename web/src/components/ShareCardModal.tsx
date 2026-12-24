import { useEffect, useRef, useState } from "react";
import { Download, Share2, X } from "lucide-react";
import type { TokenItem } from "../hooks/useLaunchpadData";
import { formatUsd } from "./Brand";

interface ShareCardModalProps {
  token: TokenItem;
  userBalance?: number;
  onClose: () => void;
}

function fmtCompact(n: number) {
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return n.toFixed(0);
}

export function ShareCardModal({ token, userBalance = 0, onClose }: ShareCardModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [dataUrl, setDataUrl] = useState<string>("");

  const burnPct = token.totalSupply > 0 ? (token.totalTokensBurned / token.totalSupply) * 100 : 0;
  const userValueUsd = userBalance * token.priceUsd;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const W = 1200;
    const H = 675;
    canvas.width = W;
    canvas.height = H;

    // Obsidian Swiss-editorial background
    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, "#0B0D12");
    grad.addColorStop(0.55, "#0E161D");
    grad.addColorStop(1, "#06211B");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Subtle emerald glow
    const rad = ctx.createRadialGradient(W * 0.85, H * 0.2, 10, W * 0.85, H * 0.2, 420);
    rad.addColorStop(0, "rgba(16, 185, 129, 0.26)");
    rad.addColorStop(1, "rgba(16, 185, 129, 0)");
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, W, H);

    // Hairline architectural border
    ctx.strokeStyle = "rgba(255,255,255,0.14)";
    ctx.lineWidth = 2;
    ctx.strokeRect(32, 32, W - 64, H - 64);

    // Top brand header
    ctx.fillStyle = "#10B981";
    ctx.font = "600 18px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.fillText("MERIDIAN · INK MAINNET · UNISWAP V4", 72, 92);

    ctx.fillStyle = "rgba(255,255,255,0.55)";
    ctx.font = "500 18px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.textAlign = "right";
    ctx.fillText("meridianx.fun", W - 72, 92);
    ctx.textAlign = "left";

    // Main token title
    ctx.fillStyle = "#FFFFFF";
    ctx.font = "700 88px Georgia, 'Times New Roman', serif";
    ctx.fillText(`$${token.symbol}`, 72, 235);

    ctx.fillStyle = "rgba(255,255,255,0.68)";
    ctx.font = "500 28px system-ui, -apple-system, sans-serif";
    ctx.fillText(`${token.name} · Paired with ${token.anchorSymbol}`, 72, 286);

    // 3 Stat blocks
    const stats = [
      { label: "MARKET CAP", val: formatUsd(token.fdvUsd), color: "#FFFFFF" },
      { label: "24H VOLUME", val: formatUsd(token.volume24hUsd), color: "#10B981" },
      {
        label: "PERMANENTLY BURNED",
        val: `${fmtCompact(token.totalTokensBurned)} (${burnPct.toFixed(2)}%)`,
        color: "#FB923C",
      },
    ];

    stats.forEach((s, idx) => {
      const x = 72 + idx * 360;
      const y = 395;
      ctx.strokeStyle = "rgba(255,255,255,0.16)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x, y - 34);
      ctx.lineTo(x + 320, y - 34);
      ctx.stroke();

      ctx.fillStyle = "rgba(255,255,255,0.55)";
      ctx.font = "600 16px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.fillText(s.label, x, y);

      ctx.fillStyle = s.color;
      ctx.font = "700 38px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.fillText(s.val, x, y + 52);
    });

    // Optional user position badge
    if (userBalance > 0) {
      ctx.fillStyle = "rgba(16,185,129,0.16)";
      ctx.fillRect(72, 505, 520, 62);
      ctx.strokeStyle = "rgba(16,185,129,0.45)";
      ctx.strokeRect(72, 505, 520, 62);
      ctx.fillStyle = "#34D399";
      ctx.font = "700 22px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.fillText(
        `HOLDING: ${fmtCompact(userBalance)} $${token.symbol} (${formatUsd(userValueUsd)})`,
        94,
        544
      );
    }

    // Footer CA
    ctx.fillStyle = "rgba(255,255,255,0.45)";
    ctx.font = "500 16px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.fillText(`CA: ${token.address}`, 72, H - 58);

    ctx.textAlign = "right";
    ctx.fillStyle = "#FFFFFF";
    ctx.font = "600 18px system-ui, -apple-system, sans-serif";
    ctx.fillText("@Meridianfun", W - 72, H - 58);
    ctx.textAlign = "left";

    setDataUrl(canvas.toDataURL("image/png"));
  }, [token, userBalance, userValueUsd, burnPct]);

  const handleDownload = () => {
    if (!dataUrl) return;
    const a = document.createElement("a");
    a.href = dataUrl;
    a.download = `meridian-${token.symbol.toLowerCase()}-card.png`;
    a.click();
  };

  const shareText = encodeURIComponent(
    `Trading $${token.symbol} on @Meridianfun (@inkonchain)\n\n• MCAP: ${formatUsd(
      token.fdvUsd
    )}\n• 24h Vol: ${formatUsd(token.volume24hUsd)}\n• Burned: ${fmtCompact(
      token.totalTokensBurned
    )} (${burnPct.toFixed(2)}%)\n\nhttps://meridianx.fun/tokens/${token.address}`
  );

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-2xl rounded-3xl bg-white border border-[#E2E4EA] p-5 sm:p-6 space-y-4 shadow-xl">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-serif text-xl text-[#0B0D12]">Share ${token.symbol} Card</h3>
            <p className="text-xs text-[#6B7280]">Download HD PNG or post directly to X</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full hover:bg-[#F3F4F6] text-[#525866] transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <canvas
          ref={canvasRef}
          className="w-full rounded-2xl border border-[#E6E7EC] shadow-sm aspect-[16/9]"
        />

        <div className="flex flex-wrap items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-white border border-[#E2E4EA] hover:border-[#0B0D12] text-xs font-semibold text-[#0B0D12] transition"
          >
            <Download className="w-3.5 h-3.5" />
            Download PNG
          </button>
          <a
            href={`https://x.com/intent/tweet?text=${shareText}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-[#0B0D12] hover:bg-[#1F2430] text-white text-xs font-semibold transition"
          >
            <Share2 className="w-3.5 h-3.5" />
            Share on X
          </a>
        </div>
      </div>
    </div>
  );
}
