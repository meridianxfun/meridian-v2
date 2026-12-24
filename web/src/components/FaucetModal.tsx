import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { X, ShieldCheck, Copy, Check, ExternalLink, Search, Plus } from "lucide-react";
import { useDeployment } from "../hooks/useLaunchpadData";
import { getPairTicker } from "../config/stocks";
import { StockBadge, shortAddr } from "./Brand";

export function FaucetModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { deployment } = useDeployment();
  const [copied, setCopied] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [cat, setCat] = useState<"all" | "stock" | "crypto">("all");

  const anchorList = useMemo(() => {
    if (!deployment) return [];
    const q = query.trim().toLowerCase();
    return Object.values(deployment.anchors).filter((a: any) => {
      const c = a.category || "stock";
      if (cat !== "all" && c !== cat) return false;
      if (!q) return true;
      return (
        a.symbol.toLowerCase().includes(q) ||
        (a.xSymbol || "").toLowerCase().includes(q) ||
        a.name.toLowerCase().includes(q) ||
        a.address.toLowerCase().includes(q)
      );
    });
  }, [deployment, query, cat]);

  if (!open) return null;

  const copyAddr = (addr: string) => {
    navigator.clipboard.writeText(addr);
    setCopied(addr);
    setTimeout(() => setCopied(null), 1500);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B0D12]/40 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-3xl bg-white border border-[#E2E4EA] p-6 shadow-2xl max-h-[84vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            <h3 className="text-base font-bold text-[#0B0D12]">Verified Ink Mainnet Pairs</h3>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-full text-[#6B7280] hover:text-[#0B0D12] hover:bg-black/5 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-[#525866] mb-3">
          Every MERIDIAN Uniswap V4 pool and MeridianX leveraged vault settles directly against official ERC-20 contracts on Ink Mainnet (57073).
        </p>

        <div className="flex items-center gap-2 mb-3">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-[#8A909E] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search ticker, name or address..."
              className="w-full h-9 pl-8 pr-3 rounded-xl bg-[#F8F9FA] border border-[#E6E7EC] text-xs text-[#0B0D12] placeholder:text-[#8A909E] focus:outline-none focus:border-[#0B0D12]"
            />
          </div>
          <div className="inline-flex p-0.5 rounded-xl bg-[#F3F4F6] shrink-0">
            {(
              [
                ["all", "All"],
                ["stock", "xStocks"],
                ["crypto", "Crypto"],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setCat(k)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition ${
                  cat === k ? "bg-[#0B0D12] text-white" : "text-[#525866] hover:text-[#0B0D12]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2 overflow-y-auto pr-1">
          {anchorList.map((a: any) => (
            <div
              key={a.symbol}
              className="flex items-center justify-between px-3.5 py-2.5 rounded-2xl bg-[#F8F9FA] border border-[#ECEEF2]"
            >
              <div className="flex items-center gap-3 min-w-0">
                <StockBadge symbol={a.symbol} size="sm" />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#0B0D12] truncate">
                    {getPairTicker(a.symbol)} · <span className="text-[#6B7280] font-normal">{a.name}</span>
                  </div>
                  <div className="text-[11px] font-mono text-[#6B7280]">{shortAddr(a.address)}</div>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <Link
                  to={`/create?anchor=${a.symbol}`}
                  onClick={onClose}
                  title={`Launch a coin paired with ${getPairTicker(a.symbol)}`}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#0B0D12] hover:bg-emerald-700 text-white text-[10px] font-semibold transition"
                >
                  <Plus className="w-3 h-3" />
                  Launch
                </Link>
                <button
                  type="button"
                  onClick={() => copyAddr(a.address)}
                  title="Copy contract address"
                  className="p-1.5 rounded-lg bg-white hover:bg-[#F3F4F6] border border-[#E6E7EC] text-[#525866] hover:text-[#0B0D12] transition"
                >
                  {copied === a.address ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
                <a
                  href={`https://explorer.inkonchain.com/token/${a.address}`}
                  target="_blank"
                  rel="noreferrer"
                  title="View on Ink Explorer"
                  className="p-1.5 rounded-lg bg-white hover:bg-[#F3F4F6] border border-[#E6E7EC] text-emerald-700 transition"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
