export function PrivacyPage() {
  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-12 sm:py-16">
      <div className="rounded-3xl bg-white border border-[#E2E4EA] p-6 sm:p-10 shadow-sm space-y-6 text-[#0B0D12]">
        <div className="space-y-2 border-b border-[#E2E4EA] pb-6">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 font-mono text-[11px] font-semibold">
            PRIVACY POLICY · MERIDIAN &amp; MERIDIAN WALLET
          </div>
          <h1 className="font-serif text-3xl sm:text-4xl tracking-tight">
            Privacy Policy
          </h1>
          <p className="text-xs font-mono text-[#64748B]">
            Effective Date: December 23, 2026 · Last Updated: December 23, 2026
          </p>
        </div>

        <section className="space-y-2 text-sm leading-relaxed text-[#334155]">
          <h2 className="font-semibold text-base text-[#0B0D12]">1. Non-Custodial by Design</h2>
          <p>
            MERIDIAN (<strong>meridianx.fun</strong>) and the <strong>MERIDIAN Wallet</strong> Chrome
            extension are 100% non-custodial, open-source software tools built for Ink Mainnet and
            EVM-compatible networks. We never have access to your recovery phrase, private keys,
            passwords, or funds.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-[#334155]">
          <h2 className="font-semibold text-base text-[#0B0D12]">2. Local Storage &amp; Encryption</h2>
          <p>
            In the MERIDIAN Wallet browser extension, your BIP-39 recovery phrase and imported
            private keys are encrypted locally on your device using{" "}
            <code className="font-mono text-xs bg-[#F1F5F9] px-1.5 py-0.5 rounded">AES-256-GCM</code>{" "}
            with <code className="font-mono text-xs bg-[#F1F5F9] px-1.5 py-0.5 rounded">PBKDF2-SHA256</code>{" "}
            key derivation and stored solely in your browser&apos;s{" "}
            <code className="font-mono text-xs bg-[#F1F5F9] px-1.5 py-0.5 rounded">chrome.storage.local</code>.
            Your password and decrypted keys are never transmitted to any server.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-[#334155]">
          <h2 className="font-semibold text-base text-[#0B0D12]">3. Data We Do Not Collect</h2>
          <ul className="list-disc pl-5 space-y-1">
            <li>We do not collect personal identity information (name, email, phone, or KYC data).</li>
            <li>We do not track browsing history, keystrokes, or off-chain analytics.</li>
            <li>We do not sell, rent, or transfer user data to third parties for advertising, creditworthiness, or unrelated purposes.</li>
          </ul>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-[#334155]">
          <h2 className="font-semibold text-base text-[#0B0D12]">4. Network Requests &amp; Public Blockchains</h2>
          <p>
            To display live token balances, prices, and broadcast signed transactions, the app and
            extension communicate directly with public blockchain RPC endpoints (such as{" "}
            <span className="font-mono text-xs">rpc-gel.inkonchain.com</span>) and public market-data
            APIs (such as GeckoTerminal and Hyperliquid). Any transaction you sign and broadcast to a
            public blockchain is permanently recorded on-chain by design.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-[#334155]">
          <h2 className="font-semibold text-base text-[#0B0D12]">5. Open-Source Verification &amp; Contact</h2>
          <p>
            All core contracts, frontend code, and extension source code are publicly inspectable at{" "}
            <a
              href="https://github.com/meridianxfun/meridian-protocol"
              target="_blank"
              rel="noreferrer"
              className="text-emerald-700 underline font-medium"
            >
              github.com/meridianxfun/meridian-protocol
            </a>
            . For security disclosures or privacy questions, reach us via{" "}
            <a
              href="https://x.com/Meridianfun"
              target="_blank"
              rel="noreferrer"
              className="text-emerald-700 underline font-medium"
            >
              @Meridianfun
            </a>{" "}
            or open an issue in our public GitHub repository.
          </p>
        </section>
      </div>
    </div>
  );
}
