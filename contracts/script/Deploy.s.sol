// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {KalioProtocol} from "../src/KalioProtocol.sol";
import {IEACAggregatorProxy} from "../src/interfaces/IKalioDependencies.sol";

/// @notice Deploys KalioProtocol to BNB Smart Chain Mainnet (chainId 56), configures the 5 verified
///         Chainlink 8-decimal price feeds, and seeds 6 live calibration rounds.
contract DeployKalio is Script {
    address public constant HANDLE_REGISTRY = 0x60B9262456dE011F7d15a54CdD8c48bAaa8B022F;

    // RPC-verified 8-decimal Chainlink EACAggregatorProxy feeds on BSC Mainnet (chainId 56)
    address public constant FEED_BNB_USD = 0x0567F2323251f0Aab15c8dFb1967E4e8A7D42aeE;
    address public constant FEED_BTC_USD = 0x264990fbd0A4796A3E3d8E37C4d5F87a3aCa5Ebf;
    address public constant FEED_ETH_USD = 0x9ef1B8c0E4F7dc8bF5719Ea496883DC6401d5b2e;
    address public constant FEED_SOL_USD = 0x0E8a53DD9c13589df6382F13dA6B3Ec8F919B323;
    address public constant FEED_CAKE_USD = 0xB6064eD41d4f67e353768aA239cA86f4F73665a1;

    function run() external returns (KalioProtocol kalio) {
        uint256 deployerKey = vm.envUint("DEPLOYER_PRIVATE_KEY");
        address deployer = vm.addr(deployerKey);
        uint256 seedBountyPerRound = vm.envOr("SEED_BOUNTY_PER_ROUND_WEI", uint256(0));

        vm.startBroadcast(deployerKey);

        kalio = new KalioProtocol(HANDLE_REGISTRY, deployer);

        kalio.setFeedConfig(FEED_BNB_USD, "BNB/USD", 3600, true);
        kalio.setFeedConfig(FEED_BTC_USD, "BTC/USD", 3600, true);
        kalio.setFeedConfig(FEED_ETH_USD, "ETH/USD", 3600, true);
        kalio.setFeedConfig(FEED_SOL_USD, "SOL/USD", 7200, true);
        kalio.setFeedConfig(FEED_CAKE_USD, "CAKE/USD", 3600, true);

        uint64 nowTs = uint64(block.timestamp);

        // 1. Fast 45m BNB/USD round (25m entry + 20m horizon) — immediate live Brier settlement on Day 1
        _seedRound(kalio, FEED_BNB_USD, 10025, nowTs + 25 minutes, nowTs + 45 minutes, seedBountyPerRound);

        // 2. Fast 3h BTC/USD round (2h entry + 1h horizon)
        _seedRound(kalio, FEED_BTC_USD, 10040, nowTs + 2 hours, nowTs + 3 hours, seedBountyPerRound);

        // 3. 24h BNB/USD round (18h entry + 6h horizon)
        _seedRound(kalio, FEED_BNB_USD, 10150, nowTs + 18 hours, nowTs + 24 hours, seedBountyPerRound);

        // 4. 48h ETH/USD round (36h entry + 12h horizon)
        _seedRound(kalio, FEED_ETH_USD, 10200, nowTs + 36 hours, nowTs + 48 hours, seedBountyPerRound);

        // 5. 5-day BTC/USD hackathon flagship round (4d entry + 24h horizon)
        _seedRound(kalio, FEED_BTC_USD, 10300, nowTs + 4 days, nowTs + 5 days, seedBountyPerRound);

        // 6. 9-day SOL/USD review-window round (7d entry + 48h horizon)
        _seedRound(kalio, FEED_SOL_USD, 10400, nowTs + 7 days, nowTs + 9 days, seedBountyPerRound);

        vm.stopBroadcast();

        console2.log("KalioProtocol deployed at:", address(kalio));
        console2.log("Deployer / Owner:", deployer);
        console2.log("Seeded rounds:", kalio.roundCount());
    }

    function _seedRound(
        KalioProtocol kalio,
        address feed,
        int256 strikeMultiplierBps,
        uint64 lockTs,
        uint64 settleTs,
        uint256 bountyWei
    ) internal {
        (, int256 spot,,,) = IEACAggregatorProxy(feed).latestRoundData();
        int256 strike = (spot * strikeMultiplierBps) / 10_000;
        kalio.createRound{value: bountyWei}(feed, strike, lockTs, settleTs);
    }
}
