import fs from 'node:fs';
import path from 'node:path';
import { list, put } from '@vercel/blob';
import deploymentData from '../src/lib/deployment.json' with { type: 'json' };

export interface VerifiedLedgerEntry {
  id: string;
  dealId: number;
  action: 'create_deal' | 'fund_deal' | 'release_milestone' | 'raise_dispute' | 'resolve_dispute';
  label: string;
  amountXlm: number;
  txHash: string;
  network: 'testnet' | 'mainnet';
  verifiedOnChain: boolean;
  ledgerSequence?: number;
  splitsCount?: number;
  timestamp: string;
}

interface PersistedVelaState {
  ledger: VerifiedLedgerEntry[];
}

const BLOB_KEY = 'vela-db/ledger.json';

function seedVerifiedDeploymentTransactions(): VerifiedLedgerEntry[] {
  const txs = deploymentData.transactions;
  const out: VerifiedLedgerEntry[] = [];
  if (txs?.releaseMilestone) {
    out.push({
      id: `tx-${txs.releaseMilestone.slice(0, 10)}`,
      dealId: 1,
      action: 'release_milestone',
      label: 'Milestone 1 Atomic 3-Way Split (50% / 30% / 20%)',
      amountXlm: 100,
      txHash: txs.releaseMilestone,
      network: 'testnet',
      verifiedOnChain: true,
      splitsCount: 3,
      timestamp: deploymentData.deployedAt,
    });
  }
  if (txs?.fundDeal) {
    out.push({
      id: `tx-${txs.fundDeal.slice(0, 10)}`,
      dealId: 1,
      action: 'fund_deal',
      label: 'Locked 250 XLM into Soroban Escrow — Global Product Design Sprint',
      amountXlm: 250,
      txHash: txs.fundDeal,
      network: 'testnet',
      verifiedOnChain: true,
      timestamp: deploymentData.deployedAt,
    });
  }
  if (txs?.createDeal) {
    out.push({
      id: `tx-${txs.createDeal.slice(0, 10)}`,
      dealId: 1,
      action: 'create_deal',
      label: 'Created Escrow Deal #1 on Stellar Testnet',
      amountXlm: 250,
      txHash: txs.createDeal,
      network: 'testnet',
      verifiedOnChain: true,
      timestamp: deploymentData.deployedAt,
    });
  }
  return out;
}

class VelaStore {
  ledger: VerifiedLedgerEntry[] = seedVerifiedDeploymentTransactions();
  private lastLoadMs = 0;
  private localPath: string | null;

  constructor() {
    this.localPath =
      process.env.VELA_EPHEMERAL === '1'
        ? null
        : path.join(process.cwd(), 'data', 'vela-ledger.json');
    if (this.localPath && !this.hasCloudBlob()) {
      this.loadLocal();
    }
  }

  hasCloudBlob(): boolean {
    return Boolean(process.env.BLOB_READ_WRITE_TOKEN) && process.env.VELA_EPHEMERAL !== '1';
  }

  storageMode(): 'vercel_blob_cloud' | 'local_json' | 'ephemeral_memory' {
    if (this.hasCloudBlob()) return 'vercel_blob_cloud';
    if (this.localPath) return 'local_json';
    return 'ephemeral_memory';
  }

  private loadLocal() {
    if (!this.localPath) return;
    try {
      if (!fs.existsSync(this.localPath)) return;
      const raw = JSON.parse(fs.readFileSync(this.localPath, 'utf8')) as Partial<PersistedVelaState>;
      if (Array.isArray(raw.ledger) && raw.ledger.length > 0) {
        this.ledger = raw.ledger;
      }
    } catch {
      // ignore
    }
  }

  async ensureLoaded(force = false): Promise<void> {
    if (!this.hasCloudBlob()) return;
    if (!force && Date.now() - this.lastLoadMs < 2000) return;
    try {
      const { blobs } = await list({ prefix: BLOB_KEY, limit: 5 });
      const match = blobs.find((b) => b.pathname === BLOB_KEY) || blobs[0];
      if (match?.url) {
        const res = await fetch(`${match.url}?t=${Date.now()}`, { cache: 'no-store' });
        if (res.ok) {
          const raw = (await res.json()) as Partial<PersistedVelaState>;
          if (Array.isArray(raw.ledger) && raw.ledger.length > 0) {
            this.ledger = raw.ledger;
          }
        }
      }
      this.lastLoadMs = Date.now();
    } catch {
      // keep in-memory cache
    }
  }

  async addVerifiedEntry(entry: VerifiedLedgerEntry): Promise<VerifiedLedgerEntry[]> {
    await this.ensureLoaded(true);
    if (!this.ledger.some((x) => x.txHash === entry.txHash)) {
      this.ledger = [entry, ...this.ledger].slice(0, 200);
      await this.save();
    }
    return this.ledger;
  }

  async save(): Promise<void> {
    const payload: PersistedVelaState = { ledger: this.ledger };
    if (this.hasCloudBlob()) {
      try {
        await put(BLOB_KEY, JSON.stringify(payload), {
          access: 'public',
          addRandomSuffix: false,
          allowOverwrite: true,
          contentType: 'application/json',
        });
        this.lastLoadMs = Date.now();
        return;
      } catch (err) {
        console.error('Failed to persist Vela ledger to Vercel Blob:', err);
      }
    }
    if (this.localPath) {
      try {
        fs.mkdirSync(path.dirname(this.localPath), { recursive: true });
        fs.writeFileSync(this.localPath, JSON.stringify(payload, null, 2), 'utf8');
      } catch {
        // ignore read-only fs
      }
    }
  }

  resetForTest() {
    this.ledger = seedVerifiedDeploymentTransactions();
    this.lastLoadMs = 0;
  }
}

export const velaStore = new VelaStore();
