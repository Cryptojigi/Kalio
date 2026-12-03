"use client";

import React, { useState } from "react";
import { WagmiProvider } from "wagmi";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createAppKit } from "@reown/appkit/react";
import { bsc } from "@reown/appkit/networks";
import { wagmiAdapter, projectId, networks } from "@/lib/wagmi";

const appUrl =
  process.env.NEXT_PUBLIC_APP_URL || "https://kalio-bsc.vercel.app";

const resolvedUrl =
  typeof window !== "undefined" ? window.location.origin : appUrl;

const metadata = {
  name: "Kalio",
  description:
    "Soulbound .ai Calibration, Epistemic Consensus & Proper Bounty Protocol on BNB Smart Chain",
  url: resolvedUrl,
  icons: [`${resolvedUrl}/logo.svg`],
};

// Binance Web3 Wallet pinned #1 for Agent ID holders
const featuredWalletIds = [
  "8a0ee50d18f22f46164773dd407759249537b42decb601703e4f1d5e09e2e5dc", // Binance Web3 Wallet
  "c57ca95b47569778a828d19178114f4db188b89b763c899ba0be274e97267d96", // MetaMask
  "4622a2b2d6af1c9844944291e5e7351a6aa24cd7b23099efac1b2fd875da31a0", // Trust Wallet
  "971e689d0a5be527bac79629b4ee9b925e82208e5168b73349669cc4e0fb41ec", // OKX Wallet
  "19177a98252e07ddfc9adf20b7f540c7f37d714a2d68f83f8a15e79f015cf703", // Rabby
];

createAppKit({
  adapters: [wagmiAdapter],
  projectId,
  networks: networks as [typeof bsc],
  defaultNetwork: bsc,
  metadata,
  allowUnsupportedChain: true,
  featuredWalletIds,
  allWallets: "SHOW",
  themeMode: "dark",
  themeVariables: {
    "--w3m-accent": "#10B981",
    "--w3m-color-mix": "#090B0C",
    "--w3m-color-mix-strength": 25,
    "--w3m-border-radius-master": "2px",
    "--w3m-z-index": 99999,
  },
  features: {
    analytics: false,
    email: false,
    socials: false,
    swaps: false,
    onramp: false,
  },
});

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(() => new QueryClient());

  return (
    <WagmiProvider config={wagmiAdapter.wagmiConfig}>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </WagmiProvider>
  );
}
