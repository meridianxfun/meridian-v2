import type { PrivyClientConfig } from "@privy-io/react-auth";
import { inkMainnet, inkSepolia } from "./chains";

export const PRIVY_APP_ID = (import.meta.env.VITE_PRIVY_APP_ID || "").trim();
export const IS_PRIVY_ENABLED = PRIVY_APP_ID.length > 0;

export const PRIVY_CONFIG: PrivyClientConfig = {
  appearance: {
    theme: "light",
    accentColor: "#059669",
    logo: "https://meridianx.fun/favicon.svg",
    landingHeader: "Sign in to MERIDIAN",
    loginMessage: "Trade xStocks & crypto pairs on Ink Mainnet with embedded or external wallets.",
  },
  loginMethods: ["email", "wallet", "google", "twitter", "discord"],
  defaultChain: inkMainnet,
  supportedChains: [inkMainnet, inkSepolia],
  embeddedWallets: {
    ethereum: {
      createOnLogin: "users-without-wallets",
    },
  },
};
