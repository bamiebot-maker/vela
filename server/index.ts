import express from 'express';
import cors from 'cors';
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { rpc } from '@stellar/stellar-sdk';
import deploymentData from '../src/lib/deployment.json' with { type: 'json' };
import { getLiveMarketRates } from './rates.js';
import { velaStore, type VerifiedLedgerEntry } from './store.js';

const NETWORK = process.env.STELLAR_NETWORK === 'mainnet' ? 'mainnet' : 'testnet';
const RPC_URL =
  process.env.SOROBAN_RPC_URL ||
  (NETWORK === 'mainnet' ? 'https://mainnet.sorobanrpc.com' : deploymentData.rpcUrl || 'https://soroban-testnet.stellar.org');
const CONTRACT_ID = process.env.VELA_CONTRACT_ID || deploymentData.contractId;

const sorobanServer = new rpc.Server(RPC_URL);

const recordLedgerSchema = z.object({
  dealId: z.number().int().positive(),
  action: z.enum(['create_deal', 'fund_deal', 'release_milestone', 'raise_dispute', 'resolve_dispute']),
  label: z.string().min(3).max(180),
  amountXlm: z.number().nonnegative(),
  txHash: z.string().regex(/^[a-fA-F0-9]{64}$/, 'txHash must be a valid 64-char Stellar transaction hash'),
  splitsCount: z.number().int().positive().max(8).optional(),
});

export function createVelaApp() {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', async (_req, res) => {
    await velaStore.ensureLoaded();
    let latestLedger: number | null = null;
    let rpcConnected = false;
    try {
      const l = await sorobanServer.getLatestLedger();
      latestLedger = l.sequence;
      rpcConnected = true;
    } catch {
      rpcConnected = false;
    }
    const rates = await getLiveMarketRates();
    res.json({
      ok: true,
      service: 'vela-stellar-escrow',
      network: NETWORK,
      contractId: CONTRACT_ID,
      rpcConnected,
      latestLedger,
      storage: velaStore.storageMode(),
      verifiedTransactions: velaStore.ledger.length,
      xlmUsd: rates.xlmUsd,
      priceSource: rates.priceSource,
    });
  });

  app.get('/api/rates', async (_req, res) => {
    const rates = await getLiveMarketRates();
    res.json(rates);
  });

  app.get('/api/ledger', async (_req, res) => {
    await velaStore.ensureLoaded();
    res.json({
      network: NETWORK,
      contractId: CONTRACT_ID,
      storage: velaStore.storageMode(),
      entries: velaStore.ledger,
    });
  });

  // Strictly verifies the txHash against live Stellar Soroban RPC before persisting!
  app.post('/api/ledger', async (req, res) => {
    const parsed = recordLedgerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid transaction record payload', issues: parsed.error.issues });
      return;
    }

    const { txHash, dealId, action, label, amountXlm, splitsCount } = parsed.data;
    let ledgerSequence: number | undefined;
    try {
      const txInfo = await sorobanServer.getTransaction(txHash);
      if (txInfo.status !== 'SUCCESS') {
        res.status(400).json({
          error: `Transaction ${txHash.slice(0, 10)}… is not confirmed as SUCCESS on Stellar ${NETWORK} RPC (status: ${txInfo.status}).`,
        });
        return;
      }
      ledgerSequence = txInfo.ledger;
    } catch {
      res.status(400).json({
        error: 'Unable to verify transaction hash on Stellar Soroban RPC.',
      });
      return;
    }

    const entry: VerifiedLedgerEntry = {
      id: `tx-${txHash.slice(0, 10)}`,
      dealId,
      action,
      label,
      amountXlm,
      txHash,
      network: NETWORK,
      verifiedOnChain: true,
      ledgerSequence,
      splitsCount,
      timestamp: new Date().toISOString(),
    };

    const entries = await velaStore.addVerifiedEntry(entry);
    res.status(201).json({ entry, entries });
  });

  if (!process.env.VERCEL) {
    const distDir = path.join(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get(/^(?!\/api).*/, (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  return app;
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) ===
    path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));

if (isMain) {
  const port = Number(process.env.PORT || 4250);
  const app = createVelaApp();
  app.listen(port, () => {
    console.log(`Vela Stellar API listening on http://localhost:${port}`);
  });
}
