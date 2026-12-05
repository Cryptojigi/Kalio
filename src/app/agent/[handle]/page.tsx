import React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { createPublicClient, formatEther, http } from "viem";
import { bsc } from "viem/chains";
import { IS_KALIO_DEPLOYED, KALIO_ABI, KALIO_ADDRESS } from "@/lib/contracts";
import { friendlyAccuracyScore, friendlyTierLabel } from "@/lib/brier";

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
    title: `${clean}.ai — Kalio Prediction Profile`,
    description: `Verified on-chain prediction accuracy score and track record for ${clean}.ai on BNB Smart Chain.`,
    openGraph: {
      title: `${clean}.ai — Kalio Prediction Profile`,
      images: [{ url: ogUrl, width: 1200, height: 630 }],
    },
    twitter: {
      card: "summary_large_image",
      title: `${clean}.ai — Kalio Prediction Profile`,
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

  const tier = friendlyTierLabel(meanBrierBps, scoredForecasts);
  const hitRate =
    scoredForecasts > 0
      ? `${Math.round((winsCount / scoredForecasts) * 100)}%`
      : "—";

  const shareText = encodeURIComponent(
    `My ${clean}.ai profile is building a verified crypto prediction accuracy score on Kalio (BNB Smart Chain) — zero money risked.\n\n#BinanceWalletHackathon #AgenticWallet`
  );
  const shareUrl = encodeURIComponent(`${APP_URL}/agent/${clean}`);

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border border-[#1E2924] bg-[#0F1412]/88 backdrop-blur-sm p-5 sm:p-6">
        <div className="min-w-0">
          <div className="text-xs text-[#10B981] uppercase font-semibold">
            Verified .ai Prediction Profile · {tier} Level
          </div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight mt-1 break-all">
            {clean}.ai
          </h1>
        </div>
        <a
          href={`https://x.com/intent/tweet?text=${shareText}&url=${shareUrl}`}
          target="_blank"
          rel="noreferrer"
          className="self-start sm:self-auto px-4 py-2 text-xs font-semibold uppercase tracking-wider bg-[#10B981] text-[#06110C] hover:bg-[#34D399] transition-colors shrink-0"
        >
          Share on X
        </a>
      </div>

      {!exists && (
        <div className="border border-[#1E2924] bg-[#0F1412]/88 backdrop-blur-sm p-5 text-sm text-[#9BA9A2]">
          {IS_KALIO_DEPLOYED
            ? `${clean}.ai has not made a prediction yet. Make a free call on the Predict page to activate this profile.`
            : "Kalio contract address is not configured yet. Profile stats load automatically once deployed."}
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
        <div className="border border-[#1E2924] bg-[#0F1412]/88 backdrop-blur-sm p-4">
          <div className="text-xs text-[#8A9992] uppercase">Accuracy Score</div>
          <div className="text-2xl font-semibold tabular-nums mt-1">
            {scoredForecasts > 0 ? `${friendlyAccuracyScore(meanBrierBps)} / 100` : "—"}
          </div>
        </div>
        <div className="border border-[#1E2924] bg-[#0F1412]/88 backdrop-blur-sm p-4">
          <div className="text-xs text-[#8A9992] uppercase">Win Rate</div>
          <div className="text-2xl font-semibold tabular-nums mt-1 text-[#34D399]">
            {hitRate}
          </div>
        </div>
        <div className="border border-[#1E2924] bg-[#0F1412]/88 backdrop-blur-sm p-4">
          <div className="text-xs text-[#8A9992] uppercase">Crowd Influence</div>
          <div className="text-2xl font-semibold tabular-nums mt-1 text-[#2DD4BF]">
            {(weight / 1000).toFixed(2)}x
          </div>
        </div>
        <div className="border border-[#1E2924] bg-[#0F1412]/88 backdrop-blur-sm p-4">
          <div className="text-xs text-[#8A9992] uppercase">Predictions Made</div>
          <div className="text-2xl font-semibold tabular-nums mt-1">{totalForecasts}</div>
        </div>
        <div className="border border-[#1E2924] bg-[#0F1412]/88 backdrop-blur-sm p-4">
          <div className="text-xs text-[#8A9992] uppercase">Hidden Calls</div>
          <div className="text-2xl font-semibold tabular-nums mt-1">{sealedForecasts}</div>
        </div>
        <div className="border border-[#1E2924] bg-[#0F1412]/88 backdrop-blur-sm p-4">
          <div className="text-xs text-[#8A9992] uppercase">BNB Earned</div>
          <div className="text-2xl font-semibold tabular-nums mt-1 text-[#D4B982]">
            {bountyEarned} BNB
          </div>
        </div>
      </div>

      <div className="border border-[#1E2924] bg-[#0F1412]/88 backdrop-blur-sm p-4 space-y-3">
        <div className="text-xs text-[#8A9992] uppercase">Share Card Preview</div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={`/api/og?handle=${clean}`}
          alt={`${clean}.ai Prediction Profile`}
          className="w-full border border-[#1E2924]"
        />
      </div>

      <div className="flex justify-between gap-3 text-sm">
        <Link
          href="/leaderboard"
          className="px-3.5 py-2 border border-[#1E2924] bg-[#0F1412]/88 backdrop-blur-sm text-[#8A9992] hover:text-[#F2F5F3] transition-colors"
        >
          &larr; Back to Leaderboard
        </Link>
        <Link
          href="/"
          className="px-3.5 py-2 border border-[#1E2924] bg-[#0F1412]/88 backdrop-blur-sm text-[#34D399] hover:border-[#10B981] transition-colors"
        >
          Make a Prediction &rarr;
        </Link>
      </div>
    </div>
  );
}
