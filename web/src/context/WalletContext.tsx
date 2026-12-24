import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from "react";
import { createPublicClient, createWalletClient, custom, http, type Address, type PublicClient, type WalletClient } from "viem";
import { PrivyProvider, usePrivy, useWallets } from "@privy-io/react-auth";
import { inkSepolia, inkMainnet, getChainById } from "../config/chains";
import { IS_PRIVY_ENABLED, PRIVY_APP_ID, PRIVY_CONFIG } from "../config/privy";

interface EIP6963ProviderInfo {
  uuid: string;
  name: string;
  icon: string;
  rdns: string;
}

interface EIP6963ProviderDetail {
  info: EIP6963ProviderInfo;
  provider: any;
}

interface PrivyBridgeState {
  ready: boolean;
  authenticated: boolean;
  userLabel: string | null;
  address: Address | null;
  provider: any;
  chainId: number | null;
  login: () => void;
  logout: () => Promise<void>;
  switchChain: (targetChainId: number) => Promise<void>;
  hasEmbeddedWallet: boolean;
  exportWallet: () => Promise<void>;
}

interface WalletContextValue {
  address: Address | null;
  chainId: number;
  selectedChainId: number;
  isConnected: boolean;
  isConnecting: boolean;
  providers: EIP6963ProviderDetail[];
  showConnectModal: boolean;
  setShowConnectModal: (v: boolean) => void;
  publicClient: PublicClient;
  walletClient: WalletClient | null;
  connect: (provider?: any) => Promise<void>;
  disconnect: () => void;
  switchChain: (targetChainId: number) => Promise<void>;
  privyEnabled: boolean;
  privyAuthenticated: boolean;
  privyUserLabel: string | null;
  loginWithPrivy: () => void;
  hasEmbeddedWallet: boolean;
  exportWallet: () => Promise<void>;
}

const WalletContext = createContext<WalletContextValue | null>(null);
const DISCONNECT_KEY = "meridian_wallet_disconnected";

function WalletProviderInner({
  children,
  privyState,
}: {
  children: React.ReactNode;
  privyState: PrivyBridgeState | null;
}) {
  const [extAddress, setExtAddress] = useState<Address | null>(null);
  const [extChainId, setExtChainId] = useState<number>(inkMainnet.id);
  const [selectedChainId, setSelectedChainId] = useState<number>(inkMainnet.id);
  const [isConnecting, setIsConnecting] = useState(false);
  const [extProvider, setExtProvider] = useState<any>(null);
  const [providers, setProviders] = useState<EIP6963ProviderDetail[]>([]);
  const [showConnectModal, setShowConnectModal] = useState(false);

  // Discover EIP-6963 wallets
  useEffect(() => {
    const found: EIP6963ProviderDetail[] = [];
    const onAnnounce = (event: any) => {
      const detail = event.detail as EIP6963ProviderDetail;
      if (!found.some((p) => p.info.uuid === detail.info.uuid)) {
        found.push(detail);
        setProviders([...found]);
      }
    };
    window.addEventListener("eip6963:announceProvider", onAnnounce);
    window.dispatchEvent(new Event("eip6963:requestProvider"));
    return () => window.removeEventListener("eip6963:announceProvider", onAnnounce);
  }, []);

  // Silent auto-reconnect for previously authorized browser wallet
  useEffect(() => {
    if (privyState?.authenticated) return;
    try {
      if (localStorage.getItem(DISCONNECT_KEY) === "1") return;
    } catch {}
    const prov = providers[0]?.provider || (window as any).ethereum;
    if (!prov?.request || extAddress) return;
    let cancelled = false;
    (async () => {
      try {
        const accs = (await prov.request({ method: "eth_accounts" })) as string[];
        if (cancelled || !accs || accs.length === 0) return;
        const hexId = (await prov.request({ method: "eth_chainId" })) as string;
        const parsedId = parseInt(hexId, 16);
        setExtProvider(prov);
        setExtAddress(accs[0] as Address);
        setExtChainId(parsedId);
        if (parsedId === inkMainnet.id || parsedId === inkSepolia.id) {
          setSelectedChainId(parsedId);
        }
      } catch {}
    })();
    return () => {
      cancelled = true;
    };
  }, [providers, extAddress, privyState?.authenticated]);

  const usePrivyWallet = Boolean(privyState?.authenticated && privyState.address && privyState.provider);
  const address = usePrivyWallet ? privyState!.address : extAddress;
  const activeProvider = usePrivyWallet ? privyState!.provider : extProvider;
  const chainId = usePrivyWallet ? (privyState!.chainId ?? selectedChainId) : extChainId;

  const activeChain = useMemo(() => getChainById(selectedChainId), [selectedChainId]);

  const publicClient = useMemo(
    () =>
      createPublicClient({
        chain: activeChain,
        transport: http(),
      }),
    [activeChain]
  );

  const walletClient = useMemo(() => {
    if (!activeProvider || !address) return null;
    return createWalletClient({
      account: address,
      chain: activeChain,
      transport: custom(activeProvider),
    });
  }, [activeProvider, address, activeChain]);

  const ensureProviderOnChain = useCallback(async (prov: any, targetChainId: number) => {
    const hexChainId = `0x${targetChainId.toString(16)}`;
    try {
      await prov.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: hexChainId }],
      });
    } catch (err: any) {
      if (err?.code === 4902) {
        const chain = getChainById(targetChainId);
        await prov.request({
          method: "wallet_addEthereumChain",
          params: [
            {
              chainId: hexChainId,
              chainName: chain.name,
              nativeCurrency: chain.nativeCurrency,
              rpcUrls: [chain.rpcUrls.default.http[0]],
              blockExplorerUrls: [chain.blockExplorers.default.url],
            },
          ],
        });
      }
    }
  }, []);

  const switchChain = useCallback(
    async (targetChainId: number) => {
      setSelectedChainId(targetChainId);
      if (usePrivyWallet && privyState) {
        try {
          await privyState.switchChain(targetChainId);
        } catch {}
        return;
      }
      const prov = extProvider || (window as any).ethereum;
      if (!prov || !extAddress) return;
      try {
        await ensureProviderOnChain(prov, targetChainId);
        setExtChainId(targetChainId);
      } catch {}
    },
    [usePrivyWallet, privyState, extProvider, extAddress, ensureProviderOnChain]
  );

  const connect = useCallback(
    async (chosenProvider?: any) => {
      const prov = chosenProvider || providers[0]?.provider || (window as any).ethereum;
      if (!prov) {
        window.open("https://metamask.io/download/", "_blank");
        return;
      }
      setIsConnecting(true);
      try {
        const accounts = (await prov.request({ method: "eth_requestAccounts" })) as string[];
        let hexId = (await prov.request({ method: "eth_chainId" })) as string;
        let parsedId = parseInt(hexId, 16);
        try {
          localStorage.removeItem(DISCONNECT_KEY);
        } catch {}
        setExtProvider(prov);
        setExtAddress((accounts[0] as Address) ?? null);
        setExtChainId(parsedId);
        setShowConnectModal(false);

        if (parsedId === inkMainnet.id || parsedId === inkSepolia.id) {
          setSelectedChainId(parsedId);
        } else {
          // Automatically prompt switch to Ink Mainnet
          try {
            await ensureProviderOnChain(prov, inkMainnet.id);
            setExtChainId(inkMainnet.id);
            setSelectedChainId(inkMainnet.id);
          } catch {}
        }
      } finally {
        setIsConnecting(false);
      }
    },
    [providers, ensureProviderOnChain]
  );

  const loginWithPrivy = useCallback(() => {
    if (privyState) {
      setShowConnectModal(false);
      privyState.login();
    } else {
      setShowConnectModal(true);
    }
  }, [privyState]);

  const disconnect = useCallback(() => {
    try {
      localStorage.setItem(DISCONNECT_KEY, "1");
    } catch {}
    if (privyState?.authenticated) {
      void privyState.logout();
    }
    setExtAddress(null);
    setExtProvider(null);
  }, [privyState]);

  useEffect(() => {
    if (!extProvider?.on) return;
    const onAccountsChanged = (accs: string[]) => {
      setExtAddress((accs[0] as Address) ?? null);
    };
    const onChainChanged = (hex: string) => {
      const id = parseInt(hex, 16);
      setExtChainId(id);
      if (id === inkMainnet.id || id === inkSepolia.id) {
        setSelectedChainId(id);
      }
    };
    extProvider.on("accountsChanged", onAccountsChanged);
    extProvider.on("chainChanged", onChainChanged);
    return () => {
      extProvider.removeListener?.("accountsChanged", onAccountsChanged);
      extProvider.removeListener?.("chainChanged", onChainChanged);
    };
  }, [extProvider]);

  const openConnect = useCallback(
    (v: boolean) => {
      if (v && IS_PRIVY_ENABLED && privyState?.ready && !privyState.authenticated) {
        privyState.login();
        return;
      }
      setShowConnectModal(v);
    },
    [privyState]
  );

  return (
    <WalletContext.Provider
      value={{
        address,
        chainId,
        selectedChainId,
        isConnected: Boolean(address),
        isConnecting,
        providers,
        showConnectModal,
        setShowConnectModal: openConnect,
        publicClient,
        walletClient,
        connect,
        disconnect,
        switchChain,
        privyEnabled: IS_PRIVY_ENABLED,
        privyAuthenticated: Boolean(privyState?.authenticated),
        privyUserLabel: privyState?.userLabel ?? null,
        loginWithPrivy,
        hasEmbeddedWallet: Boolean(privyState?.hasEmbeddedWallet),
        exportWallet: privyState?.exportWallet ?? (async () => {}),
      }}
    >
      {children}
    </WalletContext.Provider>
  );
}

function PrivyWalletBridge({ children }: { children: React.ReactNode }) {
  const { ready, authenticated, user, login, logout, exportWallet } = usePrivy();
  const { wallets } = useWallets();
  const [provider, setProvider] = useState<any>(null);
  const [walletChainId, setWalletChainId] = useState<number | null>(null);

  const activePrivyWallet = useMemo(() => {
    if (!authenticated || wallets.length === 0) return null;
    // Prefer embedded Privy wallet if user signed in via email/social, else first connected wallet
    const embedded = wallets.find((w) => w.walletClientType === "privy");
    return embedded ?? wallets[0];
  }, [authenticated, wallets]);

  useEffect(() => {
    let cancelled = false;
    if (!activePrivyWallet) {
      setProvider(null);
      setWalletChainId(null);
      return;
    }
    (async () => {
      try {
        const ethProv = await activePrivyWallet.getEthereumProvider();
        if (cancelled) return;
        setProvider(ethProv);
        const rawChain = activePrivyWallet.chainId;
        const parsed =
          typeof rawChain === "string" && rawChain.includes(":")
            ? Number(rawChain.split(":")[1])
            : Number(rawChain);
        if (Number.isFinite(parsed) && parsed > 0) {
          setWalletChainId(parsed);
          if (parsed !== inkMainnet.id && parsed !== inkSepolia.id) {
            try {
              await activePrivyWallet.switchChain(inkMainnet.id);
              if (!cancelled) setWalletChainId(inkMainnet.id);
            } catch {}
          }
        }
      } catch {
        if (!cancelled) setProvider(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activePrivyWallet]);

  const userLabel = useMemo(() => {
    if (!user) return null;
    if (user.email?.address) return user.email.address;
    if (user.google?.email) return user.google.email;
    if (user.twitter?.username) return `@${user.twitter.username}`;
    if (user.discord?.username) return user.discord.username;
    return null;
  }, [user]);

  const switchPrivyChain = useCallback(
    async (targetChainId: number) => {
      if (!activePrivyWallet) return;
      await activePrivyWallet.switchChain(targetChainId);
      setWalletChainId(targetChainId);
    },
    [activePrivyWallet]
  );

  const hasEmbeddedWallet = useMemo(
    () => Boolean(authenticated && wallets.some((w) => w.walletClientType === "privy")),
    [authenticated, wallets]
  );

  const handleExportWallet = useCallback(async () => {
    if (!hasEmbeddedWallet) return;
    await exportWallet();
  }, [hasEmbeddedWallet, exportWallet]);

  const bridgeState = useMemo<PrivyBridgeState>(
    () => ({
      ready,
      authenticated,
      userLabel,
      address: (activePrivyWallet?.address as Address | undefined) ?? null,
      provider,
      chainId: walletChainId,
      login,
      logout,
      switchChain: switchPrivyChain,
      hasEmbeddedWallet,
      exportWallet: handleExportWallet,
    }),
    [ready, authenticated, userLabel, activePrivyWallet?.address, provider, walletChainId, login, logout, switchPrivyChain, hasEmbeddedWallet, handleExportWallet]
  );

  return <WalletProviderInner privyState={bridgeState}>{children}</WalletProviderInner>;
}

export function WalletProvider({ children }: { children: React.ReactNode }) {
  if (IS_PRIVY_ENABLED) {
    return (
      <PrivyProvider appId={PRIVY_APP_ID} config={PRIVY_CONFIG}>
        <PrivyWalletBridge>{children}</PrivyWalletBridge>
      </PrivyProvider>
    );
  }
  return <WalletProviderInner privyState={null}>{children}</WalletProviderInner>;
}

export function useWallet() {
  const ctx = useContext(WalletContext);
  if (!ctx) throw new Error("useWallet must be used inside WalletProvider");
  return ctx;
}
