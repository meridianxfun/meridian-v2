import type { EncryptedVaultBlob } from "./vault";

export interface ActivityItem {
  id: string;
  type: "send" | "swap" | "dapp" | "approve";
  title: string;
  subtitle: string;
  hash?: `0x${string}`;
  chainId: number;
  timestamp: number;
  status: "confirmed" | "pending" | "failed";
}

export interface PendingApproval {
  id: string;
  origin: string;
  favicon?: string;
  method: "eth_requestAccounts" | "personal_sign" | "eth_signTypedData_v4" | "eth_sendTransaction";
  params: unknown[];
  chainId: number;
  createdAt: number;
}

export interface WalletPersistedState {
  vault?: EncryptedVaultBlob;
  chainId: number;
  connectedOrigins: string[];
  activities: ActivityItem[];
}

const STORAGE_KEY = "meridian_wallet_state_v1";

const DEFAULT_STATE: WalletPersistedState = {
  chainId: 57073,
  connectedOrigins: [],
  activities: [],
};

const hasChromeStorage = (): boolean =>
  typeof chrome !== "undefined" && !!chrome.storage && !!chrome.storage.local;

export async function loadState(): Promise<WalletPersistedState> {
  if (hasChromeStorage()) {
    const res = await chrome.storage.local.get(STORAGE_KEY);
    return { ...DEFAULT_STATE, ...(res[STORAGE_KEY] || {}) };
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? { ...DEFAULT_STATE, ...JSON.parse(raw) } : { ...DEFAULT_STATE };
  } catch {
    return { ...DEFAULT_STATE };
  }
}

export async function saveState(partial: Partial<WalletPersistedState>): Promise<WalletPersistedState> {
  const current = await loadState();
  const next = { ...current, ...partial };
  if (hasChromeStorage()) {
    await chrome.storage.local.set({ [STORAGE_KEY]: next });
  } else {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  }
  return next;
}

export async function appendActivity(item: ActivityItem): Promise<void> {
  const state = await loadState();
  const next = [item, ...state.activities].slice(0, 40);
  await saveState({ activities: next });
}
