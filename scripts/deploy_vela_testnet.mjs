import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  Address,
  Asset,
  Contract,
  Keypair,
  Networks,
  Operation,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  xdr,
} from '@stellar/stellar-sdk';

const RPC_URL = 'https://soroban-testnet.stellar.org';
const HORIZON_FRIENDBOT = 'https://friendbot.stellar.org';
const WASM_PATH = path.resolve(
  'contracts/vela_escrow/target/wasm32v1-none/release/vela_escrow.wasm'
);
const OUT_DEPLOYMENT = path.resolve('src/lib/deployment.json');

const server = new rpc.Server(RPC_URL);

async function fundFriendbot(publicKey) {
  const res = await fetch(`${HORIZON_FRIENDBOT}?addr=${encodeURIComponent(publicKey)}`);
  if (!res.ok) {
    const txt = await res.text();
    if (!txt.includes('createAccountAlreadyExist')) {
      throw new Error(`Friendbot failed for ${publicKey}: ${txt}`);
    }
  }
}

async function submitAndWait(tx, signer) {
  const prepared = await server.prepareTransaction(tx);
  prepared.sign(signer);
  const sent = await server.sendTransaction(prepared);
  if (sent.status === 'ERROR') {
    throw new Error(`sendTransaction ERROR: ${JSON.stringify(sent.errorResult)}`);
  }
  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 1500));
    const got = await server.getTransaction(sent.hash);
    if (got.status === 'SUCCESS') {
      return { hash: sent.hash, result: got };
    }
    if (got.status === 'FAILED') {
      throw new Error(`Transaction FAILED (${sent.hash}): ${JSON.stringify(got)}`);
    }
  }
  throw new Error(`Timed out waiting for tx ${sent.hash}`);
}

async function main() {
  if (!fs.existsSync(WASM_PATH)) {
    throw new Error(`WASM not found at ${WASM_PATH}. Run cargo build --target wasm32v1-none --release first.`);
  }
  const wasmBytes = fs.readFileSync(WASM_PATH);
  console.log(`Loaded vela_escrow.wasm (${wasmBytes.length} bytes)`);

  // 1. Generate & fund real Stellar Testnet accounts via Friendbot
  const deployer = Keypair.random();
  const arbitrator = Keypair.random();
  const lead = Keypair.random();
  const designer = Keypair.random();
  const reserve = Keypair.random();

  console.log('Funding 5 fresh Stellar Testnet accounts via Friendbot...');
  await Promise.all([
    fundFriendbot(deployer.publicKey()),
    fundFriendbot(arbitrator.publicKey()),
    fundFriendbot(lead.publicKey()),
    fundFriendbot(designer.publicKey()),
    fundFriendbot(reserve.publicKey()),
  ]);
  console.log('  ✓ All 5 accounts funded on Stellar Testnet!');

  // 2. Upload WASM to Stellar Testnet
  let account = await server.getAccount(deployer.publicKey());
  const uploadTx = new TransactionBuilder(account, {
    fee: '100000',
    networkPassphrase: Networks.TESTNET,
  })
    .addOperation(Operation.uploadContractWasm({ wasm: wasmBytes }))
    .setTimeout(60)
    .build();
  const uploadRes = await submitAndWait(uploadTx, deployer);
  const wasmHashBuf = crypto.createHash('sha256').update(wasmBytes).digest();
  const wasmHashHex = wasmHashBuf.toString('hex');
  console.log(`  ✓ Uploaded WASM! tx=${uploadRes.hash} wasmHash=${wasmHashHex}`);

  // 3. Create Contract Instance on Stellar Testnet
  account = await server.getAccount(deployer.publicKey());
  const createTx = new TransactionBuilder(account, {
    fee: '100000',
    networkPassphrase: Networks.TESTNET,
  })
    .addOperation(
      Operation.createCustomContract({
        address: Address.fromString(deployer.publicKey()),
        wasmHash: wasmHashBuf,
      })
    )
    .setTimeout(60)
    .build();
  const createRes = await submitAndWait(createTx, deployer);
  const contractId = Address.fromScVal(createRes.result.returnValue).toString();
  console.log(`  ✓ Deployed VelaEscrowContract! contractId=${contractId} tx=${createRes.hash}`);

  // Native XLM Stellar Asset Contract (SAC) on Testnet
  const nativeXlmSac = Asset.native().contractId(Networks.TESTNET);
  const contract = new Contract(contractId);

  // 4. Real On-Chain create_deal (2 milestones, 3-way atomic waterfall: 50% / 30% / 20%)
  const splitsScVal = xdr.ScVal.scvVec([
    xdr.ScVal.scvMap([
      new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol('bps'), val: nativeToScVal(5000, { type: 'u32' }) }),
      new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol('label'), val: nativeToScVal('Lead Engineer', { type: 'string' }) }),
      new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol('recipient'), val: Address.fromString(lead.publicKey()).toScVal() }),
    ]),
    xdr.ScVal.scvMap([
      new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol('bps'), val: nativeToScVal(3000, { type: 'u32' }) }),
      new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol('label'), val: nativeToScVal('Product Designer', { type: 'string' }) }),
      new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol('recipient'), val: Address.fromString(designer.publicKey()).toScVal() }),
    ]),
    xdr.ScVal.scvMap([
      new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol('bps'), val: nativeToScVal(2000, { type: 'u32' }) }),
      new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol('label'), val: nativeToScVal('Tax & Dollar Reserve', { type: 'string' }) }),
      new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol('recipient'), val: Address.fromString(reserve.publicKey()).toScVal() }),
    ]),
  ]);

  account = await server.getAccount(deployer.publicKey());
  const createDealTx = new TransactionBuilder(account, {
    fee: '200000',
    networkPassphrase: Networks.TESTNET,
  })
    .addOperation(
      contract.call(
        'create_deal',
        Address.fromString(deployer.publicKey()).toScVal(),
        Address.fromString(arbitrator.publicKey()).toScVal(),
        Address.fromString(nativeXlmSac).toScVal(),
        nativeToScVal('Global Product Design Sprint', { type: 'string' }),
        splitsScVal,
        xdr.ScVal.scvVec([
          nativeToScVal('Milestone 1: UX Prototype', { type: 'string' }),
          nativeToScVal('Milestone 2: Production Launch', { type: 'string' }),
        ]),
        xdr.ScVal.scvVec([
          nativeToScVal(100_0000000n, { type: 'i128' }), // 100 XLM
          nativeToScVal(150_0000000n, { type: 'i128' }), // 150 XLM
        ])
      )
    )
    .setTimeout(60)
    .build();
  const dealRes = await submitAndWait(createDealTx, deployer);
  console.log(`  ✓ On-chain create_deal #1! tx=${dealRes.hash}`);

  // 5. Real On-Chain fund_deal (locks 250 XLM into Soroban Escrow Vault)
  account = await server.getAccount(deployer.publicKey());
  const fundTx = new TransactionBuilder(account, {
    fee: '200000',
    networkPassphrase: Networks.TESTNET,
  })
    .addOperation(contract.call('fund_deal', nativeToScVal(1n, { type: 'u64' })))
    .setTimeout(60)
    .build();
  const fundRes = await submitAndWait(fundTx, deployer);
  console.log(`  ✓ On-chain fund_deal #1 (250 XLM locked)! tx=${fundRes.hash}`);

  // 6. Real On-Chain release_milestone #0 (atomically splits 100 XLM -> 50 / 30 / 20 XLM in ONE tx!)
  account = await server.getAccount(deployer.publicKey());
  const relTx = new TransactionBuilder(account, {
    fee: '200000',
    networkPassphrase: Networks.TESTNET,
  })
    .addOperation(
      contract.call(
        'release_milestone',
        nativeToScVal(1n, { type: 'u64' }),
        nativeToScVal(0, { type: 'u32' })
      )
    )
    .setTimeout(60)
    .build();
  const relRes = await submitAndWait(relTx, deployer);
  console.log(`  ✓ On-chain release_milestone #0 (atomic 3-way split 50/30/20 XLM)! tx=${relRes.hash}`);

  const deployment = {
    network: 'testnet',
    rpcUrl: RPC_URL,
    contractId,
    wasmHash: wasmHashHex,
    nativeXlmSac,
    deployedAt: new Date().toISOString(),
    explorerContractUrl: `https://stellar.expert/explorer/testnet/contract/${contractId}`,
    deployerPublicKey: deployer.publicKey(),
    sampleAccounts: {
      client: deployer.publicKey(),
      arbitrator: arbitrator.publicKey(),
      lead: lead.publicKey(),
      designer: designer.publicKey(),
      reserve: reserve.publicKey(),
    },
    transactions: {
      uploadWasm: uploadRes.hash,
      createContract: createRes.hash,
      createDeal: dealRes.hash,
      fundDeal: fundRes.hash,
      releaseMilestone: relRes.hash,
    },
  };

  fs.mkdirSync(path.dirname(OUT_DEPLOYMENT), { recursive: true });
  fs.writeFileSync(OUT_DEPLOYMENT, JSON.stringify(deployment, null, 2));
  console.log(`\nSAVED DEPLOYMENT RECORD TO ${OUT_DEPLOYMENT}`);
}

main().catch((err) => {
  console.error('DEPLOY FAILED:', err);
  process.exit(1);
});
