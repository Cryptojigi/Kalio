"use client";

import React, { useEffect, useState } from "react";
import { baseAssetName, formatChainlinkUsd } from "@/lib/brier";

export interface TickerFeedItem {
  symbol: string;
  decimals: number;
}

interface PriceTickerOdometerProps {
  feeds: readonly TickerFeedItem[];
  livePrices: Record<string, { answer: bigint; updatedAt: bigint }>;
  selectedCoin?: string;
  onSelectCoin?: (coin: string) => void;
}

const DIGITS = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"];

function OdometerDigit({
  digit,
  delayMs,
  rolledIn,
}: {
  digit: number;
  delayMs: number;
  rolledIn: boolean;
}) {
  const activeDigit = rolledIn ? digit : 0;

  return (
    <span className="inline-block h-[1.2em] leading-[1.2em] overflow-hidden align-top tabular-nums">
      <span
        className="flex flex-col will-change-transform"
        style={{
          transform: `translate3d(0, -${activeDigit * 10}%, 0)`,
          transitionProperty: "transform",
          transitionDuration: "700ms",
          transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
          transitionDelay: `${delayMs}ms`,
        }}
      >
        {DIGITS.map((d) => (
          <span key={d} className="block h-[1.2em] leading-[1.2em] text-center">
            {d}
          </span>
        ))}
      </span>
    </span>
  );
}

function OdometerValue({ value }: { value: string }) {
  const [rolledIn, setRolledIn] = useState(false);

  useEffect(() => {
    const rafId = requestAnimationFrame(() => {
      setRolledIn(true);
    });
    return () => cancelAnimationFrame(rafId);
  }, []);

  return (
    <span className="inline-flex items-baseline tabular-nums font-semibold text-[#F2F5F3]">
      {Array.from(value).map((ch, idx) => {
        if (ch >= "0" && ch <= "9") {
          return (
            <OdometerDigit
              key={`${idx}-${ch === "0" ? "d" : "n"}`}
              digit={Number(ch)}
              delayMs={idx * 30}
              rolledIn={rolledIn}
            />
          );
        }
        return (
          <span key={`${idx}-${ch}`} className="inline-block h-[1.2em] leading-[1.2em]">
            {ch}
          </span>
        );
      })}
    </span>
  );
}

export function PriceTickerOdometer({
  feeds,
  livePrices,
  selectedCoin = "ALL",
  onSelectCoin,
}: PriceTickerOdometerProps) {
  const halfFeeds = [...feeds, ...feeds];

  const renderHalf = (isDuplicate: boolean) => (
    <div className="flex items-center shrink-0" aria-hidden={isDuplicate}>
      {halfFeeds.map((f, idx) => {
        const coin = baseAssetName(f.symbol);
        const live = livePrices[f.symbol];
        const formatted = live ? formatChainlinkUsd(live.answer, f.decimals) : "$0.00";
        const isSelected = selectedCoin === coin;

        return (
          <button
            key={`${isDuplicate ? "dup" : "main"}-${f.symbol}-${idx}`}
            type="button"
            onClick={() => onSelectCoin?.(coin)}
            tabIndex={isDuplicate ? -1 : 0}
            className={`inline-flex items-center gap-2.5 px-5 py-2.5 text-sm border-r border-[#1E2924] transition-colors whitespace-nowrap cursor-pointer ${
              isSelected
                ? "bg-[#151C19] text-[#34D399]"
                : "text-[#8A9992] hover:bg-[#151C19]/70 hover:text-[#F2F5F3]"
            }`}
            title={`Filter questions by ${coin}`}
          >
            <span className={`font-medium ${isSelected ? "text-[#34D399]" : "text-[#8A9992]"}`}>
              {coin}
            </span>
            {live ? (
              <OdometerValue value={formatted} />
            ) : (
              <span className="text-[#8A9992] tabular-nums">Loading...</span>
            )}
          </button>
        );
      })}
    </div>
  );

  return (
    <div
      className="kalio-ticker-wrap relative overflow-hidden border border-[#1E2924] bg-[#0F1412]/78 backdrop-blur-[2px] select-none"
      aria-label="Live crypto prices"
    >
      <div className="pointer-events-none absolute inset-y-0 left-0 w-10 bg-gradient-to-r from-[#090B0C]/90 to-transparent z-10" />
      <div className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-[#090B0C]/90 to-transparent z-10" />

      <div className="kalio-ticker-track">
        {renderHalf(false)}
        {renderHalf(true)}
      </div>
    </div>
  );
}
