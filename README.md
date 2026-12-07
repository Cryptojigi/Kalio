# Kalio

**Free-to-play crypto price predictions for `.ai` Agent ID holders on BNB Smart Chain.**

- **Live App:** [https://usekalio.vercel.app](https://usekalio.vercel.app)
- **Verified BSC Mainnet Contract:** [`0xcb8dA556F23A59de3950D47c0Ee1089D2a7a1f1c`](https://bscscan.com/address/0xcb8dA556F23A59de3950D47c0Ee1089D2a7a1f1c)

---

## What is Kalio?

Kalio is a simple on-chain forecasting app (plus an open-source AI Agent Skill) built on **BNB Smart Chain (`chainId: 56`)** around **Binance / SPACE ID `.ai` Agent IDs**.

Here is how it works:
- Pick a live crypto price question (like *"Will BNB be at or above $X by tomorrow?"*).
- Set how confident you are (**1% to 99% YES**) and submit your call using your `.ai` wallet.
- You send **`0 BNB`** to play — no staking, no deposits, and no token approvals (just normal BSC gas).
- When the timer ends, **Chainlink** settles the real price on-chain.
- Accurate calls boost your permanent `.ai` accuracy score, move you up the public leaderboard, and earn you a share of any sponsored BNB reward pool on that question.

---

## Why `.ai` Agent ID?

Every Binance user gets **one permanent, non-transferable `.ai` name** (`name.ai`).

On normal prediction sites, people spin up dozens of burner wallets, guess every side, and only show off their lucky wins. On Kalio, **1 `.ai` ID = 1 call per question**, enforced directly by the smart contract via the SPACE ID `HandleRegistry`. Every settled call permanently updates that `.ai` name's public track record, accuracy score, and consensus weight (`0.25x` to `3.00x`).

---

## How to Use It (Takes ~30 Seconds)

Because Binance `.ai` IDs live in your **Binance Agentic Wallet**, Kalio supports a 1-tap flow that works straight from **Binance AI Pro** (as well as normal browser wallets if yours holds a `.ai` ID):

1. Open [https://usekalio.vercel.app](https://usekalio.vercel.app) and pick any **Open** question.
2. Move the slider to your confidence level (`1%–99%`) and tap **Copy Binance AI Pro Call**.
3. Open **Binance App → AI Pro**, paste the prompt, and tap **Confirm**.

Your Agentic Wallet signs directly on BSC Mainnet (`0 BNB` value). You can check your live confirmation right on the question page (read-only lookup), browse the **Leaderboard**, or share your public profile card at `https://usekalio.vercel.app/agent/<your-name>`.

---

## How Scoring, Rewards & Extra Features Work

- **Honest confidence beats wild guessing:** Scoring uses a quadratic accuracy formula (Brier score). Being right with high confidence scores great, while being 99% confident and wrong hurts your score badly—so putting your real estimate is always the best move.
- **Sponsored BNB reward pools:** Anyone can fund a question's BNB reward pool. After Chainlink settles the outcome, forecasters pull their share directly from the contract (`claimRound`) based on how accurate their call was. Everything computes in `O(1)` gas with no loops.
- **Optional hidden calls (Commit-Reveal):** Under Pro Tools, forecasters can lock in a hidden call before the deadline and reveal it later so nobody can copy their prediction.
- **Contributor Alpha Desk (`/api/alpha-desk`):** `.ai` holders who participated in a round can sign a gasless EIP-712 message to unlock extra market data (48h Binance volatility and crowd spread) for that question.
- **On-chain consensus feed (`consumeConsensus`):** Other smart contracts or apps can read Kalio's accuracy-weighted crowd probability on-chain. Contributors read it free; external callers pay a small fee (`0.0005 BNB`), and **100%** of that fee goes straight into that round's reward pool.
- **Open-source Agent Skill (`skills/kalio`):** AI agents using `baw` can fetch live feeds and build previewable contract calls through `skills/kalio/scripts/kalio-cli.mjs`.

---

## Live BSC Mainnet Contracts (`chainId: 56`)

| Contract | BSC Mainnet Address | What It Does |
| --- | --- | --- |
| **`KalioProtocol` (Verified)** | [`0xcb8dA556F23A59de3950D47c0Ee1089D2a7a1f1c`](https://bscscan.com/address/0xcb8dA556F23A59de3950D47c0Ee1089D2a7a1f1c) | Main Kalio contract (predictions, scoring, rewards, consensus) |
| **SPACE ID `HandleRegistry` (`AI`)** | `0x60B9262456dE011F7d15a54CdD8c48bAaa8B022F` | Verifies `.ai` ownership on-chain (`balanceOf`, `handleOf`) |
| **Chainlink `BNB / USD`** | `0x0567F2323251f0Aab15c8dFb1967E4e8A7D42aeE` | Live BNB price feed for settlement |
| **Chainlink `BTC / USD`** | `0x264990fbd0A4796A3E3d8E37C4d5F87a3aCa5Ebf` | Live BTC price feed for settlement |
| **Chainlink `ETH / USD`** | `0x9ef1B8c0E4F7dc8bF5719Ea496883DC6401d5b2e` | Live ETH price feed for settlement |
| **Chainlink `SOL / USD`** | `0x0E8a53DD9c13589df6382F13dA6B3Ec8F919B323` | Live SOL price feed for settlement |
| **Chainlink `CAKE / USD`** | `0xB6064eD41d4f67e353768aA239cA86f4F73665a1` | Live CAKE price feed for settlement |

---

## Owner Permissions (Full Disclosure)

`KalioProtocol.sol` is **non-upgradeable** (`Ownable2Step` + `ReentrancyGuard`), and accidental direct BNB transfers to the contract revert.

| Action | Owner Allowed? | Details |
| --- | :---: | --- |
| Add or disable 8-decimal Chainlink feeds | **Yes** | `setFeedConfig(feed, symbol, maxStaleness, allowed)` only |
| Change external consensus query fee | **Yes (Capped)** | `setOracleFee(newFeeWei)` strictly capped at `<= 0.005 BNB` |
| Seed new rounds without cooldown | **Yes** | Owner can publish starter rounds without waiting for `CREATE_COOLDOWN` |
| Withdraw or freeze user / reward funds | **No** | Impossible — rewards are pull-only by forecasters (sponsors can only reclaim if `0` people entered) |
| Pause the contract or block claims | **No** | No pause switch exists |
| Edit target prices, predictions, or results | **No** | Outcomes are settled strictly by Chainlink (`resolveRound` / `resolveRoundAtHistorical`) |
| Mint tokens or take a protocol tax | **No** | No Kalio token and `0%` protocol fee |

---

## Safety & Fair-Play Guarantees

- **No web QR login for Agentic Wallets:** Zero `baw auth signin` pairing or server-side wallet sessions.
- **No confirmation bypass:** Every transaction requires explicit human approval (`baw contract-call preview` → human confirm → `execute`, or native Binance AI Pro confirmation).
- **No risky approvals or deposits:** Submitting a prediction sends `0 BNB` (`nonpayable`) and requests `0` token approvals.
- **Independent brand:** Original brand (`Kalio`) with no Binance/BNB impersonation.
- **No profit or passive-income promises:** Clear non-gambling, educational/forecasting disclosure in the app footer.
- **Privacy-respecting profiles:** On-chain `AgentProfile` records store **no wallet addresses**, and Kalio has no wallet-lookup-by-name tool.

---

## Local Development & Verification

### Run the Web App Locally
```bash
npm install
npm run dev
```

### Run Smart Contract Tests (Foundry)
```bash
forge test --root contracts --gas-report
```
- Runs unit, proper-scoring, and fuzz/invariant tests (`12/12` passing, including `invariant_contractSolvency` and `invariant_noBountyOverdrawAndValidCounts`).

### Run Live BSC Mainnet Fork Test
```bash
forge test --root contracts --match-path test/KalioBscFork.t.sol --fork-url https://bsc-dataseed.binance.org -vv
```
- Verifies real `HandleRegistry` and live Chainlink feeds on a BSC Mainnet fork.

### Try the Agent Skill CLI
```bash
node skills/kalio/scripts/kalio-cli.mjs feeds
node skills/kalio/scripts/kalio-cli.mjs encode-open --round 7 --prob 6800
node skills/kalio/scripts/kalio-cli.mjs encode-commit --round 7 --handle alice --prob 7200
```

### Production Build & Typecheck
```bash
npm run typecheck && npm run lint && npm run build
```

---

## Deploying Your Own Instance

1. Add a local `contracts/.env` (never commit it):
   ```bash
   DEPLOYER_PRIVATE_KEY=0x...
   BSCSCAN_API_KEY=...
   BSC_RPC_URL=https://bsc-dataseed.binance.org
   SEED_BOUNTY_PER_ROUND_WEI=5000000000000000 # optional
   ```
2. Deploy and verify on BscScan:
   ```bash
   forge script script/Deploy.s.sol:DeployKalio \
     --root contracts \
     --rpc-url $BSC_RPC_URL \
     --broadcast \
     --verify \
     --etherscan-api-key $BSCSCAN_API_KEY
   ```
3. Configure your hosting environment variables:
   - Server-only: `BSC_SERVER_RPC_URL`
   - Public (`NEXT_PUBLIC_*`): `NEXT_PUBLIC_KALIO_ADDRESS`, `NEXT_PUBLIC_CHAIN_ID=56`, `NEXT_PUBLIC_WC_PROJECT_ID`, `NEXT_PUBLIC_APP_URL`

## License

MIT — see [LICENSE](./LICENSE).
