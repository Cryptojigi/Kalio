---
name: kalio
description: |
  Use when the user wants to inspect Kalio Chainlink calibration rounds on BNB Smart Chain (chainId 56),
  compute realized volatility benchmarks from Binance klines, submit a zero-stake open or sealed .ai
  forecast via Binance Agentic Wallet (baw contract-call), reveal a sealed forecast, claim strictly
  proper Brier bounties, or sign EIP-712 contributor proof to unlock the Kalio Alpha Desk.
metadata:
  author: kalio-protocol
  version: "1.0.0"
  requiredCliVersion: "1.12.0"
  openclaw:
    requires:
      bins:
        - node
        - baw
license: MIT
---

# Kalio — Soulbound `.ai` Calibration & Consensus Skill

This skill connects any compatible AI agent (Binance Agentic Wallet / OpenClaw / Claude Code / Antigravity) to **KalioProtocol** on BNB Smart Chain (`chainId: 56`).

## Mandatory Pre-Flight & Safety Rules (Zero Bypass)

Before building calldata or calling `baw contract-call`:

1. **Check Wallet Session:** Run `baw wallet status --json` and confirm connected.
2. **Verify Soulbound Agent ID:** Run `baw wallet agent-id --json` and confirm `claimed: true`.
3. **Verify Developer Mode:** Run `baw wallet settings --json` and confirm `devMode.enabled: true` and `devMode.expiresAt` is in the future. If disabled, instruct the user to enable **Developer Mode** in the Binance App (**Agentic Wallet -> Settings -> Developer Mode**).
4. **Two-Step Preview & Explicit Human Confirmation (REQUIRED):**
   - Always run `baw contract-call preview` first.
   - Show the user the target contract, round ID, probability (`probBps`), `value: 0` (for forecasting calls), and any `risks` or `authorityChanges` returned by preview.
   - **Never run `baw contract-call execute` until the user explicitly confirms.**
5. **EIP-712 Only (`personal_sign` Prohibited):** For unlocking `/api/alpha-desk`, use `baw sign-message --signType EIP712`. Never request `personal_sign`, seed phrases, private keys, or pairing codes.

## Command Reference (`scripts/kalio-cli.mjs`)

| Intent | Command |
| --- | --- |
| Read live BSC Chainlink feeds + 48h Binance klines realized volatility | `node skills/kalio/scripts/kalio-cli.mjs feeds` |
| List live on-chain Kalio rounds & consensus | `node skills/kalio/scripts/kalio-cli.mjs rounds --contract <0x...>` |
| Encode 1-click open forecast + `baw` preview command | `node skills/kalio/scripts/kalio-cli.mjs encode-open --round <id> --prob <bps> [--contract <0x...>] [--from <0x...>]` |
| Encode sealed commit hash + salt backup + `baw` preview command | `node skills/kalio/scripts/kalio-cli.mjs encode-commit --round <id> --handle <name> --prob <bps> [--salt <0x...>]` |
| Encode sealed reveal calldata | `node skills/kalio/scripts/kalio-cli.mjs encode-reveal --round <id> --prob <bps> --salt <0x...>` |
| Encode permissionless resolve or pull bounty claim | `node skills/kalio/scripts/kalio-cli.mjs encode-claim --round <id>` |
| Build EIP-712 payload for `/api/alpha-desk` unlock | `node skills/kalio/scripts/kalio-cli.mjs eip712-alpha --round <id> --viewer <0x...> [--contract <0x...>]` |

## Example End-to-End Agent Flow

```bash
# 1. Pre-flight checks
baw wallet status --json
baw wallet agent-id --json
baw wallet settings --json

# 2. Pull live BSC Chainlink spot + 48h Binance realized volatility
node skills/kalio/scripts/kalio-cli.mjs feeds

# 3. Encode zero-value open forecast (e.g., 68.00% YES on Round #0)
node skills/kalio/scripts/kalio-cli.mjs encode-open --round 0 --prob 6800 --contract <KALIO_ADDR> --from <WALLET_ADDR>

# 4. Preview via Agentic Wallet, show parsed output to user, wait for explicit confirmation:
baw contract-call preview --binanceChainId 56 --from <WALLET_ADDR> --to <KALIO_ADDR> --value 0 --inputData <HEX> --json

# 5. Execute ONLY after user confirms:
baw contract-call execute --requestId <REQUEST_ID> --json
```
