// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {StdInvariant} from "forge-std/StdInvariant.sol";
import {KalioProtocol} from "../src/KalioProtocol.sol";
import {MockHandleRegistry, MockAggregatorV3} from "./KalioProtocol.t.sol";

contract KalioHandler is Test {
    KalioProtocol public kalio;
    MockAggregatorV3 public feed;
    address public owner;
    address[] public agents;
    uint256[] public roundIds;

    mapping(uint256 => mapping(address => uint16)) public committedProb;
    mapping(uint256 => mapping(address => bytes32)) public committedSalt;
    mapping(uint256 => mapping(address => bool)) public hasCommit;

    constructor(KalioProtocol kalio_, MockAggregatorV3 feed_, address owner_, address[] memory agents_) {
        kalio = kalio_;
        feed = feed_;
        owner = owner_;
        agents = agents_;
    }

    function createRound(uint96 bountySeed) external {
        if (roundIds.length >= 6) return;
        uint256 bounty = bound(uint256(bountySeed), 0, 0.2 ether);
        feed.pushRound(560_00000000, block.timestamp);
        vm.deal(owner, bounty + 1 ether);
        vm.prank(owner);
        uint256 rid = kalio.createRound{value: bounty}(
            address(feed),
            570_00000000,
            uint64(block.timestamp + 30 minutes),
            uint64(block.timestamp + 1 hours)
        );
        roundIds.push(rid);
    }

    function forecastOpen(uint256 roundSeed, uint256 actorSeed, uint16 probSeed) external {
        if (roundIds.length == 0) return;
        uint256 rid = roundIds[roundSeed % roundIds.length];
        address actor = agents[actorSeed % agents.length];
        uint16 prob = uint16(bound(uint256(probSeed), 100, 9900));

        vm.prank(actor);
        try kalio.forecastOpen(rid, prob, bytes32(0)) {} catch {}
    }

    function commitForecast(uint256 roundSeed, uint256 actorSeed, uint16 probSeed, bytes32 salt) external {
        if (roundIds.length == 0) return;
        uint256 rid = roundIds[roundSeed % roundIds.length];
        address actor = agents[actorSeed % agents.length];
        uint16 prob = uint16(bound(uint256(probSeed), 100, 9900));
        string memory handle = kalio.HANDLE_REGISTRY().handleOf(actor);
        uint256 tokenId = uint256(keccak256(bytes(handle)));
        bytes32 commitment = kalio.computeCommitment(rid, tokenId, prob, salt, bytes32(0));

        vm.prank(actor);
        try kalio.commitForecast(rid, commitment) {
            committedProb[rid][actor] = prob;
            committedSalt[rid][actor] = salt;
            hasCommit[rid][actor] = true;
        } catch {}
    }

    function revealForecast(uint256 roundSeed, uint256 actorSeed) external {
        if (roundIds.length == 0) return;
        uint256 rid = roundIds[roundSeed % roundIds.length];
        address actor = agents[actorSeed % agents.length];
        if (!hasCommit[rid][actor]) return;

        vm.prank(actor);
        try kalio.revealForecast(rid, committedProb[rid][actor], committedSalt[rid][actor], bytes32(0)) {} catch {}
    }

    function fundBounty(uint256 roundSeed, uint96 amountSeed) external {
        if (roundIds.length == 0) return;
        uint256 rid = roundIds[roundSeed % roundIds.length];
        uint256 amt = bound(uint256(amountSeed), 1 wei, 0.05 ether);
        vm.deal(owner, amt + 1 ether);
        vm.prank(owner);
        try kalio.fundBounty{value: amt}(rid) {} catch {}
    }

    function consumeAsOutsider(uint256 roundSeed) external {
        if (roundIds.length == 0) return;
        uint256 rid = roundIds[roundSeed % roundIds.length];
        uint256 fee = kalio.oracleFeeWei();
        address ext = address(0xBEEF);
        vm.deal(ext, fee + 1 ether);
        vm.prank(ext);
        try kalio.consumeConsensus{value: fee}(rid) {} catch {}
    }

    function warpAndResolve(uint256 roundSeed, bool settleAbove) external {
        if (roundIds.length == 0) return;
        uint256 rid = roundIds[roundSeed % roundIds.length];
        KalioProtocol.RoundSummary memory s = kalio.getRoundSummary(rid);
        if (s.resolved) return;

        if (block.timestamp < s.settleTimestamp) {
            vm.warp(s.settleTimestamp + 10);
        } else if (block.timestamp > uint256(s.settleTimestamp) + kalio.FAST_RESOLVE_WINDOW()) {
            return;
        }

        feed.pushRound(settleAbove ? int256(580_00000000) : int256(550_00000000), block.timestamp);
        try kalio.resolveRound(rid) {} catch {}
    }

    function claimRound(uint256 roundSeed, uint256 actorSeed) external {
        if (roundIds.length == 0) return;
        uint256 rid = roundIds[roundSeed % roundIds.length];
        address actor = agents[actorSeed % agents.length];
        vm.prank(actor);
        try kalio.claimRound(rid) {} catch {}
    }

    function reclaimUncontested(uint256 roundSeed) external {
        if (roundIds.length == 0) return;
        uint256 rid = roundIds[roundSeed % roundIds.length];
        vm.prank(owner);
        try kalio.reclaimUncontestedBounty(rid) {} catch {}
    }
}

contract KalioInvariantsTest is StdInvariant, Test {
    MockHandleRegistry public registry;
    MockAggregatorV3 public feed;
    KalioProtocol public kalio;
    KalioHandler public handler;

    address public owner = makeAddr("invOwner");
    address[] public agents;

    function setUp() public {
        vm.warp(1_796_270_000);
        registry = new MockHandleRegistry();
        feed = new MockAggregatorV3(8, 560_00000000);

        string[8] memory names = ["agent0", "agent1", "agent2", "agent3", "agent4", "agent5", "agent6", "agent7"];
        for (uint256 i; i < 8; ++i) {
            address a = makeAddr(names[i]);
            registry.mint(a, names[i]);
            agents.push(a);
        }

        vm.prank(owner);
        kalio = new KalioProtocol(address(registry), owner);
        vm.prank(owner);
        kalio.setFeedConfig(address(feed), "BNB/USD", 3600, true);

        handler = new KalioHandler(kalio, feed, owner, agents);
        handler.createRound(0.1 ether);

        targetContract(address(handler));
    }

    function invariant_contractSolvency() public view {
        assertGe(address(kalio).balance, kalio.totalUnclaimedBountyWei());
    }

    function invariant_noBountyOverdrawAndValidCounts() public view {
        uint256 total = kalio.roundCount();
        for (uint256 r; r < total; ++r) {
            KalioProtocol.RoundSummary memory s = kalio.getRoundSummary(r);
            assertLe(s.bountyClaimed, s.bountyPool);
            assertLe(s.revealedCount, s.participantCount);
        }
    }
}
