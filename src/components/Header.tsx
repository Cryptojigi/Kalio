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
    { href: "/", label: "Predict" },
    { href: "/leaderboard", label: "Leaderboard" },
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
      <header className="border-b border-[#1E2924] bg-[#090B0C]/82 backdrop-blur-md sticky top-0 z-40 w-full">
        <div className="max-w-6xl mx-auto px-3.5 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-4 lg:gap-6 min-w-0">
            <Link href="/" className="flex items-center gap-2 sm:gap-2.5 group shrink-0">
              <KalioLogo size={26} />
              <span className="font-semibold tracking-tight text-lg sm:text-xl text-[#F2F5F3]">
                kalio
              </span>
              <span className="hidden lg:inline text-xs text-[#8A9992] border-l border-[#1E2924] pl-2.5">
                BNB Chain · .ai Predictions
              </span>
            </Link>

            <nav className="hidden md:flex items-center gap-1 ml-2">
              {navItems.map((item) => {
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`px-3 py-1.5 text-sm transition-colors whitespace-nowrap ${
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
                  className={`px-3 py-1.5 text-sm transition-colors whitespace-nowrap ${
                    pathname === `/agent/${cleanHandle}`
                      ? "text-[#F2F5F3] border-b-2 border-[#10B981]"
                      : "text-[#8A9992] hover:text-[#F2F5F3]"
                  }`}
                >
                  My Profile
                </Link>
              )}
            </nav>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            {effectiveConnected && !cleanHandle && (
              <button
                onClick={() => setShowClaimGuide(true)}
                className="hidden lg:inline-flex items-center gap-1.5 text-xs px-2.5 py-1.5 border border-[#10B981]/40 text-[#34D399] hover:bg-[#10B981]/10 transition-colors whitespace-nowrap"
              >
                <HelpCircle className="w-3.5 h-3.5" />
                Get Free .ai Name
              </button>
            )}

            {wrongNetwork && (
              <button
                onClick={() => switchChain({ chainId: BSC_CHAIN_ID })}
                disabled={isSwitchingChain}
                className="text-xs px-2 sm:px-3 py-1.5 sm:py-2 border border-[#F87171]/60 bg-[#F87171]/10 text-[#F87171] hover:bg-[#F87171]/20 transition-colors whitespace-nowrap"
              >
                {isSwitchingChain ? (
                  "Switching..."
                ) : (
                  <>
                    <span className="sm:hidden">Switch Chain</span>
                    <span className="hidden sm:inline">Switch to BSC</span>
                  </>
                )}
              </button>
            )}

            {effectiveConnected && effectiveAddress ? (
              <div className="relative" ref={menuRef}>
                <button
                  onClick={() => setMenuOpen((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 sm:gap-2.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium border border-[#10B981]/60 bg-[#151C19] hover:border-[#34D399] transition-colors mono tabular-nums max-w-full"
                >
                  {formattedBnb !== null && (
                    <span className="hidden sm:inline text-[#D4B982] pr-2.5 border-r border-[#1E2924]">
                      {formattedBnb} BNB
                    </span>
                  )}
                  {cleanHandle ? (
                    <span className="inline-flex items-center gap-1.5 text-[#34D399] font-semibold max-w-[130px] sm:max-w-none truncate">
                      <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{cleanHandle}.ai</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-[#F2F5F3]">
                      <Terminal className="w-3.5 h-3.5 text-[#2DD4BF] shrink-0" />
                      <span className="sm:hidden">
                        {effectiveAddress.slice(0, 4)}…{effectiveAddress.slice(-4)}
                      </span>
                      <span className="hidden sm:inline">
                        {effectiveAddress.slice(0, 6)}...{effectiveAddress.slice(-4)}
                      </span>
                    </span>
                  )}
                  <ChevronDown className="w-3.5 h-3.5 text-[#8A9992] shrink-0" />
                </button>

                {menuOpen && (
                  <div className="absolute right-0 mt-2 w-[min(18rem,calc(100vw-1.75rem))] border border-[#1E2924] bg-[#0F1412] shadow-2xl p-4 space-y-3 z-50">
                    <div className="flex items-center justify-between border-b border-[#1E2924] pb-2.5">
                      <div className="min-w-0">
                        <div className="text-xs uppercase text-[#8A9992]">
                          Connected · BNB Smart Chain
                        </div>
                        <div className="text-xs mono text-[#F2F5F3] mt-0.5 truncate">
                          {effectiveAddress.slice(0, 10)}...{effectiveAddress.slice(-8)}
                        </div>
                      </div>
                      <button
                        onClick={() => {
                          navigator.clipboard.writeText(effectiveAddress);
                          setCopiedAddr(true);
                          setTimeout(() => setCopiedAddr(false), 1500);
                        }}
                        className="p-1.5 border border-[#1E2924] text-[#8A9992] hover:text-[#F2F5F3] hover:border-[#10B981] shrink-0"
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
                      <div className="text-xs uppercase text-[#8A9992]">
                        Your .ai Name
                      </div>
                      {cleanHandle ? (
                        <div className="flex items-center justify-between">
                          <span className="text-[#34D399] font-semibold truncate">
                            {cleanHandle}.ai
                          </span>
                          <Link
                            href={`/agent/${cleanHandle}`}
                            onClick={() => setMenuOpen(false)}
                            className="inline-flex items-center gap-0.5 text-[#2DD4BF] hover:underline shrink-0"
                          >
                            Profile <ArrowUpRight className="w-3 h-3" />
                          </Link>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[#8A9992]">No .ai name yet</span>
                          <button
                            onClick={() => {
                              setMenuOpen(false);
                              setShowClaimGuide(true);
                            }}
                            className="text-[#34D399] hover:underline shrink-0"
                          >
                            How to get one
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
                className="inline-flex items-center gap-2 px-3 sm:px-4 py-1.5 sm:py-2 text-xs font-semibold bg-[#10B981] text-[#06110C] hover:bg-[#34D399] transition-colors whitespace-nowrap"
              >
                Connect Wallet
              </button>
            )}
          </div>
        </div>

        {/* Mobile Segmented Navigation Bar */}
        <nav
          aria-label="Mobile navigation"
          className="md:hidden flex border-t border-[#1E2924] bg-[#090B0C]/85 w-full"
        >
          {navItems.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex-1 text-center py-2.5 text-sm font-medium transition-colors ${
                  active
                    ? "text-[#34D399] border-b-2 border-[#10B981] bg-[#0F1412]/70"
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
              className={`flex-1 text-center py-2.5 text-xs font-medium transition-colors ${
                pathname === `/agent/${cleanHandle}`
                  ? "text-[#34D399] border-b-2 border-[#10B981] bg-[#0F1412]/70"
                  : "text-[#8A9992] hover:text-[#F2F5F3]"
              }`}
            >
              My Profile
            </Link>
          )}
        </nav>
      </header>

      {showClaimGuide && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="bg-[#0F1412] border border-[#1E2924] max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">How to Get Your Free .ai Name in Binance App</h3>
              <button
                onClick={() => setShowClaimGuide(false)}
                className="text-[#8A9992] hover:text-[#F2F5F3]"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-sm text-[#8A9992] leading-relaxed">
              Kalio gives each <code className="mono text-xs text-[#F2F5F3]">name.ai</code> owner one
              permanent prediction score so nobody can spam the leaderboard with fake wallets. You
              can claim your name inside the official Binance App:
            </p>
            <ol className="text-sm text-[#F2F5F3] space-y-2 list-decimal list-inside">
              <li>Open the Binance App (v3.22.2+) and tap <span className="text-[#34D399]">Wallet</span>.</li>
              <li>Tap the homepage banner: <span className="text-[#34D399]">Wallet &rarr; Agent ID</span>.</li>
              <li>Pick your permanent lowercase name (3–15 letters/numbers) and confirm once on BNB Chain.</li>
            </ol>
            <p className="text-xs text-[#8A9992] leading-relaxed">
              Already have a <code className="mono text-[#F2F5F3]">.ai</code> name inside your{" "}
              <span className="text-[#F2F5F3]">Binance Agentic Wallet sub-account</span>? QR logins
              connect your main Web3 wallet instead — open{" "}
              <span className="text-[#34D399]">AI Agent &amp; Pro Tools</span> at the bottom of the
              Predict card to copy a 1-tap prompt for Binance AI Pro or CLI!
            </p>
          </div>
        </div>
      )}
    </>
  );
}
