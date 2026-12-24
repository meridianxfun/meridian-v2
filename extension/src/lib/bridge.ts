import {
  loadState,
  saveState,
  type ActivityItem,
  type PendingApproval,
} from "./storage";
import {
  decryptVault,
  deriveNextHdAccount,
  encryptVault,
  type AccountMeta,
  type DecryptedVault,
} from "./vault";

export interface WalletStatus {
  hasVault: boolean;
  unlocked: boolean;
  activeAddress: `0x${string}` | null;
  accounts: AccountMeta[];
  chainId: number;
  connectedOrigins: string[];
  activities: ActivityItem[];
  pendingApprovals: PendingApproval[];
}

const hasRuntime = (): boolean =>
  typeof chrome !== "undefined" && !!chrome.runtime && !!chrome.runtime.id;

// Local fallback when previewing popup.html directly in a normal browser tab
let localVault: DecryptedVault | null = null;
let localPassword: string | null = null;

async function sendBg<T>(payload: Record<string, unknown>): Promise<T> {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage({ target: "MERIDIAN_POPUP", ...payload }, (resp) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
        return;
      }
      if (!resp?.ok) {
        reject(new Error(resp?.error || "Background request failed"));
        return;
      }
      resolve(resp as T);
    });
  });
}

export async function getWalletStatus(): Promise<WalletStatus> {
  if (hasRuntime()) {
    return sendBg<WalletStatus>({ action: "GET_STATUS" });
  }
  const s = await loadState();
  return {
    hasVault: !!s.vault,
    unlocked: !!localVault,
    activeAddress: localVault?.activeAddress || s.vault?.activeAddress || null,
    accounts: localVault?.accounts || s.vault?.accounts || [],
    chainId: s.chainId,
    connectedOrigins: s.connectedOrigins,
    activities: s.activities,
    pendingApprovals: [],
  };
}

export async function saveNewVault(vault: DecryptedVault, password: string): Promise<void> {
  if (hasRuntime()) {
    await sendBg({ action: "SET_VAULT", vault, password });
    return;
  }
  const blob = await encryptVault(vault, password);
  localVault = vault;
  localPassword = password;
  await saveState({ vault: blob });
}

export async function unlockWallet(password: string): Promise<DecryptedVault> {
  if (hasRuntime()) {
    const res = await sendBg<{ vault: DecryptedVault }>({ action: "UNLOCK", password });
    return res.vault;
  }
  const s = await loadState();
  if (!s.vault) throw new Error("No wallet found");
  const dec = await decryptVault(s.vault, password);
  localVault = dec;
  localPassword = password;
  return dec;
}

export async function lockWallet(): Promise<void> {
  if (hasRuntime()) {
    await sendBg({ action: "LOCK" });
    return;
  }
  localVault = null;
  localPassword = null;
}

export async function getDecryptedVault(): Promise<DecryptedVault> {
  if (hasRuntime()) {
    const res = await sendBg<{ vault: DecryptedVault }>({ action: "GET_DECRYPTED_VAULT" });
    return res.vault;
  }
  if (!localVault) throw new Error("Wallet locked");
  return localVault;
}

export async function addHdAccount(): Promise<DecryptedVault> {
  if (hasRuntime()) {
    const res = await sendBg<{ vault: DecryptedVault }>({ action: "ADD_ACCOUNT" });
    return res.vault;
  }
  if (!localVault || !localPassword) throw new Error("Wallet locked");
  const updated = deriveNextHdAccount(localVault);
  const blob = await encryptVault(updated, localPassword);
  localVault = updated;
  await saveState({ vault: blob });
  return updated;
}

export async function switchAccount(address: `0x${string}`): Promise<DecryptedVault> {
  if (hasRuntime()) {
    const res = await sendBg<{ vault: DecryptedVault }>({ action: "SWITCH_ACCOUNT", address });
    return res.vault;
  }
  if (!localVault || !localPassword) throw new Error("Wallet locked");
  const updated: DecryptedVault = { ...localVault, activeAddress: address };
  const blob = await encryptVault(updated, localPassword);
  localVault = updated;
  await saveState({ vault: blob });
  return updated;
}

export async function switchChain(chainId: number): Promise<void> {
  if (hasRuntime()) {
    await sendBg({ action: "SWITCH_CHAIN", chainId });
    return;
  }
  await saveState({ chainId });
}

export async function disconnectOrigin(origin: string): Promise<void> {
  if (hasRuntime()) {
    await sendBg({ action: "DISCONNECT_ORIGIN", origin });
    return;
  }
  const s = await loadState();
  await saveState({ connectedOrigins: s.connectedOrigins.filter((o) => o !== origin) });
}

export async function resolveApproval(id: string, approved: boolean): Promise<void> {
  if (hasRuntime()) {
    await sendBg({ action: "RESOLVE_APPROVAL", id, approved });
  }
}
