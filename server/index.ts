import express from 'express';
import cors from 'cors';
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { StrKey, rpc } from '@stellar/stellar-sdk';
import deploymentData from '../src/lib/deployment.json' with { type: 'json' };
import { getLiveMarketRates } from './rates.js';
import { velaStore, type VerifiedLedgerEntry } from './store.js';

const NETWORK = process.env.STELLAR_NETWORK === 'mainnet' ? 'mainnet' : 'testnet';
const RPC_URL =
  process.env.SOROBAN_RPC_URL ||
  (NETWORK === 'mainnet' ? 'https://mainnet.sorobanrpc.com' : deploymentData.rpcUrl || 'https://soroban-testnet.stellar.org');
const CONTRACT_ID = process.env.VELA_CONTRACT_ID || deploymentData.contractId;

const sorobanServer = new rpc.Server(RPC_URL);

const stellarPublicKeySchema = z
  .string()
  .trim()
  .refine((v) => StrKey.isValidEd25519PublicKey(v), 'Must be a valid Stellar Ed25519 public key (G...)');

const recordLedgerSchema = z.object({
  dealId: z.number().int().nonnegative(),
  action: z.enum(['create_deal', 'fund_deal', 'release_milestone', 'raise_dispute', 'resolve_dispute', 'instant_split']),
  label: z
    .string()
    .trim()
    .min(3)
    .max(180)
    .refine((v) => !/[<>]/.test(v), 'HTML/script characters are not allowed in label'),
  amountXlm: z.number().nonnegative().max(100_000_000),
  txHash: z.string().regex(/^[a-fA-F0-9]{64}$/, 'txHash must be a valid 64-char Stellar transaction hash'),
  splitsCount: z.number().int().positive().max(8).optional(),
  actor: stellarPublicKeySchema.optional(),
  participants: z.array(stellarPublicKeySchema).max(12).optional(),
});

const upsertProfileSchema = z.object({
  publicKey: stellarPublicKeySchema,
  handle: z
    .string()
    .trim()
    .transform((v) => v.toLowerCase().replace(/^@+/, ''))
    .refine((v) => /^[a-z0-9_]{3,20}$/.test(v), 'Handle must be 3–20 lowercase letters, numbers, or underscores'),
  displayName: z
    .string()
    .trim()
    .min(2)
    .max(60)
    .refine((v) => !/[<>]/.test(v), 'HTML/script characters are not allowed in display name'),
  role: z.enum(['Client', 'Freelancer', 'Agency', 'Arbitrator']).default('Client'),
});

// Simple sliding-window IP rate limiter for write routes (anti-DoS / DB flood guard)
const writeBuckets = new Map<string, { count: number; resetAt: number }>();
function checkRateLimit(ip: string, limit = 30, windowMs = 60_000): boolean {
  const now = Date.now();
  const cur = writeBuckets.get(ip);
  if (!cur || now > cur.resetAt) {
    writeBuckets.set(ip, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (cur.count >= limit) return false;
  cur.count += 1;
  return true;
}

export function createVelaApp() {
  const app = express();
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });
  app.use(cors());
  app.use(express.json({ limit: '256kb' }));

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
      registeredProfiles: velaStore.profiles.length,
      xlmUsd: rates.xlmUsd,
      priceSource: rates.priceSource,
    });
  });

  app.get('/api/rates', async (_req, res) => {
    const rates = await getLiveMarketRates();
    res.json(rates);
  });

  // Public wallet directory so Wallet A can discover Wallet B by @handle for real P2P escrow splits
  app.get('/api/profiles', async (_req, res) => {
    await velaStore.ensureLoaded();
    res.json({
      network: NETWORK,
      storage: velaStore.storageMode(),
      profiles: velaStore.profiles,
    });
  });

  app.get('/api/profiles/:keyOrHandle', async (req, res) => {
    await velaStore.ensureLoaded();
    const raw = String(req.params.keyOrHandle || '').trim();
    const lower = raw.toLowerCase().replace(/^@+/, '');
    const profile = velaStore.profiles.find(
      (p) => p.publicKey === raw || p.handle === lower
    );
    if (!profile) {
      res.status(404).json({ error: 'Profile not found' });
      return;
    }
    res.json({ profile });
  });

  app.post('/api/profiles', async (req, res) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkRateLimit(ip)) {
      res.status(429).json({ error: 'Too many requests. Please wait a moment and try again.' });
      return;
    }
    const parsed = upsertProfileSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid profile payload', issues: parsed.error.issues });
      return;
    }
    const result = await velaStore.upsertProfile(parsed.data);
    if (!result.ok) {
      res.status(409).json({ error: result.conflict });
      return;
    }
    res.status(200).json({ profile: result.profile, profiles: velaStore.profiles });
  });

  app.get('/api/ledger', async (req, res) => {
    await velaStore.ensureLoaded();
    const wallet = typeof req.query.wallet === 'string' ? req.query.wallet.trim() : '';
    const entries = wallet
      ? velaStore.ledger.filter(
          (e) => e.actor === wallet || (Array.isArray(e.participants) && e.participants.includes(wallet))
        )
      : velaStore.ledger;
    res.json({
      network: NETWORK,
      contractId: CONTRACT_ID,
      storage: velaStore.storageMode(),
      wallet: wallet || null,
      entries,
    });
  });

  // Strictly verifies the txHash against live Stellar Soroban RPC before persisting!
  app.post('/api/ledger', async (req, res) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkRateLimit(ip)) {
      res.status(429).json({ error: 'Too many requests. Please wait a moment and try again.' });
      return;
    }

    const parsed = recordLedgerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid transaction record payload', issues: parsed.error.issues });
      return;
    }

    const { txHash, dealId, action, label, amountXlm, splitsCount, actor, participants } = parsed.data;
    const normalizedHash = txHash.toLowerCase();

    await velaStore.ensureLoaded(true);
    const existing = velaStore.ledger.find((e) => e.txHash.toLowerCase() === normalizedHash);
    if (existing) {
      if (existing.amountXlm !== amountXlm || existing.action !== action) {
        res.status(409).json({
          error: 'Transaction hash is already recorded with different verified parameters (tamper blocked).',
        });
        return;
      }
      res.status(200).json({ entry: existing, entries: velaStore.ledger, alreadyRecorded: true });
      return;
    }

    let ledgerSequence: number | undefined;
    if (action === 'instant_split') {
      try {
        const horizonBase =
          NETWORK === 'mainnet' ? 'https://horizon.stellar.org' : 'https://horizon-testnet.stellar.org';
        const hRes = await fetch(`${horizonBase}/transactions/${normalizedHash}`);
        if (!hRes.ok) {
          res.status(400).json({ error: `Transaction ${normalizedHash.slice(0, 10)}… not found on Stellar ${NETWORK} Horizon.` });
          return;
        }
        const hData = (await hRes.json()) as { successful?: boolean; ledger?: number };
        if (!hData.successful) {
          res.status(400).json({ error: `Transaction ${normalizedHash.slice(0, 10)}… did not succeed on Stellar Horizon.` });
          return;
        }
        ledgerSequence = hData.ledger;
      } catch {
        res.status(400).json({ error: 'Unable to verify instant split transaction on Stellar Horizon.' });
        return;
      }
    } else {
      try {
        const txInfo = await sorobanServer.getTransaction(normalizedHash);
        if (txInfo.status === 'SUCCESS') {
          const hasSorobanMeta = Boolean(txInfo.resultMetaXdr || txInfo.returnValue);
          if (!hasSorobanMeta) {
            res.status(403).json({
              error: 'Transaction is not a valid Soroban smart contract invocation.',
            });
            return;
          }
          ledgerSequence = txInfo.ledger;
        } else if (txInfo.status === 'NOT_FOUND') {
          // Soroban RPC retains ~7 days of tx history; fall back to Horizon full history
          const horizonBase =
            NETWORK === 'mainnet' ? 'https://horizon.stellar.org' : 'https://horizon-testnet.stellar.org';
          const hRes = await fetch(`${horizonBase}/transactions/${normalizedHash}`);
          if (!hRes.ok) {
            res.status(400).json({
              error: `Transaction ${normalizedHash.slice(0, 10)}… is not confirmed on Stellar ${NETWORK}.`,
            });
            return;
          }
          const hData = (await hRes.json()) as { successful?: boolean; ledger?: number };
          if (!hData.successful) {
            res.status(400).json({
              error: `Transaction ${normalizedHash.slice(0, 10)}… did not succeed on Stellar ${NETWORK}.`,
            });
            return;
          }
          ledgerSequence = Number(hData.ledger || 0);
        } else {
          res.status(400).json({
            error: `Transaction ${normalizedHash.slice(0, 10)}… is not confirmed as SUCCESS on Stellar ${NETWORK} RPC (status: ${txInfo.status}).`,
          });
          return;
        }
      } catch {
        res.status(400).json({
          error: 'Unable to verify transaction hash on Stellar Soroban RPC.',
        });
        return;
      }
    }

    const entry: VerifiedLedgerEntry = {
      id: `tx-${normalizedHash.slice(0, 10)}`,
      dealId,
      action,
      label,
      amountXlm,
      txHash: normalizedHash,
      network: NETWORK,
      verifiedOnChain: true,
      ledgerSequence,
      splitsCount,
      actor,
      participants,
      timestamp: new Date().toISOString(),
    };

    const entries = await velaStore.addVerifiedEntry(entry);
    res.status(201).json({ entry, entries });
  });

  // ==================== PAYSTACK LIVE NIGERIAN BANK & NUBAN RESOLVER ====================
  app.get('/api/paystack/banks', async (_req, res) => {
    const key = (process.env.PAYSTACK_SECRET_KEY || '').trim();
    try {
      const headers: Record<string, string> = {};
      if (key) headers.Authorization = `Bearer ${key}`;
      const r = await fetch('https://api.paystack.co/bank?country=nigeria&perPage=100', { headers });
      const data = (await r.json().catch(() => ({}))) as {
        status?: boolean;
        message?: string;
        data?: Array<{ name: string; code: string }>;
      };
      if (!r.ok || !Array.isArray(data.data)) {
        res.status(502).json({ error: data.message || 'Could not load Nigerian banks from Paystack.' });
        return;
      }
      const banks = data.data
        .filter((b) => b.name && b.code)
        .map((b) => ({ name: b.name, code: b.code }));
      res.json({ banks, paystackConfigured: Boolean(key) });
    } catch {
      res.status(502).json({ error: 'Unable to reach Paystack bank directory right now.' });
    }
  });

  app.get('/api/paystack/resolve', async (req, res) => {
    const key = (process.env.PAYSTACK_SECRET_KEY || '').trim();
    if (!key) {
      res.status(503).json({
        code: 'PAYSTACK_KEY_MISSING',
        error:
          'PAYSTACK_SECRET_KEY is not configured yet. Add your Paystack Test Secret Key (sk_test_...) in Vercel Environment Variables to resolve live NUBAN account names.',
      });
      return;
    }

    const accountNumber = String(req.query.account_number || '').replace(/\D/g, '');
    const bankCode = String(req.query.bank_code || '').trim();
    if (accountNumber.length !== 10 || !bankCode) {
      res.status(400).json({ error: 'Enter a valid 10-digit NUBAN account number and select a bank.' });
      return;
    }

    try {
      const r = await fetch(
        `https://api.paystack.co/bank/resolve?account_number=${encodeURIComponent(accountNumber)}&bank_code=${encodeURIComponent(bankCode)}`,
        { headers: { Authorization: `Bearer ${key}` } }
      );
      const data = (await r.json().catch(() => ({}))) as {
        status?: boolean;
        message?: string;
        data?: { account_number?: string; account_name?: string };
      };
      if (!r.ok || !data.status || !data.data?.account_name) {
        res.status(400).json({
          error: data.message || 'Could not verify this account number with the selected bank.',
        });
        return;
      }
      res.json({
        accountNumber: data.data.account_number || accountNumber,
        accountName: data.data.account_name,
        bankCode,
      });
    } catch {
      res.status(502).json({ error: 'Unable to reach Paystack NUBAN resolver right now.' });
    }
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
