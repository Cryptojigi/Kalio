import React from "react";
import Link from "next/link";
import { HANDLE_REGISTRY_ADDRESS, KALIO_ADDRESS, IS_KALIO_DEPLOYED } from "@/lib/contracts";

export function Footer() {
  return (
    <footer className="border-t border-[#1E2924] bg-[#090B0C] mt-16">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-4 text-xs text-[#8A9992]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-4 mono">
            <span>
              HandleRegistry:{" "}
              <a
                href={`https://bscscan.com/address/${HANDLE_REGISTRY_ADDRESS}`}
                target="_blank"
                rel="noreferrer"
                className="text-[#F2F5F3] hover:text-[#34D399] underline underline-offset-4"
              >
                0x60B9...022F
              </a>
            </span>
            <span>
              KalioProtocol:{" "}
              {IS_KALIO_DEPLOYED ? (
                <a
                  href={`https://bscscan.com/address/${KALIO_ADDRESS}`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[#F2F5F3] hover:text-[#34D399] underline underline-offset-4"
                >
                  {KALIO_ADDRESS.slice(0, 6)}...{KALIO_ADDRESS.slice(-4)}
                </a>
              ) : (
                <span className="text-[#10B981]">Pending Mainnet Deploy</span>
              )}
            </span>
          </div>
          <div className="flex items-center gap-4">
            <Link href="/" className="hover:text-[#F2F5F3]">
              Consensus Desk
            </Link>
            <Link href="/leaderboard" className="hover:text-[#F2F5F3]">
              Calibration Board
            </Link>
          </div>
        </div>

        <p className="leading-relaxed border-t border-[#1E2924]/70 pt-4">
          <strong className="text-[#F2F5F3] font-medium">Epistemic & Risk Disclosure:</strong>{" "}
          Kalio is a non-wagering, zero-stake probabilistic calibration protocol settled by Chainlink
          BNB Smart Chain price feeds. Forecasters never deposit or risk user capital to submit
          forecasts; optional round bounties are funded exclusively by round sponsors and oracle
          consumer fees under strictly proper quadratic Brier scoring. Nothing on this site
          constitutes financial advice, trading recommendations, or return guarantees. Smart contract
          interactions carry inherent on-chain execution risk.
        </p>
      </div>
    </footer>
  );
}
