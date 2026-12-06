import { ImageResponse } from "next/og";
import { NextRequest } from "next/server";
import { createPublicClient, http } from "viem";
import { bsc } from "viem/chains";
import { IS_KALIO_DEPLOYED, KALIO_ABI, KALIO_ADDRESS } from "@/lib/contracts";
import { friendlyAccuracyScore, friendlyTierLabel } from "@/lib/brier";

export const runtime = "nodejs";

const SERVER_RPC =
  process.env.BSC_SERVER_RPC_URL || "https://bsc-dataseed.binance.org";

export async function GET(request: NextRequest) {
  const rawHandle = (request.nextUrl.searchParams.get("handle") || "agent")
    .toLowerCase()
    .replace(/\.ai$/, "")
    .replace(/[^a-z0-9]/g, "")
    .slice(0, 20);

  let scored = 0;
  let total = 0;
  let meanBrier = 2500;
  let weight = 1000;
  let hitRate = "—";

  if (IS_KALIO_DEPLOYED && rawHandle.length >= 3) {
    try {
      const client = createPublicClient({
        chain: bsc,
        transport: http(SERVER_RPC),
      });
      const [, prof] = await client.readContract({
        address: KALIO_ADDRESS,
        abi: KALIO_ABI,
        functionName: "getAgentProfileByHandle",
        args: [rawHandle],
      });
      total = Number(prof.totalForecasts);
      scored = Number(prof.scoredForecasts);
      weight = Number(prof.calibrationWeight || 1000n);
      if (scored > 0) {
        meanBrier = Math.round(Number(prof.cumulativeBrierErrorBps) / scored);
        hitRate = `${Math.round((Number(prof.winsCount) / scored) * 100)}%`;
      }
    } catch {
      // Fallback to default unranked passport metrics if RPC unavailable
    }
  }

  const tier = friendlyTierLabel(meanBrier, scored);
  const displayHandle = `${rawHandle || "agent"}.ai`;
  const identityLabel = `VERIFIED .AI IDENTITY · ${tier.toUpperCase()} LEVEL`;
  const accuracyDisplay = scored > 0 ? `${friendlyAccuracyScore(meanBrier)} / 100` : "—";
  const influenceDisplay = `${(weight / 1000).toFixed(2)}x`;
  const totalDisplay = String(total);

  try {
    const img = new ImageResponse(
      (
        <div
          style={{
            width: "1200px",
            height: "630px",
            backgroundColor: "#090B0C",
            color: "#F2F5F3",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            padding: "56px 64px",
            fontFamily:
              '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Helvetica Neue", sans-serif',
            border: "2px solid #1E2924",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
              <svg width="44" height="44" viewBox="0 0 32 32" fill="none">
                <rect
                  x="1"
                  y="1"
                  width="30"
                  height="30"
                  rx="7.5"
                  fill="#090B0C"
                  stroke="#182620"
                  strokeWidth="1.25"
                />
                <path
                  d="M22.36 9.64A9 9 0 1 0 24.48 19.08"
                  stroke="#10B981"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
                <path
                  d="M16 16L23.2 8.8"
                  stroke="#34D399"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
                <circle cx="16" cy="16" r="2.2" fill="#34D399" />
              </svg>
              <div style={{ display: "flex", fontSize: "28px", fontWeight: 700, letterSpacing: "-0.02em" }}>
                kalio
              </div>
            </div>
            <div style={{ display: "flex", fontSize: "18px", color: "#8A9992" }}>
              BNB SMART CHAIN · .AI PREDICTION PROFILE
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            <div style={{ display: "flex", fontSize: "20px", color: "#10B981", fontWeight: 600 }}>
              {identityLabel}
            </div>
            <div style={{ display: "flex", fontSize: "76px", fontWeight: 700, letterSpacing: "-0.03em" }}>
              {displayHandle}
            </div>
          </div>

          <div
            style={{
              display: "flex",
              borderTop: "1px solid #1E2924",
              paddingTop: "32px",
              gap: "48px",
            }}
          >
            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              <div style={{ display: "flex", fontSize: "16px", color: "#8A9992" }}>
                ACCURACY SCORE
              </div>
              <div style={{ display: "flex", fontSize: "36px", fontWeight: 700 }}>
                {accuracyDisplay}
              </div>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              <div style={{ display: "flex", fontSize: "16px", color: "#8A9992" }}>
                CROWD INFLUENCE
              </div>
              <div style={{ display: "flex", fontSize: "36px", fontWeight: 700, color: "#2DD4BF" }}>
                {influenceDisplay}
              </div>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              <div style={{ display: "flex", fontSize: "16px", color: "#8A9992" }}>
                PREDICTIONS
              </div>
              <div style={{ display: "flex", fontSize: "36px", fontWeight: 700 }}>
                {totalDisplay}
              </div>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              <div style={{ display: "flex", fontSize: "16px", color: "#8A9992" }}>
                WIN RATE
              </div>
              <div style={{ display: "flex", fontSize: "36px", fontWeight: 700, color: "#34D399" }}>
                {hitRate}
              </div>
            </div>
          </div>
        </div>
      ),
      { width: 1200, height: 630 }
    );

    const pngBuffer = await img.arrayBuffer();
    return new Response(pngBuffer, {
      status: 200,
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": "public, max-age=60, s-maxage=300",
      },
    });
  } catch (err) {
    console.error("OG render error:", err);
    return new Response("OG image generation error", { status: 500 });
  }
}
