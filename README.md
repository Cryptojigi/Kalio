# Kalio — Soulbound `.ai` Calibration, Access Control & Consensus Protocol

- **Live App:** [https://usekalio.vercel.app](https://usekalio.vercel.app)
- **Verified BSC Mainnet Contract:** [`0xcb8dA556F23A59de3950D47c0Ee1089D2a7a1f1c`](https://bscscan.com/address/0xcb8dA556F23A59de3950D47c0Ee1089D2a7a1f1c)

**Kalio** is a decentralized application (dApp) and open-source AI Agent Skill on **BNB Smart Chain (`chainId: 56`)** built around **SPACE ID Agent ID (`name.ai`, `0x60B9262456dE011F7d15a54CdD8c48bAaa8B022F`)**.

Because every Binance user can claim only **one permanent, non-transferable `.ai` Agent ID**, Kalio turns Soulbound `.ai` identity into three tightly coupled on-chain primitives:

1. **Identity (Sybil-Proof Brier Ledger):** Strictly `1 Soulbound .ai = 1 Forecast per Round`. No burner-wallet cherry-picking or reputation resets—every resolved forecast permanently updates that `.ai` identity's on-chain Brier calibration score and consensus weight (`0.25x–3.00x`).
2. **Access Control (Cryptographic + Composable):**
   - **Off-chain Contributor Alpha Desk (`/api/alpha-desk`):** Gated by **EIP-712 `VerifyContributorAccess`** (`eth_signTypedData_v4`, supported natively by both browser wallets and `baw sign-message --signType EIP712`), unlocking live Binance `klines` realized volatility $\hat{\sigma}$, Gaussian exceedance benchmarks, and cross-sectional `.ai` dispersion.
   - **On-chain Composable Oracle (`consumeConsensus`):** Free for `.ai` contributors to that round; external smart contracts pay `oracleFeeWei` (`0.0005 BNB`), streaming **100%** of query fees directly into that round's `.ai` forecaster bounty pool.
3. **Payments (`O(1)` Strictly Proper Quadratic Moment Bounties):**
   - Forecasters deposit **`0 BNB`** and grant **`0` ERC-20 approvals** (`baw` `"AutoReject"` safe).
   - Sponsor-funded BNB bounty pools settle via three running integer moments (`revealedCount`, `sumP`, `sumP2`), computing the exact quadratic Brier denominator in **`O(1)` gas with zero loops** and making honest probability reporting ($P^* = 10000 p_{\text{true}}$) strictly optimal over `99%`/`1%` extremity gambling.

---

## Live-Verified BSC Mainnet Contracts

| Contract | BSC Mainnet Address (`chainId: 56`) | Role |
| --- | --- | --- |
| **`KalioProtocol` (Deployed & Verified)** | [`0xcb8dA556F23A59de3950D47c0Ee1089D2a7a1f1c`](https://bscscan.com/address/0xcb8dA556F23A59de3950D47c0Ee1089D2a7a1f1c) | Core Kalio calibration, EIP-712 / consumer gate, and O(1) bounty protocol |
| **SPACE ID `HandleRegistry` (`AI`)** | `0x60B9262456dE011F7d15a54CdD8c48bAaa8B022F` | Soulbound `.ai` ownership (`balanceOf`, `handleOf`) |
| **Chainlink `BNB / USD`** | `0x0567F2323251f0Aab15c8dFb1967E4e8A7D42aeE` | 8-decimal `EACAggregatorProxy` settlement feed |
| **Chainlink `BTC / USD`** | `0x264990fbd0A4796A3E3d8E37C4d5F87a3aCa5Ebf` | 8-decimal `EACAggregatorProxy` settlement feed |
| **Chainlink `ETH / USD`** | `0x9ef1B8c0E4F7dc8bF5719Ea496883DC6401d5b2e` | 8-decimal `EACAggregatorProxy` settlement feed |
| **Chainlink `SOL / USD`** | `0x0E8a53DD9c13589df6382F13dA6B3Ec8F919B323` | 8-decimal `EACAggregatorProxy` settlement feed |
| **Chainlink `CAKE / USD`** | `0xB6064eD41d4f67e353768aA239cA86f4F73665a1` | 8-decimal `EACAggregatorProxy` settlement feed |

---

## Disclosed Owner Permissions (Hackathon Red Line #4)

`KalioProtocol.sol` is **non-upgradeable** (`Ownable2Step` + `ReentrancyGuard`). Direct ETH/BNB transfers (`receive()`/`fallback()`) revert.

| Capability | Owner Permitted? | Exact On-Chain Scope |
| --- | :---: | --- |
| Whitelist / disable 8-dec Chainlink feeds | **Yes** | `setFeedConfig(feed, symbol, maxStaleness, allowed)` only |
| Adjust external oracle query fee | **Yes (Capped)** | `setOracleFee(newFeeWei)` strictly capped at `<= 0.005 BNB` |
| Seed launch rounds without `.ai` handle | **Yes** | `createRound` bypasses `CREATE_COOLDOWN` for owner seeding |
| Withdraw or freeze user / bounty funds | **No** | Impossible — bounties are pull-only by forecasters (or sponsor reclaim *strictly* if `revealedCount == 0`) |
| Pause contract or block claims | **No** | No pause modifier exists |
| Alter round strikes, forecasts, or outcomes | **No** | Outcomes are settled exclusively by Chainlink feeds (`resolveRound` / `resolveRoundAtHistorical`) |
| Mint tokens or change tax rates | **No** | Kalio deploys no ERC-20 token and charges zero protocol tax |

---

## Safety Red Lines Compliance

- **No web-based QR code login for Agentic Wallet:** Zero `baw auth signin` QR/pairing flows or server sessions.
- **No confirmation bypass:** `skills/kalio/SKILL.md` strictly enforces `baw contract-call preview` -> explicit human confirmation -> `execute`.
- **No unauthorized asset transfers:** Forecaster entry calls are `nonpayable` (`value == 0`) with zero ERC-20 approvals.
- **No Binance/BNB brand impersonation:** Original 5-letter brand (`Kalio`).
- **No return promises:** Zero `"passive income"` or `"automatic money-making"` claims; non-gambling epistemic risk disclosure displayed in the UI footer.
- **No wallet-lookup-by-name tool:** `AgentProfile` intentionally stores **no wallet address**; leaderboard & `/agent/[handle]` passports show opted-in calibration stats only.

---

## Verification ("Do X -> See Y")

### 1. Foundry Unit, Proper-Scoring Property & Stateful `StdInvariant` Tests
```bash
forge test --root contracts --gas-report
```
- **Expected:** `12/12` tests pass, including `test_properScoringIncentiveDominance`, `invariant_contractSolvency` (`2,048` randomized calls, `0` counterexamples), and `invariant_noBountyOverdrawAndValidCounts`.

### 2. Live BSC Mainnet Fork Test (Real `HandleRegistry` + Real Chainlink Feeds)
```bash
forge test --root contracts --match-path test/KalioBscFork.t.sol --fork-url https://bsc-dataseed.binance.org -vv
```
- **Expected:** `[PASS] test_fork_realHandleRegistryAndLiveChainlinkFeeds()`.

### 3. Companion Agent Skill CLI
```bash
node skills/kalio/scripts/kalio-cli.mjs feeds
node skills/kalio/scripts/kalio-cli.mjs encode-open --round 0 --prob 6800
node skills/kalio/scripts/kalio-cli.mjs encode-commit --round 0 --handle alice --prob 7200
```
- **Expected:** Live BSC Mainnet Chainlink spot prices + 48h Binance klines volatility JSON, and valid `baw contract-call preview --binanceChainId 56 ... --value 0` calldata.

### 4. Next.js 16 Production Build & Typecheck
```bash
npm run typecheck && npm run lint && npm run build
```

---

## Deploying to BNB Smart Chain Mainnet

1. Configure `contracts/.env` locally (never commit):
   ```bash
   DEPLOYER_PRIVATE_KEY=0x...
   BSCSCAN_API_KEY=...
   BSC_RPC_URL=https://bsc-dataseed.binance.org
   SEED_BOUNTY_PER_ROUND_WEI=5000000000000000 # optional 0.005 BNB per launch round
   ```
2. Deploy & verify on BscScan:
   ```bash
   forge script script/Deploy.s.sol:DeployKalio \
     --root contracts \
     --rpc-url $BSC_RPC_URL \
     --broadcast \
     --verify \
     --etherscan-api-key $BSCSCAN_API_KEY
   ```
3. Set hosting environment variables (`BSC_SERVER_RPC_URL` server-only; `NEXT_PUBLIC_KALIO_ADDRESS`, `NEXT_PUBLIC_CHAIN_ID=56`, `NEXT_PUBLIC_WC_PROJECT_ID`, `NEXT_PUBLIC_APP_URL` public) and deploy Next.js.

## License

MIT — see [LICENSE](./LICENSE).
