"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  useAccount,
  useChainId,
  useReadContract,
  useReadContracts,
  useSignTypedData,
  useSwitchChain,
  useWriteContract,
} from "wagmi";
import { useAppKit, useAppKitAccount } from "@reown/appkit/react";
import {
  encodeAbiParameters,
  encodeFunctionData,
  formatEther,
  keccak256,
  parseEther,
  toBytes,
  type Address,
  type Hex,
} from "viem";
import {
  Lock,
  Unlock,
  Terminal,
  Copy,
  Check,
  Plus,
  Coins,
  Scale,
  ArrowUpRight,
  Download,
  ChevronDown,
  ChevronUp,
  Wallet,
  Sparkles,
  X,
} from "lucide-react";
import {
  AGGREGATOR_V3_ABI,
  ALPHA_DESK_DOMAIN,
  ALPHA_DESK_TYPES,
  BSC_CHAIN_ID,
  CHAINLINK_FEEDS,
  HANDLE_REGISTRY_ABI,
  HANDLE_REGISTRY_ADDRESS,
  IS_KALIO_DEPLOYED,
  KALIO_ABI,
  KALIO_ADDRESS,
} from "@/lib/contracts";
import {
  baseAssetName,
  brierAccuracyPct,
  confidenceLabel,
  formatChainlinkUsd,
} from "@/lib/brier";
import { PriceTickerOdometer } from "@/components/PriceTickerOdometer";

interface RoundSummaryData {
  roundId: bigint;
  feed: Address;
  sponsor: Address;
  symbol: string;
  openingPrice: bigint;
  strikePrice: bigint;
  settledPrice: bigint;
  createdAt: bigint;
  lockTimestamp: bigint;
  settleTimestamp: bigint;
  resolvedAt: bigint;
  participantCount: number;
  revealedCount: number;
  weightedProbBps: number;
  equalProbBps: number;
  bountyPool: bigint;
  bountyClaimed: bigint;
  resolved: boolean;
  outcomeYes: boolean;
  uncontestedReclaimed: boolean;
}

interface AlphaDeskResponse {
  verifiedHandle: string;
  roundId: number;
  symbol: string;
  spotUsd: number;
  strikeUsd: number;
  horizonHours: number;
  annualizedVolPct: number;
  gaussianBenchmarkBps: number;
  agentWeightedConsensusBps: number;
  divergenceBps: number;
  cohortDispersionPct: number;
  revealedCount: number;
  sealedPendingCount: number;
}

interface StoredSeal {
  roundId: number;
  handle: string;
  probBps: number;
  salt: Hex;
  rationaleHash: Hex;
  commitment: Hex;
}

const CONFIDENCE_PRESETS = [
  { value: 15, label: "No" },
  { value: 35, label: "Doubt" },
  { value: 50, label: "Even" },
  { value: 70, label: "Likely" },
  { value: 90, label: "Yes" },
];

const QUICK_HORIZONS = [1, 6, 24, 72, 168];

function randomBytes32(): Hex {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return `0x${Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")}` as Hex;
}

function sanitizeAiHandle(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/\.ai$/, "")
    .replace(/[^a-z0-9]/g, "")
    .slice(0, 20);
}

function formatCountdown(targetSec: number, nowSec: number): string {
  const diff = targetSec - nowSec;
  if (diff <= 0) return "Ended";
  const d = Math.floor(diff / 86400);
  const h = Math.floor((diff % 86400) / 3600);
  const m = Math.floor((diff % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

export default function PredictPage() {
  const { address: wagmiAddress, isConnected: wagmiConnected } = useAccount();
  const { address: appKitAddress, isConnected: appKitConnected } = useAppKitAccount();
  const { open: openWalletModal } = useAppKit();
  const address = (wagmiAddress || appKitAddress) as Address | undefined;
  const isConnected = Boolean((wagmiConnected || appKitConnected) && address);
  const chainId = useChainId();
  const { switchChainAsync } = useSwitchChain();
  const { writeContractAsync, isPending: isTxPending } = useWriteContract();
  const { signTypedDataAsync } = useSignTypedData();

  async function ensureBscChain() {
    if (wagmiConnected && chainId !== BSC_CHAIN_ID) {
      await switchChainAsync({ chainId: BSC_CHAIN_ID });
    }
  }

  const [selectedRoundId, setSelectedRoundId] = useState<number | null>(null);
  const [coinFilter, setCoinFilter] = useState<string>("ALL");
  const [statusFilter, setStatusFilter] = useState<"all" | "open" | "ended">("all");
  const [mode, setMode] = useState<"open" | "sealed">("open");
  const [probPct, setProbPct] = useState<number>(65);
  const [rationaleNote, setRationaleNote] = useState<string>("");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedCmd, setCopiedCmd] = useState<boolean>(false);
  const [copiedAiPrompt, setCopiedAiPrompt] = useState<boolean>(false);
  const [trackedHandleInput, setTrackedHandleInput] = useState<string>("");
  const [showProTools, setShowProTools] = useState<boolean>(false);
  const [showHowItWorks, setShowHowItWorks] = useState<boolean>(false);
  const [mobileSheetOpen, setMobileSheetOpen] = useState<boolean>(false);
  const [showClaimModal, setShowClaimModal] = useState<boolean>(false);

  // Pro comparison state
  const [alphaDesk, setAlphaDesk] = useState<AlphaDeskResponse | null>(null);
  const [alphaLoading, setAlphaLoading] = useState<boolean>(false);

  // Create question modal state
  const [showCreateModal, setShowCreateModal] = useState<boolean>(false);
  const [newFeedIdx, setNewFeedIdx] = useState<number>(0);
  const [newStrikeUsd, setNewStrikeUsd] = useState<string>("");
  const [newHorizonHours, setNewHorizonHours] = useState<string>("24");
  const [newBountyBnb, setNewBountyBnb] = useState<string>("0");

  // Lock background scroll while mobile prediction sheet is open
  useEffect(() => {
    document.body.style.overflow = mobileSheetOpen ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [mobileSheetOpen]);

  // Restore saved .ai name tracker after hydration
  useEffect(() => {
    const saved = localStorage.getItem("kalio_tracked_handle");
    if (!saved) return;
    const rafId = requestAnimationFrame(() => {
      setTrackedHandleInput(saved);
    });
    return () => cancelAnimationFrame(rafId);
  }, []);

  function updateTrackedHandle(val: string) {
    setTrackedHandleInput(val);
    const cleaned = sanitizeAiHandle(val);
    if (cleaned) {
      localStorage.setItem("kalio_tracked_handle", val);
    } else {
      localStorage.removeItem("kalio_tracked_handle");
    }
  }

  // Live Chainlink BSC Mainnet spot prices
  const { data: feedResults } = useReadContracts({
    contracts: CHAINLINK_FEEDS.map((f) => ({
      address: f.address,
      abi: AGGREGATOR_V3_ABI,
      functionName: "latestRoundData",
      chainId: BSC_CHAIN_ID,
    })),
    query: { refetchInterval: 20_000 },
  });

  const livePrices = useMemo(() => {
    const map: Record<string, { answer: bigint; updatedAt: bigint }> = {};
    CHAINLINK_FEEDS.forEach((f, idx) => {
      const res = feedResults?.[idx];
      if (res?.status === "success" && Array.isArray(res.result)) {
        const tuple = res.result as readonly [bigint, bigint, bigint, bigint, bigint];
        map[f.symbol] = { answer: tuple[1], updatedAt: tuple[3] };
      }
    });
    return map;
  }, [feedResults]);

  // Connected user's .ai name
  const { data: userHandleRaw } = useReadContract({
    address: HANDLE_REGISTRY_ADDRESS,
    abi: HANDLE_REGISTRY_ABI,
    functionName: "handleOf",
    args: address ? [address] : undefined,
    chainId: BSC_CHAIN_ID,
    query: { enabled: Boolean(address) },
  });

  const userHandle =
    typeof userHandleRaw === "string" && userHandleRaw.length > 0
      ? userHandleRaw
      : null;

  const cleanTrackedHandle = sanitizeAiHandle(trackedHandleInput);
  const effectiveHandle =
    userHandle || (cleanTrackedHandle.length >= 3 ? cleanTrackedHandle : null);

  const trackedTokenId = useMemo(() => {
    if (!effectiveHandle) return undefined;
    return BigInt(keccak256(toBytes(effectiveHandle)));
  }, [effectiveHandle]);

  // Protocol counters
  const { data: roundCountRaw, refetch: refetchRounds } = useReadContract({
    address: KALIO_ADDRESS,
    abi: KALIO_ABI,
    functionName: "roundCount",
    chainId: BSC_CHAIN_ID,
    query: { enabled: IS_KALIO_DEPLOYED, refetchInterval: 15_000 },
  });

  const { data: agentCountRaw } = useReadContract({
    address: KALIO_ADDRESS,
    abi: KALIO_ABI,
    functionName: "registeredAgentCount",
    chainId: BSC_CHAIN_ID,
    query: { enabled: IS_KALIO_DEPLOYED, refetchInterval: 30_000 },
  });

  const { data: totalBountyRaw } = useReadContract({
    address: KALIO_ADDRESS,
    abi: KALIO_ABI,
    functionName: "totalUnclaimedBountyWei",
    chainId: BSC_CHAIN_ID,
    query: { enabled: IS_KALIO_DEPLOYED, refetchInterval: 30_000 },
  });

  const totalRounds = Number(roundCountRaw ?? 0n);
  const roundIdsToFetch = useMemo(() => {
    const count = Math.min(totalRounds, 24);
    const ids: bigint[] = [];
    for (let i = totalRounds - 1; i >= Math.max(0, totalRounds - count); i--) {
      ids.push(BigInt(i));
    }
    return ids;
  }, [totalRounds]);

  const { data: roundSummariesRaw, refetch: refetchSummaries } = useReadContracts({
    contracts: roundIdsToFetch.map((id) => ({
      address: KALIO_ADDRESS,
      abi: KALIO_ABI,
      functionName: "getRoundSummary",
      args: [id],
      chainId: BSC_CHAIN_ID,
    })),
    query: { enabled: IS_KALIO_DEPLOYED && roundIdsToFetch.length > 0, refetchInterval: 15_000 },
  });

  const rounds: RoundSummaryData[] = useMemo(() => {
    if (!roundSummariesRaw) return [];
    const list: RoundSummaryData[] = [];
    for (const r of roundSummariesRaw) {
      if (r.status === "success" && r.result) {
        list.push(r.result as unknown as RoundSummaryData);
      }
    }
    return list;
  }, [roundSummariesRaw]);

  const [nowSec, setNowSec] = useState<number>(() => Math.floor(Date.now() / 1000));

  useEffect(() => {
    const id = setInterval(() => {
      setNowSec(Math.floor(Date.now() / 1000));
    }, 15_000);
    return () => clearInterval(id);
  }, []);

  const filteredRounds = useMemo(() => {
    return rounds.filter((r) => {
      const coin = baseAssetName(r.symbol);
      if (coinFilter !== "ALL" && coin !== coinFilter) return false;
      const isOpen = !r.resolved && nowSec < Number(r.lockTimestamp);
      if (statusFilter === "open" && !isOpen) return false;
      if (statusFilter === "ended" && isOpen) return false;
      return true;
    });
  }, [rounds, coinFilter, statusFilter, nowSec]);

  const defaultRound = useMemo(() => {
    const firstOpenFiltered = filteredRounds.find(
      (r) => !r.resolved && nowSec < Number(r.lockTimestamp)
    );
    if (firstOpenFiltered) return firstOpenFiltered;
    if (filteredRounds[0]) return filteredRounds[0];
    const firstOpenAny = rounds.find(
      (r) => !r.resolved && nowSec < Number(r.lockTimestamp)
    );
    return firstOpenAny ?? rounds[0] ?? null;
  }, [filteredRounds, rounds, nowSec]);

  const activeRound =
    selectedRoundId !== null
      ? filteredRounds.find((r) => Number(r.roundId) === selectedRoundId) ??
        rounds.find((r) => Number(r.roundId) === selectedRoundId) ??
        defaultRound
      : defaultRound;

  const { data: trackedForecastRaw } = useReadContract({
    address: KALIO_ADDRESS,
    abi: KALIO_ABI,
    functionName: "forecasts",
    args:
      activeRound && trackedTokenId !== undefined
        ? [activeRound.roundId, trackedTokenId]
        : undefined,
    chainId: BSC_CHAIN_ID,
    query: {
      enabled: Boolean(
        IS_KALIO_DEPLOYED && activeRound && trackedTokenId !== undefined
      ),
      refetchInterval: 8_000,
    },
  });

  const trackedForecast = useMemo(() => {
    if (!Array.isArray(trackedForecastRaw) || trackedForecastRaw.length < 9) {
      return null;
    }
    return {
      probBps: Number(trackedForecastRaw[2]),
      exists: Boolean(trackedForecastRaw[4]),
      isSealed: Boolean(trackedForecastRaw[5]),
      revealed: Boolean(trackedForecastRaw[6]),
    };
  }, [trackedForecastRaw]);

  const probBps = Math.max(100, Math.min(9900, Math.round(probPct * 100)));
  const rationaleHash: Hex = useMemo(() => {
    const trimmed = rationaleNote.trim();
    if (!trimmed) {
      return "0x0000000000000000000000000000000000000000000000000000000000000000";
    }
    return keccak256(toBytes(trimmed));
  }, [rationaleNote]);

  const openForecastCalldata = useMemo(() => {
    const rid = activeRound ? activeRound.roundId : 0n;
    return encodeFunctionData({
      abi: KALIO_ABI,
      functionName: "forecastOpen",
      args: [rid, probBps, rationaleHash],
    });
  }, [activeRound, probBps, rationaleHash]);

  const bawPreviewCommand = useMemo(() => {
    const toAddr = IS_KALIO_DEPLOYED ? KALIO_ADDRESS : "<DEPLOYED_KALIO_ADDRESS>";
    const fromAddr = address || "<YOUR_AGENTIC_WALLET_ADDRESS>";
    return `baw contract-call preview --binanceChainId 56 --from ${fromAddr} --to ${toAddr} --value 0 --inputData ${openForecastCalldata} --json`;
  }, [openForecastCalldata, address]);

  const aiProPrompt = useMemo(() => {
    const rid = activeRound ? activeRound.roundId.toString() : "0";
    const toAddr = IS_KALIO_DEPLOYED ? KALIO_ADDRESS : "<DEPLOYED_KALIO_ADDRESS>";
    const questionSummary = activeRound
      ? `${baseAssetName(activeRound.symbol)} >= ${formatChainlinkUsd(activeRound.strikePrice)}, ${probPct}% YES`
      : `${probPct}% YES`;
    return `On BNB Smart Chain (chainId 56), preview a 0 BNB contract call using my Agentic Wallet for Kalio Question #${rid} (${questionSummary}) to ${toAddr} with exact inputData ${openForecastCalldata} — function signature forecastOpen(uint256,uint16,bytes32) with args (${rid}, ${probBps}, ${rationaleHash}).`;
  }, [activeRound, probPct, probBps, rationaleHash, openForecastCalldata]);

  function handleCopyAiProPrompt() {
    navigator.clipboard.writeText(aiProPrompt);
    setCopiedAiPrompt(true);
    setErrorMsg(null);
    setTimeout(() => setCopiedAiPrompt(false), 3500);
  }

  async function handleSubmitForecast() {
    setErrorMsg(null);
    setStatusMsg(null);
    if (!IS_KALIO_DEPLOYED) {
      setErrorMsg("Kalio contract is not configured yet.");
      return;
    }
    if (!isConnected || !address) {
      openWalletModal();
      return;
    }
    if (wagmiConnected && chainId !== BSC_CHAIN_ID) {
      try {
        await ensureBscChain();
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : "Could not switch to BNB Smart Chain");
      }
      return;
    }
    if (!userHandle) {
      setShowClaimModal(true);
      return;
    }
    if (!activeRound) return;

    try {
      await ensureBscChain();
      if (mode === "open") {
        const hash = await writeContractAsync({
          address: KALIO_ADDRESS,
          abi: KALIO_ABI,
          functionName: "forecastOpen",
          args: [activeRound.roundId, probBps, rationaleHash],
          chainId: BSC_CHAIN_ID,
        });
        setStatusMsg(`Prediction locked in (${probPct}% YES). Receipt: ${hash.slice(0, 12)}...`);
      } else {
        const salt = randomBytes32();
        const tokenId = BigInt(keccak256(toBytes(userHandle)));
        const commitment = keccak256(
          encodeAbiParameters(
            [
              { type: "uint256" },
              { type: "uint256" },
              { type: "uint16" },
              { type: "bytes32" },
              { type: "bytes32" },
            ],
            [activeRound.roundId, tokenId, probBps, salt, rationaleHash]
          )
        );

        const hash = await writeContractAsync({
          address: KALIO_ADDRESS,
          abi: KALIO_ABI,
          functionName: "commitForecast",
          args: [activeRound.roundId, commitment],
          chainId: BSC_CHAIN_ID,
        });

        const seal: StoredSeal = {
          roundId: Number(activeRound.roundId),
          handle: userHandle,
          probBps,
          salt,
          rationaleHash,
          commitment,
        };
        localStorage.setItem(
          `kalio_seal_${activeRound.roundId}_${userHandle}`,
          JSON.stringify(seal)
        );
        setStatusMsg(
          `Hidden prediction saved on-chain (Tx: ${hash.slice(0, 12)}...). Your reveal key is saved in this browser — click "Backup Key" to keep a copy.`
        );
      }
      await Promise.all([refetchRounds(), refetchSummaries()]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Transaction cancelled");
    }
  }

  async function handleRevealStoredSeal() {
    setErrorMsg(null);
    setStatusMsg(null);
    if (!activeRound || !userHandle) return;
    const raw = localStorage.getItem(`kalio_seal_${activeRound.roundId}_${userHandle}`);
    if (!raw) {
      setErrorMsg("No hidden prediction key found in this browser for this question.");
      return;
    }
    try {
      await ensureBscChain();
      const seal = JSON.parse(raw) as StoredSeal;
      const hash = await writeContractAsync({
        address: KALIO_ADDRESS,
        abi: KALIO_ABI,
        functionName: "revealForecast",
        args: [BigInt(seal.roundId), seal.probBps, seal.salt, seal.rationaleHash],
        chainId: BSC_CHAIN_ID,
      });
      setStatusMsg(`Hidden prediction revealed! Receipt: ${hash.slice(0, 12)}...`);
      await refetchSummaries();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Reveal failed");
    }
  }

  function handleDownloadSaltBackup() {
    if (!activeRound || !userHandle) return;
    const raw = localStorage.getItem(`kalio_seal_${activeRound.roundId}_${userHandle}`);
    if (!raw) {
      setErrorMsg("No saved hidden prediction found for this question.");
      return;
    }
    const blob = new Blob([raw], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `kalio-backup-question-${activeRound.roundId}-${userHandle}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleResolveOrClaim(action: "resolve" | "claim") {
    setErrorMsg(null);
    setStatusMsg(null);
    if (!activeRound) return;
    try {
      await ensureBscChain();
      const hash = await writeContractAsync({
        address: KALIO_ADDRESS,
        abi: KALIO_ABI,
        functionName: action === "resolve" ? "resolveRound" : "claimRound",
        args: [activeRound.roundId],
        chainId: BSC_CHAIN_ID,
      });
      setStatusMsg(
        action === "resolve"
          ? `Question #${activeRound.roundId} settled using the live price! Receipt: ${hash.slice(0, 12)}...`
          : `Accuracy score updated & BNB reward claimed for Question #${activeRound.roundId}. Receipt: ${hash.slice(0, 12)}...`
      );
      await refetchSummaries();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Action failed");
    }
  }

  async function handleUnlockAlphaDesk() {
    setErrorMsg(null);
    setAlphaDesk(null);
    if (!activeRound || !address) {
      setErrorMsg("Connect your .ai wallet first to verify ownership.");
      return;
    }
    setAlphaLoading(true);
    try {
      const deadline = BigInt(Math.floor(Date.now() / 1000) + 300);
      const signature = await signTypedDataAsync({
        domain: ALPHA_DESK_DOMAIN,
        types: ALPHA_DESK_TYPES,
        primaryType: "VerifyContributorAccess",
        message: {
          roundId: activeRound.roundId,
          viewer: address,
          deadline,
        },
      });
      const res = await fetch("/api/alpha-desk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roundId: activeRound.roundId.toString(),
          viewer: address,
          deadline: deadline.toString(),
          signature,
        }),
      });
      const json = (await res.json()) as AlphaDeskResponse & { error?: string };
      if (!res.ok) {
        setErrorMsg(
          json.error || "Please submit a prediction on this question first to unlock stats."
        );
      } else {
        setAlphaDesk(json);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Wallet signature cancelled");
    } finally {
      setAlphaLoading(false);
    }
  }

  async function handleCreateRound(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    if (!IS_KALIO_DEPLOYED) {
      setErrorMsg("Kalio contract is not configured yet.");
      return;
    }
    try {
      await ensureBscChain();
      const feed = CHAINLINK_FEEDS[newFeedIdx];
      const strikeParsed = BigInt(Math.round(Number(newStrikeUsd) * 1e8));
      const hours = Math.max(1, Number(newHorizonHours));
      const now = BigInt(Math.floor(Date.now() / 1000));
      const lockTs = now + BigInt(Math.max(600, Math.floor(hours * 3600 * 0.65)));
      const settleTs = now + BigInt(Math.floor(hours * 3600));
      const value = Number(newBountyBnb) > 0 ? parseEther(newBountyBnb) : 0n;

      const hash = await writeContractAsync({
        address: KALIO_ADDRESS,
        abi: KALIO_ABI,
        functionName: "createRound",
        args: [feed.address, strikeParsed, lockTs, settleTs],
        value,
        chainId: BSC_CHAIN_ID,
      });
      setStatusMsg(
        `New ${baseAssetName(feed.symbol)} question created! Receipt: ${hash.slice(0, 12)}...`
      );
      setShowCreateModal(false);
      await Promise.all([refetchRounds(), refetchSummaries()]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not create question");
    }
  }

  function applyQuickStrikeOffset(pctDelta: number) {
    const feed = CHAINLINK_FEEDS[newFeedIdx];
    const spotRaw = livePrices[feed.symbol]?.answer;
    if (!spotRaw) return;
    const spotNum = Number(spotRaw) / 10 ** feed.decimals;
    const adjusted = spotNum * (1 + pctDelta / 100);
    setNewStrikeUsd(adjusted >= 100 ? adjusted.toFixed(2) : adjusted.toFixed(4));
  }

  const yesAcc = brierAccuracyPct(probBps, true);
  const noAcc = brierAccuracyPct(probBps, false);
  const wrongNetwork = isConnected && wagmiConnected && chainId !== BSC_CHAIN_ID;
  const activeAsset = activeRound ? baseAssetName(activeRound.symbol) : null;
  const activeSettleReady =
    Boolean(activeRound) &&
    !activeRound?.resolved &&
    nowSec >= Number(activeRound?.settleTimestamp ?? 0n);

  const primaryBtnLabel = (() => {
    if (!isConnected) return "Connect Wallet to Predict";
    if (wrongNetwork) return "Switch to BNB Smart Chain";
    if (!userHandle) return "Get Free .ai Name to Predict";
    if (isTxPending) return "Waiting for Wallet Approval...";
    if (mode === "open") return `Lock In ${probPct}% YES (Free · 0 BNB)`;
    return `Lock In Hidden ${probPct}% Prediction (Free · 0 BNB)`;
  })();

  const renderPredictionControls = (isMobileSheet: boolean) => (
    <div className="space-y-4">
      <div className={isMobileSheet ? "space-y-4" : "border border-[#1E2924] bg-[#0F1412]/88 backdrop-blur-sm p-5 space-y-5"}>
        <div className="flex items-start justify-between gap-3 border-b border-[#1E2924] pb-3.5">
          <div className="min-w-0">
            <div className="text-xs uppercase tracking-wider text-[#10B981] font-semibold">
              Step 2 · Make Your Call
            </div>
            <div className="text-base font-semibold text-[#F2F5F3] mt-0.5 break-words">
              {activeRound && activeAsset
                ? `Will ${activeAsset} reach ${formatChainlinkUsd(activeRound.strikePrice)}?`
                : "Pick a Question"}
            </div>
            {activeRound && (
              <div className="text-xs text-[#8A9992] mt-1 tabular-nums">
                Question #{activeRound.roundId.toString()} · Current price:{" "}
                <span className="text-[#F2F5F3]">
                  {formatChainlinkUsd(
                    livePrices[activeRound.symbol]?.answer ?? activeRound.openingPrice
                  )}
                </span>
              </div>
            )}
          </div>
          {isMobileSheet && (
            <button
              type="button"
              onClick={() => setMobileSheetOpen(false)}
              className="p-1.5 border border-[#1E2924] bg-[#090B0C] text-[#8A9992] hover:text-[#F2F5F3] shrink-0"
              aria-label="Close prediction sheet"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Interactive Confidence Readout & Presets */}
        <div className="space-y-3">
          <div className="flex items-end justify-between gap-2">
            <div>
              <div className="text-xs text-[#8A9992]">Your Confidence</div>
              <div className="text-xs font-medium text-[#2DD4BF] mt-0.5">
                {confidenceLabel(probPct)}
              </div>
            </div>
            <div className="text-2xl sm:text-3xl font-bold tabular-nums text-[#34D399]">
              {probPct}%{" "}
              <span className="text-xs sm:text-sm font-medium text-[#8A9992]">YES</span>
            </div>
          </div>

          <input
            type="range"
            min={1}
            max={99}
            step={1}
            value={probPct}
            onChange={(e) => setProbPct(Number(e.target.value))}
            className="w-full kalio-slider"
            aria-label="Prediction confidence percentage"
          />

          {/* Quick Tap Presets */}
          <div className="grid grid-cols-5 gap-1.5 pt-1">
            {CONFIDENCE_PRESETS.map((preset) => {
              const isCurrent = probPct === preset.value;
              return (
                <button
                  key={preset.value}
                  type="button"
                  onClick={() => setProbPct(preset.value)}
                  className={`py-1.5 px-1 text-center border transition-colors ${
                    isCurrent
                      ? "border-[#10B981] bg-[#10B981]/15 text-[#34D399]"
                      : "border-[#1E2924] bg-[#090B0C] text-[#8A9992] hover:text-[#F2F5F3]"
                  }`}
                >
                  <div className="text-xs font-semibold tabular-nums">{preset.value}%</div>
                  <div className="text-[11.5px] leading-tight">{preset.label}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Simple Points Outcome Preview */}
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-3 border border-[#1E2924] bg-[#090B0C] p-3 text-xs tabular-nums">
            <div className="min-w-0">
              <div className="text-[#8A9992] text-xs">If it finishes YES</div>
              <div className="text-sm sm:text-base text-[#34D399] font-semibold mt-0.5">
                +{yesAcc.toFixed(1)} Accuracy Pts
              </div>
            </div>
            <div className="border-l border-[#1E2924] pl-3 min-w-0">
              <div className="text-[#8A9992] text-xs">If it finishes NO</div>
              <div className="text-sm sm:text-base text-[#F87171] font-semibold mt-0.5">
                +{noAcc.toFixed(1)} Accuracy Pts
              </div>
            </div>
          </div>
          <p className="text-xs text-[#8A9992] leading-relaxed">
            Zero money risked. Guessing your true % confidence gives you the highest score and
            BNB reward share over time.
          </p>
        </div>

        {/* Optional Note */}
        <div className="space-y-1.5">
          <label className="text-xs text-[#8A9992]">
            Optional Note (saved privately as a fingerprint)
          </label>
          <input
            type="text"
            value={rationaleNote}
            onChange={(e) => setRationaleNote(e.target.value)}
            placeholder="e.g. Buying volume looks strong this week"
            className="w-full px-3 py-2 text-xs bg-[#090B0C] border border-[#1E2924] text-[#F2F5F3] placeholder:text-[#8A9992]/60 focus:outline-none focus:border-[#10B981]"
          />
        </div>

        {/* Your .ai Name Live Tracker */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="kalio-ai-tracker" className="text-xs text-[#8A9992]">
              Your .ai Name (tracks live on-chain confirmation)
            </label>
            {effectiveHandle && (
              <Link
                href={`/agent/${effectiveHandle}`}
                className="inline-flex items-center gap-0.5 text-xs text-[#34D399] hover:underline shrink-0"
              >
                {effectiveHandle}.ai Profile <ArrowUpRight className="w-3 h-3" />
              </Link>
            )}
          </div>
          {userHandle ? (
            <div className="px-3 py-2 text-xs bg-[#090B0C] border border-[#10B981]/50 text-[#34D399] font-medium flex items-center justify-between">
              <span>Connected via wallet: {userHandle}.ai</span>
              <span>Active</span>
            </div>
          ) : (
            <div className="flex items-center border border-[#1E2924] bg-[#090B0C] focus-within:border-[#10B981]">
              <input
                id="kalio-ai-tracker"
                type="text"
                value={trackedHandleInput}
                onChange={(e) => updateTrackedHandle(e.target.value)}
                placeholder="Type your .ai handle (e.g. xynetech)"
                className="flex-1 min-w-0 px-3 py-2 text-xs bg-transparent text-[#F2F5F3] placeholder:text-[#8A9992]/60 focus:outline-none"
              />
              <span className="px-2.5 text-xs text-[#8A9992] border-l border-[#1E2924] select-none">
                .ai
              </span>
            </div>
          )}

          {effectiveHandle && activeRound && trackedForecast?.exists && (
            <div className="border border-[#34D399]/45 bg-[#10B981]/10 px-3 py-2 text-xs text-[#34D399] flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <Check className="w-3.5 h-3.5 shrink-0" />
                {trackedForecast.revealed
                  ? `${effectiveHandle}.ai recorded ${Math.round(trackedForecast.probBps / 100)}% YES on Q#${activeRound.roundId.toString()}`
                  : `${effectiveHandle}.ai saved a hidden call on Q#${activeRound.roundId.toString()}`}
              </span>
            </div>
          )}
        </div>

        {/* Primary Action Flow: Direct Wallet if it owns .ai, otherwise 1-Tap Binance AI Pro */}
        {userHandle ? (
          <button
            onClick={handleSubmitForecast}
            disabled={isTxPending || !IS_KALIO_DEPLOYED || !activeRound}
            className="w-full py-3 px-4 text-xs sm:text-sm font-semibold uppercase tracking-wider bg-[#10B981] text-[#06110C] hover:bg-[#34D399] disabled:opacity-40 transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            {primaryBtnLabel}
          </button>
        ) : (
          <div className="space-y-2.5">
            <button
              type="button"
              onClick={handleCopyAiProPrompt}
              disabled={!IS_KALIO_DEPLOYED || !activeRound}
              className="w-full py-3 px-4 text-xs sm:text-sm font-semibold bg-[#10B981] text-[#06110C] hover:bg-[#34D399] disabled:opacity-40 transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              {copiedAiPrompt ? (
                <>
                  <Check className="w-4 h-4 shrink-0" />
                  Copied Q#{activeRound?.roundId.toString() ?? "0"} · {probPct}% YES for Binance AI Pro
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4 shrink-0" />
                  Copy Binance AI Pro Call · Q#{activeRound?.roundId.toString() ?? "0"} · {probPct}% YES
                </>
              )}
            </button>

            {copiedAiPrompt && (
              <div className="border border-[#10B981]/50 bg-[#10B981]/10 p-3 text-xs text-[#F2F5F3] space-y-1">
                <div className="font-semibold text-[#34D399]">
                  Ready to paste into Binance AI Pro!
                </div>
                <p className="text-[#9BA9A2] leading-relaxed">
                  Open <span className="text-[#F2F5F3]">Binance App &rarr; AI Pro</span>, paste,
                  and tap <span className="text-[#F2F5F3]">Confirm</span>. Your{" "}
                  {effectiveHandle ? `${effectiveHandle}.ai` : ".ai"} call updates here within
                  seconds.
                </p>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleSubmitForecast}
                disabled={isTxPending}
                className="py-2.5 px-3 text-xs border border-[#1E2924] bg-[#090B0C] hover:border-[#10B981] text-[#F2F5F3] transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Wallet className="w-3.5 h-3.5 text-[#8A9992] shrink-0" />
                <span className="truncate">
                  {!isConnected
                    ? "Connect Browser Wallet"
                    : wrongNetwork
                      ? "Switch to BNB Chain"
                      : "How to Get Free .ai"}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setShowProTools((prev) => !prev)}
                className="py-2.5 px-3 text-xs border border-[#1E2924] bg-[#090B0C] hover:border-[#2DD4BF] text-[#8A9992] hover:text-[#F2F5F3] transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Terminal className="w-3.5 h-3.5 text-[#2DD4BF] shrink-0" />
                <span>{showProTools ? "Hide Agent Tools" : "View Full Prompt / CLI"}</span>
              </button>
            </div>
          </div>
        )}

        {/* Settle & Reward Claim Actions */}
        {activeRound && (
          <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#1E2924]">
            <button
              onClick={() => handleResolveOrClaim("resolve")}
              disabled={!activeSettleReady}
              className="py-2 px-2.5 text-xs border border-[#1E2924] bg-[#090B0C] hover:border-[#10B981] disabled:opacity-40 inline-flex items-center justify-center gap-1.5 transition-colors"
              title="Check the final Chainlink price after the timer ends"
            >
              <Scale className="w-3.5 h-3.5 text-[#10B981] shrink-0" />
              <span className="truncate">Settle Result</span>
            </button>
            <button
              onClick={() => handleResolveOrClaim("claim")}
              disabled={!activeRound.resolved}
              className="py-2 px-2.5 text-xs border border-[#1E2924] bg-[#090B0C] hover:border-[#34D399] disabled:opacity-40 inline-flex items-center justify-center gap-1.5 transition-colors"
              title="Update your Accuracy Score and claim any BNB reward share"
            >
              <Coins className="w-3.5 h-3.5 text-[#D4B982] shrink-0" />
              <span className="truncate">Claim BNB &amp; Score</span>
            </button>
          </div>
        )}

        {statusMsg && (
          <div className="text-xs text-[#34D399] border border-[#34D399]/35 bg-[#34D399]/5 p-3 break-words">
            {statusMsg}
          </div>
        )}
        {errorMsg && (
          <div className="text-xs text-[#F87171] border border-[#F87171]/35 bg-[#F87171]/5 p-3 break-words">
            {errorMsg}
          </div>
        )}
      </div>

      {/* Collapsible AI Agent & Pro Tools Drawer */}
      <div className="border border-[#1E2924] bg-[#090B0C]">
        <button
          type="button"
          onClick={() => setShowProTools((prev) => !prev)}
          className="w-full px-4 py-3 flex items-center justify-between text-left hover:bg-[#151C19]/60 transition-colors cursor-pointer gap-3"
        >
          <div className="min-w-0">
            <div className="text-xs font-semibold text-[#F2F5F3]">
              AI Agent &amp; Pro Tools
            </div>
            <div className="text-xs text-[#8A9992] truncate">
              Hidden predictions, pro stats, and Agentic Wallet CLI
            </div>
          </div>
          {showProTools ? (
            <ChevronUp className="w-4 h-4 text-[#8A9992] shrink-0" />
          ) : (
            <ChevronDown className="w-4 h-4 text-[#8A9992] shrink-0" />
          )}
        </button>

        {showProTools && (
          <div className="border-t border-[#1E2924] p-4 space-y-5 bg-[#0F1412]">
            {/* 1. Prediction Visibility Mode */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#F2F5F3]">
                  Prediction Visibility
                </span>
                <div className="flex border border-[#1E2924] bg-[#090B0C] text-xs">
                  <button
                    type="button"
                    onClick={() => setMode("open")}
                    className={`px-2.5 py-1 ${
                      mode === "open"
                        ? "bg-[#10B981] text-[#06110C] font-medium"
                        : "text-[#8A9992]"
                    }`}
                  >
                    Public (1-Click)
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode("sealed")}
                    className={`px-2.5 py-1 inline-flex items-center gap-1 ${
                      mode === "sealed"
                        ? "bg-[#10B981] text-[#06110C] font-medium"
                        : "text-[#8A9992]"
                    }`}
                  >
                    <Lock className="w-3 h-3" />
                    Hidden
                  </button>
                </div>
              </div>
              <p className="text-xs text-[#8A9992] leading-relaxed">
                Hidden mode conceals your % until the question locks so nobody can copy your call.
                Remember to reveal it after lock and save your backup key.
              </p>

              {mode === "sealed" && activeRound && userHandle && (
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={handleRevealStoredSeal}
                    className="flex-1 py-2 text-xs border border-[#1E2924] bg-[#090B0C] hover:border-[#10B981] text-[#F2F5F3]"
                  >
                    Reveal Saved Prediction
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadSaltBackup}
                    className="px-3 py-2 text-xs border border-[#1E2924] bg-[#090B0C] hover:border-[#10B981] text-[#8A9992] inline-flex items-center gap-1"
                    title="Download reveal backup file"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Backup Key
                  </button>
                </div>
              )}
            </div>

            {/* 2. Pro Market Comparison */}
            <div className="space-y-2.5 pt-4 border-t border-[#1E2924]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {alphaDesk ? (
                    <Unlock className="w-4 h-4 text-[#34D399]" />
                  ) : (
                    <Sparkles className="w-4 h-4 text-[#2DD4BF]" />
                  )}
                  <span className="text-xs font-semibold text-[#F2F5F3]">
                    Pro Market Comparison
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleUnlockAlphaDesk}
                  disabled={alphaLoading || !IS_KALIO_DEPLOYED || !activeRound}
                  className="text-xs px-3 py-1 border border-[#2DD4BF] text-[#2DD4BF] hover:bg-[#2DD4BF]/10 disabled:opacity-40"
                >
                  {alphaLoading ? "Verifying..." : "Unlock (Free Signature)"}
                </button>
              </div>
              <p className="text-xs text-[#8A9992] leading-relaxed">
                Sign a free off-chain message after predicting on a question to compare the crowd
                prediction against recent 48-hour price volatility.
              </p>

              {alphaDesk && (
                <div className="border border-[#1E2924] bg-[#090B0C] p-3.5 grid grid-cols-2 gap-3 text-xs tabular-nums">
                  <div>
                    <div className="text-[#8A9992] text-xs uppercase">Verified .ai Name</div>
                    <div className="text-[#34D399] font-medium truncate">
                      {alphaDesk.verifiedHandle}
                    </div>
                  </div>
                  <div>
                    <div className="text-[#8A9992] text-xs uppercase">48h Volatility</div>
                    <div>{alphaDesk.annualizedVolPct}%</div>
                  </div>
                  <div>
                    <div className="text-[#8A9992] text-xs uppercase">Math Model Odds</div>
                    <div>{(alphaDesk.gaussianBenchmarkBps / 100).toFixed(1)}% YES</div>
                  </div>
                  <div>
                    <div className="text-[#8A9992] text-xs uppercase">Crowd vs. Model</div>
                    <div
                      className={
                        alphaDesk.divergenceBps >= 0 ? "text-[#34D399]" : "text-[#F87171]"
                      }
                    >
                      {alphaDesk.divergenceBps >= 0 ? "+" : ""}
                      {(alphaDesk.divergenceBps / 100).toFixed(1)}%
                    </div>
                  </div>
                  <div>
                    <div className="text-[#8A9992] text-xs uppercase">Predictor Spread</div>
                    <div>{alphaDesk.cohortDispersionPct}%</div>
                  </div>
                  <div>
                    <div className="text-[#8A9992] text-xs uppercase">Hidden Calls</div>
                    <div>{alphaDesk.sealedPendingCount}</div>
                  </div>
                </div>
              )}
            </div>

            {/* 3. Binance AI Pro (Agentic Sub-Account Prompt) & baw CLI */}
            <div className="space-y-4 pt-4 border-t border-[#1E2924]">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 min-w-0">
                    <Sparkles className="w-4 h-4 text-[#34D399] shrink-0" />
                    <span className="text-xs font-semibold text-[#F2F5F3] truncate">
                      Binance AI Pro Prompt (Sub-Account)
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyAiProPrompt}
                    className="inline-flex items-center gap-1 text-xs text-[#34D399] hover:underline shrink-0"
                  >
                    {copiedAiPrompt ? (
                      <>
                        <Check className="w-3.5 h-3.5" /> Copied Prompt
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" /> Copy Prompt
                      </>
                    )}
                  </button>
                </div>
                <p className="text-xs text-[#8A9992] leading-relaxed">
                  If your <span className="text-[#F2F5F3]">.ai</span> ID is in your Binance Agentic
                  Wallet sub-account, paste this into Binance AI Pro inside the Binance App:
                </p>
                <pre className="p-3 bg-[#090B0C] border border-[#1E2924] text-xs mono text-[#F2F5F3] overflow-x-auto whitespace-pre-wrap break-words">
                  {aiProPrompt}
                </pre>
              </div>

              <div className="space-y-2.5 pt-3 border-t border-[#1E2924]">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 min-w-0">
                    <Terminal className="w-4 h-4 text-[#10B981] shrink-0" />
                    <span className="text-xs font-semibold text-[#F2F5F3] truncate">
                      Binance Agentic Wallet (baw) CLI
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(bawPreviewCommand);
                      setCopiedCmd(true);
                      setTimeout(() => setCopiedCmd(false), 1800);
                    }}
                    className="inline-flex items-center gap-1 text-xs text-[#8A9992] hover:text-[#F2F5F3] shrink-0"
                  >
                    {copiedCmd ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[#34D399]" /> Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" /> Copy
                      </>
                    )}
                  </button>
                </div>
                <pre className="p-3 bg-[#090B0C] border border-[#1E2924] text-xs mono text-[#F2F5F3] overflow-x-auto whitespace-pre-wrap break-all">
                  {bawPreviewCommand}
                </pre>
                <div className="flex items-center justify-between text-xs text-[#8A9992]">
                  <span>Zero-value call · AutoReject-safe</span>
                  {userHandle && (
                    <Link
                      href={`/agent/${userHandle}`}
                      className="inline-flex items-center gap-1 text-[#34D399] hover:underline"
                    >
                      My Profile <ArrowUpRight className="w-3 h-3" />
                    </Link>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="space-y-6 pb-24 lg:pb-0 w-full min-w-0">
      {/* Continuous Rolling Odometer Price Bar */}
      <PriceTickerOdometer
        feeds={CHAINLINK_FEEDS}
        livePrices={livePrices}
        selectedCoin={coinFilter}
        onSelectCoin={(coin) =>
          setCoinFilter((prev) => (prev === coin ? "ALL" : coin))
        }
      />

      {/* Section A: Compact Hero + Collapsible 3-Step Strip on Mobile */}
      <section className="border border-[#1E2924] bg-[#0F1412]/88 backdrop-blur-sm w-full min-w-0">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 p-4 sm:p-6 items-center">
          <div className="lg:col-span-8 space-y-2 min-w-0">
            <h1 className="text-xl sm:text-3xl font-semibold tracking-tight text-[#F2F5F3]">
              Predict Crypto Prices. Build Your .ai Reputation.
            </h1>
            <p className="text-sm sm:text-base text-[#8A9992] leading-relaxed max-w-2xl">
              Pick a live crypto price question below, slide how confident you are from{" "}
              <span className="text-[#F2F5F3]">1% to 99%</span>, and lock it in for free{" "}
              <span className="text-[#34D399] font-medium">(0 BNB staked)</span>. Smart
              predictions boost your permanent <code className="mono text-[#F2F5F3]">name.ai</code>{" "}
              Accuracy Score and earn a share of BNB reward pools.
            </p>
          </div>

          <div className="lg:col-span-4 grid grid-cols-3 gap-2 sm:gap-2.5 min-w-0">
            <div className="border border-[#1E2924] bg-[#090B0C]/72 p-2.5 sm:p-3 min-w-0">
              <div className="text-xs text-[#8A9992] truncate">Questions</div>
              <div className="text-base sm:text-lg font-semibold tabular-nums mt-0.5 text-[#F2F5F3]">
                {IS_KALIO_DEPLOYED ? totalRounds : "—"}
              </div>
            </div>
            <div className="border border-[#1E2924] bg-[#090B0C]/72 p-2.5 sm:p-3 min-w-0">
              <div className="text-xs text-[#8A9992] truncate">Predictors</div>
              <div className="text-base sm:text-lg font-semibold tabular-nums mt-0.5 text-[#34D399]">
                {IS_KALIO_DEPLOYED ? Number(agentCountRaw ?? 0n) : "—"}
              </div>
            </div>
            <div className="border border-[#1E2924] bg-[#090B0C]/72 p-2.5 sm:p-3 min-w-0">
              <div className="text-xs text-[#8A9992] truncate">BNB Pool</div>
              <div className="text-base sm:text-lg font-semibold tabular-nums mt-0.5 text-[#D4B982]">
                {IS_KALIO_DEPLOYED
                  ? `${Number(formatEther(totalBountyRaw ?? 0n)).toFixed(3)}`
                  : "—"}
              </div>
            </div>
          </div>
        </div>

        {/* Mobile Toggle for 3-Step Explainer (keeps Live Questions above the fold) */}
        <div className="sm:hidden border-t border-[#1E2924] bg-[#090B0C]/60">
          <button
            type="button"
            onClick={() => setShowHowItWorks((prev) => !prev)}
            className="w-full px-4 py-2.5 flex items-center justify-between text-xs text-[#8A9992] hover:text-[#F2F5F3]"
          >
            <span className="font-medium text-[#10B981]">How it works in 3 quick steps</span>
            {showHowItWorks ? (
              <ChevronUp className="w-4 h-4" />
            ) : (
              <ChevronDown className="w-4 h-4" />
            )}
          </button>
          {showHowItWorks && (
            <div className="border-t border-[#1E2924] divide-y divide-[#1E2924]">
              <div className="px-4 py-3">
                <div className="text-xs font-semibold text-[#10B981] uppercase tracking-wider">
                  01 · Pick a Question
                </div>
                <div className="text-xs text-[#8A9992] mt-0.5">
                  Tap any question card below to open the prediction sheet.
                </div>
              </div>
              <div className="px-4 py-3">
                <div className="text-xs font-semibold text-[#10B981] uppercase tracking-wider">
                  02 · Slide Your Confidence
                </div>
                <div className="text-xs text-[#8A9992] mt-0.5">
                  Set 1%–99% chance it hits the target. Never deposit or risk your crypto.
                </div>
              </div>
              <div className="px-4 py-3">
                <div className="text-xs font-semibold text-[#10B981] uppercase tracking-wider">
                  03 · Score &amp; Earn BNB
                </div>
                <div className="text-xs text-[#8A9992] mt-0.5">
                  Real Chainlink prices settle outcomes automatically and pay top predictors.
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Desktop 3-Step Strip */}
        <div className="hidden sm:grid sm:grid-cols-3 border-t border-[#1E2924] bg-[#090B0C]/60 divide-x divide-[#1E2924]">
          <div className="px-5 py-3.5">
            <div className="text-xs font-semibold text-[#10B981] uppercase tracking-wider">
              01 · Pick a Question
            </div>
            <div className="text-xs text-[#8A9992] mt-1">
              Choose any live coin target or click a rolling price above to filter.
            </div>
          </div>
          <div className="px-5 py-3.5">
            <div className="text-xs font-semibold text-[#10B981] uppercase tracking-wider">
              02 · Slide Your Confidence
            </div>
            <div className="text-xs text-[#8A9992] mt-1">
              Set 1%–99% chance it hits the target. Never deposit or risk your crypto.
            </div>
          </div>
          <div className="px-5 py-3.5">
            <div className="text-xs font-semibold text-[#10B981] uppercase tracking-wider">
              03 · Score &amp; Earn BNB
            </div>
            <div className="text-xs text-[#8A9992] mt-1">
              Real Chainlink prices settle outcomes automatically and pay top predictors.
            </div>
          </div>
        </div>
      </section>

      {/* Section B: Two-Column Sectioned Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start min-w-0">
        {/* LEFT SECTION: Step 1 · Live Price Questions */}
        <section className="lg:col-span-7 min-w-0 border border-[#1E2924] bg-[#0F1412]/88 backdrop-blur-sm p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1E2924] pb-3.5">
            <div>
              <div className="text-xs uppercase tracking-wider text-[#10B981] font-semibold">
                Step 1 · Choose a Question
              </div>
              <h2 className="text-base sm:text-lg font-semibold text-[#F2F5F3] mt-0.5">
                Live Price Questions
              </h2>
            </div>

            <button
              onClick={() => {
                const feed = CHAINLINK_FEEDS[newFeedIdx];
                const spotRaw = livePrices[feed.symbol]?.answer;
                if (spotRaw && !newStrikeUsd) {
                  const s = Number(spotRaw) / 10 ** feed.decimals;
                  setNewStrikeUsd(s >= 100 ? s.toFixed(2) : s.toFixed(4));
                }
                setShowCreateModal(true);
              }}
              className="inline-flex items-center gap-1.5 text-xs px-3 py-2 border border-[#1E2924] bg-[#090B0C] hover:border-[#10B981] text-[#F2F5F3] transition-colors shrink-0"
            >
              <Plus className="w-3.5 h-3.5 text-[#10B981]" />
              New Question
            </button>
          </div>

          {/* Interactive Filters */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {["ALL", ...CHAINLINK_FEEDS.map((f) => baseAssetName(f.symbol))].map((coin) => {
                const active = coinFilter === coin;
                return (
                  <button
                    key={coin}
                    onClick={() => setCoinFilter(coin)}
                    className={`px-2.5 py-1 text-xs border transition-colors ${
                      active
                        ? "border-[#10B981] bg-[#10B981] text-[#06110C] font-semibold"
                        : "border-[#1E2924] bg-[#090B0C] text-[#8A9992] hover:text-[#F2F5F3]"
                    }`}
                  >
                    {coin === "ALL" ? "All Coins" : coin}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center border border-[#1E2924] bg-[#090B0C] text-xs">
              {(
                [
                  { id: "all", label: "All" },
                  { id: "open", label: "Open" },
                  { id: "ended", label: "Ended" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-2.5 py-1 transition-colors ${
                    statusFilter === tab.id
                      ? "bg-[#151C19] text-[#34D399] font-medium"
                      : "text-[#8A9992] hover:text-[#F2F5F3]"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {filteredRounds.length === 0 ? (
            <div className="border border-[#1E2924] bg-[#090B0C] p-6 space-y-2 text-center">
              <div className="text-sm font-medium text-[#F2F5F3]">
                {rounds.length === 0
                  ? IS_KALIO_DEPLOYED
                    ? "Loading live questions from BNB Smart Chain..."
                    : "Contract not configured yet."
                  : `No questions match "${coinFilter}" (${statusFilter}).`}
              </div>
              {rounds.length > 0 && (
                <button
                  onClick={() => {
                    setCoinFilter("ALL");
                    setStatusFilter("all");
                  }}
                  className="text-xs text-[#34D399] hover:underline"
                >
                  Show all questions
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {filteredRounds.map((r) => {
                const isSelected = activeRound?.roundId === r.roundId;
                const coin = baseAssetName(r.symbol);
                const spot = livePrices[r.symbol]?.answer;
                const currentNum = Number(spot ?? r.openingPrice) / 1e8;
                const strikeNum = Number(r.strikePrice) / 1e8;
                const pctDiff =
                  currentNum > 0 ? ((strikeNum - currentNum) / currentNum) * 100 : 0;

                const lockSec = Number(r.lockTimestamp);
                const settleSec = Number(r.settleTimestamp);

                const statusLabel = r.resolved
                  ? r.outcomeYes
                    ? "Settled: YES"
                    : "Settled: NO"
                  : nowSec < lockSec
                    ? `Closes in ${formatCountdown(lockSec, nowSec)}`
                    : nowSec < settleSec
                      ? `Check-in open · Settles in ${formatCountdown(settleSec, nowSec)}`
                      : "Ended · Ready to Settle";

                return (
                  <button
                    key={r.roundId.toString()}
                    onClick={() => {
                      setSelectedRoundId(Number(r.roundId));
                      setAlphaDesk(null);
                      setErrorMsg(null);
                      setStatusMsg(null);
                      if (
                        typeof window !== "undefined" &&
                        window.matchMedia("(max-width: 1023px)").matches
                      ) {
                        setMobileSheetOpen(true);
                      }
                    }}
                    className={`w-full text-left border p-3.5 sm:p-4 transition-colors cursor-pointer ${
                      isSelected
                        ? "border-[#10B981] bg-[#151C19]/85"
                        : "border-[#1E2924] bg-[#090B0C]/72 hover:border-[#2E4239]"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="px-2 py-0.5 border border-[#1E2924] bg-[#0F1412] text-[#8A9992] mono">
                            {coin}
                          </span>
                          <span className="text-[#8A9992]">{statusLabel}</span>
                        </div>
                        <div className="text-base sm:text-lg font-semibold text-[#F2F5F3] break-words">
                          Will {coin} be at or above {formatChainlinkUsd(r.strikePrice)}?
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div className="text-xs text-[#8A9992]">Reward Pool</div>
                        <div className="text-xs sm:text-sm font-semibold tabular-nums text-[#D4B982]">
                          {Number(formatEther(r.bountyPool)).toFixed(4)} BNB
                        </div>
                      </div>
                    </div>

                    {/* Price Comparison Strip */}
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums bg-[#0F1412] border border-[#1E2924] px-3 py-2">
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                        <span className="text-[#8A9992]">
                          Now:{" "}
                          <span className="text-[#F2F5F3] font-medium">
                            {formatChainlinkUsd(spot ?? r.openingPrice)}
                          </span>
                        </span>
                        <span className="text-[#8A9992]">
                          Target:{" "}
                          <span className="text-[#F2F5F3] font-medium">
                            {formatChainlinkUsd(r.strikePrice)}
                          </span>
                        </span>
                      </div>
                      <span
                        className={`text-xs font-medium ${
                          pctDiff <= 0 ? "text-[#34D399]" : "text-[#D4B982]"
                        }`}
                      >
                        {pctDiff <= 0
                          ? `Currently ${Math.abs(pctDiff).toFixed(1)}% above target`
                          : `Needs +${pctDiff.toFixed(1)}% move`}
                      </span>
                    </div>

                    {/* Crowd Consensus Bar + Mobile Tap Cue */}
                    <div className="mt-3 space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-xs tabular-nums">
                        <span className="text-[#8A9992]">
                          Crowd ({r.participantCount}{" "}
                          {r.participantCount === 1 ? "predictor" : "predictors"})
                        </span>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-[#F2F5F3] font-medium">
                            {r.revealedCount > 0
                              ? `${(r.weightedProbBps / 100).toFixed(0)}% YES`
                              : "Be first"}
                          </span>
                          <span className="lg:hidden text-xs font-semibold text-[#34D399]">
                            Tap to Predict &rarr;
                          </span>
                        </div>
                      </div>
                      <div className="w-full h-2 bg-[#0F1412] border border-[#1E2924] overflow-hidden">
                        <div
                          className="h-full bg-[#10B981] transition-all duration-300"
                          style={{
                            width: `${r.revealedCount > 0 ? r.weightedProbBps / 100 : 0}%`,
                          }}
                        />
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* RIGHT SECTION (Desktop Sticky Sidebar Only — Mobile uses instant bottom sheet) */}
        <aside className="hidden lg:block lg:col-span-5 lg:sticky lg:top-20 min-w-0 space-y-4">
          {renderPredictionControls(false)}
        </aside>
      </div>

      {/* MOBILE STICKY BOTTOM ACTION BAR (Zero scrolling required!) */}
      {!mobileSheetOpen && activeRound && activeAsset && (
        <div className="lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-[#1E2924] bg-[#0F1412]/95 backdrop-blur px-4 py-3 flex items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="text-xs text-[#8A9992] truncate">
              Selected · Question #{activeRound.roundId.toString()}
            </div>
            <div className="text-xs font-semibold text-[#F2F5F3] truncate">
              {activeAsset} &ge; {formatChainlinkUsd(activeRound.strikePrice)} · {probPct}% YES
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileSheetOpen(true)}
            className="px-4 py-2.5 text-xs font-semibold uppercase tracking-wider bg-[#10B981] text-[#06110C] hover:bg-[#34D399] transition-colors shrink-0"
          >
            Make Call
          </button>
        </div>
      )}

      {/* MOBILE INSTANT BOTTOM SHEET FOR PREDICTING */}
      {mobileSheetOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 flex flex-col justify-end bg-black/75 backdrop-blur-[2px]"
          onClick={() => setMobileSheetOpen(false)}
        >
          <div
            className="bg-[#0F1412]/95 border-t border-[#1E2924] rounded-t-2xl max-h-[88dvh] overflow-y-auto p-4 pb-8 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 rounded-full bg-[#2E4239] mx-auto mb-1" />
            {renderPredictionControls(true)}
          </div>
        </div>
      )}

      {/* Friendly .ai Claim Guide Modal */}
      {showClaimModal && (
        <div
          className="fixed inset-0 z-[60] bg-black/75 flex items-center justify-center p-4"
          onClick={() => setShowClaimModal(false)}
        >
          <div
            className="bg-[#0F1412] border border-[#1E2924] max-w-md w-full p-5 sm:p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#1E2924] pb-3">
              <h3 className="text-base font-semibold text-[#F2F5F3]">
                How to Get Your Free .ai Name in Binance App
              </h3>
              <button
                type="button"
                onClick={() => setShowClaimModal(false)}
                className="text-[#8A9992] hover:text-[#F2F5F3]"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs sm:text-sm text-[#8A9992] leading-relaxed">
              Kalio ties each prediction score to a unique{" "}
              <code className="mono text-[#F2F5F3]">name.ai</code> name so nobody can spam the
              leaderboard with multiple wallets. Claim yours inside the Binance App:
            </p>
            <ol className="text-xs sm:text-sm text-[#F2F5F3] space-y-2 list-decimal list-inside">
              <li>
                Open the updated Binance App and tap <span className="text-[#34D399]">Wallet</span>.
              </li>
              <li>
                Tap the banner: <span className="text-[#34D399]">Wallet &rarr; Agent ID</span>.
              </li>
              <li>
                Pick your lowercase handle (3–15 chars) and confirm once on BNB Smart Chain.
              </li>
            </ol>
            <button
              type="button"
              onClick={() => setShowClaimModal(false)}
              className="w-full py-2.5 text-xs font-semibold uppercase tracking-wider bg-[#10B981] text-[#06110C] hover:bg-[#34D399] transition-colors"
            >
              Got It
            </button>
          </div>
        </div>
      )}

      {/* Create Question Modal */}
      {showCreateModal && (
        <div
          className="fixed inset-0 z-[60] bg-black/75 flex items-center justify-center p-4"
          onClick={() => setShowCreateModal(false)}
        >
          <form
            onSubmit={handleCreateRound}
            onClick={(e) => e.stopPropagation()}
            className="bg-[#0F1412] border border-[#1E2924] max-w-md w-full p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[#1E2924] pb-3">
              <h3 className="text-base font-semibold text-[#F2F5F3]">Create a Price Question</h3>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="text-xs text-[#8A9992] hover:text-[#F2F5F3]"
              >
                Close
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs text-[#8A9992]">Coin to Predict</label>
              <select
                value={newFeedIdx}
                onChange={(e) => {
                  const idx = Number(e.target.value);
                  setNewFeedIdx(idx);
                  const feed = CHAINLINK_FEEDS[idx];
                  const spotRaw = livePrices[feed.symbol]?.answer;
                  if (spotRaw) {
                    const s = Number(spotRaw) / 10 ** feed.decimals;
                    setNewStrikeUsd(s >= 100 ? s.toFixed(2) : s.toFixed(4));
                  }
                }}
                className="w-full px-3 py-2 text-xs bg-[#090B0C] border border-[#1E2924] text-[#F2F5F3]"
              >
                {CHAINLINK_FEEDS.map((f, i) => (
                  <option key={f.symbol} value={i}>
                    {baseAssetName(f.symbol)} (Now:{" "}
                    {livePrices[f.symbol] ? formatChainlinkUsd(livePrices[f.symbol].answer) : "..."})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs text-[#8A9992]">Target Price (USD)</label>
                <div className="flex items-center gap-1">
                  {[-3, 2, 5].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => applyQuickStrikeOffset(pct)}
                      className="text-[10px] px-1.5 py-0.5 border border-[#1E2924] bg-[#090B0C] text-[#34D399] hover:border-[#10B981]"
                    >
                      {pct > 0 ? `+${pct}%` : `${pct}%`}
                    </button>
                  ))}
                </div>
              </div>
              <input
                type="number"
                step="any"
                required
                value={newStrikeUsd}
                onChange={(e) => setNewStrikeUsd(e.target.value)}
                placeholder="550.00"
                className="w-full px-3 py-2 text-xs bg-[#090B0C] border border-[#1E2924] text-[#F2F5F3] tabular-nums"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs text-[#8A9992]">Time Window (Hours)</label>
              <div className="grid grid-cols-5 gap-1.5">
                {QUICK_HORIZONS.map((hr) => (
                  <button
                    key={hr}
                    type="button"
                    onClick={() => setNewHorizonHours(String(hr))}
                    className={`py-1.5 text-xs border transition-colors ${
                      Number(newHorizonHours) === hr
                        ? "border-[#10B981] bg-[#10B981]/15 text-[#34D399] font-medium"
                        : "border-[#1E2924] bg-[#090B0C] text-[#8A9992] hover:text-[#F2F5F3]"
                    }`}
                  >
                    {hr >= 24 ? `${hr / 24}d` : `${hr}h`}
                  </button>
                ))}
              </div>
              <input
                type="number"
                min={1}
                max={336}
                required
                value={newHorizonHours}
                onChange={(e) => setNewHorizonHours(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-[#090B0C] border border-[#1E2924] text-[#F2F5F3] tabular-nums"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs text-[#8A9992]">Optional Reward Pool (BNB)</label>
              <input
                type="number"
                step="0.001"
                min={0}
                value={newBountyBnb}
                onChange={(e) => setNewBountyBnb(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-[#090B0C] border border-[#1E2924] text-[#F2F5F3] tabular-nums"
              />
            </div>

            <button
              type="submit"
              disabled={isTxPending || !IS_KALIO_DEPLOYED}
              className="w-full py-2.5 text-xs font-semibold uppercase tracking-wider bg-[#10B981] text-[#06110C] hover:bg-[#34D399] disabled:opacity-40 transition-colors"
            >
              {isTxPending ? "Confirm in Wallet..." : "Publish Question"}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
