import type { Address } from "viem";

export const BSC_CHAIN_ID = 56;

export const HANDLE_REGISTRY_ADDRESS: Address =
  "0x60B9262456dE011F7d15a54CdD8c48bAaa8B022F";

export const ZERO_ADDRESS: Address =
  "0x0000000000000000000000000000000000000000";

export const DEFAULT_KALIO_ADDRESS: Address =
  "0xcb8dA556F23A59de3950D47c0Ee1089D2a7a1f1c";

export const KALIO_ADDRESS: Address = (
  process.env.NEXT_PUBLIC_KALIO_ADDRESS &&
  /^0x[a-fA-F0-9]{40}$/.test(process.env.NEXT_PUBLIC_KALIO_ADDRESS) &&
  process.env.NEXT_PUBLIC_KALIO_ADDRESS.toLowerCase() !== ZERO_ADDRESS.toLowerCase()
    ? process.env.NEXT_PUBLIC_KALIO_ADDRESS
    : DEFAULT_KALIO_ADDRESS
) as Address;

export const IS_KALIO_DEPLOYED =
  KALIO_ADDRESS.toLowerCase() !== ZERO_ADDRESS.toLowerCase();

export interface ChainlinkFeedMeta {
  symbol: string;
  binancePair: string;
  address: Address;
  decimals: number;
  heartbeatSeconds: number;
}

export const CHAINLINK_FEEDS: ChainlinkFeedMeta[] = [
  {
    symbol: "BNB/USD",
    binancePair: "BNBUSDT",
    address: "0x0567F2323251f0Aab15c8dFb1967E4e8A7D42aeE",
    decimals: 8,
    heartbeatSeconds: 27,
  },
  {
    symbol: "BTC/USD",
    binancePair: "BTCUSDT",
    address: "0x264990fbd0A4796A3E3d8E37C4d5F87a3aCa5Ebf",
    decimals: 8,
    heartbeatSeconds: 60,
  },
  {
    symbol: "ETH/USD",
    binancePair: "ETHUSDT",
    address: "0x9ef1B8c0E4F7dc8bF5719Ea496883DC6401d5b2e",
    decimals: 8,
    heartbeatSeconds: 60,
  },
  {
    symbol: "SOL/USD",
    binancePair: "SOLUSDT",
    address: "0x0E8a53DD9c13589df6382F13dA6B3Ec8F919B323",
    decimals: 8,
    heartbeatSeconds: 600,
  },
  {
    symbol: "CAKE/USD",
    binancePair: "CAKEUSDT",
    address: "0xB6064eD41d4f67e353768aA239cA86f4F73665a1",
    decimals: 8,
    heartbeatSeconds: 60,
  },
];

export const ALPHA_DESK_DOMAIN = {
  name: "KalioAlphaDesk",
  version: "1",
  chainId: BSC_CHAIN_ID,
  verifyingContract: KALIO_ADDRESS,
} as const;

export const ALPHA_DESK_TYPES = {
  VerifyContributorAccess: [
    { name: "roundId", type: "uint256" },
    { name: "viewer", type: "address" },
    { name: "deadline", type: "uint256" },
  ],
} as const;

export const HANDLE_REGISTRY_ABI = [
  {
    type: "function",
    name: "balanceOf",
    stateMutability: "view",
    inputs: [{ name: "owner", type: "address" }],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "handleOf",
    stateMutability: "view",
    inputs: [{ name: "owner", type: "address" }],
    outputs: [{ name: "", type: "string" }],
  },
] as const;

export const AGGREGATOR_V3_ABI = [
  {
    type: "function",
    name: "decimals",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint8" }],
  },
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
] as const;

export const KALIO_ABI = [
  {
    type: "function",
    name: "roundCount",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "oracleFeeWei",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "registeredAgentCount",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "totalUnclaimedBountyWei",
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
    name: "getRoundMoments",
    stateMutability: "view",
    inputs: [{ name: "roundId", type: "uint256" }],
    outputs: [
      { name: "revealedCount", type: "uint32" },
      { name: "sumP", type: "uint64" },
      { name: "sumP2", type: "uint128" },
      { name: "totalScoreDenominator", type: "uint256" },
    ],
  },
  {
    type: "function",
    name: "forecasts",
    stateMutability: "view",
    inputs: [
      { name: "roundId", type: "uint256" },
      { name: "tokenId", type: "uint256" },
    ],
    outputs: [
      { name: "commitment", type: "bytes32" },
      { name: "rationaleHash", type: "bytes32" },
      { name: "probBps", type: "uint16" },
      { name: "weightUsed", type: "uint64" },
      { name: "exists", type: "bool" },
      { name: "isSealed", type: "bool" },
      { name: "revealed", type: "bool" },
      { name: "scored", type: "bool" },
      { name: "bountyClaimed", type: "bool" },
    ],
  },
  {
    type: "function",
    name: "hasParticipated",
    stateMutability: "view",
    inputs: [
      { name: "roundId", type: "uint256" },
      { name: "tokenId", type: "uint256" },
    ],
    outputs: [{ name: "", type: "bool" }],
  },
  {
    type: "function",
    name: "previewPayout",
    stateMutability: "view",
    inputs: [
      { name: "roundId", type: "uint256" },
      { name: "tokenId", type: "uint256" },
    ],
    outputs: [{ name: "payoutWei", type: "uint256" }],
  },
  {
    type: "function",
    name: "getAgentProfileByHandle",
    stateMutability: "view",
    inputs: [{ name: "handle", type: "string" }],
    outputs: [
      { name: "tokenId", type: "uint256" },
      {
        name: "profile",
        type: "tuple",
        components: [
          { name: "handle", type: "string" },
          { name: "totalForecasts", type: "uint32" },
          { name: "scoredForecasts", type: "uint32" },
          { name: "sealedForecasts", type: "uint32" },
          { name: "winsCount", type: "uint32" },
          { name: "cumulativeBrierErrorBps", type: "uint64" },
          { name: "calibrationWeight", type: "uint64" },
          { name: "lastRoundCreatedAt", type: "uint64" },
          { name: "totalBountyEarnedWei", type: "uint256" },
        ],
      },
    ],
  },
  {
    type: "function",
    name: "getLeaderboardSlice",
    stateMutability: "view",
    inputs: [
      { name: "offset", type: "uint256" },
      { name: "limit", type: "uint256" },
    ],
    outputs: [
      { name: "tokenIds", type: "uint256[]" },
      {
        name: "slice",
        type: "tuple[]",
        components: [
          { name: "handle", type: "string" },
          { name: "totalForecasts", type: "uint32" },
          { name: "scoredForecasts", type: "uint32" },
          { name: "sealedForecasts", type: "uint32" },
          { name: "winsCount", type: "uint32" },
          { name: "cumulativeBrierErrorBps", type: "uint64" },
          { name: "calibrationWeight", type: "uint64" },
          { name: "lastRoundCreatedAt", type: "uint64" },
          { name: "totalBountyEarnedWei", type: "uint256" },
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
    name: "resolveRound",
    stateMutability: "nonpayable",
    inputs: [{ name: "roundId", type: "uint256" }],
    outputs: [],
  },
  {
    type: "function",
    name: "claimRound",
    stateMutability: "nonpayable",
    inputs: [{ name: "roundId", type: "uint256" }],
    outputs: [{ name: "payoutWei", type: "uint256" }],
  },
  {
    type: "function",
    name: "fundBounty",
    stateMutability: "payable",
    inputs: [{ name: "roundId", type: "uint256" }],
    outputs: [],
  },
  {
    type: "function",
    name: "createRound",
    stateMutability: "payable",
    inputs: [
      { name: "feed", type: "address" },
      { name: "strikePrice", type: "int256" },
      { name: "lockTimestamp", type: "uint64" },
      { name: "settleTimestamp", type: "uint64" },
    ],
    outputs: [{ name: "roundId", type: "uint256" }],
  },
  {
    type: "function",
    name: "consumeConsensus",
    stateMutability: "payable",
    inputs: [{ name: "roundId", type: "uint256" }],
    outputs: [
      { name: "weightedProbBps", type: "uint16" },
      { name: "equalProbBps", type: "uint16" },
      { name: "revealedCount", type: "uint32" },
      { name: "resolved", type: "bool" },
      { name: "outcomeYes", type: "bool" },
      { name: "settledPrice", type: "int256" },
    ],
  },
] as const;
