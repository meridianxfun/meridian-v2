import {
  english,
  generateMnemonic,
  mnemonicToAccount,
  privateKeyToAccount,
  type PrivateKeyAccount,
} from "viem/accounts";

export interface AccountMeta {
  index: number;
  name: string;
  address: `0x${string}`;
  type: "hd" | "imported";
}

export interface DecryptedVault {
  mnemonic?: string;
  importedKeys: Record<string, `0x${string}`>; // address.toLowerCase() -> privateKey
  accounts: AccountMeta[];
  activeAddress: `0x${string}`;
}

export interface EncryptedVaultBlob {
  version: 1;
  salt: string; // base64
  iv: string; // base64
  ciphertext: string; // base64
  accounts: AccountMeta[];
  activeAddress: `0x${string}`;
}

const PBKDF2_ITERATIONS = 250_000;

function toBase64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function fromBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function deriveKey(password: string, salt: Uint8Array): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    "raw",
    enc.encode(password),
    "PBKDF2",
    false,
    ["deriveKey"]
  );
  return crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: salt as BufferSource,
      iterations: PBKDF2_ITERATIONS,
      hash: "SHA-256",
    },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

export async function encryptVault(
  vault: DecryptedVault,
  password: string
): Promise<EncryptedVaultBlob> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(password, salt);
  const plaintext = new TextEncoder().encode(JSON.stringify(vault));
  const cipherBuf = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    plaintext
  );
  return {
    version: 1,
    salt: toBase64(salt),
    iv: toBase64(iv),
    ciphertext: toBase64(new Uint8Array(cipherBuf)),
    accounts: vault.accounts,
    activeAddress: vault.activeAddress,
  };
}

export async function decryptVault(
  blob: EncryptedVaultBlob,
  password: string
): Promise<DecryptedVault> {
  const salt = fromBase64(blob.salt);
  const iv = fromBase64(blob.iv);
  const ciphertext = fromBase64(blob.ciphertext);
  const key = await deriveKey(password, salt);
  const plainBuf = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: iv as BufferSource },
    key,
    ciphertext as BufferSource
  );
  return JSON.parse(new TextDecoder().decode(plainBuf)) as DecryptedVault;
}

export function createNewMnemonic(): string {
  return generateMnemonic(english, 128);
}

export function createVaultFromMnemonic(mnemonic: string): DecryptedVault {
  const clean = mnemonic.trim().toLowerCase().replace(/\s+/g, " ");
  const acc = mnemonicToAccount(clean, { addressIndex: 0 });
  return {
    mnemonic: clean,
    importedKeys: {},
    accounts: [
      {
        index: 0,
        name: "Account 1",
        address: acc.address,
        type: "hd",
      },
    ],
    activeAddress: acc.address,
  };
}

export function createVaultFromPrivateKey(rawKey: string): DecryptedVault {
  const hex = (rawKey.trim().startsWith("0x")
    ? rawKey.trim()
    : `0x${rawKey.trim()}`) as `0x${string}`;
  const acc = privateKeyToAccount(hex);
  return {
    importedKeys: { [acc.address.toLowerCase()]: hex },
    accounts: [
      {
        index: 0,
        name: "Imported 1",
        address: acc.address,
        type: "imported",
      },
    ],
    activeAddress: acc.address,
  };
}

export function deriveNextHdAccount(vault: DecryptedVault): DecryptedVault {
  if (!vault.mnemonic) {
    throw new Error("Wallet was imported via private key; no recovery phrase.");
  }
  const hdCount = vault.accounts.filter((a) => a.type === "hd").length;
  const acc = mnemonicToAccount(vault.mnemonic, { addressIndex: hdCount });
  const nextMeta: AccountMeta = {
    index: hdCount,
    name: `Account ${hdCount + 1}`,
    address: acc.address,
    type: "hd",
  };
  return {
    ...vault,
    accounts: [...vault.accounts, nextMeta],
    activeAddress: acc.address,
  };
}

export function getSignerAccount(
  vault: DecryptedVault,
  address?: `0x${string}`
): PrivateKeyAccount {
  const target = (address || vault.activeAddress).toLowerCase();
  const meta = vault.accounts.find((a) => a.address.toLowerCase() === target);
  if (!meta) throw new Error("Account not found in vault");
  if (meta.type === "imported") {
    const pk = vault.importedKeys[target];
    if (!pk) throw new Error("Imported private key missing");
    return privateKeyToAccount(pk);
  }
  if (!vault.mnemonic) throw new Error("Mnemonic missing");
  return mnemonicToAccount(vault.mnemonic, { addressIndex: meta.index }) as unknown as PrivateKeyAccount;
}
