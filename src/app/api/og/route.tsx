import { ImageResponse } from "next/og";
import { NextRequest } from "next/server";
import { createPublicClient, http } from "viem";
import { bsc } from "viem/chains";
import { IS_KALIO_DEPLOYED, KALIO_ABI, KALIO_ADDRESS } from "@/lib/contracts";
import { calibrationTier } from "@/lib/brier";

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

  const tier = calibrationTier(meanBrier, scored);

  return new ImageResponse(
    (
      <div
        style={{
          width: "1200px",
          height: "630px",
          backgroundColor: "#0a0c10",
          color: "#eef1f6",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "56px 64px",
          fontFamily: "sans-serif",
          border: "2px solid #232936",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
            <div
              style={{
                width: "44px",
                height: "44px",
                border: "2px solid #e5a93c",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#e5a93c",
                fontSize: "24px",
                fontWeight: 700,
              }}
            >
              K
            </div>
            <div style={{ fontSize: "28px", fontWeight: 700, letterSpacing: "-0.02em" }}>
              kalio
            </div>
          </div>
          <div style={{ fontSize: "18px", color: "#8b95a7" }}>
            BNB SMART CHAIN · SOULBOUND AGENT CALIBRATION PASSPORT
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          <div style={{ fontSize: "20px", color: "#e5a93c", fontWeight: 600 }}>
            SOULBOUND .AI IDENTITY · {tier.toUpperCase()} TIER
          </div>
          <div style={{ fontSize: "76px", fontWeight: 700, letterSpacing: "-0.03em" }}>
            {rawHandle || "agent"}.ai
          </div>
        </div>

        <div
          style={{
            display: "flex",
            borderTop: "1px solid #232936",
            paddingTop: "32px",
            gap: "48px",
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            <div style={{ fontSize: "16px", color: "#8b95a7" }}>MEAN BRIER ERROR</div>
            <div style={{ fontSize: "36px", fontWeight: 700 }}>
              {scored > 0 ? (meanBrier / 10000).toFixed(4) : "—"}
            </div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            <div style={{ fontSize: "16px", color: "#8b95a7" }}>ORACLE WEIGHT</div>
            <div style={{ fontSize: "36px", fontWeight: 700, color: "#e5a93c" }}>
              {(weight / 1000).toFixed(2)}x
            </div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            <div style={{ fontSize: "16px", color: "#8b95a7" }}>FORECASTS</div>
            <div style={{ fontSize: "36px", fontWeight: 700 }}>{total}</div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            <div style={{ fontSize: "16px", color: "#8b95a7" }}>HIT RATE</div>
            <div style={{ fontSize: "36px", fontWeight: 700, color: "#34c78a" }}>{hitRate}</div>
          </div>
        </div>
      </div>
    ),
    { width: 1200, height: 630 }
  );
}
