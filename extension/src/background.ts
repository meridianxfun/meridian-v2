import { createWalletClient, http, toHex, type Hex } from "viem";
import { getNetwork, NETWORKS } from "./lib/chains";
import {
  appendActivity,
  loadState,
  saveState,
  type PendingApproval,
} from "./lib/storage";
import {
  decryptVault,
  deriveNextHdAccount,
  encryptVault,
  getSignerAccount,
  type DecryptedVault,
} from "./lib/vault";

// Unlocked vault lives strictly in service-worker memory (never written plaintext to disk)
let unlockedVault: DecryptedVault | null = null;
let cachedPassword: string | null = null;

interface ResolverEntry {
  approval: PendingApproval;
  resolve: (result: unknown) => void;
  reject: (err: Error) => void;
}

const pendingApprovals = new Map<string, ResolverEntry>();

function broadcastEvent(event: string, data: unknown) {
  chrome.tabs.query({}, (tabs) => {
    for (const tab of tabs) {
      if (tab.id != null) {
        chrome.tabs.sendMessage(tab.id, {
          target: "MERIDIAN_EVENT",
          event,
          data,
        }).catch(() => {});
      }
    }
  });
}

async function openApprovalWindow(approvalId: string) {
  const url = chrome.runtime.getURL(`popup.html?approval=${encodeURIComponent(approvalId)}`);
  await chrome.windows.create({
    url,
    type: "popup",
    width: 396,
    height: 636,
    focused: true,
  });
}

function requestUserApproval(approval: Omit<PendingApproval, "id" | "createdAt">): Promise<unknown> {
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const full: PendingApproval = {
    ...approval,
    id,
    createdAt: Date.now(),
  };
  return new Promise((resolve, reject) => {
    pendingApprovals.set(id, { approval: full, resolve, reject });
    openApprovalWindow(id).catch((err) => {
      pendingApprovals.delete(id);
      reject(err);
    });
  });
}

async function passthroughRpc(chainId: number, method: string, params: unknown[]) {
  const net = getNetwork(chainId);
  const res = await fetch(net.rpcUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const json = await res.json();
  if (json.error) throw new Error(json.error.message || "RPC error");
  return json.result;
}

async function handleDappRpc(
  origin: string,
  favicon: string | undefined,
  method: string,
  params: unknown[] = []
): Promise<unknown> {
  const state = await loadState();
  const net = getNetwork(state.chainId);

  switch (method) {
    case "eth_chainId":
      return net.hexId;
    case "net_version":
      return String(net.id);
    case "eth_accounts": {
      if (!unlockedVault || !state.connectedOrigins.includes(origin)) return [];
      return [unlockedVault.activeAddress];
    }
    case "eth_requestAccounts": {
      if (unlockedVault && state.connectedOrigins.includes(origin)) {
        return [unlockedVault.activeAddress];
      }
      return requestUserApproval({
        origin,
        favicon,
        method: "eth_requestAccounts",
        params,
        chainId: state.chainId,
      });
    }
    case "wallet_switchEthereumChain": {
      const req = (params[0] || {}) as { chainId?: string };
      const targetId = req.chainId ? parseInt(req.chainId, 16) : 57073;
      const found = NETWORKS.find((n) => n.id === targetId);
      if (!found) {
        throw new Error(`Chain ${req.chainId} not supported by MERIDIAN Wallet`);
      }
      await saveState({ chainId: found.id });
      broadcastEvent("chainChanged", found.hexId);
      return null;
    }
    case "personal_sign":
    case "eth_signTypedData_v4":
    case "eth_sendTransaction": {
      return requestUserApproval({
        origin,
        favicon,
        method,
        params,
        chainId: state.chainId,
      });
    }
    default:
      return passthroughRpc(state.chainId, method, params);
  }
}

async function executeApprovedRequest(entry: ResolverEntry): Promise<unknown> {
  if (!unlockedVault) throw new Error("Wallet is locked");
  const { approval } = entry;
  const state = await loadState();
  const account = getSignerAccount(unlockedVault);
  const net = getNetwork(state.chainId);

  if (approval.method === "eth_requestAccounts") {
    const origins = Array.from(new Set([...state.connectedOrigins, approval.origin]));
    await saveState({ connectedOrigins: origins });
    broadcastEvent("accountsChanged", [account.address]);
    return [account.address];
  }

  if (approval.method === "personal_sign") {
    const rawMsg = String(approval.params[0] ?? "");
    const message = rawMsg.startsWith("0x") ? { raw: rawMsg as Hex } : rawMsg;
    return account.signMessage({ message });
  }

  if (approval.method === "eth_signTypedData_v4") {
    const typedJson = typeof approval.params[1] === "string"
      ? JSON.parse(approval.params[1])
      : approval.params[1];
    return account.signTypedData(typedJson);
  }

  if (approval.method === "eth_sendTransaction") {
    const tx = (approval.params[0] || {}) as {
      to?: `0x${string}`;
      data?: Hex;
      value?: Hex;
      gas?: Hex;
    };
    const walletClient = createWalletClient({
      account,
      chain: net.chain,
      transport: http(net.rpcUrl),
    });
    const hash = await walletClient.sendTransaction({
      to: tx.to,
      data: tx.data,
      value: tx.value ? BigInt(tx.value) : 0n,
      gas: tx.gas ? BigInt(tx.gas) : undefined,
    });
    await appendActivity({
      id: `${Date.now()}`,
      type: "dapp",
      title: `dApp Tx (${new URL(approval.origin).hostname})`,
      subtitle: tx.to ? `To ${tx.to.slice(0, 8)}…${tx.to.slice(-4)}` : "Contract Interaction",
      hash,
      chainId: net.id,
      timestamp: Date.now(),
      status: "confirmed",
    });
    return hash;
  }

  throw new Error(`Unsupported method ${approval.method}`);
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    try {
      // 1. Messages from Content Script (dApp EIP-1193 RPC)
      if (msg?.target === "MERIDIAN_BG_RPC") {
        const origin = sender.origin || (sender.tab?.url ? new URL(sender.tab.url).origin : "unknown");
        const result = await handleDappRpc(
          origin,
          sender.tab?.favIconUrl,
          msg.method,
          msg.params || []
        );
        sendResponse({ ok: true, result });
        return;
      }

      // 2. Internal messages from Popup UI
      if (msg?.target === "MERIDIAN_POPUP") {
        const state = await loadState();

        switch (msg.action) {
          case "GET_STATUS": {
            sendResponse({
              ok: true,
              hasVault: !!state.vault,
              unlocked: !!unlockedVault,
              activeAddress: unlockedVault?.activeAddress || state.vault?.activeAddress || null,
              accounts: unlockedVault?.accounts || state.vault?.accounts || [],
              chainId: state.chainId,
              connectedOrigins: state.connectedOrigins,
              activities: state.activities,
              pendingApprovals: Array.from(pendingApprovals.values()).map((e) => e.approval),
            });
            return;
          }
          case "SET_VAULT": {
            const { vault, password } = msg as { vault: DecryptedVault; password: string };
            const blob = await encryptVault(vault, password);
            unlockedVault = vault;
            cachedPassword = password;
            await saveState({ vault: blob });
            broadcastEvent("accountsChanged", [vault.activeAddress]);
            sendResponse({ ok: true, activeAddress: vault.activeAddress });
            return;
          }
          case "UNLOCK": {
            if (!state.vault) throw new Error("No wallet found");
            const dec = await decryptVault(state.vault, msg.password);
            unlockedVault = dec;
            cachedPassword = msg.password;
            sendResponse({ ok: true, vault: dec });
            return;
          }
          case "LOCK": {
            unlockedVault = null;
            cachedPassword = null;
            broadcastEvent("accountsChanged", []);
            sendResponse({ ok: true });
            return;
          }
          case "GET_DECRYPTED_VAULT": {
            if (!unlockedVault) throw new Error("Wallet locked");
            sendResponse({ ok: true, vault: unlockedVault });
            return;
          }
          case "ADD_ACCOUNT": {
            if (!unlockedVault || !cachedPassword) throw new Error("Wallet locked");
            const updated = deriveNextHdAccount(unlockedVault);
            const blob = await encryptVault(updated, cachedPassword);
            unlockedVault = updated;
            await saveState({ vault: blob });
            broadcastEvent("accountsChanged", [updated.activeAddress]);
            sendResponse({ ok: true, vault: updated });
            return;
          }
          case "SWITCH_ACCOUNT": {
            if (!unlockedVault || !cachedPassword) throw new Error("Wallet locked");
            const updated: DecryptedVault = {
              ...unlockedVault,
              activeAddress: msg.address,
            };
            const blob = await encryptVault(updated, cachedPassword);
            unlockedVault = updated;
            await saveState({ vault: blob });
            broadcastEvent("accountsChanged", [updated.activeAddress]);
            sendResponse({ ok: true, vault: updated });
            return;
          }
          case "SWITCH_CHAIN": {
            const net = getNetwork(Number(msg.chainId));
            await saveState({ chainId: net.id });
            broadcastEvent("chainChanged", toHex(net.id));
            sendResponse({ ok: true, chainId: net.id });
            return;
          }
          case "DISCONNECT_ORIGIN": {
            const next = state.connectedOrigins.filter((o) => o !== msg.origin);
            await saveState({ connectedOrigins: next });
            sendResponse({ ok: true, connectedOrigins: next });
            return;
          }
          case "RESOLVE_APPROVAL": {
            const entry = pendingApprovals.get(msg.id);
            if (!entry) throw new Error("Approval request expired");
            pendingApprovals.delete(msg.id);
            if (!msg.approved) {
              entry.reject(new Error("User rejected the request."));
              sendResponse({ ok: true });
              return;
            }
            const res = await executeApprovedRequest(entry);
            entry.resolve(res);
            sendResponse({ ok: true, result: res });
            return;
          }
          default:
            throw new Error(`Unknown action ${msg.action}`);
        }
      }
    } catch (err) {
      sendResponse({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  })();

  return true; // keep async message channel open
});
