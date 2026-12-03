// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {KalioProtocol} from "../src/KalioProtocol.sol";
import {IHandleRegistry, IEACAggregatorProxy} from "../src/interfaces/IKalioDependencies.sol";

contract MockHandleRegistry is IHandleRegistry {
    mapping(address => string) public handleOf;
    mapping(bytes32 => address) internal _ownerByHash;

    function mint(address to, string calldata handle) external {
        require(bytes(handleOf[to]).length == 0, "has handle");
        bytes32 h = keccak256(bytes(handle));
        require(_ownerByHash[h] == address(0), "taken");
        handleOf[to] = handle;
        _ownerByHash[h] = to;
    }

    function balanceOf(address owner) external view returns (uint256) {
        return bytes(handleOf[owner]).length > 0 ? 1 : 0;
    }

    function ownerOfHandle(string calldata handle) external view returns (address) {
        return _ownerByHash[keccak256(bytes(handle))];
    }
}

contract MockAggregatorV3 is IEACAggregatorProxy {
    uint8 public decimals;
    uint80 public latestId;

    struct RoundData {
        int256 answer;
        uint256 startedAt;
        uint256 updatedAt;
        uint80 answeredInRound;
    }

    mapping(uint80 => RoundData) public rounds;

    constructor(uint8 decimals_, int256 initialAnswer) {
        decimals = decimals_;
        // Simulate phaseId = 3, aggRoundId = 10
        latestId = (uint80(3) << 64) | uint80(10);
        rounds[latestId] = RoundData({
            answer: initialAnswer,
            startedAt: block.timestamp,
            updatedAt: block.timestamp,
            answeredInRound: latestId
        });
    }

    function pushRound(int256 answer, uint256 updatedAt) external returns (uint80) {
        latestId += 1;
        rounds[latestId] = RoundData({
            answer: answer,
            startedAt: updatedAt,
            updatedAt: updatedAt,
            answeredInRound: latestId
        });
        return latestId;
    }

    function pushCustomRound(uint80 roundId, int256 answer, uint256 updatedAt) external {
        latestId = roundId;
        rounds[roundId] = RoundData({
            answer: answer,
            startedAt: updatedAt,
            updatedAt: updatedAt,
            answeredInRound: roundId
        });
    }

    function latestRoundData()
        external
        view
        returns (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound)
    {
        RoundData memory d = rounds[latestId];
        return (latestId, d.answer, d.startedAt, d.updatedAt, d.answeredInRound);
    }

    function getRoundData(uint80 _roundId)
        external
        view
        returns (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound)
    {
        RoundData memory d = rounds[_roundId];
        return (_roundId, d.answer, d.startedAt, d.updatedAt, d.answeredInRound);
    }
}

contract KalioProtocolTest is Test {
    MockHandleRegistry public registry;
    MockAggregatorV3 public bnbFeed;
    KalioProtocol public kalio;

    address public owner = makeAddr("owner");
    address public alice = makeAddr("alice");
    address public bob = makeAddr("bob");
    address public carol = makeAddr("carol");
    address public outsider = makeAddr("outsider");

    function setUp() public {
        vm.warp(1_796_270_000);
        registry = new MockHandleRegistry();
        bnbFeed = new MockAggregatorV3(8, 560_00000000);

        registry.mint(alice, "alice");
        registry.mint(bob, "bob");
        registry.mint(carol, "carol");

        vm.prank(owner);
        kalio = new KalioProtocol(address(registry), owner);

        vm.prank(owner);
        kalio.setFeedConfig(address(bnbFeed), "BNB/USD", 3600, true);

        vm.deal(owner, 10 ether);
        vm.deal(alice, 10 ether);
        vm.deal(bob, 10 ether);
        vm.deal(carol, 10 ether);
        vm.deal(outsider, 10 ether);
    }

    function test_directTransferReverts() public {
        vm.prank(outsider);
        (bool ok,) = address(kalio).call{value: 0.01 ether}("");
        assertFalse(ok);
    }

    function test_nonAgentCannotForecast() public {
        uint256 rid = _createStandardRound(0.1 ether);
        vm.prank(outsider);
        vm.expectRevert(KalioProtocol.AgentIdRequired.selector);
        kalio.forecastOpen(rid, 6500, bytes32(0));
    }

    function test_oneSlotPerSoulboundHandleAndBountyDistribution() public {
        uint256 rid = _createStandardRound(1 ether);

        // Alice predicts 80% YES, Bob predicts 30% YES
        vm.prank(alice);
        kalio.forecastOpen(rid, 8000, keccak256("momentum"));

        // Alice cannot double-forecast (either open or sealed)
        vm.prank(alice);
        vm.expectRevert(KalioProtocol.AlreadyForecasted.selector);
        kalio.forecastOpen(rid, 7000, bytes32(0));

        vm.prank(alice);
        vm.expectRevert(KalioProtocol.AlreadyForecasted.selector);
        kalio.commitForecast(rid, keccak256("dup"));

        vm.prank(bob);
        kalio.forecastOpen(rid, 3000, keccak256("mean-revert"));

        // Check live consensus before settlement: (8000 + 3000)/2 = 5500
        (uint16 wProb, uint16 eProb, uint32 pCount, uint32 rCount, bool resolved,,) = kalio.getRoundConsensus(rid);
        assertEq(wProb, 5500);
        assertEq(eProb, 5500);
        assertEq(pCount, 2);
        assertEq(rCount, 2);
        assertFalse(resolved);

        // Advance to settleTimestamp; BNB settles ABOVE strike ($575 >= $570 -> YES)
        vm.warp(block.timestamp + 2 hours);
        bnbFeed.pushRound(575_00000000, block.timestamp);

        kalio.resolveRound(rid);

        // Check closed-form O(1) denominator:
        // u_alice(8000, YES) = 20000*8000 - 8000^2 = 160M - 64M = 96M
        // u_bob(3000, YES)   = 20000*3000 - 3000^2 = 60M - 9M = 51M
        // denom = 147M
        (,,, uint256 denom) = kalio.getRoundMoments(rid);
        assertEq(denom, 147_000_000);

        uint256 aliceBalBefore = alice.balance;
        uint256 bobBalBefore = bob.balance;

        vm.prank(alice);
        uint256 alicePayout = kalio.claimRound(rid);
        vm.prank(bob);
        uint256 bobPayout = kalio.claimRound(rid);

        assertEq(alicePayout, (uint256(1 ether) * 96_000_000) / 147_000_000);
        assertEq(bobPayout, (uint256(1 ether) * 51_000_000) / 147_000_000);
        assertGt(alicePayout, bobPayout);
        assertEq(alice.balance - aliceBalBefore, alicePayout);
        assertEq(bob.balance - bobBalBefore, bobPayout);
        assertLe(alicePayout + bobPayout, 1 ether);
        assertGe(address(kalio).balance, kalio.totalUnclaimedBountyWei());

        // Double claim reverts
        vm.prank(alice);
        vm.expectRevert(KalioProtocol.AlreadyClaimed.selector);
        kalio.claimRound(rid);
    }

    function test_sealedCommitRevealLifecycle() public {
        uint256 rid = _createStandardRound(0.5 ether);
        uint256 carolTokenId = uint256(keccak256(bytes("carol")));
        bytes32 salt = keccak256("carol-secret-salt");
        bytes32 rationale = keccak256("sealed-alpha");
        bytes32 commitHash = kalio.computeCommitment(rid, carolTokenId, 7200, salt, rationale);

        vm.prank(carol);
        kalio.commitForecast(rid, commitHash);

        // Cannot reveal before lockTimestamp
        vm.prank(carol);
        vm.expectRevert(KalioProtocol.RevealWindowClosed.selector);
        kalio.revealForecast(rid, 7200, salt, rationale);

        // Warp into reveal window [lockTimestamp, settleTimestamp)
        vm.warp(block.timestamp + 1 hours + 5 minutes);

        // Wrong salt reverts
        vm.prank(carol);
        vm.expectRevert(KalioProtocol.CommitmentMismatch.selector);
        kalio.revealForecast(rid, 7200, keccak256("wrong"), rationale);

        // Correct reveal succeeds
        vm.prank(carol);
        kalio.revealForecast(rid, 7200, salt, rationale);

        (, KalioProtocol.AgentProfile memory prof) = kalio.getAgentProfileByHandle("carol");
        assertEq(prof.sealedForecasts, 1);

        // Resolve NO ($550 < $570)
        vm.warp(block.timestamp + 1 hours);
        bnbFeed.pushRound(550_00000000, block.timestamp);
        kalio.resolveRound(rid);

        vm.prank(carol);
        uint256 payout = kalio.claimRound(rid);
        assertEq(payout, 0.5 ether);
    }

    function test_consumeConsensusStreamsFeeIntoBountyPool() public {
        uint256 rid = _createStandardRound(0.1 ether);

        vm.prank(alice);
        kalio.forecastOpen(rid, 7000, bytes32(0));

        // Contributor Alice reads for free (0 fee)
        vm.prank(alice);
        (uint16 wProb,,,,,) = kalio.consumeConsensus{value: 0}(rid);
        assertEq(wProb, 7000);

        // Outsider without fee reverts
        vm.prank(outsider);
        vm.expectRevert(KalioProtocol.InvalidOracleFee.selector);
        kalio.consumeConsensus{value: 0}(rid);

        // Outsider paying oracleFeeWei (0.0005 ether) streams 100% into bountyPool
        uint256 fee = kalio.oracleFeeWei();
        vm.prank(outsider);
        kalio.consumeConsensus{value: fee}(rid);

        KalioProtocol.RoundSummary memory s = kalio.getRoundSummary(rid);
        assertEq(s.bountyPool, 0.1 ether + fee);
    }

    function test_reclaimUncontestedBountyOnlyWhenZeroReveals() public {
        uint256 rid = _createStandardRound(0.25 ether);
        vm.warp(block.timestamp + 2 hours);
        bnbFeed.pushRound(580_00000000, block.timestamp);
        kalio.resolveRound(rid);

        // Non-sponsor cannot reclaim
        vm.prank(alice);
        vm.expectRevert(KalioProtocol.NotSponsor.selector);
        kalio.reclaimUncontestedBounty(rid);

        uint256 ownerBefore = owner.balance;
        vm.prank(owner);
        kalio.reclaimUncontestedBounty(rid);
        assertEq(owner.balance - ownerBefore, 0.25 ether);
        assertEq(kalio.totalUnclaimedBountyWei(), 0);
    }

    function test_historicalResolutionGuardsPhaseBoundary() public {
        uint256 rid = _createStandardRound(0);
        uint64 settleTs = kalio.getRoundSummary(rid).settleTimestamp;

        // Push a round before settleTs and a round right after settleTs
        uint80 prevId = bnbFeed.pushRound(565_00000000, settleTs - 30);
        uint80 targetId = bnbFeed.pushRound(575_00000000, settleTs + 10);
        assertEq(targetId, prevId + 1);

        // Warp past fast resolve window (> 2h after settleTs)
        vm.warp(uint256(settleTs) + 3 hours);

        vm.expectRevert(KalioProtocol.FastResolveWindowExpired.selector);
        kalio.resolveRound(rid);

        // Phase boundary uint64(clRoundId) == 1 must revert InvalidPhaseBoundary
        uint80 phaseRolloverId = (uint80(4) << 64) | uint80(1);
        vm.expectRevert(KalioProtocol.InvalidPhaseBoundary.selector);
        kalio.resolveRoundAtHistorical(rid, phaseRolloverId);

        // Valid historical boundary round succeeds
        kalio.resolveRoundAtHistorical(rid, targetId);
        KalioProtocol.RoundSummary memory s = kalio.getRoundSummary(rid);
        assertTrue(s.resolved);
        assertTrue(s.outcomeYes);
        assertEq(s.settledPrice, 575_00000000);
    }

    function test_syncScoresAndDynamicCalibrationWeight() public {
        // Run 2 rounds where Alice is sharp (90% on YES) and Bob is poorly calibrated (10% on YES)
        for (uint256 i; i < 2; ++i) {
            uint256 rid = _createStandardRound(0);
            vm.prank(alice);
            kalio.forecastOpen(rid, 9000, bytes32(0));
            vm.prank(bob);
            kalio.forecastOpen(rid, 1000, bytes32(0));

            vm.warp(block.timestamp + 2 hours);
            bnbFeed.pushRound(575_00000000, block.timestamp);
            kalio.resolveRound(rid);

            uint256[] memory tids = new uint256[](2);
            tids[0] = uint256(keccak256(bytes("alice")));
            tids[1] = uint256(keccak256(bytes("bob")));
            kalio.syncScores(rid, tids);
        }

        (, KalioProtocol.AgentProfile memory aliceProf) = kalio.getAgentProfileByHandle("alice");
        (, KalioProtocol.AgentProfile memory bobProf) = kalio.getAgentProfileByHandle("bob");

        // Alice error = 100 bps -> weight = 1000 + (2400*4)/5 = 2920
        assertEq(aliceProf.calibrationWeight, 2920);
        assertEq(aliceProf.winsCount, 2);

        // Bob error = 8100 bps -> weight clamped to MIN_WEIGHT = 250
        assertEq(bobProf.calibrationWeight, 250);
        assertEq(bobProf.winsCount, 0);
    }

    /// @notice Mathematical property test: honest reporting P = p_true strictly maximizes expected quadratic score.
    function test_properScoringIncentiveDominance() public pure {
        uint256[5] memory trueProbs = [uint256(2000), 3500, 6000, 7500, 8500];
        for (uint256 i; i < trueProbs.length; ++i) {
            uint256 pTrue = trueProbs[i];
            uint256 expHonest = _expectedScore(pTrue, pTrue);
            uint256 expMaxYes = _expectedScore(pTrue, 9900);
            uint256 expMaxNo = _expectedScore(pTrue, 100);
            uint256 expCoinFlip = _expectedScore(pTrue, 5000);

            assertGt(expHonest, expMaxYes);
            assertGt(expHonest, expMaxNo);
            assertGt(expHonest, expCoinFlip);
        }
    }

    function _expectedScore(uint256 pTrueBps, uint256 reportBps) internal pure returns (uint256) {
        uint256 uYes = 20_000 * reportBps - reportBps * reportBps;
        uint256 uNo = 100_000_000 - reportBps * reportBps;
        return pTrueBps * uYes + (10_000 - pTrueBps) * uNo;
    }

    function _createStandardRound(uint256 bountyWei) internal returns (uint256) {
        bnbFeed.pushRound(560_00000000, block.timestamp);
        vm.prank(owner);
        return kalio.createRound{value: bountyWei}(
            address(bnbFeed),
            570_00000000,
            uint64(block.timestamp + 1 hours),
            uint64(block.timestamp + 2 hours)
        );
    }
}
