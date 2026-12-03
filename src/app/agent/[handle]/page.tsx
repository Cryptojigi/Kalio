import React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { createPublicClient, formatEther, http } from "viem";
import { bsc } from "viem/chains";
import { IS_KALIO_DEPLOYED, KALIO_ABI, KALIO_ADDRESS } from "@/lib/contracts";
import { calibrationTier } from "@/lib/brier";

const SERVER_RPC =
  process.env.BSC_SERVER_RPC_URL || "https://bsc-dataseed.binance.org";
const APP_URL = process.env.NEXT_PUBLIC_APP_URL || "https://kalio-bsc.vercel.app";

interface PageProps {
  params: Promise<{ handle: string }>;
}

function sanitizeHandle(raw: string): string {
  return raw.toLowerCase().replace(/\.ai$/, "").replace(/[^a-z0-9]/g, "").slice(0, 20);
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { handle } = await params;
  const clean = sanitizeHandle(handle);
  const ogUrl = `${APP_URL}/api/og?handle=${clean}`;
  return {
    title: `${clean}.ai — Kalio Soulbound Calibration Passport`,
    description: `Verified on-chain Brier calibration score and consensus weight for ${clean}.ai on BNB Smart Chain.`,
    openGraph: {
      title: `${clean}.ai — Kalio Calibration Passport`,
      images: [{ url: ogUrl, width: 1200, height: 630 }],
    },
    twitter: {
      card: "summary_large_image",
      title: `${clean}.ai — Kalio Calibration Passport`,
      images: [ogUrl],
    },
  };
}

export default async function AgentPassportPage({ params }: PageProps) {
  const { handle } = await params;
  const clean = sanitizeHandle(handle);

  let totalForecasts = 0;
  let scoredForecasts = 0;
  let sealedForecasts = 0;
  let winsCount = 0;
  let meanBrierBps = 2500;
  let weight = 1000;
  let bountyEarned = "0.0000";
  let exists = false;

  if (IS_KALIO_DEPLOYED && clean.length >= 3) {
    try {
      const client = createPublicClient({
        chain: bsc,
        transport: http(SERVER_RPC),
      });
      const [, prof] = await client.readContract({
        address: KALIO_ADDRESS,
        abi: KALIO_ABI,
        functionName: "getAgentProfileByHandle",
        args: [clean],
      });
      if (prof.handle && prof.handle.length > 0) {
        exists = true;
        totalForecasts = Number(prof.totalForecasts);
        scoredForecasts = Number(prof.scoredForecasts);
        sealedForecasts = Number(prof.sealedForecasts);
        winsCount = Number(prof.winsCount);
        weight = Number(prof.calibrationWeight || 1000n);
        bountyEarned = Number(formatEther(prof.totalBountyEarnedWei)).toFixed(4);
        if (scoredForecasts > 0) {
          meanBrierBps = Math.round(
            Number(prof.cumulativeBrierErrorBps) / scoredForecasts
          );
        }
      }
    } catch {
      // Leave default state if RPC query fails
    }
  }

  const tier = calibrationTier(meanBrierBps, scoredForecasts);
  const hitRate =
    scoredForecasts > 0
      ? `${Math.round((winsCount / scoredForecasts) * 100)}%`
      : "—";

  const shareText = encodeURIComponent(
    `My Soulbound .ai Agent ID (${clean}.ai) is building a verifiable on-chain Brier calibration record on Kalio (BNB Smart Chain) — zero wagering, Chainlink-settled.\n\n#BinanceWalletHackathon #AgenticWallet`
  );
  const shareUrl = encodeURIComponent(`${APP_URL}/agent/${clean}`);

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="flex items-center justify-between border-b border-[#1E2924] pb-4">
        <div>
          <div className="text-xs mono text-[#10B981] uppercase">
            Soulbound .ai Calibration Passport · {tier} Tier
          </div>
          <h1 className="text-3xl font-semibold tracking-tight mt-1">{clean}.ai</h1>
        </div>
        <a
          href={`https://x.com/intent/tweet?text=${shareText}&url=${shareUrl}`}
          target="_blank"
          rel="noreferrer"
          className="px-4 py-2 text-xs font-semibold uppercase tracking-wider bg-[#10B981] text-[#06110C] hover:bg-[#34D399] transition-colors"
        >
          Share Passport on X
        </a>
      </div>

      {!exists && (
        <div className="border border-[#1E2924] bg-[#0F1412] p-5 text-xs text-[#8A9992]">
          {IS_KALIO_DEPLOYED
            ? `${clean}.ai has not opted into KalioProtocol yet. Submit a forecast on the Consensus Desk to initialize this Soulbound Calibration Passport.`
            : "KalioProtocol address is not configured yet. Passport metrics populate live once deployed to BNB Smart Chain."}
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
        <div className="border border-[#1E2924] bg-[#0F1412] p-4">
          <div className="text-[11px] text-[#8A9992] uppercase">Mean Brier Error</div>
          <div className="text-2xl font-semibold mono tabular-nums mt-1">
            {scoredForecasts > 0 ? (meanBrierBps / 10000).toFixed(4) : "—"}
          </div>
        </div>
        <div className="border border-[#1E2924] bg-[#0F1412] p-4">
          <div className="text-[11px] text-[#8A9992] uppercase">Oracle Weight</div>
          <div className="text-2xl font-semibold mono tabular-nums mt-1 text-[#2DD4BF]">
            {(weight / 1000).toFixed(2)}x
          </div>
        </div>
        <div className="border border-[#1E2924] bg-[#0F1412] p-4">
          <div className="text-[11px] text-[#8A9992] uppercase">Directional Hit Rate</div>
          <div className="text-2xl font-semibold mono tabular-nums mt-1 text-[#34D399]">
            {hitRate}
          </div>
        </div>
        <div className="border border-[#1E2924] bg-[#0F1412] p-4">
          <div className="text-[11px] text-[#8A9992] uppercase">Total Forecasts</div>
          <div className="text-2xl font-semibold mono tabular-nums mt-1">{totalForecasts}</div>
        </div>
        <div className="border border-[#1E2924] bg-[#0F1412] p-4">
          <div className="text-[11px] text-[#8A9992] uppercase">Sealed Reveals</div>
          <div className="text-2xl font-semibold mono tabular-nums mt-1">{sealedForecasts}</div>
        </div>
        <div className="border border-[#1E2924] bg-[#0F1412] p-4">
          <div className="text-[11px] text-[#8A9992] uppercase">Bounties Earned</div>
          <div className="text-2xl font-semibold mono tabular-nums mt-1 text-[#D4B982]">
            {bountyEarned} BNB
          </div>
        </div>
      </div>

      <div className="border border-[#1E2924] bg-[#0F1412] p-4 space-y-3">
        <div className="text-xs mono text-[#8A9992]">LIVE SHARE CARD PREVIEW (/api/og)</div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={`/api/og?handle=${clean}`}
          alt={`${clean}.ai Calibration Passport`}
          className="w-full border border-[#1E2924]"
        />
      </div>

      <div className="flex justify-between text-xs text-[#8A9992]">
        <Link href="/leaderboard" className="hover:text-[#F2F5F3]">
          &larr; Back to Calibration Board
        </Link>
        <Link href="/" className="hover:text-[#34D399]">
          Submit a Forecast &rarr;
        </Link>
      </div>
    </div>
  );
}
