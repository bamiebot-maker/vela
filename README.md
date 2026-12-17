# Vela — Cross-Border Milestone Escrow & Atomic Payment Waterfall on Stellar Soroban

> Built fresh for **Stellar Hacks: Full Orbit (December 2026)**  
> **Non-custodial milestone escrow that atomically splits every released payout across your entire team, suppliers, and dollar reserves in one 5-second Stellar transaction.**

---

## Live Stellar Testnet Deployment (Verifiable On-Chain)

- **Network:** Stellar Testnet (`https://soroban-testnet.stellar.org`)
- **Contract ID:** `CAP6ZAFDAJPG6P5K5UYPT7LIFF3MPKE3CAW3HCPN54VQGBVUBAW7RHDL`
- **Stellar Expert:** [View Contract on Stellar Expert](https://stellar.expert/explorer/testnet/contract/CAP6ZAFDAJPG6P5K5UYPT7LIFF3MPKE3CAW3HCPN54VQGBVUBAW7RHDL)
- **WASM Hash:** `04f4665ea6a87e729709e4bb9b86622c023febf20345d87e61335e9875892d51`

### Verified On-Chain Testnet Transactions
| Action | Description | Stellar Expert Tx Hash |
| :--- | :--- | :--- |
| `uploadContractWasm` | Uploaded optimized 15.2 KB `vela_escrow.wasm` | [`f15a8176...32350`](https://stellar.expert/explorer/testnet/tx/f15a81762f50e773ed6dda1c4016107739a71b53f0b4ec8a221d3acbff932350) |
| `createCustomContract` | Deployed `VelaEscrowContract` | [`3241fb30...16275`](https://stellar.expert/explorer/testnet/tx/3241fb30cb3b73725755d5f4161834e5c26b4fe4f1ebe1a524f9aada16d16275) |
| `create_deal` | Created Deal #1 (*Global Product Design Sprint*, 2 milestones, 3-way split) | [`1b100e4b...de07c`](https://stellar.expert/explorer/testnet/tx/1b100e4b92ee355332f6968799315c9eb7e13c751c00efce42072f495bbde07c) |
| `fund_deal` | Client locked **250 XLM** into Soroban Escrow Vault | [`ffbfb418...af6e1`](https://stellar.expert/explorer/testnet/tx/ffbfb418163f9e0bc6a115189dd66ac2d9fc69c2f29bd3c911a761cbefaaf6e1) |
| `release_milestone` | Approved Milestone #1 → **Atomically split 100 XLM (`50 / 30 / 20 XLM`) across 3 recipients in 1 tx** | [`5a8b4c6e...c9a45`](https://stellar.expert/explorer/testnet/tx/5a8b4c6ebd9c609b9ee017480f89219998a14c757e5ffbb29d8532e9fa3c9a45) |

---

## What It Does & Who It Is For

Global agencies, remote product teams, creator collectives, and cross-border exporters face two problems at once:
1. **Trust Gap:** International clients refuse to wire 100% upfront, while remote teams refuse to work without secured payment.
2. **Manual Payout Chaos:** Once paid, funds land in one person's wallet — requiring slow manual transfers to subcontractors, suppliers, and tax reserves.

**Vela** combines **Milestone Escrow** and **Atomic Payment-Waterfalls** into a single Rust Soroban smart contract:
- **Lock Funds On-Chain (`fund_deal`):** Client locks XLM (or any SEP-41 Stellar Asset Contract token like USDC/EURC) into the Soroban contract.
- **Atomic Multi-Party Split (`release_milestone`):** Approving a milestone atomically distributes exact basis-point shares (`10,000 BPS = 100%`, stroop-conserved) across up to 8 recipients in one 5-second transaction.
- **Dispute Guard (`raise_dispute` / `resolve_dispute`):** Either party can freeze remaining escrow funds for neutral arbitrator resolution (refund client or distribute remaining balance across the waterfall).
- **1-Click Judge Onboarding:** Connect **Freighter / Varial Wallet** OR click **Instant Testnet Wallet** to mint & fund a real Stellar Testnet keypair via Friendbot (`10,000 XLM`) and execute real on-chain Soroban transactions immediately.
- **Downloadable On-Chain Receipts:** Export PNG or PDF receipts with clickable Stellar Expert transaction hashes.

---

## How to Run

### Prerequisites
- Node.js 18+
- *(Optional, only if recompiling Rust contract)* Rust + `wasm32v1-none` target

### One-Command Demo Startup
```bash
npm install && npm run dev
```
Open `http://localhost:5175` in your browser, click **Open Vela App**, click **Instant Testnet Wallet** (funds a real Stellar Testnet wallet via Friendbot), and create, fund, and atomically split a live escrow deal on Stellar Testnet!

### Recompile & Redeploy Contract to Testnet (Optional)
```bash
cd contracts/vela_escrow
cargo build --target wasm32v1-none --release
cd ../..
npm run deploy:testnet
```

---

## Honest Scope & What's Next
- **Working Live Today:** Rust Soroban contract on Stellar Testnet (`create_deal`, `fund_deal`, `release_milestone`, `raise_dispute`, `resolve_dispute`, `get_deal`, `get_stats`), live Soroban RPC reads & writes from the web app, Friendbot Testnet wallet + Freighter wallet support, and PNG/PDF on-chain receipts.
- **Simulated / Future Mainnet Items:** FX fiat conversions in the Global Payout Estimator use reference market rates for display; Mainnet deployment with Circle USDC SAC + Reflector live on-chain oracle + Passkey Smart Account Kit delegation is planned next.
