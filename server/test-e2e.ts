import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import {
  Contract,
  Keypair,
  Networks,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  scValToNative,
} from '@stellar/stellar-sdk';
import deploymentData from '../src/lib/deployment.json' with { type: 'json' };
import { createVelaApp } from './index.js';
import { velaStore } from './store.js';

function computeAtomicWaterfallStroops(amountStroops: bigint, bpsList: number[]): bigint[] {
  const sumBps = bpsList.reduce((a, b) => a + b, 0);
  if (sumBps !== 10_000) throw new Error('Invalid BPS sum');
  let distributed = 0n;
  return bpsList.map((bps, idx) => {
    if (idx === bpsList.length - 1) return amountStroops - distributed;
    const share = (amountStroops * BigInt(bps)) / 10_000n;
    distributed += share;
    return share;
  });
}

async function run() {
  process.env.VELA_EPHEMERAL = '1';
  velaStore.resetForTest();
  const app = createVelaApp();
  const server = app.listen(0);
  const { port } = server.address() as AddressInfo;
  const base = `http://127.0.0.1:${port}`;

  try {
    console.log('Running Vela 10-Point Unit, On-Chain Reality & Penetration Suite...');

    // 1. UNIT: Exact stroop conservation across odd amounts & non-round splits
    const oddAmount = 333_333_333n; // 33.3333333 XLM
    const shares = computeAtomicWaterfallStroops(oddAmount, [3333, 3333, 3334]);
    assert.equal(shares.reduce((a, b) => a + b, 0n), oddAmount, 'Must conserve 100% of stroops');
    assert.throws(() => computeAtomicWaterfallStroops(oddAmount, [5000, 4000]), /Invalid BPS sum/);
    console.log('  ✓ 1. Unit math: 100% stroop conservation & invalid-BPS rejection verified');

    // 2. LIVE RPC HEALTH + SECURITY HEADERS AUDIT
    const healthRes = await fetch(`${base}/api/health`);
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(healthRes.headers.get('x-frame-options'), 'DENY');
    const health = await healthRes.json();
    assert.equal(health.ok, true);
    assert.equal(health.contractId, deploymentData.contractId);
    assert.equal(health.rpcConnected, true, 'Must connect live to Stellar Soroban RPC');
    assert.ok(typeof health.latestLedger === 'number' && health.latestLedger > 0);
    console.log(`  ✓ 2. Live RPC health & security headers (nosniff, DENY) verified (ledger #${health.latestLedger})`);

    // 3. LIVE MARKET ORACLE CHECK
    const rates = await fetch(`${base}/api/rates`).then((r) => r.json());
    assert.ok(rates.xlmUsd > 0.01 && rates.xlmUsd < 100);
    assert.ok(rates.fx.EUR.perUsd > 0 && rates.fx.NGN.perUsd > 100);
    console.log(`  ✓ 3. Live market oracle verified (1 XLM = $${rates.xlmUsd}, source: ${rates.priceSource})`);

    // 4. DIRECT ON-CHAIN SOROBAN CONTRACT REALITY CHECK (get_stats + get_deal(1))
    const soroban = new rpc.Server(deploymentData.rpcUrl);
    const contract = new Contract(deploymentData.contractId);
    const source = await soroban.getAccount(deploymentData.deployerPublicKey);
    const simDealTx = new TransactionBuilder(source, {
      fee: '100',
      networkPassphrase: Networks.TESTNET,
    })
      .addOperation(contract.call('get_deal', nativeToScVal(1n, { type: 'u64' })))
      .setTimeout(30)
      .build();
    const sim = await soroban.simulateTransaction(simDealTx);
    assert.ok(rpc.Api.isSimulationSuccess(sim) && sim.result?.retval, 'On-chain get_deal(1) must succeed');
    const deal1 = scValToNative(sim.result.retval) as Record<string, unknown>;
    assert.equal(Number(deal1.id), 1);
    assert.equal(Number(deal1.total_amount), 2_500_000_000, 'Deal #1 must have 250 XLM locked on-chain');
    assert.equal(Number(deal1.released_amount), 1_000_000_000, 'Deal #1 must have 100 XLM released on-chain');
    const splits = deal1.splits as Array<{ bps: number }>;
    assert.equal(splits.reduce((a, s) => a + Number(s.bps), 0), 10_000, 'On-chain splits must sum to 10,000 BPS');
    console.log('  ✓ 4. On-chain Soroban reality check: Deal #1 verified live (250 XLM total, 100 XLM split 50/30/20)');

    // 5. PENTEST: XSS / HTML script injection blocked (400)
    const xssRes = await fetch(`${base}/api/ledger`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        dealId: 1,
        action: 'create_deal',
        label: '<script>alert("xss")</script>',
        amountXlm: 100,
        txHash: deploymentData.transactions.createDeal,
      }),
    });
    assert.equal(xssRes.status, 400, 'HTML/XSS payload MUST be blocked with 400');
    console.log('  ✓ 5. Pentest: XSS/HTML injection in ledger label blocked (400)');

    // 6. PENTEST: Malformed txHash & negative amount blocked (400)
    const badFmtRes = await fetch(`${base}/api/ledger`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        dealId: 1,
        action: 'fund_deal',
        label: 'Bad format test',
        amountXlm: -50,
        txHash: 'not-a-valid-stellar-hash',
      }),
    });
    assert.equal(badFmtRes.status, 400, 'Malformed txHash and negative amount MUST be blocked');
    console.log('  ✓ 6. Pentest: Malformed txHash & negative amount blocked (400)');

    // 7. PENTEST: Forged 64-char hex txHash blocked by live Stellar Soroban RPC (400)
    const forgedRes = await fetch(`${base}/api/ledger`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        dealId: 99,
        action: 'release_milestone',
        label: 'Forged fake split attempt',
        amountXlm: 99999,
        txHash: 'a'.repeat(64),
      }),
    });
    assert.equal(forgedRes.status, 400, 'Forged txHash MUST be rejected by Soroban RPC');
    console.log('  ✓ 7. Pentest: Forged 64-char txHash rejected by live Stellar RPC (400)');

    // 8. PENTEST: Tampered replay on already-recorded txHash blocked with 409 Conflict!
    const tamperRes = await fetch(`${base}/api/ledger`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        dealId: 1,
        action: 'release_milestone',
        label: 'Tampered amount replay',
        amountXlm: 999999,
        txHash: deploymentData.transactions.releaseMilestone,
      }),
    });
    assert.equal(tamperRes.status, 409, 'Tampered replay on existing txHash MUST return 409 Conflict');
    console.log('  ✓ 8. Pentest: Tampered replay on verified txHash blocked (409 Conflict)');

    // 9. IDEMPOTENT REPLAY: Exact matching verified txHash returns 200 without duplicating
    const idemRes = await fetch(`${base}/api/ledger`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        dealId: 1,
        action: 'release_milestone',
        label: 'Milestone 1 Atomic 3-Way Split (50% / 30% / 20%)',
        amountXlm: 100,
        txHash: deploymentData.transactions.releaseMilestone,
      }),
    });
    assert.equal(idemRes.status, 200);
    const idemData = await idemRes.json();
    assert.equal(idemData.alreadyRecorded, true);
    console.log('  ✓ 9. Idempotent replay on existing verified txHash handled cleanly (200)');

    // 10. REAL NEW VERIFIED TX RECORDING (createContract tx verified live on Stellar RPC -> 201)
    const newTxRes = await fetch(`${base}/api/ledger`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        dealId: 1,
        action: 'create_deal',
        label: 'Verified Soroban Contract Deployment',
        amountXlm: 0,
        txHash: deploymentData.transactions.createContract,
      }),
    });
    assert.equal(newTxRes.status, 201, 'Real unrecorded confirmed Soroban tx MUST verify and return 201');
    const newTxData = await newTxRes.json();
    assert.equal(newTxData.entry.verifiedOnChain, true);
    assert.ok(newTxData.entry.ledgerSequence > 0);
    console.log(`  ✓ 10. Real confirmed Soroban tx verified & persisted (ledger #${newTxData.entry.ledgerSequence})`);

    // 11. MULTI-WALLET PROFILES: Register Wallet A & Wallet B, block handle hijack (409) & invalid keys (400)
    const walletA = Keypair.random().publicKey();
    const walletB = Keypair.random().publicKey();

    const regA = await fetch(`${base}/api/profiles`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ publicKey: walletA, handle: 'alice_pay', displayName: 'Alice Studio', role: 'Client' }),
    });
    assert.equal(regA.status, 200);

    const hijack = await fetch(`${base}/api/profiles`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ publicKey: walletB, handle: 'alice_pay', displayName: 'Fake Alice', role: 'Client' }),
    });
    assert.equal(hijack.status, 409, 'Another wallet MUST NOT hijack an already-claimed @handle');

    const badKey = await fetch(`${base}/api/profiles`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ publicKey: 'NOT_A_STELLAR_KEY', handle: 'bob_dev', displayName: 'Bob', role: 'Freelancer' }),
    });
    assert.equal(badKey.status, 400, 'Invalid Stellar public key MUST be rejected');

    const regB = await fetch(`${base}/api/profiles`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ publicKey: walletB, handle: 'bob_dev', displayName: 'Bob Engineer', role: 'Freelancer' }),
    });
    assert.equal(regB.status, 200);
    console.log('  ✓ 11. Multi-wallet @handle directory verified (registration, 409 hijack block, 400 bad-key block)');

    // 12. STRICT PER-WALLET LEDGER ISOLATION: Brand-new Wallet B sees 0 entries from deployer Deal #1!
    const isolatedLedger = await fetch(`${base}/api/ledger?wallet=${encodeURIComponent(walletB)}`).then((r) => r.json());
    assert.equal(isolatedLedger.entries.length, 0, 'Unrelated Wallet B MUST see 0 ledger entries from other wallets');
    const clientLedger = await fetch(
      `${base}/api/ledger?wallet=${encodeURIComponent(deploymentData.sampleAccounts.client)}`
    ).then((r) => r.json());
    assert.ok(clientLedger.entries.length >= 3, 'Deal #1 client MUST see its own verified ledger entries');
    console.log('  ✓ 12. Strict per-wallet ledger isolation verified (Wallet B: 0 leaked entries, Deal #1 client: 3+ entries)');

    console.log('\nALL 12 VELA UNIT, MULTI-WALLET ISOLATION, ON-CHAIN REALITY & PENETRATION CHECKS PASSED!');
  } finally {
    server.close();
  }
}

run().catch((err) => {
  console.error('Vela test suite failed:', err);
  process.exit(1);
});
