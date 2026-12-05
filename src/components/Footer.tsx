import React from "react";
import Link from "next/link";
import { HANDLE_REGISTRY_ADDRESS, KALIO_ADDRESS, IS_KALIO_DEPLOYED } from "@/lib/contracts";

export function Footer() {
  return (
    <footer className="border-t border-[#1E2924] bg-[#090B0C]/88 backdrop-blur-md mt-16">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-4 text-sm text-[#8A9992]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-4 mono">
            <span>
              Agent ID Contract:{" "}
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
              Kalio Contract:{" "}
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
              Predict
            </Link>
            <Link href="/leaderboard" className="hover:text-[#F2F5F3]">
              Leaderboard
            </Link>
          </div>
        </div>

        <p className="leading-relaxed border-t border-[#1E2924]/70 pt-4">
          <strong className="text-[#F2F5F3] font-medium">Fair-Play &amp; Risk Notice:</strong>{" "}
          Kalio is a zero-deposit price prediction app settled automatically using live BNB Smart
          Chain prices. Predictors never deposit or risk their own money to participate; optional
          BNB reward pools are funded strictly by round sponsors and protocol fees based on
          prediction accuracy. Nothing on this site is financial advice, a trading signal, or a
          guaranteed return. Blockchain transactions always carry standard network risk.
        </p>
      </div>
    </footer>
  );
}
