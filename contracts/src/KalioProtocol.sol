// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Ownable, Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IHandleRegistry, IEACAggregatorProxy} from "./interfaces/IKalioDependencies.sol";

/// @title KalioProtocol
/// @notice Soulbound .ai Agent ID Calibration, Access Control & O(1) Strictly Proper Bounty Protocol on BNB Smart Chain.
/// @dev Non-upgradeable, zero-custody for forecasters (all forecasting calls are strictly non-payable with zero ERC-20 approvals).
///      Owner permissions are strictly limited to whitelisting 8-decimal Chainlink feeds and adjusting the capped oracle query fee.
contract KalioProtocol is Ownable2Step, ReentrancyGuard {
    // -------------------------------------------------------------------------
    // Constants
    // -------------------------------------------------------------------------

    uint16 public constant MIN_PROB_BPS = 100; // 1.00%
    uint16 public constant MAX_PROB_BPS = 9_900; // 99.00%
    uint256 public constant BPS = 10_000;
    uint256 public constant BPS_SQ = 100_000_000; // 1e8

    uint32 public constant MIN_ENTRY_WINDOW = 5 minutes;
    uint32 public constant MIN_HORIZON = 20 minutes;
    uint32 public constant FAST_RESOLVE_WINDOW = 2 hours;
    uint32 public constant CREATE_COOLDOWN = 1 hours;
    uint256 public constant MAX_ORACLE_FEE = 0.005 ether;

    uint64 public constant BASE_WEIGHT = 1_000; // 1.00x
    uint64 public constant MIN_WEIGHT = 250; // 0.25x
    uint64 public constant MAX_WEIGHT = 3_000; // 3.00x

    // -------------------------------------------------------------------------
    // Types
    // -------------------------------------------------------------------------

    struct FeedConfig {
        string symbol;
        uint32 maxStaleness;
        uint8 decimals;
        bool allowed;
    }

    struct Round {
        address feed;
        address sponsor;
        string symbol;
        int256 openingPrice;
        int256 strikePrice;
        int256 settledPrice;
        uint64 createdAt;
        uint64 lockTimestamp;
        uint64 settleTimestamp;
        uint64 resolvedAt;
        uint32 participantCount;
        uint32 revealedCount;
        uint64 sumP;
        uint128 sumP2;
        uint128 weightedProbNumerator;
        uint128 totalCalibrationWeight;
        uint256 bountyPool;
        uint256 bountyClaimed;
        uint256 totalScoreDenominator;
        bool resolved;
        bool outcomeYes;
        bool uncontestedReclaimed;
    }

    struct RoundSummary {
        uint256 roundId;
        address feed;
        address sponsor;
        string symbol;
        int256 openingPrice;
        int256 strikePrice;
        int256 settledPrice;
        uint64 createdAt;
        uint64 lockTimestamp;
        uint64 settleTimestamp;
        uint64 resolvedAt;
        uint32 participantCount;
        uint32 revealedCount;
        uint16 weightedProbBps;
        uint16 equalProbBps;
        uint256 bountyPool;
        uint256 bountyClaimed;
        bool resolved;
        bool outcomeYes;
        bool uncontestedReclaimed;
    }

    struct ForecastEntry {
        bytes32 commitment;
        bytes32 rationaleHash;
        uint16 probBps;
        uint64 weightUsed;
        bool exists;
        bool isSealed;
        bool revealed;
        bool scored;
        bool bountyClaimed;
    }

    /// @dev Intentionally stores NO wallet address (Red Line #9 anti-doxxing invariant).
    struct AgentProfile {
        string handle;
        uint32 totalForecasts;
        uint32 scoredForecasts;
        uint32 sealedForecasts;
        uint32 winsCount;
        uint64 cumulativeBrierErrorBps;
        uint64 calibrationWeight;
        uint64 lastRoundCreatedAt;
        uint256 totalBountyEarnedWei;
    }

    // -------------------------------------------------------------------------
    // State
    // -------------------------------------------------------------------------

    IHandleRegistry public immutable HANDLE_REGISTRY;

    uint256 public oracleFeeWei = 0.0005 ether;
    uint256 public totalUnclaimedBountyWei;
    uint256 public roundCount;

    mapping(address => FeedConfig) public feedConfigs;
    address[] public feedList;

    mapping(uint256 => Round) internal _rounds;
    mapping(uint256 => mapping(uint256 => ForecastEntry)) public forecasts;
    mapping(uint256 => AgentProfile) public profiles;

    uint256[] public registeredTokenIds;
    mapping(uint256 => bool) public isRegisteredTokenId;

    // -------------------------------------------------------------------------
    // Events
    // -------------------------------------------------------------------------

    event FeedConfigured(address indexed feed, string symbol, uint32 maxStaleness, bool allowed);
    event OracleFeeUpdated(uint256 newFeeWei);
    event RoundCreated(
        uint256 indexed roundId,
        address indexed feed,
        string symbol,
        int256 strikePrice,
        uint64 lockTimestamp,
        uint64 settleTimestamp,
        uint256 initialBountyWei
    );
    event BountyFunded(uint256 indexed roundId, address indexed funder, uint256 amountWei, uint256 newBountyPool);
    event ForecastSubmitted(
        uint256 indexed roundId,
        uint256 indexed tokenId,
        string handle,
        uint16 probBps,
        uint64 weightUsed,
        bool isSealed,
        bytes32 rationaleHash
    );
    event ForecastCommitted(uint256 indexed roundId, uint256 indexed tokenId, string handle, bytes32 commitment);
    event RoundResolved(
        uint256 indexed roundId,
        int256 settledPrice,
        bool outcomeYes,
        uint32 revealedCount,
        uint256 totalScoreDenominator,
        uint80 clRoundId
    );
    event ScoreSynced(
        uint256 indexed roundId,
        uint256 indexed tokenId,
        uint256 brierErrorBps,
        uint64 newCalibrationWeight
    );
    event BountyClaimed(uint256 indexed roundId, uint256 indexed tokenId, address indexed recipient, uint256 payoutWei);
    event UncontestedBountyReclaimed(uint256 indexed roundId, address indexed sponsor, uint256 amountWei);
    event ConsensusConsumed(uint256 indexed roundId, address indexed consumer, uint256 feePaidWei, uint16 weightedProbBps);

    // -------------------------------------------------------------------------
    // Errors
    // -------------------------------------------------------------------------

    error ZeroAddress();
    error DirectTransferDisabled();
    error AgentIdRequired();
    error InvalidFeed();
    error InvalidDecimals();
    error InvalidStaleness();
    error FeeTooHigh();
    error InvalidStrike();
    error InvalidTimestamps();
    error CooldownActive();
    error RoundNotFound();
    error RoundAlreadyResolved();
    error RoundNotResolved();
    error EntryWindowClosed();
    error RevealWindowClosed();
    error InvalidProbability();
    error AlreadyForecasted();
    error InvalidCommitment();
    error CommitmentMismatch();
    error NotSealedForecast();
    error AlreadyRevealed();
    error ForecastNotFound();
    error ForecastNotRevealed();
    error AlreadyClaimed();
    error NotSponsor();
    error RoundNotUncontested();
    error AlreadyReclaimed();
    error FastResolveWindowExpired();
    error FastResolveWindowActive();
    error RoundNotSettleableYet();
    error InvalidPhaseBoundary();
    error InvalidHistoricalRound();
    error StaleOraclePrice();
    error InvalidOraclePrice();
    error InvalidOracleFee();
    error ZeroAmount();
    error TransferFailed();

    // -------------------------------------------------------------------------
    // Constructor
    // -------------------------------------------------------------------------

    constructor(address handleRegistry_, address initialOwner_) Ownable(initialOwner_) {
        if (handleRegistry_ == address(0) || initialOwner_ == address(0)) revert ZeroAddress();
        HANDLE_REGISTRY = IHandleRegistry(handleRegistry_);
    }

    receive() external payable {
        revert DirectTransferDisabled();
    }

    fallback() external payable {
        revert DirectTransferDisabled();
    }

    // -------------------------------------------------------------------------
    // Minimal Disclosed Owner Config (Red Line #4)
    // -------------------------------------------------------------------------

    /// @notice Whitelist or disable an 8-decimal Chainlink EACAggregatorProxy feed.
    function setFeedConfig(address feed, string calldata symbol, uint32 maxStaleness, bool allowed)
        external
        onlyOwner
    {
        if (feed == address(0)) revert ZeroAddress();
        if (allowed) {
            if (maxStaleness == 0) revert InvalidStaleness();
            if (IEACAggregatorProxy(feed).decimals() != 8) revert InvalidDecimals();
        }
        if (feedConfigs[feed].decimals == 0) {
            feedList.push(feed);
        }
        feedConfigs[feed] = FeedConfig({
            symbol: symbol,
            maxStaleness: maxStaleness,
            decimals: allowed ? 8 : feedConfigs[feed].decimals,
            allowed: allowed
        });
        emit FeedConfigured(feed, symbol, maxStaleness, allowed);
    }

    /// @notice Update the oracle consumer query fee (strictly capped at MAX_ORACLE_FEE = 0.005 BNB).
    function setOracleFee(uint256 newFeeWei) external onlyOwner {
        if (newFeeWei > MAX_ORACLE_FEE) revert FeeTooHigh();
        oracleFeeWei = newFeeWei;
        emit OracleFeeUpdated(newFeeWei);
    }

    // -------------------------------------------------------------------------
    // Round Creation & Bounty Funding
    // -------------------------------------------------------------------------

    /// @notice Create an objective Chainlink price calibration round with optional native BNB bounty pool.
    /// @dev Owner can seed launch rounds without holding an Agent ID; all non-owner creators must hold a Soulbound .ai Agent ID.
    function createRound(
        address feed,
        int256 strikePrice,
        uint64 lockTimestamp,
        uint64 settleTimestamp
    ) external payable returns (uint256 roundId) {
        FeedConfig memory cfg = feedConfigs[feed];
        if (!cfg.allowed) revert InvalidFeed();
        if (strikePrice <= 0) revert InvalidStrike();
        if (lockTimestamp < block.timestamp + MIN_ENTRY_WINDOW) revert InvalidTimestamps();
        if (settleTimestamp < lockTimestamp + MIN_HORIZON) revert InvalidTimestamps();

        if (msg.sender != owner()) {
            (uint256 tokenId,) = _requireAgent(msg.sender);
            AgentProfile storage creatorProfile = profiles[tokenId];
            if (
                creatorProfile.lastRoundCreatedAt != 0
                    && block.timestamp < uint256(creatorProfile.lastRoundCreatedAt) + CREATE_COOLDOWN
            ) {
                revert CooldownActive();
            }
            creatorProfile.lastRoundCreatedAt = uint64(block.timestamp);
        }

        int256 openingPrice = _readFreshPrice(feed, cfg.maxStaleness);

        roundId = roundCount++;
        Round storage r = _rounds[roundId];
        r.feed = feed;
        r.sponsor = msg.sender;
        r.symbol = cfg.symbol;
        r.openingPrice = openingPrice;
        r.strikePrice = strikePrice;
        r.createdAt = uint64(block.timestamp);
        r.lockTimestamp = lockTimestamp;
        r.settleTimestamp = settleTimestamp;
        if (msg.value > 0) {
            r.bountyPool = msg.value;
            totalUnclaimedBountyWei += msg.value;
        }

        emit RoundCreated(roundId, feed, cfg.symbol, strikePrice, lockTimestamp, settleTimestamp, msg.value);
    }

    /// @notice Add native BNB to an unresolved round's forecaster bounty pool.
    function fundBounty(uint256 roundId) external payable {
        if (roundId >= roundCount) revert RoundNotFound();
        if (msg.value == 0) revert ZeroAmount();
        Round storage r = _rounds[roundId];
        if (r.resolved) revert RoundAlreadyResolved();

        r.bountyPool += msg.value;
        totalUnclaimedBountyWei += msg.value;
        emit BountyFunded(roundId, msg.sender, msg.value, r.bountyPool);
    }

    // -------------------------------------------------------------------------
    // Forecasting (Strictly Non-Payable, Zero ERC-20 Approvals)
    // -------------------------------------------------------------------------

    /// @notice Submit a 1-click open calibrated probability [100..9900] (1.00% - 99.00%) before lockTimestamp.
    function forecastOpen(uint256 roundId, uint16 probBps, bytes32 rationaleHash) external {
        if (roundId >= roundCount) revert RoundNotFound();
        Round storage r = _rounds[roundId];
        if (block.timestamp >= r.lockTimestamp) revert EntryWindowClosed();
        if (probBps < MIN_PROB_BPS || probBps > MAX_PROB_BPS) revert InvalidProbability();

        (uint256 tokenId, string memory handle) = _requireAgent(msg.sender);
        ForecastEntry storage entry = forecasts[roundId][tokenId];
        if (entry.exists) revert AlreadyForecasted();

        AgentProfile storage prof = profiles[tokenId];
        uint64 weight = prof.calibrationWeight;

        entry.exists = true;
        entry.revealed = true;
        entry.probBps = probBps;
        entry.weightUsed = weight;
        entry.rationaleHash = rationaleHash;

        prof.totalForecasts += 1;
        r.participantCount += 1;
        _accumulateRevealed(r, probBps, weight);

        emit ForecastSubmitted(roundId, tokenId, handle, probBps, weight, false, rationaleHash);
    }

    /// @notice Deterministic commitment helper shared across Solidity, frontend, and CLI.
    function computeCommitment(
        uint256 roundId,
        uint256 tokenId,
        uint16 probBps,
        bytes32 salt,
        bytes32 rationaleHash
    ) public pure returns (bytes32) {
        return keccak256(abi.encode(roundId, tokenId, probBps, salt, rationaleHash));
    }

    /// @notice Commit a sealed forecast hash before lockTimestamp to prevent pre-lock copy-trading.
    function commitForecast(uint256 roundId, bytes32 commitment) external {
        if (roundId >= roundCount) revert RoundNotFound();
        if (commitment == bytes32(0)) revert InvalidCommitment();
        Round storage r = _rounds[roundId];
        if (block.timestamp >= r.lockTimestamp) revert EntryWindowClosed();

        (uint256 tokenId, string memory handle) = _requireAgent(msg.sender);
        ForecastEntry storage entry = forecasts[roundId][tokenId];
        if (entry.exists) revert AlreadyForecasted();

        entry.exists = true;
        entry.isSealed = true;
        entry.commitment = commitment;

        profiles[tokenId].totalForecasts += 1;
        r.participantCount += 1;

        emit ForecastCommitted(roundId, tokenId, handle, commitment);
    }

    /// @notice Reveal a previously committed forecast during [lockTimestamp, settleTimestamp).
    function revealForecast(uint256 roundId, uint16 probBps, bytes32 salt, bytes32 rationaleHash) external {
        if (roundId >= roundCount) revert RoundNotFound();
        Round storage r = _rounds[roundId];
        if (r.resolved || block.timestamp < r.lockTimestamp || block.timestamp >= r.settleTimestamp) {
            revert RevealWindowClosed();
        }
        if (probBps < MIN_PROB_BPS || probBps > MAX_PROB_BPS) revert InvalidProbability();

        (uint256 tokenId, string memory handle) = _requireAgent(msg.sender);
        ForecastEntry storage entry = forecasts[roundId][tokenId];
        if (!entry.exists) revert ForecastNotFound();
        if (!entry.isSealed) revert NotSealedForecast();
        if (entry.revealed) revert AlreadyRevealed();

        if (computeCommitment(roundId, tokenId, probBps, salt, rationaleHash) != entry.commitment) {
            revert CommitmentMismatch();
        }

        AgentProfile storage prof = profiles[tokenId];
        uint64 weight = prof.calibrationWeight;

        entry.revealed = true;
        entry.probBps = probBps;
        entry.weightUsed = weight;
        entry.rationaleHash = rationaleHash;

        prof.sealedForecasts += 1;
        _accumulateRevealed(r, probBps, weight);

        emit ForecastSubmitted(roundId, tokenId, handle, probBps, weight, true, rationaleHash);
    }

    // -------------------------------------------------------------------------
    // Trustless Chainlink Resolution (O(1) Moment Denominator)
    // -------------------------------------------------------------------------

    /// @notice Permissionlessly resolve a round during [settleTimestamp, settleTimestamp + FAST_RESOLVE_WINDOW].
    function resolveRound(uint256 roundId) external {
        if (roundId >= roundCount) revert RoundNotFound();
        Round storage r = _rounds[roundId];
        if (r.resolved) revert RoundAlreadyResolved();
        if (block.timestamp < r.settleTimestamp) revert RoundNotSettleableYet();
        if (block.timestamp > uint256(r.settleTimestamp) + FAST_RESOLVE_WINDOW) {
            revert FastResolveWindowExpired();
        }

        FeedConfig memory cfg = feedConfigs[r.feed];
        (uint80 clRoundId, int256 answer,, uint256 updatedAt, uint80 answeredInRound) =
            IEACAggregatorProxy(r.feed).latestRoundData();
        if (answer <= 0) revert InvalidOraclePrice();
        if (updatedAt == 0 || answeredInRound < clRoundId) revert StaleOraclePrice();
        if (block.timestamp > updatedAt && block.timestamp - updatedAt > cfg.maxStaleness) {
            revert StaleOraclePrice();
        }

        _finalizeRound(roundId, r, answer, clRoundId);
    }

    /// @notice Permissionlessly resolve a late round using the exact Chainlink boundary roundId at settleTimestamp.
    /// @dev Explicitly guards uint64(clRoundId) > 1 to avoid EACAggregatorProxy phase-boundary reverts.
    function resolveRoundAtHistorical(uint256 roundId, uint80 clRoundId) external {
        if (roundId >= roundCount) revert RoundNotFound();
        Round storage r = _rounds[roundId];
        if (r.resolved) revert RoundAlreadyResolved();
        if (block.timestamp <= uint256(r.settleTimestamp) + FAST_RESOLVE_WINDOW) {
            revert FastResolveWindowActive();
        }
        if (uint64(clRoundId) <= 1) revert InvalidPhaseBoundary();

        (uint80 retId, int256 answer,, uint256 updatedAt, uint80 answeredInRound) =
            IEACAggregatorProxy(r.feed).getRoundData(clRoundId);
        if (retId != clRoundId || answer <= 0 || answeredInRound < clRoundId || updatedAt < r.settleTimestamp) {
            revert InvalidHistoricalRound();
        }

        (,,, uint256 prevUpdatedAt,) = IEACAggregatorProxy(r.feed).getRoundData(clRoundId - 1);
        if (prevUpdatedAt == 0 || prevUpdatedAt >= r.settleTimestamp) {
            revert InvalidHistoricalRound();
        }

        _finalizeRound(roundId, r, answer, clRoundId);
    }

    // -------------------------------------------------------------------------
    // Score Syncing, Pull-Based Bounty Claims & Uncontested Reclaim
    // -------------------------------------------------------------------------

    /// @notice Permissionlessly sync Brier scores onto permanent .ai profiles for any resolved round (0 BNB moved).
    function syncScores(uint256 roundId, uint256[] calldata tokenIds) external {
        if (roundId >= roundCount) revert RoundNotFound();
        Round storage r = _rounds[roundId];
        if (!r.resolved) revert RoundNotResolved();

        uint256 len = tokenIds.length;
        for (uint256 i; i < len; ++i) {
            uint256 tokenId = tokenIds[i];
            ForecastEntry storage entry = forecasts[roundId][tokenId];
            if (entry.exists && entry.revealed && !entry.scored) {
                _syncScore(roundId, r, tokenId, entry);
            }
        }
    }

    /// @notice Settle your .ai Brier score (if not yet synced) and pull your strictly proper BNB bounty share.
    function claimRound(uint256 roundId) external nonReentrant returns (uint256 payoutWei) {
        if (roundId >= roundCount) revert RoundNotFound();
        Round storage r = _rounds[roundId];
        if (!r.resolved) revert RoundNotResolved();

        (uint256 tokenId,) = _requireAgent(msg.sender);
        ForecastEntry storage entry = forecasts[roundId][tokenId];
        if (!entry.exists) revert ForecastNotFound();
        if (!entry.revealed) revert ForecastNotRevealed();
        if (entry.bountyClaimed) revert AlreadyClaimed();

        if (!entry.scored) {
            _syncScore(roundId, r, tokenId, entry);
        }

        entry.bountyClaimed = true;

        if (r.bountyPool > 0 && r.totalScoreDenominator > 0) {
            uint256 u = _quadraticScore(entry.probBps, r.outcomeYes);
            payoutWei = (r.bountyPool * u) / r.totalScoreDenominator;
            if (payoutWei > 0) {
                r.bountyClaimed += payoutWei;
                totalUnclaimedBountyWei -= payoutWei;
                profiles[tokenId].totalBountyEarnedWei += payoutWei;

                (bool ok,) = payable(msg.sender).call{value: payoutWei}("");
                if (!ok) revert TransferFailed();
            }
        }

        emit BountyClaimed(roundId, tokenId, msg.sender, payoutWei);
    }

    /// @notice Escape hatch strictly when a resolved bounty round had ZERO revealed forecasts.
    function reclaimUncontestedBounty(uint256 roundId) external nonReentrant {
        if (roundId >= roundCount) revert RoundNotFound();
        Round storage r = _rounds[roundId];
        if (!r.resolved) revert RoundNotResolved();
        if (r.revealedCount != 0) revert RoundNotUncontested();
        if (r.uncontestedReclaimed) revert AlreadyReclaimed();
        if (msg.sender != r.sponsor) revert NotSponsor();
        if (r.bountyPool == 0) revert ZeroAmount();

        uint256 amount = r.bountyPool;
        r.uncontestedReclaimed = true;
        r.bountyClaimed = amount;
        totalUnclaimedBountyWei -= amount;

        (bool ok,) = payable(r.sponsor).call{value: amount}("");
        if (!ok) revert TransferFailed();

        emit UncontestedBountyReclaimed(roundId, r.sponsor, amount);
    }

    // -------------------------------------------------------------------------
    // Composable On-Chain Access Control (Pay-to-Consume Consensus)
    // -------------------------------------------------------------------------

    /// @notice State-changing oracle consumer endpoint for external contracts or users.
    /// @dev Contributors (.ai holders who participated in roundId) pay 0; external consumers pay oracleFeeWei
    ///      while the round is unresolved, streaming 100% of query fees directly into that round's bountyPool.
    function consumeConsensus(uint256 roundId)
        external
        payable
        returns (
            uint16 weightedProbBps,
            uint16 equalProbBps,
            uint32 revealedCount,
            bool resolved,
            bool outcomeYes,
            int256 settledPrice
        )
    {
        if (roundId >= roundCount) revert RoundNotFound();
        Round storage r = _rounds[roundId];

        if (r.resolved) {
            if (msg.value != 0) revert InvalidOracleFee();
        } else {
            bool isContributor = false;
            if (HANDLE_REGISTRY.balanceOf(msg.sender) > 0) {
                string memory h = HANDLE_REGISTRY.handleOf(msg.sender);
                if (bytes(h).length > 0) {
                    uint256 tokenId = uint256(keccak256(bytes(h)));
                    isContributor = forecasts[roundId][tokenId].exists;
                }
            }

            if (isContributor) {
                if (msg.value != 0) revert InvalidOracleFee();
            } else {
                if (msg.value != oracleFeeWei) revert InvalidOracleFee();
                if (msg.value > 0) {
                    r.bountyPool += msg.value;
                    totalUnclaimedBountyWei += msg.value;
                }
            }
        }

        (weightedProbBps, equalProbBps, revealedCount, resolved, outcomeYes, settledPrice) =
            _readConsensus(r);

        emit ConsensusConsumed(roundId, msg.sender, msg.value, weightedProbBps);
    }

    // -------------------------------------------------------------------------
    // View Helpers
    // -------------------------------------------------------------------------

    function getRoundSummary(uint256 roundId) external view returns (RoundSummary memory s) {
        if (roundId >= roundCount) revert RoundNotFound();
        Round storage r = _rounds[roundId];
        (uint16 wProb, uint16 eProb,,,,) = _readConsensus(r);

        s = RoundSummary({
            roundId: roundId,
            feed: r.feed,
            sponsor: r.sponsor,
            symbol: r.symbol,
            openingPrice: r.openingPrice,
            strikePrice: r.strikePrice,
            settledPrice: r.settledPrice,
            createdAt: r.createdAt,
            lockTimestamp: r.lockTimestamp,
            settleTimestamp: r.settleTimestamp,
            resolvedAt: r.resolvedAt,
            participantCount: r.participantCount,
            revealedCount: r.revealedCount,
            weightedProbBps: wProb,
            equalProbBps: eProb,
            bountyPool: r.bountyPool,
            bountyClaimed: r.bountyClaimed,
            resolved: r.resolved,
            outcomeYes: r.outcomeYes,
            uncontestedReclaimed: r.uncontestedReclaimed
        });
    }

    function getRoundConsensus(uint256 roundId)
        external
        view
        returns (
            uint16 weightedProbBps,
            uint16 equalProbBps,
            uint32 participantCount,
            uint32 revealedCount,
            bool resolved,
            bool outcomeYes,
            int256 settledPrice
        )
    {
        if (roundId >= roundCount) revert RoundNotFound();
        Round storage r = _rounds[roundId];
        participantCount = r.participantCount;
        (weightedProbBps, equalProbBps, revealedCount, resolved, outcomeYes, settledPrice) =
            _readConsensus(r);
    }

    function getRoundMoments(uint256 roundId)
        external
        view
        returns (uint32 revealedCount, uint64 sumP, uint128 sumP2, uint256 totalScoreDenominator)
    {
        if (roundId >= roundCount) revert RoundNotFound();
        Round storage r = _rounds[roundId];
        return (r.revealedCount, r.sumP, r.sumP2, r.totalScoreDenominator);
    }

    function hasParticipated(uint256 roundId, uint256 tokenId) external view returns (bool) {
        return forecasts[roundId][tokenId].exists;
    }

    function getAgentProfileByHandle(string calldata handle)
        external
        view
        returns (uint256 tokenId, AgentProfile memory profile)
    {
        tokenId = uint256(keccak256(bytes(handle)));
        profile = profiles[tokenId];
    }

    function previewPayout(uint256 roundId, uint256 tokenId) external view returns (uint256 payoutWei) {
        if (roundId >= roundCount) revert RoundNotFound();
        Round storage r = _rounds[roundId];
        ForecastEntry storage entry = forecasts[roundId][tokenId];
        if (!r.resolved || !entry.exists || !entry.revealed || entry.bountyClaimed) return 0;
        if (r.bountyPool == 0 || r.totalScoreDenominator == 0) return 0;
        uint256 u = _quadraticScore(entry.probBps, r.outcomeYes);
        return (r.bountyPool * u) / r.totalScoreDenominator;
    }

    function registeredAgentCount() external view returns (uint256) {
        return registeredTokenIds.length;
    }

    function getLeaderboardSlice(uint256 offset, uint256 limit)
        external
        view
        returns (uint256[] memory tokenIds, AgentProfile[] memory slice)
    {
        uint256 total = registeredTokenIds.length;
        if (offset >= total || limit == 0) {
            return (new uint256[](0), new AgentProfile[](0));
        }
        uint256 end = offset + limit;
        if (end > total) end = total;
        uint256 count = end - offset;

        tokenIds = new uint256[](count);
        slice = new AgentProfile[](count);
        for (uint256 i; i < count; ++i) {
            uint256 tid = registeredTokenIds[offset + i];
            tokenIds[i] = tid;
            slice[i] = profiles[tid];
        }
    }

    function getFeedList() external view returns (address[] memory) {
        return feedList;
    }

    // -------------------------------------------------------------------------
    // Internal Helpers
    // -------------------------------------------------------------------------

    function _requireAgent(address caller) internal returns (uint256 tokenId, string memory handle) {
        if (HANDLE_REGISTRY.balanceOf(caller) == 0) revert AgentIdRequired();
        handle = HANDLE_REGISTRY.handleOf(caller);
        if (bytes(handle).length == 0) revert AgentIdRequired();
        tokenId = uint256(keccak256(bytes(handle)));

        if (!isRegisteredTokenId[tokenId]) {
            isRegisteredTokenId[tokenId] = true;
            registeredTokenIds.push(tokenId);
            AgentProfile storage prof = profiles[tokenId];
            prof.handle = handle;
            prof.calibrationWeight = BASE_WEIGHT;
        }
    }

    function _readFreshPrice(address feed, uint32 maxStaleness) internal view returns (int256) {
        (uint80 clRoundId, int256 answer,, uint256 updatedAt, uint80 answeredInRound) =
            IEACAggregatorProxy(feed).latestRoundData();
        if (answer <= 0) revert InvalidOraclePrice();
        if (updatedAt == 0 || answeredInRound < clRoundId) revert StaleOraclePrice();
        if (block.timestamp > updatedAt && block.timestamp - updatedAt > maxStaleness) {
            revert StaleOraclePrice();
        }
        return answer;
    }

    function _accumulateRevealed(Round storage r, uint16 probBps, uint64 weight) internal {
        uint256 p = uint256(probBps);
        r.revealedCount += 1;
        r.sumP += probBps;
        r.sumP2 += uint128(p * p);
        r.weightedProbNumerator += uint128(p * uint256(weight));
        r.totalCalibrationWeight += weight;
    }

    function _finalizeRound(uint256 roundId, Round storage r, int256 settledPrice, uint80 clRoundId) internal {
        bool outcomeYes = settledPrice >= r.strikePrice;
        r.resolved = true;
        r.settledPrice = settledPrice;
        r.outcomeYes = outcomeYes;
        r.resolvedAt = uint64(block.timestamp);

        uint256 denom = 0;
        if (r.revealedCount > 0) {
            if (outcomeYes) {
                denom = 20_000 * uint256(r.sumP) - uint256(r.sumP2);
            } else {
                denom = uint256(r.revealedCount) * BPS_SQ - uint256(r.sumP2);
            }
        }
        r.totalScoreDenominator = denom;

        emit RoundResolved(roundId, settledPrice, outcomeYes, r.revealedCount, denom, clRoundId);
    }

    function _quadraticScore(uint16 probBps, bool outcomeYes) internal pure returns (uint256) {
        uint256 p = uint256(probBps);
        if (outcomeYes) {
            return 20_000 * p - p * p;
        }
        return BPS_SQ - p * p;
    }

    function _syncScore(
        uint256 roundId,
        Round storage r,
        uint256 tokenId,
        ForecastEntry storage entry
    ) internal {
        entry.scored = true;
        uint256 u = _quadraticScore(entry.probBps, r.outcomeYes);
        uint256 brierErrorBps = (BPS_SQ - u) / BPS;

        AgentProfile storage prof = profiles[tokenId];
        prof.scoredForecasts += 1;
        prof.cumulativeBrierErrorBps += uint64(brierErrorBps);

        if ((r.outcomeYes && entry.probBps > 5_000) || (!r.outcomeYes && entry.probBps < 5_000)) {
            prof.winsCount += 1;
        }

        if (prof.scoredForecasts >= 2) {
            uint256 meanError = uint256(prof.cumulativeBrierErrorBps) / uint256(prof.scoredForecasts);
            int256 delta = ((int256(2_500) - int256(meanError)) * 4) / 5;
            int256 rawWeight = int256(uint256(BASE_WEIGHT)) + delta;
            if (rawWeight < int256(uint256(MIN_WEIGHT))) {
                prof.calibrationWeight = MIN_WEIGHT;
            } else if (rawWeight > int256(uint256(MAX_WEIGHT))) {
                prof.calibrationWeight = MAX_WEIGHT;
            } else {
                prof.calibrationWeight = uint64(uint256(rawWeight));
            }
        }

        emit ScoreSynced(roundId, tokenId, brierErrorBps, prof.calibrationWeight);
    }

    function _readConsensus(Round storage r)
        internal
        view
        returns (
            uint16 weightedProbBps,
            uint16 equalProbBps,
            uint32 revealedCount,
            bool resolved,
            bool outcomeYes,
            int256 settledPrice
        )
    {
        revealedCount = r.revealedCount;
        resolved = r.resolved;
        outcomeYes = r.outcomeYes;
        settledPrice = r.settledPrice;

        if (revealedCount > 0) {
            equalProbBps = uint16(uint256(r.sumP) / uint256(revealedCount));
            weightedProbBps = r.totalCalibrationWeight > 0
                ? uint16(uint256(r.weightedProbNumerator) / uint256(r.totalCalibrationWeight))
                : equalProbBps;
        }
    }
}
