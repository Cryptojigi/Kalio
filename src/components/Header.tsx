"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAccount, useReadContract } from "wagmi";
import { useAppKit } from "@reown/appkit/react";
import { ShieldCheck, Terminal, HelpCircle, X } from "lucide-react";
import { HANDLE_REGISTRY_ABI, HANDLE_REGISTRY_ADDRESS, BSC_CHAIN_ID } from "@/lib/contracts";

export function Header() {
  const pathname = usePathname();
  const { address, isConnected } = useAccount();
  const { open } = useAppKit();
  const [showClaimGuide, setShowClaimGuide] = useState(false);

  const { data: handle } = useReadContract({
    address: HANDLE_REGISTRY_ADDRESS,
    abi: HANDLE_REGISTRY_ABI,
    functionName: "handleOf",
    args: address ? [address] : undefined,
    chainId: BSC_CHAIN_ID,
    query: { enabled: Boolean(address) },
  });

  const cleanHandle = typeof handle === "string" && handle.length > 0 ? handle : null;

  const navItems = [
    { href: "/", label: "Consensus Desk" },
    { href: "/leaderboard", label: "Calibration Board" },
  ];

  return (
    <>
      <header className="border-b border-[#232936] bg-[#0a0c10]/95 backdrop-blur sticky top-0 z-40">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-8">
            <Link href="/" className="flex items-center gap-2.5 group">
              <div className="w-7 h-7 border border-[#e5a93c] flex items-center justify-center text-[#e5a93c] mono text-xs font-semibold">
                K
              </div>
              <span className="font-semibold tracking-tight text-lg text-[#eef1f6]">
                kalio
              </span>
              <span className="hidden sm:inline text-xs text-[#8b95a7] border-l border-[#232936] pl-2.5">
                BSC · Agent ID Protocol
              </span>
            </Link>

            <nav className="flex items-center gap-1">
              {navItems.map((item) => {
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`px-3 py-1.5 text-sm transition-colors ${
                      active
                        ? "text-[#eef1f6] border-b-2 border-[#e5a93c]"
                        : "text-[#8b95a7] hover:text-[#eef1f6]"
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
              {cleanHandle && (
                <Link
                  href={`/agent/${cleanHandle}`}
                  className={`px-3 py-1.5 text-sm transition-colors ${
                    pathname === `/agent/${cleanHandle}`
                      ? "text-[#eef1f6] border-b-2 border-[#e5a93c]"
                      : "text-[#8b95a7] hover:text-[#eef1f6]"
                  }`}
                >
                  My Passport
                </Link>
              )}
            </nav>
          </div>

          <div className="flex items-center gap-3">
            {isConnected && !cleanHandle && (
              <button
                onClick={() => setShowClaimGuide(true)}
                className="hidden md:inline-flex items-center gap-1.5 text-xs px-2.5 py-1.5 border border-[#e5a93c]/40 text-[#e5a93c] hover:bg-[#e5a93c]/10 transition-colors"
              >
                <HelpCircle className="w-3.5 h-3.5" />
                Claim .ai Agent ID
              </button>
            )}

            <button
              onClick={() => open()}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium border border-[#232936] bg-[#11141b] hover:border-[#e5a93c] transition-colors mono"
            >
              {isConnected ? (
                cleanHandle ? (
                  <>
                    <ShieldCheck className="w-3.5 h-3.5 text-[#34c78a]" />
                    <span className="text-[#eef1f6]">{cleanHandle}.ai</span>
                  </>
                ) : (
                  <>
                    <Terminal className="w-3.5 h-3.5 text-[#e5a93c]" />
                    <span>
                      {address?.slice(0, 6)}...{address?.slice(-4)}
                    </span>
                  </>
                )
              ) : (
                <span>Connect Wallet</span>
              )}
            </button>
          </div>
        </div>
      </header>

      {showClaimGuide && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="bg-[#11141b] border border-[#232936] max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">How to Claim Your .ai Agent ID</h3>
              <button
                onClick={() => setShowClaimGuide(false)}
                className="text-[#8b95a7] hover:text-[#eef1f6]"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-sm text-[#8b95a7] leading-relaxed">
              Kalio enforces strictly 1 soulbound forecast per SPACE ID Agent ID
              (<code className="mono text-xs text-[#eef1f6]">0x60B9...022F</code>). Agent IDs can only be
              claimed directly inside the official Binance App:
            </p>
            <ol className="text-sm text-[#eef1f6] space-y-2 list-decimal list-inside">
              <li>Open the updated Binance App (v3.22.2+) and switch to Web3 Wallet.</li>
              <li>Tap the homepage banner: <span className="text-[#e5a93c]">Wallet &rarr; Agent ID</span>.</li>
              <li>Choose a permanent lowercase handle (3–15 alphanumeric chars) and confirm on BNB Smart Chain.</li>
            </ol>
            <p className="text-xs text-[#8b95a7]">
              Kalio never displays Agentic Wallet QR logins or collects pairing codes. For CLI agents, run{" "}
              <code className="mono text-[#eef1f6]">baw contract-call preview</code> locally.
            </p>
          </div>
        </div>
      )}
    </>
  );
}
