// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice Minimal interface for SPACE ID Agent ID (HandleRegistry) on BNB Smart Chain.
/// Deployed at 0x60b9262456de011f7d15a54cdd8c48baaa8b022f on BSC Mainnet (chainId 56).
interface IHandleRegistry {
    function balanceOf(address owner) external view returns (uint256);
    function handleOf(address owner) external view returns (string memory);
    function ownerOfHandle(string calldata handle) external view returns (address);
}

/// @notice Minimal interface for Chainlink EACAggregatorProxy price feeds on BNB Smart Chain.
interface IEACAggregatorProxy {
    function decimals() external view returns (uint8);

    function latestRoundData()
        external
        view
        returns (
            uint80 roundId,
            int256 answer,
            uint256 startedAt,
            uint256 updatedAt,
            uint80 answeredInRound
        );

    function getRoundData(uint80 _roundId)
        external
        view
        returns (
            uint80 roundId,
            int256 answer,
            uint256 startedAt,
            uint256 updatedAt,
            uint80 answeredInRound
        );
}
