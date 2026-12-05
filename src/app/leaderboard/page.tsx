"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useReadContract } from "wagmi";
import { formatEther } from "viem";
import { ArrowUpRight, Search } from "lucide-react";
import { BSC_CHAIN_ID, IS_KALIO_DEPLOYED, KALIO_ABI, KALIO_ADDRESS } from "@/lib/contracts";
import { friendlyAccuracyScore, friendlyTierLabel } from "@/lib/brier";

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
  const [searchQuery, setSearchQuery] = useState("");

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

  const filteredRows = useMemo(() => {
    const clean = searchQuery.trim().toLowerCase().replace(/\.ai$/, "");
    if (!clean) return rows;
    return rows.filter((r) => r.handle.toLowerCase().includes(clean));
  }, [rows, searchQuery]);

  const topScore = useMemo(() => {
    const firstScored = rows.find((r) => r.scoredForecasts > 0);
    if (!firstScored) return "—";
    const bps = Math.round(
      Number(firstScored.cumulativeBrierErrorBps) / firstScored.scoredForecasts
    );
    return `${friendlyAccuracyScore(bps)} / 100`;
  }, [rows]);

  const totalEarnedBnb = useMemo(() => {
    const sumWei = rows.reduce((acc, r) => acc + r.totalBountyEarnedWei, 0n);
    return Number(formatEther(sumWei)).toFixed(4);
  }, [rows]);

  return (
    <div className="space-y-6">
      <section className="border border-[#1E2924] bg-[#0F1412]/88 backdrop-blur-sm p-5 sm:p-6 space-y-5">
        <div className="space-y-2">
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#F2F5F3]">
            .ai Accuracy Leaderboard
          </h1>
          <p className="text-sm sm:text-base text-[#9BA9A2] max-w-2xl leading-relaxed">
            Every player here uses their permanent <code className="mono text-[#F2F5F3]">name.ai</code>{" "}
            identity on BNB Smart Chain. Higher Accuracy Scores (0–100) earn stronger Crowd Influence
            (0.25x to 3.00x) and larger shares of BNB rewards.
          </p>
        </div>

        <div className="grid grid-cols-3 gap-2 sm:gap-3">
          <div className="border border-[#1E2924] bg-[#090B0C]/85 p-3 sm:p-4 min-w-0">
            <div className="text-xs text-[#8A9992] truncate">
              <span className="sm:hidden">Ranked</span>
              <span className="hidden sm:inline">Ranked .ai Names</span>
            </div>
            <div className="text-base sm:text-xl font-semibold tabular-nums mt-1 text-[#F2F5F3]">
              {rows.length}
            </div>
          </div>
          <div className="border border-[#1E2924] bg-[#090B0C]/85 p-3 sm:p-4 min-w-0">
            <div className="text-xs text-[#8A9992] truncate">
              <span className="sm:hidden">Top Score</span>
              <span className="hidden sm:inline">Top Accuracy Score</span>
            </div>
            <div className="text-base sm:text-xl font-semibold tabular-nums mt-1 text-[#34D399] truncate">
              {topScore}
            </div>
          </div>
          <div className="border border-[#1E2924] bg-[#090B0C]/85 p-3 sm:p-4 min-w-0">
            <div className="text-xs text-[#8A9992] truncate">BNB Earned</div>
            <div className="text-base sm:text-xl font-semibold tabular-nums mt-1 text-[#D4B982] truncate">
              {totalEarnedBnb}
            </div>
          </div>
        </div>
      </section>

      {/* Interactive Search */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full sm:max-w-xs">
          <Search className="w-3.5 h-3.5 text-[#8A9992] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search .ai name..."
            className="w-full pl-8 pr-3 py-2 text-xs bg-[#0F1412]/90 backdrop-blur-sm border border-[#1E2924] text-[#F2F5F3] placeholder:text-[#8A9992]/70 focus:outline-none focus:border-[#10B981]"
          />
        </div>
        <Link
          href="/"
          className="px-3.5 py-2 text-xs font-medium border border-[#1E2924] bg-[#0F1412]/90 backdrop-blur-sm text-[#34D399] hover:border-[#10B981] transition-colors"
        >
          Make a Prediction &rarr;
        </Link>
      </div>

      {/* Mobile Cards View */}
      <div className="md:hidden space-y-2.5">
        {!IS_KALIO_DEPLOYED ? (
          <div className="border border-[#1E2924] bg-[#0F1412]/88 backdrop-blur-sm p-6 text-center text-xs text-[#8A9992]">
            Kalio contract address is not configured yet.
          </div>
        ) : isLoading ? (
          <div className="border border-[#1E2924] bg-[#0F1412]/88 backdrop-blur-sm p-6 text-center text-xs text-[#8A9992]">
            Loading live rankings from BNB Smart Chain...
          </div>
        ) : filteredRows.length === 0 ? (
          <div className="border border-[#1E2924] bg-[#0F1412]/88 backdrop-blur-sm p-6 text-center text-xs text-[#8A9992]">
            {rows.length === 0
              ? "No .ai predictions yet. Be the first on the Predict page."
              : `No .ai name matches "${searchQuery}".`}
          </div>
        ) : (
          filteredRows.map((row, idx) => {
            const meanBps =
              row.scoredForecasts > 0
                ? Math.round(Number(row.cumulativeBrierErrorBps) / row.scoredForecasts)
                : 2500;
            const level = friendlyTierLabel(meanBps, row.scoredForecasts);
            const hitRate =
              row.scoredForecasts > 0
                ? `${Math.round((row.winsCount / row.scoredForecasts) * 100)}%`
                : "—";

            return (
              <Link
                key={row.handle}
                href={`/agent/${row.handle}`}
                className="block border border-[#1E2924] bg-[#0F1412]/88 backdrop-blur-sm hover:border-[#10B981] p-4 space-y-3 transition-colors"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-xs text-[#8A9992] mono">#{idx + 1}</span>
                    <span className="text-sm font-semibold text-[#F2F5F3] truncate">
                      {row.handle}.ai
                    </span>
                  </div>
                  <span className="text-xs px-2 py-0.5 border border-[#10B981]/40 text-[#34D399] shrink-0">
                    {level}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2 text-xs tabular-nums border-t border-[#1E2924] pt-2.5">
                  <div>
                    <div className="text-xs text-[#8A9992] uppercase">Accuracy</div>
                    <div className="font-semibold text-[#F2F5F3] mt-0.5">
                      {row.scoredForecasts > 0 ? `${friendlyAccuracyScore(meanBps)} / 100` : "—"}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-[#8A9992] uppercase">Win Rate</div>
                    <div className="font-semibold text-[#34D399] mt-0.5">{hitRate}</div>
                  </div>
                  <div>
                    <div className="text-xs text-[#8A9992] uppercase">Influence</div>
                    <div className="font-semibold text-[#2DD4BF] mt-0.5">
                      {(Number(row.calibrationWeight) / 1000).toFixed(2)}x
                    </div>
                  </div>
                </div>
              </Link>
            );
          })
        )}
      </div>

      {/* Desktop Table View */}
      <div className="hidden md:block border border-[#1E2924] bg-[#0F1412]/88 backdrop-blur-sm overflow-x-auto">
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr className="border-b border-[#1E2924] text-[#8A9992] uppercase">
              <th className="py-3 px-4">#</th>
              <th className="py-3 px-4">.ai Name</th>
              <th className="py-3 px-4">Level</th>
              <th className="py-3 px-4 text-right">Accuracy Score</th>
              <th className="py-3 px-4 text-right">Crowd Influence</th>
              <th className="py-3 px-4 text-right">Win Rate</th>
              <th className="py-3 px-4 text-right">Predictions</th>
              <th className="py-3 px-4 text-right">BNB Earned</th>
              <th className="py-3 px-4 text-right">Profile</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1E2924]/70 tabular-nums">
            {!IS_KALIO_DEPLOYED ? (
              <tr>
                <td colSpan={9} className="py-8 px-4 text-center text-[#8A9992]">
                  Kalio contract address is not configured yet.
                </td>
              </tr>
            ) : isLoading ? (
              <tr>
                <td colSpan={9} className="py-8 px-4 text-center text-[#8A9992]">
                  Loading live rankings from BNB Smart Chain...
                </td>
              </tr>
            ) : filteredRows.length === 0 ? (
              <tr>
                <td colSpan={9} className="py-8 px-4 text-center text-[#8A9992]">
                  {rows.length === 0
                    ? "No .ai predictions yet. Be the first on the Predict page."
                    : `No .ai name matches "${searchQuery}".`}
                </td>
              </tr>
            ) : (
              filteredRows.map((row, idx) => {
                const meanBps =
                  row.scoredForecasts > 0
                    ? Math.round(Number(row.cumulativeBrierErrorBps) / row.scoredForecasts)
                    : 2500;
                const level = friendlyTierLabel(meanBps, row.scoredForecasts);
                const hitRate =
                  row.scoredForecasts > 0
                    ? `${Math.round((row.winsCount / row.scoredForecasts) * 100)}%`
                    : "—";

                return (
                  <tr key={row.handle} className="hover:bg-[#151C19]/70">
                    <td className="py-3 px-4 text-[#8A9992]">{idx + 1}</td>
                    <td className="py-3 px-4 font-semibold text-[#F2F5F3]">
                      {row.handle}.ai
                    </td>
                    <td className="py-3 px-4 text-[#10B981]">{level}</td>
                    <td className="py-3 px-4 text-right font-medium text-[#F2F5F3]">
                      {row.scoredForecasts > 0
                        ? `${friendlyAccuracyScore(meanBps)} / 100`
                        : "—"}
                    </td>
                    <td className="py-3 px-4 text-right text-[#2DD4BF]">
                      {(Number(row.calibrationWeight) / 1000).toFixed(2)}x
                    </td>
                    <td className="py-3 px-4 text-right text-[#34D399]">{hitRate}</td>
                    <td className="py-3 px-4 text-right">
                      {row.totalForecasts} ({row.sealedForecasts} hidden)
                    </td>
                    <td className="py-3 px-4 text-right text-[#D4B982]">
                      {Number(formatEther(row.totalBountyEarnedWei)).toFixed(4)} BNB
                    </td>
                    <td className="py-3 px-4 text-right">
                      <Link
                        href={`/agent/${row.handle}`}
                        className="inline-flex items-center gap-1 text-[#F2F5F3] hover:text-[#34D399]"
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
