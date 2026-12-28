# Vela — Cross-Border Milestone Escrow, Atomic Payment Waterfall & Bulk Payroll on Stellar Soroban

> Built for **Stellar Hacks: Full Orbit (December 2026)**  
> **Live Production App (Testnet):** [https://vela-stellar-alpha.vercel.app](https://vela-stellar-alpha.vercel.app)

**Non-custodial milestone escrow, 5-second XLM & USDC instant splits, and 50-wallet Google Sheets/CSV bulk payroll — all settled atomically on Stellar & Soroban.**

---

## Live Stellar Testnet Deployment (Verifiable On-Chain)

- **Network:** Stellar Testnet (`https://soroban-testnet.stellar.org`)
- **Contract ID:** `CAP6ZAFDAJPG6P5K5UYPT7LIFF3MPKE3CAW3HCPN54VQGBVUBAW7RHDL`
- **Stellar Expert:** [View Contract on Stellar Expert](https://stellar.expert/explorer/testnet/contract/CAP6ZAFDAJPG6P5K5UYPT7LIFF3MPKE3CAW3HCPN54VQGBVUBAW7RHDL)
- **WASM Hash:** `04f4665ea6a87e729709e4bb9b86622c023febf20345d87e61335e9875892d51`
- **Circle Testnet USDC Issuer:** `GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5`

### Verified On-Chain Testnet Transactions
| Action | Description | Stellar Expert Tx Hash |
| :--- | :--- | :--- |
| `uploadContractWasm` | Uploaded optimized 15.2 KB `vela_escrow.wasm` | [`f15a8176...32350`](https://stellar.expert/explorer/testnet/tx/f15a81762f50e773ed6dda1c4016107739a71b53f0b4ec8a221d3acbff932350) |
| `createCustomContract` | Deployed `VelaEscrowContract` | [`3241fb30...16275`](https://stellar.expert/explorer/testnet/tx/3241fb30cb3b73725755d5f4161834e5c26b4fe4f1ebe1a524f9aada16d16275) |
| `create_deal` | Created Deal #1 (*Global Product Design Sprint*, 2 milestones, 3-way split) | [`1b100e4b...de07c`](https://stellar.expert/explorer/testnet/tx/1b100e4b92ee355332f6968799315c9eb7e13c751c00efce42072f495bbde07c) |
| `fund_deal` | Client locked **250 XLM** into Soroban Escrow Vault | [`ffbfb418...af6e1`](https://stellar.expert/explorer/testnet/tx/ffbfb418163f9e0bc6a115189dd66ac2d9fc69c2f29bd3c911a761cbefaaf6e1) |
| `release_milestone` | Approved Milestone #1 → **Atomically split 100 XLM (`50 / 30 / 20 XLM`) across 3 recipients in 1 tx** | [`5a8b4c6e...c9a45`](https://stellar.expert/explorer/testnet/tx/5a8b4c6ebd9c609b9ee017480f89219998a14c757e5ffbb29d8532e9fa3c9a45) |

---

## Core Features Shipped (100% Real On-Chain Execution)

1. **Soroban Milestone Escrow & Atomic Payment-Waterfall (`contracts/vela_escrow/src/lib.rs`)**
   - Client locks funds on-chain (`fund_deal`).
   - Approving a milestone (`release_milestone`) atomically splits exact basis-point shares (`10,000 BPS = 100%`, stroop-conserved) across up to 8 recipients in one 5-second transaction.
   - Neutral **Dispute Guard** (`raise_dispute` / `resolve_dispute`) freezes funds for arbitrator resolution.
2. **Google Sheets & CSV Bulk Payroll (Up to 50 Wallets · XLM & USDC)**
   - Paste directly from Google Sheets/Excel or upload `.csv`/`.tsv`.
   - Automatic duplicate wallet warnings, auto-skip for already-paid rows, and CSV receipt export with Stellar tx hashes.
   - Live **XLM / Circle Testnet USDC** switcher with **1-Click USDC Trustline Setup** (`changeTrust` on Stellar Testnet).
3. **Shareable Client Funding Links & QR Codes (`/app/deals?deal=<id>`)**
   - Every escrow deal generates a direct deep-link + scannable QR code so clients open that exact deal, connect their wallet, and fund or release milestones on-chain.
4. **Dedicated Local Bank Cash Out & On-Ramp (`/app/cashout`)**
   - Full **Stellar SEP-1 / SEP-10 / SEP-24** non-custodial fiat off-ramp & on-ramp (`testanchor.stellar.org` on Testnet, configurable via `VITE_SEP24_ANCHOR_DOMAIN` for Mainnet).
   - Live **Paystack Nigerian Bank Directory** with **automatic 10-digit NUBAN account-holder name verification** before payout.
5. **Multi-Wallet Kit & Hardware WebAuthn Passkey Vault**
   - Supports **Freighter, Lobstr, xBull, Albedo, Hana, WalletConnect**, and Testnet keypair import + Friendbot funding (`10,000 Testnet XLM`).
   - Hardware-backed **WebAuthn Passkey** lock (Face ID / Touch ID / device PIN) protects the app vault with zero mocks.
6. **Installable Mobile App (PWA + Capacitor Android) & Receipts**
   - Standalone mobile PWA with install button, responsive bottom nav, 4-step interactive **Guided Tour (`? Guide`)**, and downloadable **PNG / PDF On-Chain Receipts** linked directly to **Steexp** (0s lag) and **Stellar Expert**.

---

## How to Run Locally

```bash
npm install
npm run dev
```

- Run full build + E2E verification:
```bash
npm run verify
```

- Recompile & redeploy Soroban contract (optional):
```bash
npm run build:contract
npm run deploy:testnet
```
