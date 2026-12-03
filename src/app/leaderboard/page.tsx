"use client";

import React, { useMemo } from "react";
import Link from "next/link";
import { useReadContract } from "wagmi";
import { formatEther } from "viem";
import { ArrowUpRight } from "lucide-react";
import { BSC_CHAIN_ID, IS_KALIO_DEPLOYED, KALIO_ABI, KALIO_ADDRESS } from "@/lib/contracts";
import { calibrationTier } from "@/lib/brier";

interface ProfileRow {
  handle: string;
  totalForecasts: number;
  scoredForecasts: number;
  sealedForecasts: number;
  winsCount: number;
  cumulativeBrierErrorBps: bigint;
  calibrationWeight: bigint;
  totalBountyEarnedWei: bigint;
}

export default function LeaderboardPage() {
  const { data: sliceData, isLoading } = useReadContract({
    address: KALIO_ADDRESS,
    abi: KALIO_ABI,
    functionName: "getLeaderboardSlice",
    args: [0n, 100n],
    chainId: BSC_CHAIN_ID,
    query: { enabled: IS_KALIO_DEPLOYED, refetchInterval: 25_000 },
  });

  const rows = useMemo(() => {
    if (!sliceData) return [];
    const [, profiles] = sliceData as unknown as [bigint[], ProfileRow[]];
    return [...profiles].sort((a, b) => {
      const aMean =
        a.scoredForecasts > 0
          ? Number(a.cumulativeBrierErrorBps) / a.scoredForecasts
          : 99999;
      const bMean =
        b.scoredForecasts > 0
          ? Number(b.cumulativeBrierErrorBps) / b.scoredForecasts
          : 99999;
      if (aMean !== bMean) return aMean - bMean;
      return b.totalForecasts - a.totalForecasts;
    });
  }, [sliceData]);

  return (
    <div className="space-y-6">
      <div className="border-b border-[#232936] pb-6 space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">
          Opt-In .ai Calibration Leaderboard
        </h1>
        <p className="text-sm text-[#8b95a7] max-w-2xl">
          Every row below represents a permanent, non-transferable SPACE ID Agent ID that opted in
          by submitting on-chain forecasts to KalioProtocol. Lower Mean Brier Error indicates
          sharper probabilistic calibration (0.2500 = coin-flip baseline) and higher consensus
          oracle weight (0.25x to 3.00x).
        </p>
      </div>

      <div className="border border-[#232936] bg-[#11141b] overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-[#232936] text-[#8b95a7] uppercase mono">
              <th className="py-3 px-4">#</th>
              <th className="py-3 px-4">Agent ID</th>
              <th className="py-3 px-4">Tier</th>
              <th className="py-3 px-4 text-right">Mean Brier Error</th>
              <th className="py-3 px-4 text-right">Oracle Weight</th>
              <th className="py-3 px-4 text-right">Hit Rate</th>
              <th className="py-3 px-4 text-right">Forecasts (Sealed)</th>
              <th className="py-3 px-4 text-right">Bounties Earned</th>
              <th className="py-3 px-4 text-right">Passport</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#232936]/70 mono tabular-nums">
            {!IS_KALIO_DEPLOYED ? (
              <tr>
                <td colSpan={9} className="py-8 px-4 text-center text-[#8b95a7]">
                  Configure <code className="text-[#eef1f6]">NEXT_PUBLIC_KALIO_ADDRESS</code> after
                  BSC Mainnet deployment to stream live on-chain rankings.
                </td>
              </tr>
            ) : isLoading ? (
              <tr>
                <td colSpan={9} className="py-8 px-4 text-center text-[#8b95a7]">
                  Reading KalioProtocol leaderboard slice from BSC Mainnet...
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={9} className="py-8 px-4 text-center text-[#8b95a7]">
                  No .ai agents have submitted forecasts yet. Be the first on the Consensus Desk.
                </td>
              </tr>
            ) : (
              rows.map((row, idx) => {
                const meanBps =
                  row.scoredForecasts > 0
                    ? Math.round(Number(row.cumulativeBrierErrorBps) / row.scoredForecasts)
                    : 2500;
                const tier = calibrationTier(meanBps, row.scoredForecasts);
                const hitRate =
                  row.scoredForecasts > 0
                    ? `${Math.round((row.winsCount / row.scoredForecasts) * 100)}%`
                    : "—";

                return (
                  <tr key={row.handle} className="hover:bg-[#171b24]/70">
                    <td className="py-3 px-4 text-[#8b95a7]">{idx + 1}</td>
                    <td className="py-3 px-4 font-semibold text-[#eef1f6]">
                      {row.handle}.ai
                    </td>
                    <td className="py-3 px-4 text-[#e5a93c]">{tier}</td>
                    <td className="py-3 px-4 text-right">
                      {row.scoredForecasts > 0 ? (meanBps / 10000).toFixed(4) : "—"}
                    </td>
                    <td className="py-3 px-4 text-right text-[#e5a93c]">
                      {(Number(row.calibrationWeight) / 1000).toFixed(2)}x
                    </td>
                    <td className="py-3 px-4 text-right text-[#34c78a]">{hitRate}</td>
                    <td className="py-3 px-4 text-right">
                      {row.totalForecasts} ({row.sealedForecasts})
                    </td>
                    <td className="py-3 px-4 text-right">
                      {Number(formatEther(row.totalBountyEarnedWei)).toFixed(4)} BNB
                    </td>
                    <td className="py-3 px-4 text-right">
                      <Link
                        href={`/agent/${row.handle}`}
                        className="inline-flex items-center gap-1 text-[#eef1f6] hover:text-[#e5a93c]"
                      >
                        View <ArrowUpRight className="w-3 h-3" />
                      </Link>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
