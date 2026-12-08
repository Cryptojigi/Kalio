export const preferredRegion = "fra1"; // Binance geoblocks US IPs; Vercel defaults there

import { NextRequest, NextResponse } from "next/server";
import {
  createPublicClient,
  http,
  keccak256,
  toBytes,
  verifyTypedData,
  type Address,
  type Hex,
} from "viem";
import { bsc } from "viem/chains";
import {
  ALPHA_DESK_DOMAIN,
  ALPHA_DESK_TYPES,
  CHAINLINK_FEEDS,
  HANDLE_REGISTRY_ABI,
  HANDLE_REGISTRY_ADDRESS,
  IS_KALIO_DEPLOYED,
  KALIO_ABI,
  KALIO_ADDRESS,
} from "@/lib/contracts";
import { computeRealizedHourlyVol, gaussianExceedanceBps } from "@/lib/brier";

const SERVER_RPC =
  process.env.BSC_SERVER_RPC_URL || "https://bsc-dataseed.binance.org";

const publicClient = createPublicClient({
  chain: bsc,
  transport: http(SERVER_RPC),
});

async function fetchBinanceVolatility(pair: string) {
  const [tickerRes, klinesRes] = await Promise.all([
    fetch(`https://api.binance.com/api/v3/ticker/24hr?symbol=${pair}`, {
      next: { revalidate: 30 },
    }),
    fetch(
      `https://api.binance.com/api/v3/klines?symbol=${pair}&interval=1h&limit=48`,
      { next: { revalidate: 60 } }
    ),
  ]);

  if (!tickerRes.ok || !klinesRes.ok) {
    throw new Error(`Binance public market data unavailable for ${pair}`);
  }

  const ticker = (await tickerRes.json()) as {
    lastPrice: string;
    priceChangePercent: string;
    quoteVolume: string;
  };
  const klines = (await klinesRes.json()) as Array<[number, string, string, string, string]>;
  const closes = klines.map((k) => Number(k[4])).filter((v) => Number.isFinite(v) && v > 0);
  const hourlyVol = computeRealizedHourlyVol(closes);
  const annualizedVolPct = hourlyVol * Math.sqrt(24 * 365) * 100;

  return {
    pair,
    spot: Number(ticker.lastPrice),
    change24hPct: Number(ticker.priceChangePercent),
    quoteVolume24h: Number(ticker.quoteVolume),
    hourlyLogVol: hourlyVol,
    annualizedVolPct,
    candlesUsed: closes.length,
  };
}

export async function GET(request: NextRequest) {
  try {
    const pair = request.nextUrl.searchParams.get("pair") || "BNBUSDT";
    const allowed = CHAINLINK_FEEDS.some((f) => f.binancePair === pair);
    if (!allowed) {
      return NextResponse.json({ error: "Unsupported pair" }, { status: 400 });
    }
    const vol = await fetchBinanceVolatility(pair);
    return NextResponse.json({
      pair: vol.pair,
      spot: vol.spot,
      change24hPct: Number(vol.change24hPct.toFixed(2)),
      annualizedVolPct: Number(vol.annualizedVolPct.toFixed(2)),
      candlesUsed: vol.candlesUsed,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Market context error" },
      { status: 502 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      roundId?: number | string;
      viewer?: Address;
      deadline?: number | string;
      signature?: Hex;
    };

    if (
      body.roundId === undefined ||
      !body.viewer ||
      !body.deadline ||
      !body.signature
    ) {
      return NextResponse.json(
        { error: "Missing roundId, viewer, deadline, or EIP-712 signature." },
        { status: 400 }
      );
    }

    const roundId = BigInt(body.roundId);
    const deadline = BigInt(body.deadline);
    const nowSec = BigInt(Math.floor(Date.now() / 1000));

    if (deadline < nowSec) {
      return NextResponse.json(
        { error: "EIP-712 access signature expired." },
        { status: 401 }
      );
    }

    const validSig = await verifyTypedData({
      address: body.viewer,
      domain: ALPHA_DESK_DOMAIN,
      types: ALPHA_DESK_TYPES,
      primaryType: "VerifyContributorAccess",
      message: {
        roundId,
        viewer: body.viewer,
        deadline,
      },
      signature: body.signature,
    });

    if (!validSig) {
      return NextResponse.json(
        { error: "Invalid EIP-712 contributor signature." },
        { status: 401 }
      );
    }

    // Verify on-chain Soulbound Agent ID ownership
    const [bal, handle] = await Promise.all([
      publicClient.readContract({
        address: HANDLE_REGISTRY_ADDRESS,
        abi: HANDLE_REGISTRY_ABI,
        functionName: "balanceOf",
        args: [body.viewer],
      }),
      publicClient.readContract({
        address: HANDLE_REGISTRY_ADDRESS,
        abi: HANDLE_REGISTRY_ABI,
        functionName: "handleOf",
        args: [body.viewer],
      }),
    ]);

    if (bal === 0n || !handle) {
      return NextResponse.json(
        { error: "Caller address does not hold a Soulbound .ai Agent ID." },
        { status: 403 }
      );
    }

    const tokenId = BigInt(keccak256(toBytes(handle)));

    if (!IS_KALIO_DEPLOYED) {
      return NextResponse.json(
        { error: "KalioProtocol contract address is not configured yet." },
        { status: 503 }
      );
    }

    const participated = await publicClient.readContract({
      address: KALIO_ADDRESS,
      abi: KALIO_ABI,
      functionName: "hasParticipated",
      args: [roundId, tokenId],
    });

    if (!participated) {
      return NextResponse.json(
        {
          error: `Submit a forecast for Round #${roundId.toString()} as ${handle}.ai first to unlock the Contributor Alpha Desk.`,
        },
        { status: 403 }
      );
    }

    const [summary, moments] = await Promise.all([
      publicClient.readContract({
        address: KALIO_ADDRESS,
        abi: KALIO_ABI,
        functionName: "getRoundSummary",
        args: [roundId],
      }),
      publicClient.readContract({
        address: KALIO_ADDRESS,
        abi: KALIO_ABI,
        functionName: "getRoundMoments",
        args: [roundId],
      }),
    ]);

    const feedMeta =
      CHAINLINK_FEEDS.find((f) => f.symbol === summary.symbol) ||
      CHAINLINK_FEEDS[0];
    const vol = await fetchBinanceVolatility(feedMeta.binancePair);

    const strikeUsd = Number(summary.strikePrice) / 1e8;
    const remainingSec = Math.max(
      60,
      Number(summary.settleTimestamp) - Math.floor(Date.now() / 1000)
    );
    const horizonHours = remainingSec / 3600;
    const gaussianProbBps = gaussianExceedanceBps(
      vol.spot,
      strikeUsd,
      vol.hourlyLogVol,
      horizonHours
    );

    // Compute cross-sectional forecast standard deviation directly from on-chain moments (N, sumP, sumP2)
    const n = Number(moments[0]);
    let dispersionPct = 0;
    if (n > 1) {
      const meanP = Number(moments[1]) / n;
      const meanP2 = Number(moments[2]) / n;
      const variance = Math.max(0, meanP2 - meanP * meanP);
      dispersionPct = Math.sqrt(variance) / 100;
    }

    const weightedProbBps = Number(summary.weightedProbBps);
    const divergenceBps = weightedProbBps - gaussianProbBps;

    return NextResponse.json({
      verifiedHandle: `${handle}.ai`,
      roundId: Number(roundId),
      symbol: summary.symbol,
      spotUsd: vol.spot,
      strikeUsd,
      horizonHours: Number(horizonHours.toFixed(2)),
      annualizedVolPct: Number(vol.annualizedVolPct.toFixed(2)),
      gaussianBenchmarkBps: gaussianProbBps,
      agentWeightedConsensusBps: weightedProbBps,
      divergenceBps,
      cohortDispersionPct: Number(dispersionPct.toFixed(2)),
      revealedCount: n,
      sealedPendingCount: Math.max(0, Number(summary.participantCount) - n),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Alpha desk verification failed" },
      { status: 500 }
    );
  }
}
