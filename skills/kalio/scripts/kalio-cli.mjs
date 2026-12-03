#!/usr/bin/env node
/**
 * Kalio Agent Skill CLI (Node 22+, zero stored credentials)
 * Reads live BSC Mainnet Chainlink feeds + Binance public klines volatility,
 * inspects KalioProtocol rounds, and builds AutoReject-safe `baw contract-call`
 * and EIP-712 payloads.
 */
import crypto from "node:crypto";
import {
  createPublicClient,
  encodeAbiParameters,
  encodeFunctionData,
  formatEther,
  http,
  keccak256,
  toBytes,
} from "viem";
import { bsc } from "viem/chains";

const BSC_RPC = process.env.BSC_RPC_URL || "https://bsc-dataseed.binance.org";
const DEFAULT_KALIO =
  process.env.NEXT_PUBLIC_KALIO_ADDRESS &&
  process.env.NEXT_PUBLIC_KALIO_ADDRESS !== "0x0000000000000000000000000000000000000000"
    ? process.env.NEXT_PUBLIC_KALIO_ADDRESS
    : "0xcb8dA556F23A59de3950D47c0Ee1089D2a7a1f1c";

const FEEDS = [
  { symbol: "BNB/USD", pair: "BNBUSDT", address: "0x0567F2323251f0Aab15c8dFb1967E4e8A7D42aeE" },
  { symbol: "BTC/USD", pair: "BTCUSDT", address: "0x264990fbd0A4796A3E3d8E37C4d5F87a3aCa5Ebf" },
  { symbol: "ETH/USD", pair: "ETHUSDT", address: "0x9ef1B8c0E4F7dc8bF5719Ea496883DC6401d5b2e" },
  { symbol: "SOL/USD", pair: "SOLUSDT", address: "0x0E8a53DD9c13589df6382F13dA6B3Ec8F919B323" },
  { symbol: "CAKE/USD", pair: "CAKEUSDT", address: "0xB6064eD41d4f67e353768aA239cA86f4F73665a1" },
];

const AGG_ABI = [
  {
    type: "function",
    name: "latestRoundData",
    stateMutability: "view",
    inputs: [],
    outputs: [
      { name: "roundId", type: "uint80" },
      { name: "answer", type: "int256" },
      { name: "startedAt", type: "uint256" },
      { name: "updatedAt", type: "uint256" },
      { name: "answeredInRound", type: "uint80" },
    ],
  },
];

const KALIO_CLI_ABI = [
  {
    type: "function",
    name: "roundCount",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "getRoundSummary",
    stateMutability: "view",
    inputs: [{ name: "roundId", type: "uint256" }],
    outputs: [
      {
        name: "s",
        type: "tuple",
        components: [
          { name: "roundId", type: "uint256" },
          { name: "feed", type: "address" },
          { name: "sponsor", type: "address" },
          { name: "symbol", type: "string" },
          { name: "openingPrice", type: "int256" },
          { name: "strikePrice", type: "int256" },
          { name: "settledPrice", type: "int256" },
          { name: "createdAt", type: "uint64" },
          { name: "lockTimestamp", type: "uint64" },
          { name: "settleTimestamp", type: "uint64" },
          { name: "resolvedAt", type: "uint64" },
          { name: "participantCount", type: "uint32" },
          { name: "revealedCount", type: "uint32" },
          { name: "weightedProbBps", type: "uint16" },
          { name: "equalProbBps", type: "uint16" },
          { name: "bountyPool", type: "uint256" },
          { name: "bountyClaimed", type: "uint256" },
          { name: "resolved", type: "bool" },
          { name: "outcomeYes", type: "bool" },
          { name: "uncontestedReclaimed", type: "bool" },
        ],
      },
    ],
  },
  {
    type: "function",
    name: "forecastOpen",
    stateMutability: "nonpayable",
    inputs: [
      { name: "roundId", type: "uint256" },
      { name: "probBps", type: "uint16" },
      { name: "rationaleHash", type: "bytes32" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "commitForecast",
    stateMutability: "nonpayable",
    inputs: [
      { name: "roundId", type: "uint256" },
      { name: "commitment", type: "bytes32" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "revealForecast",
    stateMutability: "nonpayable",
    inputs: [
      { name: "roundId", type: "uint256" },
      { name: "probBps", type: "uint16" },
      { name: "salt", type: "bytes32" },
      { name: "rationaleHash", type: "bytes32" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "claimRound",
    stateMutability: "nonpayable",
    inputs: [{ name: "roundId", type: "uint256" }],
    outputs: [{ name: "payoutWei", type: "uint256" }],
  },
];

function parseArgs(argv) {
  const [cmd, ...rest] = argv;
  const flags = {};
  for (let i = 0; i < rest.length; i++) {
    if (rest[i].startsWith("--")) {
      const k = rest[i].slice(2);
      const v = rest[i + 1] && !rest[i + 1].startsWith("--") ? rest[++i] : "true";
      flags[k] = v;
    }
  }
  return { cmd, flags };
}

function realizedHourlyVol(closes) {
  const rets = [];
  for (let i = 1; i < closes.length; i++) {
    if (closes[i] > 0 && closes[i - 1] > 0) rets.push(Math.log(closes[i] / closes[i - 1]));
  }
  const mean = rets.reduce((a, b) => a + b, 0) / Math.max(1, rets.length);
  const variance =
    rets.reduce((acc, r) => acc + (r - mean) ** 2, 0) / Math.max(1, rets.length - 1);
  return Math.sqrt(Math.max(variance, 1e-10));
}

async function cmdFeeds() {
  const client = createPublicClient({ chain: bsc, transport: http(BSC_RPC) });
  const out = [];
  for (const f of FEEDS) {
    const [, answer, , updatedAt] = await client.readContract({
      address: f.address,
      abi: AGG_ABI,
      functionName: "latestRoundData",
    });
    let annVolPct = null;
    try {
      const res = await fetch(
        `https://api.binance.com/api/v3/klines?symbol=${f.pair}&interval=1h&limit=48`
      );
      if (res.ok) {
        const kl = await res.json();
        const closes = kl.map((c) => Number(c[4]));
        annVolPct = Number((realizedHourlyVol(closes) * Math.sqrt(24 * 365) * 100).toFixed(2));
      }
    } catch {
      annVolPct = null;
    }
    out.push({
      symbol: f.symbol,
      chainlinkFeed: f.address,
      spotUsd: Number(answer) / 1e8,
      updatedAt: Number(updatedAt),
      annualizedVol48hPct: annVolPct,
    });
  }
  console.log(JSON.stringify({ chainId: 56, feeds: out }, null, 2));
}

async function cmdRounds(flags) {
  const contract = flags.contract || DEFAULT_KALIO;
  if (contract === "0x0000000000000000000000000000000000000000") {
    throw new Error("Pass --contract <0x...> or set NEXT_PUBLIC_KALIO_ADDRESS");
  }
  const client = createPublicClient({ chain: bsc, transport: http(BSC_RPC) });
  const count = Number(
    await client.readContract({ address: contract, abi: KALIO_CLI_ABI, functionName: "roundCount" })
  );
  const rounds = [];
  for (let i = Math.max(0, count - 10); i < count; i++) {
    const s = await client.readContract({
      address: contract,
      abi: KALIO_CLI_ABI,
      functionName: "getRoundSummary",
      args: [BigInt(i)],
    });
    rounds.push({
      roundId: Number(s.roundId),
      symbol: s.symbol,
      strikeUsd: Number(s.strikePrice) / 1e8,
      weightedProbPct: Number(s.weightedProbBps) / 100,
      bountyBnb: formatEther(s.bountyPool),
      participants: Number(s.participantCount),
      revealed: Number(s.revealedCount),
      lockTimestamp: Number(s.lockTimestamp),
      settleTimestamp: Number(s.settleTimestamp),
      resolved: s.resolved,
      outcomeYes: s.outcomeYes,
    });
  }
  console.log(JSON.stringify({ contract, totalRounds: count, rounds }, null, 2));
}

function cmdEncodeOpen(flags) {
  const roundId = BigInt(flags.round ?? "0");
  const probBps = Number(flags.prob ?? "5000");
  if (!Number.isInteger(probBps) || probBps < 100 || probBps > 9900) {
    throw new Error("--prob must be an integer in [100, 9900]");
  }
  const rationaleHash = flags.note
    ? keccak256(toBytes(flags.note))
    : "0x0000000000000000000000000000000000000000000000000000000000000000";
  const inputData = encodeFunctionData({
    abi: KALIO_CLI_ABI,
    functionName: "forecastOpen",
    args: [roundId, probBps, rationaleHash],
  });
  const to = flags.contract || DEFAULT_KALIO;
  const from = flags.from || "<AGENTIC_WALLET_ADDRESS>";
  console.log(
    JSON.stringify(
      {
        action: "forecastOpen",
        roundId: Number(roundId),
        probBps,
        valueWei: "0",
        to,
        inputData,
        bawPreviewCommand: `baw contract-call preview --binanceChainId 56 --from ${from} --to ${to} --value 0 --inputData ${inputData} --json`,
      },
      null,
      2
    )
  );
}

function cmdEncodeCommit(flags) {
  const roundId = BigInt(flags.round ?? "0");
  const handle = (flags.handle || "").toLowerCase().replace(/\.ai$/, "");
  if (!handle) throw new Error("--handle <name> is required (without .ai)");
  const probBps = Number(flags.prob ?? "5000");
  if (!Number.isInteger(probBps) || probBps < 100 || probBps > 9900) {
    throw new Error("--prob must be an integer in [100, 9900]");
  }
  const salt = flags.salt || `0x${crypto.randomBytes(32).toString("hex")}`;
  const rationaleHash = flags.note
    ? keccak256(toBytes(flags.note))
    : "0x0000000000000000000000000000000000000000000000000000000000000000";
  const tokenId = BigInt(keccak256(toBytes(handle)));
  const commitment = keccak256(
    encodeAbiParameters(
      [
        { type: "uint256" },
        { type: "uint256" },
        { type: "uint16" },
        { type: "bytes32" },
        { type: "bytes32" },
      ],
      [roundId, tokenId, probBps, salt, rationaleHash]
    )
  );
  const inputData = encodeFunctionData({
    abi: KALIO_CLI_ABI,
    functionName: "commitForecast",
    args: [roundId, commitment],
  });
  const to = flags.contract || DEFAULT_KALIO;
  const from = flags.from || "<AGENTIC_WALLET_ADDRESS>";
  console.log(
    JSON.stringify(
      {
        action: "commitForecast",
        roundId: Number(roundId),
        handle: `${handle}.ai`,
        probBps,
        salt,
        rationaleHash,
        commitment,
        valueWei: "0",
        to,
        inputData,
        bawPreviewCommand: `baw contract-call preview --binanceChainId 56 --from ${from} --to ${to} --value 0 --inputData ${inputData} --json`,
      },
      null,
      2
    )
  );
}

function cmdEncodeReveal(flags) {
  const roundId = BigInt(flags.round ?? "0");
  const probBps = Number(flags.prob ?? "5000");
  const salt = flags.salt;
  if (!salt) throw new Error("--salt <0x...> is required");
  const rationaleHash = flags.note
    ? keccak256(toBytes(flags.note))
    : "0x0000000000000000000000000000000000000000000000000000000000000000";
  const inputData = encodeFunctionData({
    abi: KALIO_CLI_ABI,
    functionName: "revealForecast",
    args: [roundId, probBps, salt, rationaleHash],
  });
  const to = flags.contract || DEFAULT_KALIO;
  const from = flags.from || "<AGENTIC_WALLET_ADDRESS>";
  console.log(
    JSON.stringify(
      {
        action: "revealForecast",
        roundId: Number(roundId),
        probBps,
        valueWei: "0",
        to,
        inputData,
        bawPreviewCommand: `baw contract-call preview --binanceChainId 56 --from ${from} --to ${to} --value 0 --inputData ${inputData} --json`,
      },
      null,
      2
    )
  );
}

function cmdEncodeClaim(flags) {
  const roundId = BigInt(flags.round ?? "0");
  const inputData = encodeFunctionData({
    abi: KALIO_CLI_ABI,
    functionName: "claimRound",
    args: [roundId],
  });
  const to = flags.contract || DEFAULT_KALIO;
  const from = flags.from || "<AGENTIC_WALLET_ADDRESS>";
  console.log(
    JSON.stringify(
      {
        action: "claimRound",
        roundId: Number(roundId),
        valueWei: "0",
        to,
        inputData,
        bawPreviewCommand: `baw contract-call preview --binanceChainId 56 --from ${from} --to ${to} --value 0 --inputData ${inputData} --json`,
      },
      null,
      2
    )
  );
}

function cmdEip712Alpha(flags) {
  const roundId = String(flags.round ?? "0");
  const viewer = flags.viewer || "<AGENTIC_WALLET_ADDRESS>";
  const contract = flags.contract || DEFAULT_KALIO;
  const deadline = String(Math.floor(Date.now() / 1000) + 300);
  const typedData = {
    types: {
      EIP712Domain: [
        { name: "name", type: "string" },
        { name: "version", type: "string" },
        { name: "chainId", type: "uint256" },
        { name: "verifyingContract", type: "address" },
      ],
      VerifyContributorAccess: [
        { name: "roundId", type: "uint256" },
        { name: "viewer", type: "address" },
        { name: "deadline", type: "uint256" },
      ],
    },
    primaryType: "VerifyContributorAccess",
    domain: {
      name: "KalioAlphaDesk",
      version: "1",
      chainId: 56,
      verifyingContract: contract,
    },
    message: { roundId, viewer, deadline },
  };
  console.log(JSON.stringify(typedData, null, 2));
}

async function main() {
  const { cmd, flags } = parseArgs(process.argv.slice(2));
  switch (cmd) {
    case "feeds":
      await cmdFeeds();
      break;
    case "rounds":
      await cmdRounds(flags);
      break;
    case "encode-open":
      cmdEncodeOpen(flags);
      break;
    case "encode-commit":
      cmdEncodeCommit(flags);
      break;
    case "encode-reveal":
      cmdEncodeReveal(flags);
      break;
    case "encode-claim":
      cmdEncodeClaim(flags);
      break;
    case "eip712-alpha":
      cmdEip712Alpha(flags);
      break;
    default:
      console.error(
        "Usage: node skills/kalio/scripts/kalio-cli.mjs <feeds|rounds|encode-open|encode-commit|encode-reveal|encode-claim|eip712-alpha> [flags]"
      );
      process.exit(1);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
