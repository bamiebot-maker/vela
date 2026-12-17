import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import deploymentData from '../src/lib/deployment.json' with { type: 'json' };
import { createVelaApp } from './index.js';
import { velaStore } from './store.js';

async function run() {
  process.env.VELA_EPHEMERAL = '1';
  velaStore.resetForTest();
  const app = createVelaApp();
  const server = app.listen(0);
  const { port } = server.address() as AddressInfo;
  const base = `http://127.0.0.1:${port}`;

  try {
    console.log('Running Vela Production E2E & On-Chain Verification Suite...');

    // 1. Health endpoint connects live to Stellar Testnet Soroban RPC
    const health = await fetch(`${base}/api/health`).then((r) => r.json());
    assert.equal(health.ok, true);
    assert.equal(health.contractId, deploymentData.contractId);
    assert.equal(health.rpcConnected, true, 'Must connect live to Stellar Soroban RPC');
    assert.ok(typeof health.latestLedger === 'number' && health.latestLedger > 0, 'Must return live Stellar ledger');
    console.log(`  ✓ 1. Live Stellar RPC connected (ledger #${health.latestLedger}, contract ${health.contractId.slice(0, 8)}…)`);

    // 2. Live market rates endpoint returns real XLM/USD + global FX
    const rates = await fetch(`${base}/api/rates`).then((r) => r.json());
    assert.ok(rates.xlmUsd > 0.01 && rates.xlmUsd < 100, 'XLM/USD must be a valid positive price');
    assert.ok(rates.fx.EUR.perUsd > 0 && rates.fx.NGN.perUsd > 100, 'Global FX rates must be populated');
    console.log(`  ✓ 2. Live market rates verified (1 XLM = $${rates.xlmUsd}, source: ${rates.priceSource})`);

    // 3. Ledger returns verified on-chain deployment transactions
    const ledger = await fetch(`${base}/api/ledger`).then((r) => r.json());
    assert.ok(Array.isArray(ledger.entries) && ledger.entries.length >= 3, 'Must contain verified deployment txs');
    console.log(`  ✓ 3. Shared cloud ledger returned ${ledger.entries.length} verified Soroban transactions`);

    // 4. SECURITY: Submitting a forged / non-existent Stellar txHash MUST be rejected with 400!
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
    assert.equal(forgedRes.status, 400, 'Forged txHash MUST be rejected by on-chain Soroban RPC verification');
    console.log('  ✓ 4. Forged/unconfirmed txHash strictly rejected (400 Bad Request)');

    // 5. Submitting a REAL confirmed Stellar Testnet txHash passes live RPC verification (201)
    const realTx = deploymentData.transactions.releaseMilestone;
    const realRes = await fetch(`${base}/api/ledger`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        dealId: 1,
        action: 'release_milestone',
        label: 'Verified Atomic 3-Way Split',
        amountXlm: 100,
        txHash: realTx,
        splitsCount: 3,
      }),
    });
    assert.equal(realRes.status, 201, 'Real confirmed Stellar Testnet txHash must verify and return 201');
    const realData = await realRes.json();
    assert.equal(realData.entry.verifiedOnChain, true);
    assert.ok(realData.entry.ledgerSequence > 0, 'Must attach real Stellar ledger sequence');
    console.log(`  ✓ 5. Real Testnet txHash verified live on Stellar RPC (ledger #${realData.entry.ledgerSequence})`);

    console.log('\nALL 5 VELA PRODUCTION E2E & ON-CHAIN SECURITY CHECKS PASSED!');
  } finally {
    server.close();
  }
}

run().catch((err) => {
  console.error('Vela E2E failed:', err);
  process.exit(1);
});
