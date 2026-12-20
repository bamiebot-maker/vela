import fs from 'node:fs';
import path from 'node:path';
import { list, put } from '@vercel/blob';
import deploymentData from '../src/lib/deployment.json' with { type: 'json' };

export interface VerifiedLedgerEntry {
  id: string;
  dealId: number;
  action: 'create_deal' | 'fund_deal' | 'release_milestone' | 'raise_dispute' | 'resolve_dispute' | 'instant_split';
  label: string;
  amountXlm: number;
  txHash: string;
  network: 'testnet' | 'mainnet';
  verifiedOnChain: boolean;
  ledgerSequence?: number;
  splitsCount?: number;
  actor?: string;
  participants?: string[];
  timestamp: string;
}

export interface VelaUserProfile {
  publicKey: string;
  handle: string;
  displayName: string;
  role: 'Client' | 'Freelancer' | 'Agency' | 'Arbitrator';
  createdAt: string;
  updatedAt: string;
}

interface PersistedVelaState {
  ledger: VerifiedLedgerEntry[];
  profiles: VelaUserProfile[];
}

const BLOB_KEY = 'vela-db/ledger.json';

function seedVerifiedDeploymentTransactions(): VerifiedLedgerEntry[] {
  const txs = deploymentData.transactions;
  const sample = deploymentData.sampleAccounts;
  const participants = [
    sample?.client,
    sample?.arbitrator,
    sample?.lead,
    sample?.designer,
    sample?.reserve,
  ].filter((x): x is string => Boolean(x));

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
      actor: sample?.client,
      participants,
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
      actor: sample?.client,
      participants,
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
      actor: sample?.client,
      participants,
      timestamp: deploymentData.deployedAt,
    });
  }
  return out;
}

class VelaStore {
  ledger: VerifiedLedgerEntry[] = seedVerifiedDeploymentTransactions();
  profiles: VelaUserProfile[] = [];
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
      if (Array.isArray(raw.profiles)) {
        this.profiles = raw.profiles;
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
          if (Array.isArray(raw.profiles)) {
            this.profiles = raw.profiles;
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

  async upsertProfile(input: {
    publicKey: string;
    handle: string;
    displayName: string;
    role: VelaUserProfile['role'];
  }): Promise<{ ok: true; profile: VelaUserProfile } | { ok: false; conflict: string }> {
    await this.ensureLoaded(true);
    const normalizedHandle = input.handle.toLowerCase().replace(/^@+/, '');
    const conflict = this.profiles.find(
      (p) => p.handle === normalizedHandle && p.publicKey !== input.publicKey
    );
    if (conflict) {
      return { ok: false, conflict: `Handle @${normalizedHandle} is already claimed by another wallet.` };
    }
    const now = new Date().toISOString();
    const existingIdx = this.profiles.findIndex((p) => p.publicKey === input.publicKey);
    const profile: VelaUserProfile = {
      publicKey: input.publicKey,
      handle: normalizedHandle,
      displayName: input.displayName,
      role: input.role,
      createdAt: existingIdx >= 0 ? this.profiles[existingIdx].createdAt : now,
      updatedAt: now,
    };
    if (existingIdx >= 0) {
      this.profiles[existingIdx] = profile;
    } else {
      this.profiles = [profile, ...this.profiles].slice(0, 500);
    }
    await this.save();
    return { ok: true, profile };
  }

  async save(): Promise<void> {
    const payload: PersistedVelaState = { ledger: this.ledger, profiles: this.profiles };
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
        console.error('Failed to persist Vela state to Vercel Blob:', err);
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
    this.profiles = [];
    this.lastLoadMs = 0;
  }
}

export const velaStore = new VelaStore();
