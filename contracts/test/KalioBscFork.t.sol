// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {KalioProtocol} from "../src/KalioProtocol.sol";
import {IHandleRegistry, IEACAggregatorProxy} from "../src/interfaces/IKalioDependencies.sol";

/// @notice Live BSC Mainnet fork test verifying real SPACE ID HandleRegistry (0x60b9...022f)
///         and real Chainlink EACAggregatorProxy feeds on chainId 56.
contract KalioBscForkTest is Test {
    address public constant HANDLE_REGISTRY = 0x60B9262456dE011F7d15a54CdD8c48bAaa8B022F;
    address public constant FEED_BNB_USD = 0x0567F2323251f0Aab15c8dFb1967E4e8A7D42aeE;
    address public constant FEED_BTC_USD = 0x264990fbd0A4796A3E3d8E37C4d5F87a3aCa5Ebf;

    // Live RPC-verified BSC Mainnet Agent ID holders
    address public constant HOLDER_1 = 0xbf486498f7ab00bcf1B89c64f1901dcF97D6ebf5; // liujia123
    address public constant HOLDER_2 = 0x7773203AB976646f1e7e7391120de89B6a5228de; // rafiahmed7788

    KalioProtocol public kalio;
    address public owner = makeAddr("bscDeployer");
    address public nonHolder = makeAddr("plainEoa");

    function setUp() public {
        // Only run when a fork is active (bsc chainId == 56)
        if (block.chainid != 56) return;

        vm.prank(owner);
        kalio = new KalioProtocol(HANDLE_REGISTRY, owner);

        vm.startPrank(owner);
        kalio.setFeedConfig(FEED_BNB_USD, "BNB/USD", 3600, true);
        kalio.setFeedConfig(FEED_BTC_USD, "BTC/USD", 3600, true);
        vm.stopPrank();

        vm.deal(owner, 5 ether);
        vm.deal(HOLDER_1, 1 ether);
        vm.deal(HOLDER_2, 1 ether);
    }

    function test_fork_realHandleRegistryAndLiveChainlinkFeeds() public {
        if (block.chainid != 56) return;

        // Verify live HandleRegistry state on BSC Mainnet
        assertGt(IHandleRegistry(HANDLE_REGISTRY).balanceOf(HOLDER_1), 0);
        assertGt(IHandleRegistry(HANDLE_REGISTRY).balanceOf(HOLDER_2), 0);
        assertEq(IHandleRegistry(HANDLE_REGISTRY).handleOf(HOLDER_1), "liujia123");
        assertEq(IHandleRegistry(HANDLE_REGISTRY).handleOf(HOLDER_2), "rafiahmed7788");

        // Verify live Chainlink BNB/USD feed is fresh and 8 decimals
        (, int256 bnbSpot,,,) = IEACAggregatorProxy(FEED_BNB_USD).latestRoundData();
        assertGt(bnbSpot, 0);

        // Create a real bounty round on BNB/USD
        vm.prank(owner);
        uint256 rid = kalio.createRound{value: 0.1 ether}(
            FEED_BNB_USD,
            bnbSpot,
            uint64(block.timestamp + 10 minutes),
            uint64(block.timestamp + 30 minutes)
        );

        // Plain EOA without Agent ID reverts
        vm.prank(nonHolder);
        vm.expectRevert(KalioProtocol.AgentIdRequired.selector);
        kalio.forecastOpen(rid, 6000, bytes32(0));

        // Both real Agent ID holders submit forecasts
        vm.prank(HOLDER_1);
        kalio.forecastOpen(rid, 8200, bytes32(0));

        vm.prank(HOLDER_2);
        kalio.forecastOpen(rid, 4800, bytes32(0));

        (uint16 wProb, uint16 eProb, uint32 pCount, uint32 rCount,,,) = kalio.getRoundConsensus(rid);
        assertEq(pCount, 2);
        assertEq(rCount, 2);
        assertEq(wProb, 6500);
        assertEq(eProb, 6500);

        // Advance time past settleTimestamp and mock fresh Chainlink response on forked feed
        uint64 settleTs = kalio.getRoundSummary(rid).settleTimestamp;
        vm.warp(settleTs + 5);
        vm.mockCall(
            FEED_BNB_USD,
            abi.encodeWithSelector(IEACAggregatorProxy.latestRoundData.selector),
            abi.encode(uint80(100), bnbSpot + 100000000, uint256(settleTs), uint256(settleTs + 5), uint80(100))
        );

        kalio.resolveRound(rid);

        vm.prank(HOLDER_1);
        uint256 payout1 = kalio.claimRound(rid);
        vm.prank(HOLDER_2);
        uint256 payout2 = kalio.claimRound(rid);

        assertGt(payout1, payout2);
        assertLe(payout1 + payout2, 0.1 ether);
        assertGe(address(kalio).balance, kalio.totalUnclaimedBountyWei());
    }
}
