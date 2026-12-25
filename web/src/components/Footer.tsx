import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, X } from "lucide-react";
import { useDeployment } from "../hooks/useLaunchpadData";
import { getExplorerUrl } from "../config/chains";
import { useWallet } from "../context/WalletContext";
import { useLanguage } from "../context/LanguageContext";

type LegalKey = "terms" | "privacy" | "risk" | "takedown" | null;

const LEGAL_CONTENT: Record<Exclude<LegalKey, null>, { title: string; body: string }> = {
  terms: {
    title: "Terms of Use",
    body: "MERIDIAN is a noncustodial open web interface for interacting with permissionless smart contracts deployed on Ink Mainnet. You retain full custody and sole responsibility for your private keys, transactions, and compliance with applicable local laws. All smart-contract interactions are irreversible once confirmed on-chain.",
  },
  privacy: {
    title: "Privacy Policy",
    body: "MERIDIAN does not require account registration, does not custody user funds, and does not collect private keys or personal identifying documents. Standard public blockchain data (wallet addresses, token launches, and on-chain swaps) is publicly visible on Ink Mainnet.",
  },
  risk: {
    title: "Risk Disclosure",
    body: "Permissionless tokens and leveraged vaults are highly volatile and may lose all value or become illiquid. Tokens launched via MERIDIAN are created independently by third-party deployers. Listing or ranking on this interface is not an endorsement or investment advice.",
  },
  takedown: {
    title: "Takedown & Compliance Requests",
    body: "Because MERIDIAN smart contracts are permissionless and immutable on Ink Mainnet, on-chain contracts cannot be altered or reversed. Requests regarding frontend display or intellectual property concerns can be submitted through our official channels with verifiable documentation.",
  },
};

export function Footer() {
  const { deployment } = useDeployment();
  const { selectedChainId } = useWallet();
  const { t } = useLanguage();
  const [legalModal, setLegalModal] = useState<LegalKey>(null);

  const factoryUrl = deployment?.deepFactory
    ? getExplorerUrl(selectedChainId, "address", deployment.deepFactory)
    : "https://explorer.inkonchain.com";
  const vaultFactoryUrl = deployment?.deepXVaultFactory
    ? getExplorerUrl(selectedChainId, "address", deployment.deepXVaultFactory)
    : "https://explorer.inkonchain.com";

  return (
    <>
      <footer className="relative z-10 border-t border-[#E6E7EC] bg-[#FAFAF8] text-[#0B0D12]">
        <div className="max-w-6xl mx-auto px-5 sm:px-6 pt-12 pb-28 md:pb-14 space-y-10">
          {/* Columns Grid (2-col on mobile, 3-col on desktop matching reference) */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-8 gap-y-10">
            {/* Launchpad */}
            <div className="space-y-3">
              <h3 className="text-sm font-semibold text-[#0B0D12]">{t("Launchpad", "发射台")}</h3>
              <ul className="space-y-2.5 text-sm text-[#4B5563]">
                <li>
                  <Link to="/create" className="hover:text-[#0B0D12] transition">
                    {t("Create a token", "创建代币")}
                  </Link>
                </li>
                <li>
                  <Link to="/tokens" className="hover:text-[#0B0D12] transition">
                    {t("Launches", "代币市场")}
                  </Link>
                </li>
                <li>
                  <Link to="/swap" className="hover:text-[#0B0D12] transition">
                    {t("Swap", "极速兑换")}
                  </Link>
                </li>
                <li>
                  <Link to="/perps" className="hover:text-[#0B0D12] transition">
                    {t("Perps Terminal", "永续合约 (Perps)")}
                  </Link>
                </li>
                <li>
                  <Link to="/pools" className="hover:text-[#0B0D12] transition">
                    {t("Add Liquidity (LP)", "添加流动性 (LP)")}
                  </Link>
                </li>
                <li>
                  <Link to="/tools" className="hover:text-[#0B0D12] transition">
                    {t("On-Chain Tools", "链上工具箱")}
                  </Link>
                </li>
                <li>
                  <Link to="/deepx" className="hover:text-[#0B0D12] transition">
                    {t("MeridianX Vaults", "MeridianX 杠杆金库")}
                  </Link>
                </li>
                <li>
                  <Link to="/wallet" className="hover:text-[#0B0D12] transition">
                    {t("MERIDIAN Wallet", "MERIDIAN 钱包")}
                  </Link>
                </li>
                <li>
                  <Link to="/mint" className="hover:text-[#0B0D12] transition">
                    {t("Genesis Pass", "创世通行证")}
                  </Link>
                </li>
                <li>
                  <Link to="/profile" className="hover:text-[#0B0D12] transition">
                    {t("Profile", "我的资产")}
                  </Link>
                </li>
              </ul>
            </div>

            {/* Resources */}
            <div className="space-y-3">
              <h3 className="text-sm font-semibold text-[#0B0D12]">{t("Resources", "资源")}</h3>
              <ul className="space-y-2.5 text-sm text-[#4B5563]">
                <li>
                  <Link to="/flywheel" className="hover:text-[#0B0D12] transition">
                    {t("Flywheel", "飞轮机制")}
                  </Link>
                </li>
                <li>
                  <Link to="/analytics" className="hover:text-[#0B0D12] transition">
                    {t("Protocol Analytics", "协议数据看板")}
                  </Link>
                </li>
                <li>
                  <Link to="/docs" className="hover:text-[#0B0D12] transition">
                    {t("Docs", "协议文档")}
                  </Link>
                </li>
                <li>
                  <Link to="/docs/roadmap" className="hover:text-[#0B0D12] transition">
                    {t("Roadmap ($MRDN)", "路线图 ($MRDN)")}
                  </Link>
                </li>
                <li>
                  <a
                    href="https://explorer.inkonchain.com"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 hover:text-[#0B0D12] transition"
                  >
                    {t("Explorer", "区块浏览器")} <ArrowUpRight className="w-3.5 h-3.5 opacity-70" />
                  </a>
                </li>
                <li>
                  <a
                    href={factoryUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 hover:text-[#0B0D12] transition"
                  >
                    {t("Factory Contract", "工厂合约")} <ArrowUpRight className="w-3.5 h-3.5 opacity-70" />
                  </a>
                </li>
                <li>
                  <a
                    href={vaultFactoryUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 hover:text-[#0B0D12] transition"
                  >
                    {t("Vaults Contract", "金库合约")} <ArrowUpRight className="w-3.5 h-3.5 opacity-70" />
                  </a>
                </li>
                <li>
                  <a
                    href="https://inkonchain.com"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 hover:text-[#0B0D12] transition"
                  >
                    {t("Ink Network", "Ink 网络")} <ArrowUpRight className="w-3.5 h-3.5 opacity-70" />
                  </a>
                </li>
                <li>
                  <a
                    href="https://github.com/meridianxfun/meridian"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 hover:text-[#0B0D12] transition"
                  >
                    GitHub <ArrowUpRight className="w-3.5 h-3.5 opacity-70" />
                  </a>
                </li>
              </ul>
            </div>

            {/* Legal */}
            <div className="space-y-3 col-span-2 sm:col-span-1">
              <h3 className="text-sm font-semibold text-[#0B0D12]">{t("Legal", "法律声明")}</h3>
              <ul className="space-y-2.5 text-sm text-[#4B5563]">
                <li>
                  <button type="button" onClick={() => setLegalModal("terms")} className="hover:text-[#0B0D12] transition">
                    {t("Terms of Use", "使用条款")}
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => setLegalModal("privacy")} className="hover:text-[#0B0D12] transition">
                    {t("Privacy Policy", "隐私政策")}
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => setLegalModal("risk")} className="hover:text-[#0B0D12] transition">
                    {t("Risk Disclosure", "风险提示")}
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => setLegalModal("takedown")} className="hover:text-[#0B0D12] transition">
                    {t("Takedown Requests", "合规与下架申请")}
                  </button>
                </li>
              </ul>
            </div>
          </div>

          {/* Copyright + GitHub / Follow on X Pills */}
          <div className="pt-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-t border-[#ECEEF2]">
            <p className="text-xs sm:text-sm text-[#4B5563]">{t("© 2026 MERIDIAN. All rights reserved.", "© 2026 MERIDIAN. 保留所有权利。")}</p>
            <div className="flex items-center gap-2.5">
              <a
                href="https://github.com/meridianxfun/meridian"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white border border-[#E2E4EA] hover:border-[#0B0D12]/30 text-xs font-semibold text-[#0B0D12] transition"
              >
                <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 fill-current">
                  <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
                </svg>
                GitHub
              </a>
              <a
                href="https://x.com/Meridianfun"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white border border-[#E2E4EA] hover:border-[#0B0D12]/30 text-xs font-semibold text-[#0B0D12] transition"
              >
                <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 fill-current">
                  <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                </svg>
                {t("Follow on X", "关注 X")}
              </a>
            </div>
          </div>
        </div>
      </footer>

      {/* Clean Legal Info Modal */}
      {legalModal && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setLegalModal(null)}
        >
          <div
            className="w-full max-w-lg rounded-3xl bg-white border border-[#E2E4EA] p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-serif text-2xl text-[#0B0D12]">{LEGAL_CONTENT[legalModal].title}</h3>
              <button
                type="button"
                onClick={() => setLegalModal(null)}
                className="p-1.5 rounded-full hover:bg-black/5 text-[#525866]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-sm leading-relaxed text-[#4B5563]">{LEGAL_CONTENT[legalModal].body}</p>
            <div className="pt-2 flex justify-end">
              <button
                type="button"
                onClick={() => setLegalModal(null)}
                className="swiss-btn-primary px-5 py-2 rounded-full text-xs font-semibold"
              >
                {t("Close", "关闭")}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
