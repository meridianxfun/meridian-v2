import { X, Wallet, ShieldCheck, ExternalLink, Mail } from "lucide-react";
import { useWallet } from "../context/WalletContext";
import { OnyxWordmark } from "./Brand";

export function ConnectModal() {
  const {
    showConnectModal,
    setShowConnectModal,
    providers,
    connect,
    isConnecting,
    privyEnabled,
    loginWithPrivy,
  } = useWallet();

  if (!showConnectModal) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B0D12]/40 backdrop-blur-sm p-4"
      onClick={() => setShowConnectModal(false)}
    >
      <div
        className="w-full max-w-sm rounded-3xl bg-white border border-[#E2E4EA] p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-5">
          <OnyxWordmark className="text-sm" />
          <button
            onClick={() => setShowConnectModal(false)}
            className="p-1.5 rounded-full text-[#6B7280] hover:text-[#0B0D12] hover:bg-black/5 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <h3 className="text-base font-bold text-[#0B0D12] mb-1">Connect wallet</h3>
        <p className="text-xs text-[#525866] mb-4">
          Connect to Ink Mainnet (57073) to launch coins, trade xStock pools, and mint MeridianX vaults.
        </p>

        <div className="space-y-2">
          {privyEnabled && (
            <button
              type="button"
              onClick={loginWithPrivy}
              className="w-full flex items-center justify-between px-4 py-3 rounded-2xl swiss-btn-primary text-sm font-semibold mb-1"
            >
              <span className="flex items-center gap-2.5">
                <Mail className="w-4 h-4" />
                Email / Social (Privy)
              </span>
              <span className="text-[11px] font-medium bg-white/15 px-2 py-0.5 rounded-full">
                Embedded Wallet
              </span>
            </button>
          )}
          {providers.length > 0 ? (
            providers.map((w) => (
              <button
                key={w.info.uuid}
                disabled={isConnecting}
                onClick={() => connect(w.provider)}
                className="w-full flex items-center justify-between px-4 py-3 rounded-2xl bg-[#F8F9FA] hover:bg-[#F1F3F5] border border-[#E6E7EC] text-sm font-semibold text-[#0B0D12] transition"
              >
                <span className="flex items-center gap-3">
                  {w.info.icon ? (
                    <img src={w.info.icon} alt={w.info.name} className="w-6 h-6 rounded-lg" />
                  ) : (
                    <Wallet className="w-5 h-5 text-emerald-600" />
                  )}
                  {w.info.name}
                </span>
                <span className="text-[11px] font-medium text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
                  Detected
                </span>
              </button>
            ))
          ) : (
            <button
              disabled={isConnecting}
              onClick={() => connect()}
              className="w-full flex items-center justify-between px-4 py-3 rounded-2xl swiss-btn-primary text-sm font-semibold"
            >
              <span className="flex items-center gap-2.5">
                <Wallet className="w-4 h-4" />
                Browser Wallet (MetaMask / Rabby)
              </span>
              <ExternalLink className="w-3.5 h-3.5 opacity-70" />
            </button>
          )}
        </div>

        <div className="mt-4 pt-4 border-t border-[#ECEEF2] flex items-center gap-2 text-[11px] text-[#6B7280]">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
          <span>Automatically adds & switches to Ink Mainnet (57073).</span>
        </div>
      </div>
    </div>
  );
}
