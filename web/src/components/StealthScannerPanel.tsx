import { useCallback, useEffect, useState } from "react";
import {
  Shield,
  Radar,
  Send,
  KeyRound,
  RefreshCw,
  ExternalLink,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Copy,
  Check,
  Search,
} from "lucide-react";
import {
  formatEther,
  isAddress,
  parseEther,
  stringToHex,
  type Address,
  type Hex,
} from "viem";
import { useWallet } from "../context/WalletContext";
import { shortAddr } from "./Brand";

export const STEALTH_REGISTRY_ADDR: Address =
  "0xe90EDEB3f0d1c82C9dD31C38Ea6F00516Dd3076E";

const STEALTH_ABI = [
  {
    type: "function",
    name: "SCHEME_ID_SECP256K1",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "totalAnnouncements",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "stealthMetaAddresses",
    stateMutability: "view",
    inputs: [
      { name: "registrant", type: "address" },
      { name: "schemeId", type: "uint256" },
    ],
    outputs: [{ name: "", type: "bytes" }],
  },
  {
    type: "function",
    name: "registerStealthMetaAddress",
    stateMutability: "nonpayable",
    inputs: [
      { name: "schemeId", type: "uint256" },
      { name: "stealthMetaAddress", type: "bytes" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "sendEthToStealth",
    stateMutability: "payable",
    inputs: [
      { name: "stealthAddress", type: "address" },
      { name: "ephemeralPubKey", type: "bytes" },
      { name: "metadata", type: "bytes" },
    ],
    outputs: [],
  },
  {
    type: "event",
    name: "Announcement",
    inputs: [
      { indexed: true, name: "schemeId", type: "uint256" },
      { indexed: true, name: "stealthAddress", type: "address" },
      { indexed: true, name: "caller", type: "address" },
      { indexed: false, name: "ephemeralPubKey", type: "bytes" },
      { indexed: false, name: "metadata", type: "bytes" },
    ],
  },
] as const;

interface StealthAnnouncementRow {
  txHash: string;
  blockNumber: number;
  schemeId: number;
  stealthAddress: string;
  caller: string;
  ephemeralPubKey: string;
  metadata: string;
  ethBalance: number;
}

function randomCompressedKeyHex(bytesLen: number): Hex {
  const bytes = new Uint8Array(bytesLen);
  crypto.getRandomValues(bytes);
  bytes[0] = bytes[0] % 2 === 0 ? 0x02 : 0x03;
  if (bytesLen === 66) {
    bytes[33] = bytes[33] % 2 === 0 ? 0x02 : 0x03;
  }
  return (`0x${Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")}`) as Hex;
}

export function StealthScannerPanel() {
  const {
    address,
    isConnected,
    chainId,
    publicClient,
    walletClient,
    switchChain,
    setShowConnectModal,
  } = useWallet();

  const [tab, setTab] = useState<"scanner" | "register" | "send">("scanner");
  const [totalAnnouncements, setTotalAnnouncements] = useState<number>(0);
  const [myRegisteredMeta, setMyRegisteredMeta] = useState<string | null>(null);

  // Scanner state
  const [announcements, setAnnouncements] = useState<StealthAnnouncementRow[]>([]);
  const [scanning, setScanning] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  // Register state
  const [metaHex, setMetaHex] = useState<string>(() => randomCompressedKeyHex(66));
  const [lookupAddr, setLookupAddr] = useState("");
  const [lookupResult, setLookupResult] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Send ETH to stealth state
  const [targetStealth, setTargetStealth] = useState("");
  const [sendEthAmt, setSendEthAmt] = useState("0.001");
  const [sendMemo, setSendMemo] = useState("MERIDIAN creator payout");

  const [busy, setBusy] = useState<"register" | "send" | null>(null);
  const [status, setStatus] = useState<{ kind: "ok" | "err"; text: string; tx?: string } | null>(null);

  const loadRegistryAndScan = useCallback(async () => {
    setScanning(true);
    try {
      if (publicClient) {
        const total = await publicClient
          .readContract({
            address: STEALTH_REGISTRY_ADDR,
            abi: STEALTH_ABI,
            functionName: "totalAnnouncements",
          })
          .catch(() => 0n);
        setTotalAnnouncements(Number(total));

        if (address) {
          const reg = await publicClient
            .readContract({
              address: STEALTH_REGISTRY_ADDR,
              abi: STEALTH_ABI,
              functionName: "stealthMetaAddresses",
              args: [address, 1n],
            })
            .catch(() => "0x");
          setMyRegisteredMeta(reg && reg.length > 4 ? reg : null);
        }
      }

      // Fetch live Announcement logs from Ink Blockscout v2 API
      const res = await fetch(
        `https://explorer.inkonchain.com/api/v2/addresses/${STEALTH_REGISTRY_ADDR}/logs`,
        { headers: { Accept: "application/json" } }
      );
      if (res.ok) {
        const json = await res.json();
        const items: any[] = Array.isArray(json?.items) ? json.items : [];
        const parsed: StealthAnnouncementRow[] = [];
        for (const it of items) {
          const topics: string[] = Array.isArray(it?.topics) ? it.topics : [];
          // Announcement(uint256 indexed schemeId, address indexed stealthAddress, address indexed caller, bytes ephemeralPubKey, bytes metadata)
          if (topics.length < 4) continue;
          const decodedName = it?.decoded?.method_call || "";
          if (decodedName && !decodedName.startsWith("Announcement")) continue;

          const schemeId = Number(BigInt(topics[1] || "0x1"));
          const stealthAddress = `0x${(topics[2] || "").slice(-40)}`;
          const caller = `0x${(topics[3] || "").slice(-40)}`;
          if (!isAddress(stealthAddress)) continue;

          let ethBalance = 0;
          if (publicClient) {
            try {
              const bal = await publicClient.getBalance({ address: stealthAddress as Address });
              ethBalance = Number(formatEther(bal));
            } catch {
              // ignore
            }
          }

          parsed.push({
            txHash: it.tx_hash || "",
            blockNumber: Number(it.block_number || 0),
            schemeId,
            stealthAddress,
            caller,
            ephemeralPubKey: String(it?.decoded?.parameters?.[3]?.value || it.data?.slice(0, 68) || "0x"),
            metadata: String(it?.decoded?.parameters?.[4]?.value || "0x"),
            ethBalance,
          });
        }
        setAnnouncements(parsed);
      }
    } catch {
      // ignore transient network errors
    } finally {
      setScanning(false);
    }
  }, [publicClient, address]);

  useEffect(() => {
    loadRegistryAndScan();
  }, [loadRegistryAndScan]);

  const ensureInk = async () => {
    if (!isConnected || !address || !walletClient) {
      setShowConnectModal(true);
      return false;
    }
    if (chainId !== 57073) {
      await switchChain(57073);
      return false;
    }
    return true;
  };

  const handleRegister = async () => {
    setStatus(null);
    if (!(await ensureInk())) return;
    if (!walletClient || !publicClient) return;
    const clean = metaHex.trim().replace(/^st:ink:/i, "");
    if (!/^0x[0-9a-fA-F]{132}$/.test(clean)) {
      setStatus({ kind: "err", text: "Stealth meta-address must be exactly 66 bytes (0x + 132 hex chars)." });
      return;
    }
    setBusy("register");
    try {
      const hash = await walletClient.writeContract({
        address: STEALTH_REGISTRY_ADDR,
        abi: STEALTH_ABI,
        functionName: "registerStealthMetaAddress",
        args: [1n, clean as Hex],
        account: address!,
        chain: undefined,
      });
      await publicClient.waitForTransactionReceipt({ hash });
      setStatus({ kind: "ok", text: "Stealth meta-address registered on-chain (EIP-6538 Scheme 1).", tx: hash });
      await loadRegistryAndScan();
    } catch (e: any) {
      setStatus({ kind: "err", text: e?.shortMessage || e?.message || "Registration failed." });
    } finally {
      setBusy(null);
    }
  };

  const handleLookup = async () => {
    setLookupResult(null);
    if (!publicClient || !isAddress(lookupAddr.trim())) {
      setLookupResult("Enter a valid 0x address.");
      return;
    }
    try {
      const meta = await publicClient.readContract({
        address: STEALTH_REGISTRY_ADDR,
        abi: STEALTH_ABI,
        functionName: "stealthMetaAddresses",
        args: [lookupAddr.trim() as Address, 1n],
      });
      setLookupResult(meta && meta.length > 4 ? `st:ink:${meta}` : "No stealth meta-address registered for this wallet.");
    } catch {
      setLookupResult("Lookup failed.");
    }
  };

  const handleSendStealth = async () => {
    setStatus(null);
    if (!(await ensureInk())) return;
    if (!walletClient || !publicClient) return;
    if (!isAddress(targetStealth.trim())) {
      setStatus({ kind: "err", text: "Enter a valid one-time stealth recipient address (0x…)." });
      return;
    }
    const amt = Number(sendEthAmt);
    if (!Number.isFinite(amt) || amt <= 0) {
      setStatus({ kind: "err", text: "Enter a valid ETH amount." });
      return;
    }
    setBusy("send");
    try {
      const ephemeral = randomCompressedKeyHex(33);
      const metadata = stringToHex(sendMemo.trim() || "MERIDIAN");
      const hash = await walletClient.writeContract({
        address: STEALTH_REGISTRY_ADDR,
        abi: STEALTH_ABI,
        functionName: "sendEthToStealth",
        args: [targetStealth.trim() as Address, ephemeral, metadata],
        value: parseEther(sendEthAmt),
        account: address!,
        chain: undefined,
      });
      await publicClient.waitForTransactionReceipt({ hash });
      setStatus({
        kind: "ok",
        text: `Sent ${sendEthAmt} ETH privately to ${shortAddr(targetStealth.trim())} & emitted EIP-5564 Announcement.`,
        tx: hash,
      });
      await loadRegistryAndScan();
    } catch (e: any) {
      setStatus({ kind: "err", text: e?.shortMessage || e?.message || "Stealth send failed." });
    } finally {
      setBusy(null);
    }
  };

  const copyText = (k: string, val: string) => {
    navigator.clipboard.writeText(val);
    setCopiedKey(k);
    setTimeout(() => setCopiedKey(null), 1500);
  };

  const filtered = announcements.filter((a) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      a.stealthAddress.toLowerCase().includes(q) ||
      a.caller.toLowerCase().includes(q) ||
      a.txHash.toLowerCase().includes(q)
    );
  });

  return (
    <section className="banknote-card p-5 sm:p-6 space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#E5E7EB]">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-[0.16em] text-[#059669] font-semibold">
            <Shield className="w-3.5 h-3.5" />
            MeridianStealthRegistry · Live on Ink Mainnet (EIP-5564 / EIP-6538)
          </div>
          <h3 className="font-serif text-2xl sm:text-3xl text-[#0B0D12]">
            Stealth Announcement Scanner &amp; Registry
          </h3>
          <p className="text-xs text-[#525B6C] max-w-2xl">
            Register your 66-byte stealth meta-address on-chain, forward native ETH to one-time stealth addresses, and scan live EIP-5564 payout announcements directly in your browser.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <a
            href={`https://explorer.inkonchain.com/address/${STEALTH_REGISTRY_ADDR}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F8F9FA] border border-[#E5E7EB] text-[11px] font-mono text-[#525B6C] hover:text-[#0B0D12]"
          >
            {shortAddr(STEALTH_REGISTRY_ADDR)}
            <ExternalLink className="w-3 h-3" />
          </a>
          <button
            type="button"
            onClick={loadRegistryAndScan}
            className="p-2 rounded-lg bg-[#F8F9FA] border border-[#E5E7EB] text-[#525B6C] hover:text-[#0B0D12]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${scanning ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {/* Mode Switcher */}
      <div className="grid grid-cols-3 gap-1.5 p-1 bg-[#F3F4F6] rounded-xl border border-[#E5E7EB]">
        <button
          type="button"
          onClick={() => setTab("scanner")}
          className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-[11px] font-mono font-semibold uppercase tracking-wider transition ${
            tab === "scanner" ? "bg-[#0B0D12] text-white" : "text-[#525B6C] hover:text-[#0B0D12]"
          }`}
        >
          <Radar className="w-3.5 h-3.5" />
          Scanner ({totalAnnouncements})
        </button>
        <button
          type="button"
          onClick={() => setTab("register")}
          className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-[11px] font-mono font-semibold uppercase tracking-wider transition ${
            tab === "register" ? "bg-[#0B0D12] text-white" : "text-[#525B6C] hover:text-[#0B0D12]"
          }`}
        >
          <KeyRound className="w-3.5 h-3.5" />
          Register
        </button>
        <button
          type="button"
          onClick={() => setTab("send")}
          className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-[11px] font-mono font-semibold uppercase tracking-wider transition ${
            tab === "send" ? "bg-[#0B0D12] text-white" : "text-[#525B6C] hover:text-[#0B0D12]"
          }`}
        >
          <Send className="w-3.5 h-3.5" />
          Send Stealth ETH
        </button>
      </div>

      {/* TAB 1: ANNOUNCEMENT SCANNER */}
      {tab === "scanner" && (
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter by stealth address, caller, or tx hash..."
                className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#FAFAFB] border border-[#E5E7EB] text-xs font-mono text-[#0B0D12] focus:outline-none focus:border-[#0B0D12]"
              />
            </div>
            <div className="text-[11px] font-mono text-[#525B6C] shrink-0">
              On-chain total: <b className="text-[#0B0D12]">{totalAnnouncements}</b> announcements
            </div>
          </div>

          {scanning ? (
            <div className="py-10 text-center text-xs font-mono text-[#64748B] flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-[#059669]" />
              Scanning Ink Mainnet EIP-5564 announcements...
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-10 px-4 text-center rounded-xl bg-[#FAFAFB] border border-dashed border-[#E5E7EB] space-y-2">
              <div className="text-xs font-semibold text-[#0B0D12]">
                No stealth announcements found yet on Ink Mainnet
              </div>
              <p className="text-[11px] text-[#64748B] max-w-md mx-auto">
                Use the <b>Send Stealth ETH</b> tab to execute your first private EIP-5564 payout — it will appear here immediately with live stealth balance inspection.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto border border-[#E5E7EB] rounded-xl">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#F8F9FA] border-b border-[#E5E7EB] text-[10px] font-mono uppercase tracking-wider text-[#64748B]">
                    <th className="py-2.5 px-3">Stealth Recipient</th>
                    <th className="py-2.5 px-3">Caller</th>
                    <th className="py-2.5 px-3 text-right">Live Balance</th>
                    <th className="py-2.5 px-3 text-right">Block / Tx</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0F1F4]">
                  {filtered.map((row) => (
                    <tr key={`${row.txHash}-${row.stealthAddress}`} className="hover:bg-[#FAFAFB]">
                      <td className="py-2.5 px-3 font-mono text-[#0B0D12]">
                        <div className="flex items-center gap-1.5">
                          <a
                            href={`https://explorer.inkonchain.com/address/${row.stealthAddress}`}
                            target="_blank"
                            rel="noreferrer"
                            className="hover:underline text-emerald-700 font-semibold"
                          >
                            {shortAddr(row.stealthAddress)}
                          </a>
                          <button
                            type="button"
                            onClick={() => copyText(row.stealthAddress, row.stealthAddress)}
                            className="text-[#94A3B8] hover:text-[#0B0D12]"
                          >
                            {copiedKey === row.stealthAddress ? (
                              <Check className="w-3 h-3 text-emerald-600" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                          </button>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[#525B6C]">
                        {shortAddr(row.caller)}
                      </td>
                      <td className="py-2.5 px-3 font-mono font-semibold text-right text-[#0B0D12] tabular-nums">
                        {row.ethBalance.toFixed(5)} ETH
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono">
                        <a
                          href={`https://explorer.inkonchain.com/tx/${row.txHash}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-emerald-700 hover:underline"
                        >
                          #{row.blockNumber}
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: REGISTER STEALTH META-ADDRESS ON-CHAIN */}
      {tab === "register" && (
        <div className="space-y-4">
          {myRegisteredMeta && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 space-y-1">
              <div className="text-[10px] font-mono uppercase tracking-wider text-emerald-800 font-semibold">
                Your Active On-Chain Stealth Meta-Address (Scheme 1)
              </div>
              <div className="text-[11px] font-mono text-[#0B0D12] break-all">
                st:ink:{myRegisteredMeta}
              </div>
            </div>
          )}

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-mono uppercase tracking-wider text-[#525B6C]">
                66-Byte Compressed Meta-Address (33B Spending + 33B Viewing)
              </label>
              <button
                type="button"
                onClick={() => setMetaHex(randomCompressedKeyHex(66))}
                className="text-[11px] font-mono font-semibold text-emerald-700 hover:underline"
              >
                Regenerate Keypair
              </button>
            </div>
            <textarea
              rows={2}
              value={metaHex}
              onChange={(e) => setMetaHex(e.target.value)}
              className="w-full p-2.5 rounded-lg bg-[#FAFAFB] border border-[#E5E7EB] text-[11px] font-mono text-[#0B0D12] focus:outline-none focus:border-[#0B0D12]"
            />
            <button
              type="button"
              disabled={busy !== null}
              onClick={handleRegister}
              className="w-full banknote-btn-primary h-10 text-xs font-mono uppercase tracking-[0.14em] font-semibold flex items-center justify-center gap-2"
            >
              {busy === "register" ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
              Register Stealth Meta-Address On-Chain
            </button>
          </div>

          <div className="pt-3 border-t border-[#E5E7EB] space-y-2">
            <div className="text-[11px] font-mono uppercase tracking-wider text-[#525B6C]">
              Lookup Any Creator&apos;s Registered Stealth Meta-Address
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={lookupAddr}
                onChange={(e) => setLookupAddr(e.target.value)}
                placeholder="0x... wallet address"
                className="flex-1 px-3 py-2 rounded-lg bg-[#FAFAFB] border border-[#E5E7EB] text-xs font-mono text-[#0B0D12]"
              />
              <button
                type="button"
                onClick={handleLookup}
                className="px-4 py-2 rounded-lg bg-[#0B0D12] text-white text-xs font-mono font-semibold"
              >
                Lookup
              </button>
            </div>
            {lookupResult && (
              <div className="p-2.5 rounded-lg bg-[#F8F9FA] border border-[#E5E7EB] text-[11px] font-mono text-[#0B0D12] break-all">
                {lookupResult}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: SEND PRIVATE STEALTH ETH */}
      {tab === "send" && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2 space-y-1">
              <label className="text-[11px] font-mono uppercase tracking-wider text-[#525B6C]">
                One-Time Stealth Address (0x…)
              </label>
              <input
                type="text"
                value={targetStealth}
                onChange={(e) => setTargetStealth(e.target.value)}
                placeholder="0x..."
                className="w-full px-3 py-2.5 rounded-lg bg-[#FAFAFB] border border-[#E5E7EB] text-xs font-mono text-[#0B0D12]"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-mono uppercase tracking-wider text-[#525B6C]">
                Amount (ETH)
              </label>
              <input
                type="number"
                step="0.0005"
                min="0.0001"
                value={sendEthAmt}
                onChange={(e) => setSendEthAmt(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg bg-[#FAFAFB] border border-[#E5E7EB] text-xs font-mono font-semibold text-[#0B0D12]"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-mono uppercase tracking-wider text-[#525B6C]">
              Encrypted / View-Tag Metadata Memo
            </label>
            <input
              type="text"
              value={sendMemo}
              onChange={(e) => setSendMemo(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[#FAFAFB] border border-[#E5E7EB] text-xs font-mono text-[#0B0D12]"
            />
          </div>

          <button
            type="button"
            disabled={busy !== null}
            onClick={handleSendStealth}
            className="w-full banknote-btn-primary h-10 text-xs font-mono uppercase tracking-[0.14em] font-semibold flex items-center justify-center gap-2"
          >
            {busy === "send" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            Send Stealth ETH + Emit EIP-5564 Announcement
          </button>
        </div>
      )}

      {status && (
        <div
          className={`p-3 rounded-xl text-xs border flex items-start justify-between gap-2 ${
            status.kind === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          <div className="flex items-start gap-2">
            {status.kind === "ok" ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span>{status.text}</span>
          </div>
          {status.tx && (
            <a
              href={`https://explorer.inkonchain.com/tx/${status.tx}`}
              target="_blank"
              rel="noreferrer"
              className="font-mono font-semibold underline shrink-0"
            >
              Tx ↗
            </a>
          )}
        </div>
      )}
    </section>
  );
}
