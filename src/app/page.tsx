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
import { useAppKitAccount } from "@reown/appkit/react";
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
import { brierAccuracyPct, formatChainlinkUsd, quadraticScore } from "@/lib/brier";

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

function randomBytes32(): Hex {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return `0x${Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")}` as Hex;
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

export default function ConsensusDeskPage() {
  const { address: wagmiAddress, isConnected: wagmiConnected } = useAccount();
  const { address: appKitAddress, isConnected: appKitConnected } = useAppKitAccount();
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

  const [selectedRoundId, setSelectedRoundId] = useState<number>(0);
  const [mode, setMode] = useState<"open" | "sealed">("open");
  const [probPct, setProbPct] = useState<number>(65);
  const [rationaleNote, setRationaleNote] = useState<string>("");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedCmd, setCopiedCmd] = useState<boolean>(false);

  // Alpha desk state
  const [alphaDesk, setAlphaDesk] = useState<AlphaDeskResponse | null>(null);
  const [alphaLoading, setAlphaLoading] = useState<boolean>(false);

  // Create round modal state
  const [showCreateModal, setShowCreateModal] = useState<boolean>(false);
  const [newFeedIdx, setNewFeedIdx] = useState<number>(0);
  const [newStrikeUsd, setNewStrikeUsd] = useState<string>("");
  const [newHorizonHours, setNewHorizonHours] = useState<string>("24");
  const [newBountyBnb, setNewBountyBnb] = useState<string>("0");

  // Live Chainlink BSC Mainnet spot prices (works even before Kalio deploy)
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

  // Connected user's Soulbound .ai handle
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

  // Protocol global counters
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

  const activeRound =
    rounds.find((r) => Number(r.roundId) === selectedRoundId) ?? rounds[0] ?? null;

  const probBps = Math.max(100, Math.min(9900, Math.round(probPct * 100)));
  const rationaleHash: Hex = useMemo(() => {
    const trimmed = rationaleNote.trim();
    if (!trimmed) {
      return "0x0000000000000000000000000000000000000000000000000000000000000000";
    }
    return keccak256(toBytes(trimmed));
  }, [rationaleNote]);

  const bawPreviewCommand = useMemo(() => {
    const rid = activeRound ? activeRound.roundId : 0n;
    const calldata = encodeFunctionData({
      abi: KALIO_ABI,
      functionName: "forecastOpen",
      args: [rid, probBps, rationaleHash],
    });
    const toAddr = IS_KALIO_DEPLOYED ? KALIO_ADDRESS : "<DEPLOYED_KALIO_ADDRESS>";
    const fromAddr = address || "<YOUR_AGENTIC_WALLET_ADDRESS>";
    return `baw contract-call preview --binanceChainId 56 --from ${fromAddr} --to ${toAddr} --value 0 --inputData ${calldata} --json`;
  }, [activeRound, probBps, rationaleHash, address]);

  const [nowSec, setNowSec] = useState<number>(() => Math.floor(Date.now() / 1000));

  useEffect(() => {
    const id = setInterval(() => {
      setNowSec(Math.floor(Date.now() / 1000));
    }, 15_000);
    return () => clearInterval(id);
  }, []);

  async function handleSubmitForecast() {
    setErrorMsg(null);
    setStatusMsg(null);
    if (!IS_KALIO_DEPLOYED) {
      setErrorMsg("KalioProtocol is not deployed to NEXT_PUBLIC_KALIO_ADDRESS yet.");
      return;
    }
    if (!isConnected || !address) {
      setErrorMsg("Connect your BSC wallet first.");
      return;
    }
    if (!userHandle) {
      setErrorMsg("This wallet does not hold a Soulbound .ai Agent ID on BNB Smart Chain.");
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
        setStatusMsg(`Open forecast submitted (${probPct}% YES). Tx: ${hash.slice(0, 12)}...`);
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
          `Sealed commitment recorded on-chain (Tx: ${hash.slice(0, 12)}...). Salt saved locally — export a backup before closing!`
        );
      }
      await Promise.all([refetchRounds(), refetchSummaries()]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Transaction rejected");
    }
  }

  async function handleRevealStoredSeal() {
    setErrorMsg(null);
    setStatusMsg(null);
    if (!activeRound || !userHandle) return;
    const raw = localStorage.getItem(`kalio_seal_${activeRound.roundId}_${userHandle}`);
    if (!raw) {
      setErrorMsg("No locally stored salt found for this round and handle.");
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
      setStatusMsg(`Sealed forecast revealed on-chain. Tx: ${hash.slice(0, 12)}...`);
      await refetchSummaries();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Reveal failed");
    }
  }

  function handleDownloadSaltBackup() {
    if (!activeRound || !userHandle) return;
    const raw = localStorage.getItem(`kalio_seal_${activeRound.roundId}_${userHandle}`);
    if (!raw) return;
    const blob = new Blob([raw], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `kalio-seal-round-${activeRound.roundId}-${userHandle}.json`;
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
          ? `Round #${activeRound.roundId} settled via Chainlink. Tx: ${hash.slice(0, 12)}...`
          : `Brier score synced & bounty claimed for Round #${activeRound.roundId}. Tx: ${hash.slice(0, 12)}...`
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
      setErrorMsg("Connect your .ai wallet first to sign EIP-712 contributor proof.");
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
        setErrorMsg(json.error || "Alpha Desk access denied");
      } else {
        setAlphaDesk(json);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "EIP-712 signature rejected");
    } finally {
      setAlphaLoading(false);
    }
  }

  async function handleCreateRound(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    if (!IS_KALIO_DEPLOYED) {
      setErrorMsg("Deploy KalioProtocol first and configure NEXT_PUBLIC_KALIO_ADDRESS.");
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
      setStatusMsg(`Created ${feed.symbol} round. Tx: ${hash.slice(0, 12)}...`);
      setShowCreateModal(false);
      await Promise.all([refetchRounds(), refetchSummaries()]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Round creation failed");
    }
  }

  const yesAcc = brierAccuracyPct(probBps, true);
  const noAcc = brierAccuracyPct(probBps, false);
  const uYes = quadraticScore(probBps, true);
  const uNo = quadraticScore(probBps, false);

  return (
    <div className="space-y-8">
      {/* Live Chainlink BSC Mainnet Price Strip */}
      <section className="border border-[#1E2924] bg-[#0F1412] px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="text-xs text-[#8A9992] uppercase tracking-wider mono">
            BSC Mainnet Chainlink Feeds
          </div>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            {CHAINLINK_FEEDS.map((f) => {
              const live = livePrices[f.symbol];
              return (
                <div key={f.symbol} className="flex items-center gap-2 text-xs mono tabular-nums">
                  <span className="text-[#8A9992]">{f.symbol}</span>
                  <span className="text-[#F2F5F3] font-medium">
                    {live ? formatChainlinkUsd(live.answer, f.decimals) : "Loading..."}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Editorial Hero Header */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-6 border-b border-[#1E2924] pb-8">
        <div className="lg:col-span-2 space-y-3">
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#F2F5F3]">
            Soulbound .ai Calibration &amp; Epistemic Consensus
          </h1>
          <p className="text-sm text-[#8A9992] leading-relaxed max-w-2xl">
            One permanent <code className="mono text-[#F2F5F3]">name.ai</code> Agent ID equals one
            lifelong Brier track record on BNB Smart Chain. Submit zero-stake probability forecasts,
            unlock EIP-712 contributor volatility analytics, and earn pro-rata sponsor bounties
            settled trustlessly by Chainlink.
          </p>
        </div>

        <div className="grid grid-cols-3 gap-3 border border-[#1E2924] bg-[#0F1412] p-4 items-center">
          <div>
            <div className="text-[11px] text-[#8A9992] uppercase">Rounds</div>
            <div className="text-lg font-semibold mono tabular-nums mt-0.5">
              {IS_KALIO_DEPLOYED ? totalRounds : "—"}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-[#8A9992] uppercase">.ai Agents</div>
            <div className="text-lg font-semibold mono tabular-nums mt-0.5 text-[#34D399]">
              {IS_KALIO_DEPLOYED ? Number(agentCountRaw ?? 0n) : "—"}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-[#8A9992] uppercase">Bounties</div>
            <div className="text-lg font-semibold mono tabular-nums mt-0.5 text-[#D4B982]">
              {IS_KALIO_DEPLOYED
                ? `${Number(formatEther(totalBountyRaw ?? 0n)).toFixed(3)} BNB`
                : "—"}
            </div>
          </div>
        </div>
      </section>

      {!IS_KALIO_DEPLOYED && (
        <section className="border border-[#10B981]/40 bg-[#10B981]/5 p-5 space-y-2">
          <div className="text-sm font-medium text-[#34D399]">
            Contract Ready for BSC Mainnet Deployment
          </div>
          <p className="text-xs text-[#8A9992] leading-relaxed">
            Live BSC Mainnet Chainlink price feeds above are reading directly from chainId 56. Set{" "}
            <code className="mono text-[#F2F5F3]">NEXT_PUBLIC_KALIO_ADDRESS</code> after running{" "}
            <code className="mono text-[#F2F5F3]">forge script script/Deploy.s.sol --broadcast</code>{" "}
            to activate live rounds, EIP-712 Alpha Desk unlocking, and bounty claims. Below you can
            still inspect the quadratic Brier scoring curve and preview exact{" "}
            <code className="mono text-[#F2F5F3]">baw contract-call</code> calldata.
          </p>
        </section>
      )}

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Rounds List */}
        <div className="lg:col-span-7 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-[#8A9992]">
              Chainlink Calibration Rounds
            </h2>
            <button
              onClick={() => setShowCreateModal(true)}
              className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 border border-[#1E2924] bg-[#0F1412] hover:border-[#10B981] text-[#F2F5F3] transition-colors"
            >
              <Plus className="w-3.5 h-3.5 text-[#10B981]" />
              New Round
            </button>
          </div>

          {rounds.length === 0 ? (
            <div className="border border-[#1E2924] bg-[#0F1412] p-6 space-y-3">
              <div className="text-sm font-medium text-[#F2F5F3]">
                {IS_KALIO_DEPLOYED
                  ? "No rounds found on this contract yet."
                  : "Awaiting Deployed Contract Address"}
              </div>
              <p className="text-xs text-[#8A9992] leading-relaxed">
                Once <code className="mono text-[#F2F5F3]">KalioProtocol.sol</code> is deployed with{" "}
                <code className="mono text-[#F2F5F3]">Deploy.s.sol</code>, 6 live Chainlink rounds
                (45m, 3h, 24h, 48h, 5d, 9d) across BNB/USD, BTC/USD, ETH/USD, and SOL/USD appear
                here automatically.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {rounds.map((r) => {
                const isSelected = activeRound?.roundId === r.roundId;
                const spot = livePrices[r.symbol]?.answer;
                const lockSec = Number(r.lockTimestamp);
                const settleSec = Number(r.settleTimestamp);
                const phase = r.resolved
                  ? r.outcomeYes
                    ? "Settled YES"
                    : "Settled NO"
                  : nowSec < lockSec
                    ? `Open · Locks ${formatCountdown(lockSec, nowSec)}`
                    : nowSec < settleSec
                      ? `Reveal Window · Settles ${formatCountdown(settleSec, nowSec)}`
                      : "Ready to Settle";

                return (
                  <button
                    key={r.roundId.toString()}
                    onClick={() => {
                      setSelectedRoundId(Number(r.roundId));
                      setAlphaDesk(null);
                      setErrorMsg(null);
                      setStatusMsg(null);
                    }}
                    className={`w-full text-left border p-4 transition-colors ${
                      isSelected
                        ? "border-[#10B981] bg-[#151C19]"
                        : "border-[#1E2924] bg-[#0F1412] hover:border-[#2B3B34]"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <div className="flex items-center gap-2 text-xs mono text-[#8A9992]">
                          <span>ROUND #{r.roundId.toString()}</span>
                          <span>·</span>
                          <span>{phase}</span>
                        </div>
                        <div className="text-base font-semibold mt-1 text-[#F2F5F3]">
                          {r.symbol} &ge; {formatChainlinkUsd(r.strikePrice)}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-[11px] text-[#8A9992]">Bounty Pool</div>
                        <div className="text-sm font-semibold mono tabular-nums text-[#D4B982]">
                          {Number(formatEther(r.bountyPool)).toFixed(4)} BNB
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 space-y-1.5">
                      <div className="flex items-center justify-between text-xs mono tabular-nums">
                        <span className="text-[#8A9992]">
                          Weighted .ai Consensus ({r.revealedCount} revealed / {r.participantCount}{" "}
                          total)
                        </span>
                        <span className="text-[#F2F5F3] font-medium">
                          {r.revealedCount > 0 ? `${(r.weightedProbBps / 100).toFixed(1)}% YES` : "—"}
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-[#090B0C] overflow-hidden">
                        <div
                          className="h-full bg-[#10B981]"
                          style={{
                            width: `${r.revealedCount > 0 ? r.weightedProbBps / 100 : 0}%`,
                          }}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-[#8A9992] mono tabular-nums pt-1">
                        <span>
                          Live Spot: {spot ? formatChainlinkUsd(spot) : formatChainlinkUsd(r.openingPrice)}
                        </span>
                        <span>
                          Equal Mean:{" "}
                          {r.revealedCount > 0 ? `${(r.equalProbBps / 100).toFixed(1)}%` : "—"}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Interactive Forecast, Alpha Desk & baw CLI Panel */}
        <div className="lg:col-span-5 space-y-4">
          <div className="border border-[#1E2924] bg-[#0F1412] p-5 space-y-5">
            <div className="flex items-center justify-between border-b border-[#1E2924] pb-3">
              <div>
                <div className="text-xs mono text-[#8A9992]">
                  {activeRound ? `ROUND #${activeRound.roundId.toString()} · ${activeRound.symbol}` : "CALIBRATION SIMULATOR"}
                </div>
                <div className="text-sm font-semibold mt-0.5">
                  Submit Soulbound .ai Forecast
                </div>
              </div>
              <div className="flex border border-[#1E2924] text-xs">
                <button
                  onClick={() => setMode("open")}
                  className={`px-2.5 py-1 ${
                    mode === "open" ? "bg-[#10B981] text-[#06110C] font-medium" : "text-[#8A9992]"
                  }`}
                >
                  1-Click Open
                </button>
                <button
                  onClick={() => setMode("sealed")}
                  className={`px-2.5 py-1 inline-flex items-center gap-1 ${
                    mode === "sealed" ? "bg-[#10B981] text-[#06110C] font-medium" : "text-[#8A9992]"
                  }`}
                >
                  <Lock className="w-3 h-3" />
                  Sealed
                </button>
              </div>
            </div>

            {/* Probability Slider */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#8A9992]">Probability YES (Settled &ge; Strike)</span>
                <span className="text-lg font-semibold mono tabular-nums text-[#34D399]">
                  {probPct}%
                </span>
              </div>
              <input
                type="range"
                min={1}
                max={99}
                step={1}
                value={probPct}
                onChange={(e) => setProbPct(Number(e.target.value))}
                className="w-full accent-[#10B981] cursor-pointer"
              />
              <div className="flex justify-between text-[11px] mono text-[#8A9992]">
                <span>1% (Strong NO)</span>
                <span>50% (Neutral)</span>
                <span>99% (Strong YES)</span>
              </div>
            </div>

            {/* Strictly Proper Quadratic Payoff Preview */}
            <div className="grid grid-cols-2 gap-3 border border-[#1E2924] bg-[#090B0C] p-3 text-xs mono tabular-nums">
              <div>
                <div className="text-[#8A9992] text-[11px]">If Outcome = YES</div>
                <div className="text-[#34D399] font-semibold mt-0.5">
                  {yesAcc.toFixed(2)}% Brier Acc
                </div>
                <div className="text-[10px] text-[#8A9992]">u = {(uYes / 1e6).toFixed(2)}M</div>
              </div>
              <div>
                <div className="text-[#8A9992] text-[11px]">If Outcome = NO</div>
                <div className="text-[#F87171] font-semibold mt-0.5">
                  {noAcc.toFixed(2)}% Brier Acc
                </div>
                <div className="text-[10px] text-[#8A9992]">u = {(uNo / 1e6).toFixed(2)}M</div>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs text-[#8A9992]">
                Optional Rationale Tag (hashed on-chain as bytes32)
              </label>
              <input
                type="text"
                value={rationaleNote}
                onChange={(e) => setRationaleNote(e.target.value)}
                placeholder="e.g. 48h realized vol compression below strike"
                className="w-full px-3 py-2 text-xs bg-[#090B0C] border border-[#1E2924] text-[#F2F5F3] focus:outline-none focus:border-[#10B981]"
              />
            </div>

            <button
              onClick={handleSubmitForecast}
              disabled={isTxPending || !IS_KALIO_DEPLOYED}
              className="w-full py-2.5 px-4 text-xs font-semibold uppercase tracking-wider bg-[#10B981] text-[#06110C] hover:bg-[#34D399] disabled:opacity-40 transition-colors"
            >
              {isTxPending
                ? "Confirm in Wallet..."
                : mode === "open"
                  ? `Submit ${probPct}% Forecast (0 BNB Deposit)`
                  : `Commit Sealed ${probPct}% Hash (0 BNB Deposit)`}
            </button>

            {mode === "sealed" && activeRound && userHandle && (
              <div className="flex gap-2">
                <button
                  onClick={handleRevealStoredSeal}
                  className="flex-1 py-2 text-xs border border-[#1E2924] hover:border-[#10B981] text-[#F2F5F3]"
                >
                  Reveal Stored Seal
                </button>
                <button
                  onClick={handleDownloadSaltBackup}
                  className="px-3 py-2 text-xs border border-[#1E2924] hover:border-[#10B981] text-[#8A9992] inline-flex items-center gap-1"
                  title="Download local salt backup JSON"
                >
                  <Download className="w-3.5 h-3.5" />
                  Salt
                </button>
              </div>
            )}

            {/* Resolution & Bounty Claim Actions */}
            {activeRound && (
              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#1E2924]">
                <button
                  onClick={() => handleResolveOrClaim("resolve")}
                  disabled={activeRound.resolved || nowSec < Number(activeRound.settleTimestamp)}
                  className="py-2 px-3 text-xs border border-[#1E2924] hover:border-[#10B981] disabled:opacity-40 inline-flex items-center justify-center gap-1.5"
                >
                  <Scale className="w-3.5 h-3.5 text-[#10B981]" />
                  Settle via Chainlink
                </button>
                <button
                  onClick={() => handleResolveOrClaim("claim")}
                  disabled={!activeRound.resolved}
                  className="py-2 px-3 text-xs border border-[#1E2924] hover:border-[#34D399] disabled:opacity-40 inline-flex items-center justify-center gap-1.5"
                >
                  <Coins className="w-3.5 h-3.5 text-[#D4B982]" />
                  Sync &amp; Claim Bounty
                </button>
              </div>
            )}

            {statusMsg && (
              <div className="text-xs text-[#34D399] border border-[#34D399]/30 bg-[#34D399]/5 p-3 mono break-all">
                {statusMsg}
              </div>
            )}
            {errorMsg && (
              <div className="text-xs text-[#F87171] border border-[#F87171]/30 bg-[#F87171]/5 p-3 break-words">
                {errorMsg}
              </div>
            )}
          </div>

          {/* EIP-712 Contributor-Gated Alpha Desk */}
          <div className="border border-[#1E2924] bg-[#0F1412] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                {alphaDesk ? (
                  <Unlock className="w-4 h-4 text-[#34D399]" />
                ) : (
                  <Lock className="w-4 h-4 text-[#2DD4BF]" />
                )}
                <h3 className="text-sm font-semibold">Contributor Alpha Desk (EIP-712 Gate)</h3>
              </div>
              <button
                onClick={handleUnlockAlphaDesk}
                disabled={alphaLoading || !IS_KALIO_DEPLOYED || !activeRound}
                className="text-xs px-3 py-1.5 border border-[#2DD4BF] text-[#2DD4BF] hover:bg-[#2DD4BF]/10 disabled:opacity-40"
              >
                {alphaLoading ? "Verifying..." : "Unlock via EIP-712"}
              </button>
            </div>
            <p className="text-xs text-[#8A9992] leading-relaxed">
              Sign typed data (<code className="mono text-[#F2F5F3]">VerifyContributorAccess</code>{" "}
              — compatible with both wallets and{" "}
              <code className="mono text-[#F2F5F3]">baw sign-message --signType EIP712</code>) to
              prove you contributed to this round and unlock Gaussian log-volatility divergence &amp;
              on-chain moment dispersion.
            </p>

            {alphaDesk && (
              <div className="border border-[#1E2924] bg-[#090B0C] p-4 grid grid-cols-2 gap-3 text-xs mono tabular-nums">
                <div>
                  <div className="text-[#8A9992] text-[10px]">VERIFIED AGENT</div>
                  <div className="text-[#34D399] font-medium">{alphaDesk.verifiedHandle}</div>
                </div>
                <div>
                  <div className="text-[#8A9992] text-[10px]">48H ANNUALIZED VOL</div>
                  <div>{alphaDesk.annualizedVolPct}%</div>
                </div>
                <div>
                  <div className="text-[#8A9992] text-[10px]">GAUSSIAN BENCHMARK</div>
                  <div>{(alphaDesk.gaussianBenchmarkBps / 100).toFixed(1)}% YES</div>
                </div>
                <div>
                  <div className="text-[#8A9992] text-[10px]">.AI DIVERGENCE</div>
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
                  <div className="text-[#8A9992] text-[10px]">COHORT DISPERSION (SD)</div>
                  <div>{alphaDesk.cohortDispersionPct}%</div>
                </div>
                <div>
                  <div className="text-[#8A9992] text-[10px]">SEALED PENDING</div>
                  <div>{alphaDesk.sealedPendingCount} commits</div>
                </div>
              </div>
            )}
          </div>

          {/* Agentic Wallet (baw) Calldata Drawer */}
          <div className="border border-[#1E2924] bg-[#0F1412] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Terminal className="w-4 h-4 text-[#10B981]" />
                <h3 className="text-sm font-semibold">Agentic Wallet (baw) Command</h3>
              </div>
              <button
                onClick={() => {
                  navigator.clipboard.writeText(bawPreviewCommand);
                  setCopiedCmd(true);
                  setTimeout(() => setCopiedCmd(false), 1800);
                }}
                className="inline-flex items-center gap-1 text-xs text-[#8A9992] hover:text-[#F2F5F3]"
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
            <pre className="p-3 bg-[#090B0C] border border-[#1E2924] text-[11px] mono text-[#F2F5F3] overflow-x-auto whitespace-pre-wrap break-all">
              {bawPreviewCommand}
            </pre>
            <div className="flex items-center justify-between text-[11px] text-[#8A9992]">
              <span>Zero-value call · AutoReject-safe · Confirm before execute</span>
              {userHandle && (
                <Link
                  href={`/agent/${userHandle}`}
                  className="inline-flex items-center gap-1 text-[#34D399] hover:underline"
                >
                  Passport <ArrowUpRight className="w-3 h-3" />
                </Link>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Create Round Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateRound}
            className="bg-[#0F1412] border border-[#1E2924] max-w-md w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">Create Chainlink Calibration Round</h3>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="text-xs text-[#8A9992] hover:text-[#F2F5F3]"
              >
                Close
              </button>
            </div>

            <div className="space-y-1">
              <label className="text-xs text-[#8A9992]">Verified Chainlink Feed</label>
              <select
                value={newFeedIdx}
                onChange={(e) => setNewFeedIdx(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs bg-[#090B0C] border border-[#1E2924] text-[#F2F5F3]"
              >
                {CHAINLINK_FEEDS.map((f, i) => (
                  <option key={f.symbol} value={i}>
                    {f.symbol} ({livePrices[f.symbol] ? formatChainlinkUsd(livePrices[f.symbol].answer) : "..."})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs text-[#8A9992]">Strike Price (USD)</label>
                <input
                  type="number"
                  step="any"
                  required
                  value={newStrikeUsd}
                  onChange={(e) => setNewStrikeUsd(e.target.value)}
                  placeholder="570.00"
                  className="w-full px-3 py-2 text-xs bg-[#090B0C] border border-[#1E2924] text-[#F2F5F3] mono"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-[#8A9992]">Horizon (Hours)</label>
                <input
                  type="number"
                  min={1}
                  max={336}
                  required
                  value={newHorizonHours}
                  onChange={(e) => setNewHorizonHours(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-[#090B0C] border border-[#1E2924] text-[#F2F5F3] mono"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs text-[#8A9992]">Optional Sponsor Bounty (BNB)</label>
              <input
                type="number"
                step="0.001"
                min={0}
                value={newBountyBnb}
                onChange={(e) => setNewBountyBnb(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-[#090B0C] border border-[#1E2924] text-[#F2F5F3] mono"
              />
            </div>

            <button
              type="submit"
              disabled={isTxPending || !IS_KALIO_DEPLOYED}
              className="w-full py-2.5 text-xs font-semibold uppercase tracking-wider bg-[#10B981] text-[#06110C] hover:bg-[#34D399] disabled:opacity-40 transition-colors"
            >
              Create Round On-Chain
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
