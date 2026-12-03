"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  useAccount,
  useBalance,
  useChainId,
  useDisconnect as useWagmiDisconnect,
  useReadContract,
  useSwitchChain,
} from "wagmi";
import {
  useAppKit,
  useAppKitAccount,
  useDisconnect as useAppKitDisconnect,
} from "@reown/appkit/react";
import { formatEther, type Address } from "viem";
import {
  ShieldCheck,
  Terminal,
  HelpCircle,
  X,
  ChevronDown,
  Copy,
  Check,
  LogOut,
  ArrowUpRight,
  Wallet,
} from "lucide-react";
import { KalioLogo } from "@/components/KalioLogo";
import { HANDLE_REGISTRY_ABI, HANDLE_REGISTRY_ADDRESS, BSC_CHAIN_ID } from "@/lib/contracts";

export function Header() {
  const pathname = usePathname();
  const { address: wagmiAddress, isConnected: wagmiConnected } = useAccount();
  const { address: appKitAddress, isConnected: appKitConnected } = useAppKitAccount();
  const { open } = useAppKit();
  const { disconnect: wagmiDisconnect } = useWagmiDisconnect();
  const { disconnect: appKitDisconnect } = useAppKitDisconnect();
  const chainId = useChainId();
  const { switchChain, isPending: isSwitchingChain } = useSwitchChain();

  const effectiveAddress = (wagmiAddress || appKitAddress) as Address | undefined;
  const effectiveConnected = Boolean((wagmiConnected || appKitConnected) && effectiveAddress);
  const wrongNetwork = wagmiConnected && chainId !== BSC_CHAIN_ID;

  const [showClaimGuide, setShowClaimGuide] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [copiedAddr, setCopiedAddr] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  const { data: handle } = useReadContract({
    address: HANDLE_REGISTRY_ADDRESS,
    abi: HANDLE_REGISTRY_ABI,
    functionName: "handleOf",
    args: effectiveAddress ? [effectiveAddress] : undefined,
    chainId: BSC_CHAIN_ID,
    query: { enabled: Boolean(effectiveAddress) },
  });

  const { data: balanceData } = useBalance({
    address: effectiveAddress,
    chainId: BSC_CHAIN_ID,
    query: { enabled: Boolean(effectiveAddress) },
  });

  const cleanHandle = typeof handle === "string" && handle.length > 0 ? handle : null;
  const formattedBnb = balanceData
    ? Number(formatEther(balanceData.value)).toFixed(4)
    : null;

  const navItems = [
    { href: "/", label: "Consensus Desk" },
    { href: "/leaderboard", label: "Calibration Board" },
  ];

  async function handleFullDisconnect() {
    setMenuOpen(false);
    try {
      await appKitDisconnect();
    } catch {
      // Fallback to wagmi disconnect
    }
    wagmiDisconnect();
  }

  return (
    <>
      <header className="border-b border-[#1E2924] bg-[#090B0C]/95 backdrop-blur sticky top-0 z-40">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-8">
            <Link href="/" className="flex items-center gap-2.5 group">
              <KalioLogo size={28} />
              <span className="font-semibold tracking-tight text-lg text-[#F2F5F3]">
                kalio
              </span>
              <span className="hidden sm:inline text-xs text-[#8A9992] border-l border-[#1E2924] pl-2.5">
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
                        ? "text-[#F2F5F3] border-b-2 border-[#10B981]"
                        : "text-[#8A9992] hover:text-[#F2F5F3]"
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
                      ? "text-[#F2F5F3] border-b-2 border-[#10B981]"
                      : "text-[#8A9992] hover:text-[#F2F5F3]"
                  }`}
                >
                  My Passport
                </Link>
              )}
            </nav>
          </div>

          <div className="flex items-center gap-2.5">
            {effectiveConnected && !cleanHandle && (
              <button
                onClick={() => setShowClaimGuide(true)}
                className="hidden md:inline-flex items-center gap-1.5 text-xs px-2.5 py-1.5 border border-[#10B981]/40 text-[#34D399] hover:bg-[#10B981]/10 transition-colors"
              >
                <HelpCircle className="w-3.5 h-3.5" />
                Claim .ai Agent ID
              </button>
            )}

            {wrongNetwork && (
              <button
                onClick={() => switchChain({ chainId: BSC_CHAIN_ID })}
                disabled={isSwitchingChain}
                className="text-xs px-3 py-2 border border-[#F87171]/60 bg-[#F87171]/10 text-[#F87171] hover:bg-[#F87171]/20 transition-colors"
              >
                {isSwitchingChain ? "Switching..." : "Switch to BSC"}
              </button>
            )}

            {effectiveConnected && effectiveAddress ? (
              <div className="relative" ref={menuRef}>
                <button
                  onClick={() => setMenuOpen((prev) => !prev)}
                  className="inline-flex items-center gap-2.5 px-3 py-1.5 text-xs font-medium border border-[#10B981]/60 bg-[#151C19] hover:border-[#34D399] transition-colors mono tabular-nums"
                >
                  {formattedBnb !== null && (
                    <span className="hidden sm:inline text-[#D4B982] pr-2.5 border-r border-[#1E2924]">
                      {formattedBnb} BNB
                    </span>
                  )}
                  {cleanHandle ? (
                    <span className="inline-flex items-center gap-1.5 text-[#34D399] font-semibold">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      {cleanHandle}.ai
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-[#F2F5F3]">
                      <Terminal className="w-3.5 h-3.5 text-[#2DD4BF]" />
                      {effectiveAddress.slice(0, 6)}...{effectiveAddress.slice(-4)}
                    </span>
                  )}
                  <ChevronDown className="w-3.5 h-3.5 text-[#8A9992]" />
                </button>

                {menuOpen && (
                  <div className="absolute right-0 mt-2 w-72 border border-[#1E2924] bg-[#0F1412] shadow-2xl p-4 space-y-3 z-50">
                    <div className="flex items-center justify-between border-b border-[#1E2924] pb-2.5">
                      <div>
                        <div className="text-[10px] uppercase text-[#8A9992]">
                          Connected · BNB Smart Chain
                        </div>
                        <div className="text-xs mono text-[#F2F5F3] mt-0.5">
                          {effectiveAddress.slice(0, 10)}...{effectiveAddress.slice(-8)}
                        </div>
                      </div>
                      <button
                        onClick={() => {
                          navigator.clipboard.writeText(effectiveAddress);
                          setCopiedAddr(true);
                          setTimeout(() => setCopiedAddr(false), 1500);
                        }}
                        className="p-1.5 border border-[#1E2924] text-[#8A9992] hover:text-[#F2F5F3] hover:border-[#10B981]"
                        title="Copy full address"
                      >
                        {copiedAddr ? (
                          <Check className="w-3.5 h-3.5 text-[#34D399]" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>

                    <div className="border border-[#1E2924] bg-[#090B0C] p-3 text-xs space-y-1">
                      <div className="text-[10px] uppercase text-[#8A9992]">
                        Agent ID Status
                      </div>
                      {cleanHandle ? (
                        <div className="flex items-center justify-between">
                          <span className="text-[#34D399] font-semibold">
                            Verified: {cleanHandle}.ai
                          </span>
                          <Link
                            href={`/agent/${cleanHandle}`}
                            onClick={() => setMenuOpen(false)}
                            className="inline-flex items-center gap-0.5 text-[#2DD4BF] hover:underline"
                          >
                            Passport <ArrowUpRight className="w-3 h-3" />
                          </Link>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between">
                          <span className="text-[#8A9992]">No .ai ID on this address</span>
                          <button
                            onClick={() => {
                              setMenuOpen(false);
                              setShowClaimGuide(true);
                            }}
                            className="text-[#34D399] hover:underline"
                          >
                            How to claim
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <button
                        onClick={() => {
                          setMenuOpen(false);
                          open({ view: "Account" });
                        }}
                        className="inline-flex items-center justify-center gap-1.5 py-2 px-2.5 text-xs border border-[#1E2924] text-[#F2F5F3] hover:border-[#10B981]"
                      >
                        <Wallet className="w-3.5 h-3.5 text-[#8A9992]" />
                        Account
                      </button>
                      <button
                        onClick={handleFullDisconnect}
                        className="inline-flex items-center justify-center gap-1.5 py-2 px-2.5 text-xs border border-[#1E2924] text-[#F87171] hover:border-[#F87171]/60"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        Disconnect
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <button
                onClick={() => open()}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#10B981] text-[#06110C] hover:bg-[#34D399] transition-colors"
              >
                Connect Wallet
              </button>
            )}
          </div>
        </div>
      </header>

      {showClaimGuide && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="bg-[#0F1412] border border-[#1E2924] max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">How to Claim Your .ai Agent ID</h3>
              <button
                onClick={() => setShowClaimGuide(false)}
                className="text-[#8A9992] hover:text-[#F2F5F3]"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-sm text-[#8A9992] leading-relaxed">
              Kalio enforces strictly 1 soulbound forecast per SPACE ID Agent ID
              (<code className="mono text-xs text-[#F2F5F3]">0x60B9...022F</code>). Agent IDs can only be
              claimed directly inside the official Binance App:
            </p>
            <ol className="text-sm text-[#F2F5F3] space-y-2 list-decimal list-inside">
              <li>Open the updated Binance App (v3.22.2+) and switch to Web3 Wallet.</li>
              <li>Tap the homepage banner: <span className="text-[#34D399]">Wallet &rarr; Agent ID</span>.</li>
              <li>Choose a permanent lowercase handle (3–15 alphanumeric chars) and confirm on BNB Smart Chain.</li>
            </ol>
            <p className="text-xs text-[#8A9992]">
              Kalio never displays Agentic Wallet QR logins or collects pairing codes. For CLI agents, run{" "}
              <code className="mono text-[#F2F5F3]">baw contract-call preview</code> locally.
            </p>
          </div>
        </div>
      )}
    </>
  );
}
