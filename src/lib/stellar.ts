import {
  Address,
  Asset,
  Contract,
  Horizon,
  Keypair,
  Memo,
  Networks,
  Operation,
  StrKey,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from '@stellar/stellar-sdk';
import {
  getNetwork as freighterGetNetwork,
  isConnected as freighterIsConnected,
  requestAccess as freighterRequestAccess,
  signTransaction as freighterSignTransaction,
} from '@stellar/freighter-api';
import {
  connectWithWalletKit,
  disconnectWalletKit,
  signXdrWithWalletKit,
} from './walletKit';
import deploymentData from './deployment.json';

export const ACTIVE_NETWORK =
  import.meta.env.VITE_STELLAR_NETWORK === 'mainnet' ? 'mainnet' : 'testnet';
export const NETWORK_PASSPHRASE =
  ACTIVE_NETWORK === 'mainnet' ? Networks.PUBLIC : Networks.TESTNET;
export const HORIZON_URL =
  ACTIVE_NETWORK === 'mainnet'
    ? 'https://horizon.stellar.org'
    : 'https://horizon-testnet.stellar.org';
export const horizonServer = new Horizon.Server(HORIZON_URL);
export const STELLAR_TESTNET_RPC =
  import.meta.env.VITE_SOROBAN_RPC_URL ||
  (ACTIVE_NETWORK === 'mainnet'
    ? 'https://mainnet.sorobanrpc.com'
    : deploymentData.rpcUrl || 'https://soroban-testnet.stellar.org');
export const VELA_CONTRACT_ID =
  import.meta.env.VITE_VELA_CONTRACT_ID || deploymentData.contractId;
export const NATIVE_XLM_SAC =
  deploymentData.nativeXlmSac || Asset.native().contractId(NETWORK_PASSPHRASE);
export const CIRCLE_USDC_TESTNET_SAC =
  'CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA';
export const CIRCLE_USDC_ISSUER =
  ACTIVE_NETWORK === 'mainnet'
    ? 'GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN'
    : 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5';
export const USDC_ASSET = new Asset('USDC', CIRCLE_USDC_ISSUER);
export type PayoutAssetCode = 'XLM' | 'USDC';

export const sorobanRpc = new rpc.Server(STELLAR_TESTNET_RPC);

export interface SplitRecipientModel {
  recipient: string;
  label: string;
  bps: number; // out of 10,000
}

export interface MilestoneModel {
  title: string;
  amountXlm: number;
  released: boolean;
  releasedAt: number;
}

export interface DealModel {
  id: number;
  title: string;
  client: string;
  arbitrator: string;
  token: string;
  totalAmountXlm: number;
  releasedAmountXlm: number;
  status: 'Unfunded' | 'Funded' | 'Completed' | 'Disputed' | 'Refunded';
  createdAt: number;
  splits: SplitRecipientModel[];
  milestones: MilestoneModel[];
  txHashes?: Record<string, string>;
}

export interface VelaWalletSession {
  publicKey: string;
  secretKey?: string; // only present for 1-click Friendbot Testnet demo wallets
  mode: 'friendbot_testnet' | 'freighter' | 'wallet_kit';
  walletId?: string;
  balanceXlm: number;
}

const SESSION_KEY = 'vela_stellar_session_v1';
const TX_LOG_KEY = 'vela_stellar_tx_log_v1';

export interface TxLogEntry {
  id: string;
  dealId: number;
  action: 'create_deal' | 'fund_deal' | 'release_milestone' | 'raise_dispute' | 'resolve_dispute' | 'instant_split';
  label: string;
  amountXlm: number;
  txHash: string;
  timestamp: string;
  splitsCount?: number;
  actor?: string;
  participants?: string[];
}

export interface VelaUserProfile {
  publicKey: string;
  handle: string;
  displayName: string;
  role: 'Client' | 'Freelancer' | 'Agency' | 'Arbitrator';
  createdAt: string;
  updatedAt: string;
}

export function isValidStellarPublicKey(addr: string): boolean {
  try {
    return StrKey.isValidEd25519PublicKey((addr || '').trim());
  } catch {
    return false;
  }
}

export function loadTxLog(): TxLogEntry[] {
  try {
    const raw = localStorage.getItem(TX_LOG_KEY);
    if (raw) return JSON.parse(raw) as TxLogEntry[];
  } catch {
    // ignore
  }
  return [];
}

export function appendTxLog(entry: TxLogEntry): TxLogEntry[] {
  const next = [entry, ...loadTxLog()].slice(0, 40);
  try {
    localStorage.setItem(TX_LOG_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function loadSavedSession(): VelaWalletSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as VelaWalletSession) : null;
  } catch {
    return null;
  }
}

export function saveSession(session: VelaWalletSession | null) {
  try {
    if (!session) localStorage.removeItem(SESSION_KEY);
    else localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    // ignore
  }
}

export async function fetchHorizonBalances(publicKey: string): Promise<{
  balanceXlm: number;
  balanceUsdc: number;
  hasUsdcTrustline: boolean;
}> {
  try {
    const res = await fetch(`${HORIZON_URL}/accounts/${publicKey}`);
    if (!res.ok) return { balanceXlm: 0, balanceUsdc: 0, hasUsdcTrustline: false };
    const data = (await res.json()) as {
      balances?: Array<{ asset_type: string; asset_code?: string; asset_issuer?: string; balance: string }>;
    };
    const native = data.balances?.find((b) => b.asset_type === 'native');
    const usdc = data.balances?.find(
      (b) => b.asset_code === 'USDC' && b.asset_issuer === CIRCLE_USDC_ISSUER
    );
    return {
      balanceXlm: native ? Number(Number(native.balance).toFixed(2)) : 0,
      balanceUsdc: usdc ? Number(Number(usdc.balance).toFixed(2)) : 0,
      hasUsdcTrustline: Boolean(usdc),
    };
  } catch {
    return { balanceXlm: 0, balanceUsdc: 0, hasUsdcTrustline: false };
  }
}

export async function fetchHorizonXlmBalance(publicKey: string): Promise<number> {
  const b = await fetchHorizonBalances(publicKey);
  return b.balanceXlm;
}

export async function enableUsdcTrustlineOnChain(
  session: VelaWalletSession
): Promise<{ txHash: string }> {
  if (!session?.publicKey) {
    throw new Error('Connect your Stellar wallet first.');
  }
  const sourceAccount = await horizonServer.loadAccount(session.publicKey);
  const fee = await horizonServer.fetchBaseFee();
  const tx = new TransactionBuilder(sourceAccount, {
    fee: String(Math.max(fee, 1000)),
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(Operation.changeTrust({ asset: USDC_ASSET }))
    .setTimeout(60)
    .build();

  let signedTx: ReturnType<typeof TransactionBuilder.fromXDR> = tx;
  if (session.mode === 'friendbot_testnet' && session.secretKey) {
    tx.sign(Keypair.fromSecret(session.secretKey));
  } else if (session.mode === 'wallet_kit') {
    const signedXdr = await signXdrWithWalletKit(
      tx.toXDR(),
      NETWORK_PASSPHRASE,
      session.walletId,
      session.publicKey
    );
    signedTx = TransactionBuilder.fromXDR(signedXdr, NETWORK_PASSPHRASE);
  } else {
    const signed = await freighterSignTransaction(tx.toXDR(), {
      networkPassphrase: NETWORK_PASSPHRASE,
    });
    if (signed?.error || !signed?.signedTxXdr) {
      throw new Error(signed?.error || 'USDC trustline signature cancelled in Freighter.');
    }
    signedTx = TransactionBuilder.fromXDR(signed.signedTxXdr, NETWORK_PASSPHRASE);
  }

  const result = await horizonServer.submitTransaction(signedTx);
  return { txHash: result.hash };
}

export async function fundConnectedTestnetWallet(publicKey: string): Promise<number> {
  if (ACTIVE_NETWORK !== 'testnet') {
    throw new Error('Friendbot faucet is only available on Stellar Testnet.');
  }
  if (!isValidStellarPublicKey(publicKey)) {
    throw new Error('Connect a valid Stellar wallet first before requesting Testnet XLM.');
  }
  const res = await fetch(`https://friendbot.stellar.org?addr=${encodeURIComponent(publicKey)}`);
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    if (body.includes('createAccountAlreadyExist')) {
      throw new Error('This connected Testnet wallet was already funded by Friendbot.');
    }
    throw new Error('Stellar Friendbot could not fund this wallet right now. Try again shortly.');
  }
  return fetchHorizonXlmBalance(publicKey);
}

/**
 * Executes a real native Stellar multi-operation payment (1 to N recipients)
 * directly to each recipient's real Stellar wallet (Freighter, Lobstr, Albedo, etc.).
 * Automatically uses `createAccount` if a recipient wallet is brand-new/unfunded (>= 1 XLM).
 */
export async function sendInstantSplitOnChain(
  session: VelaWalletSession,
  params: {
    memo?: string;
    assetCode?: PayoutAssetCode;
    recipients: Array<{ label: string; recipient: string; amountXlm: number }>;
  }
): Promise<{ txHash: string; totalXlm: number; assetCode: PayoutAssetCode }> {
  const assetCode: PayoutAssetCode = params.assetCode === 'USDC' ? 'USDC' : 'XLM';
  const activeAsset = assetCode === 'USDC' ? USDC_ASSET : Asset.native();
  if (!session?.publicKey) {
    throw new Error('Connect your Stellar wallet first.');
  }
  if (!params.recipients.length) {
    throw new Error('Add at least one recipient.');
  }

  let sourceAccount;
  try {
    sourceAccount = await horizonServer.loadAccount(session.publicKey);
  } catch {
    throw new Error(
      'Your connected Stellar Testnet wallet is unfunded (0 XLM). Click "Fund Connected Wallet (10,000 Testnet XLM)" first.'
    );
  }

  const fee = await horizonServer.fetchBaseFee();
  const builder = new TransactionBuilder(sourceAccount, {
    fee: String(Math.max(fee, 1000)),
    networkPassphrase: NETWORK_PASSPHRASE,
  });

  if (params.memo && params.memo.trim()) {
    builder.addMemo(Memo.text(params.memo.trim().slice(0, 28)));
  }

  let totalXlm = 0;
  for (const r of params.recipients) {
    const dest = r.recipient.trim();
    if (!isValidStellarPublicKey(dest)) {
      throw new Error(`Invalid Stellar address for "${r.label || dest}".`);
    }
    if (!Number.isFinite(r.amountXlm) || r.amountXlm <= 0) {
      throw new Error(`Amount for "${r.label || dest}" must be greater than 0 ${assetCode}.`);
    }
    const amtStr = r.amountXlm.toFixed(7);
    totalXlm += r.amountXlm;

    let destAccount: Horizon.AccountResponse | null = null;
    try {
      destAccount = await horizonServer.loadAccount(dest);
    } catch {
      destAccount = null;
    }

    if (assetCode === 'USDC') {
      if (!destAccount) {
        throw new Error(
          `Recipient "${r.label || dest.slice(0, 6)}" is not activated on Stellar yet. Fund with XLM and enable USDC trustline first.`
        );
      }
      const hasUsdc = destAccount.balances.some(
        (b) =>
          'asset_code' in b &&
          b.asset_code === 'USDC' &&
          'asset_issuer' in b &&
          b.asset_issuer === CIRCLE_USDC_ISSUER
      );
      if (!hasUsdc) {
        throw new Error(
          `Recipient "${r.label || dest.slice(0, 6)}" has not enabled a Testnet USDC trustline yet. They can enable it in 1 click inside Vela.`
        );
      }
      builder.addOperation(
        Operation.payment({
          destination: dest,
          asset: activeAsset,
          amount: amtStr,
        })
      );
    } else if (destAccount) {
      builder.addOperation(
        Operation.payment({
          destination: dest,
          asset: Asset.native(),
          amount: amtStr,
        })
      );
    } else {
      if (r.amountXlm < 1) {
        throw new Error(
          `Recipient "${r.label || dest.slice(0, 6)}" is an unfunded Stellar account — send at least 1 XLM to activate their wallet.`
        );
      }
      builder.addOperation(
        Operation.createAccount({
          destination: dest,
          startingBalance: amtStr,
        })
      );
    }
  }

  const tx = builder.setTimeout(60).build();
  let signedTx: ReturnType<typeof TransactionBuilder.fromXDR> = tx;

  if (session.mode === 'friendbot_testnet' && session.secretKey) {
    tx.sign(Keypair.fromSecret(session.secretKey));
  } else if (session.mode === 'wallet_kit') {
    const signedXdr = await signXdrWithWalletKit(
      tx.toXDR(),
      NETWORK_PASSPHRASE,
      session.walletId,
      session.publicKey
    );
    signedTx = TransactionBuilder.fromXDR(signedXdr, NETWORK_PASSPHRASE);
  } else {
    const signed = await freighterSignTransaction(tx.toXDR(), {
      networkPassphrase: NETWORK_PASSPHRASE,
    });
    if (signed?.error || !signed?.signedTxXdr) {
      throw new Error(signed?.error || 'Transaction signature cancelled in Freighter.');
    }
    signedTx = TransactionBuilder.fromXDR(signed.signedTxXdr, NETWORK_PASSPHRASE);
  }

  const result = await horizonServer.submitTransaction(signedTx);
  return {
    txHash: result.hash,
    totalXlm: Number(totalXlm.toFixed(2)),
    assetCode,
  };
}

export async function createFundedTestnetWallet(): Promise<VelaWalletSession> {
  const kp = Keypair.random();
  const res = await fetch(`https://friendbot.stellar.org?addr=${encodeURIComponent(kp.publicKey())}`);
  if (!res.ok) {
    throw new Error('Stellar Testnet Friendbot failed to fund the new wallet.');
  }
  const balanceXlm = await fetchHorizonXlmBalance(kp.publicKey());
  const session: VelaWalletSession = {
    publicKey: kp.publicKey(),
    secretKey: kp.secret(),
    mode: 'friendbot_testnet',
    balanceXlm: balanceXlm || 10000,
  };
  saveSession(session);
  return session;
}

export async function importTestnetSecretWallet(secretKey: string): Promise<VelaWalletSession> {
  const trimmed = secretKey.trim();
  let kp: Keypair;
  try {
    kp = Keypair.fromSecret(trimmed);
  } catch {
    throw new Error('Invalid Stellar secret key. It must start with "S" and be 56 characters.');
  }
  let balanceXlm = await fetchHorizonXlmBalance(kp.publicKey());
  if (balanceXlm === 0 && ACTIVE_NETWORK === 'testnet') {
    try {
      await fetch(`https://friendbot.stellar.org?addr=${encodeURIComponent(kp.publicKey())}`);
      balanceXlm = await fetchHorizonXlmBalance(kp.publicKey());
    } catch {
      // keep 0 if friendbot fails
    }
  }
  const session: VelaWalletSession = {
    publicKey: kp.publicKey(),
    secretKey: kp.secret(),
    mode: 'friendbot_testnet',
    balanceXlm,
  };
  saveSession(session);
  return session;
}

export async function fetchCloudProfiles(): Promise<VelaUserProfile[]> {
  try {
    const res = await fetch('/api/profiles');
    if (res.ok) {
      const data = (await res.json()) as { profiles?: VelaUserProfile[] };
      if (Array.isArray(data.profiles)) return data.profiles;
    }
  } catch {
    // ignore
  }
  return [];
}

export async function saveCloudProfile(input: {
  publicKey: string;
  handle: string;
  displayName: string;
  role: VelaUserProfile['role'];
}): Promise<{ profile: VelaUserProfile; profiles: VelaUserProfile[] }> {
  const res = await fetch('/api/profiles', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const data = (await res.json()) as { profile?: VelaUserProfile; profiles?: VelaUserProfile[]; error?: string };
  if (!res.ok || !data.profile) {
    throw new Error(data.error || 'Failed to save profile');
  }
  return { profile: data.profile, profiles: data.profiles || [] };
}

export async function fetchLiveMarketRates(): Promise<{
  xlmUsd: number;
  fx: Record<string, { symbol: string; perUsd: number; label: string }>;
  priceSource: string;
  updatedAt: string;
}> {
  const res = await fetch('/api/rates');
  if (!res.ok) throw new Error('Failed to load live market rates');
  return res.json();
}

export async function fetchCloudLedger(): Promise<TxLogEntry[]> {
  try {
    const res = await fetch('/api/ledger');
    if (res.ok) {
      const data = (await res.json()) as { entries?: TxLogEntry[] };
      if (Array.isArray(data.entries)) {
        try {
          localStorage.setItem(TX_LOG_KEY, JSON.stringify(data.entries));
        } catch {
          // ignore
        }
        return data.entries;
      }
    }
  } catch {
    // fallback to local cache if offline
  }
  return loadTxLog();
}

export async function persistVerifiedTx(entry: TxLogEntry): Promise<TxLogEntry[]> {
  try {
    const res = await fetch('/api/ledger', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        dealId: entry.dealId,
        action: entry.action,
        label: entry.label,
        amountXlm: entry.amountXlm,
        txHash: entry.txHash,
        splitsCount: entry.splitsCount,
        actor: entry.actor,
        participants: entry.participants,
      }),
    });
    if (res.ok) {
      const data = (await res.json()) as { entries?: TxLogEntry[] };
      if (Array.isArray(data.entries)) {
        try {
          localStorage.setItem(TX_LOG_KEY, JSON.stringify(data.entries));
        } catch {
          // ignore
        }
        return data.entries;
      }
    }
  } catch {
    // fallback
  }
  return appendTxLog(entry);
}

export function isMobileBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
}

export async function connectMultiWallet(): Promise<VelaWalletSession> {
  const { address, walletId } = await connectWithWalletKit();
  const balanceXlm = await fetchHorizonXlmBalance(address);
  const session: VelaWalletSession = {
    publicKey: address,
    mode: 'wallet_kit',
    walletId,
    balanceXlm,
  };
  saveSession(session);
  return session;
}

export async function disconnectActiveWallet(): Promise<void> {
  saveSession(null);
  await disconnectWalletKit();
}

export async function connectFreighterWallet(): Promise<VelaWalletSession> {
  const conn = await freighterIsConnected();
  if (!conn?.isConnected) {
    if (isMobileBrowser()) {
      throw new Error('MOBILE_FREIGHTER_HANDOFF');
    }
    throw new Error(
      'Freighter extension not detected. Install Freighter (freighter.app) or import an existing Stellar Testnet secret key (S...) below.'
    );
  }
  const net = await freighterGetNetwork().catch(() => null);
  if (ACTIVE_NETWORK === 'testnet' && net?.network && net.network.toUpperCase() === 'PUBLIC') {
    throw new Error(
      'Your Freighter wallet is currently on Stellar Mainnet. Open Freighter → switch network to TESTNET, then click Connect again.'
    );
  }
  const access = await freighterRequestAccess();
  if (access?.error || !access?.address) {
    throw new Error(access?.error || 'Freighter wallet access was declined.');
  }
  const balanceXlm = await fetchHorizonXlmBalance(access.address);
  const session: VelaWalletSession = {
    publicKey: access.address,
    mode: 'freighter',
    balanceXlm,
  };
  saveSession(session);
  return session;
}

function stroopsToXlm(v: unknown): number {
  const n = typeof v === 'bigint' ? Number(v) : Number(v || 0);
  return Number((n / 1e7).toFixed(2));
}

function normalizeStatus(raw: unknown): DealModel['status'] {
  if (typeof raw === 'string') {
    if (raw === 'Unfunded' || raw === 'Funded' || raw === 'Completed' || raw === 'Disputed' || raw === 'Refunded') {
      return raw;
    }
  }
  if (Array.isArray(raw) && typeof raw[0] === 'string') {
    return normalizeStatus(raw[0]);
  }
  const num = Number(raw);
  return (['Unfunded', 'Funded', 'Completed', 'Disputed', 'Refunded'][num] as DealModel['status']) || 'Unfunded';
}

async function simulateRead<T>(operation: xdr.Operation): Promise<T | null> {
  try {
    const dummySource = await sorobanRpc.getAccount(deploymentData.deployerPublicKey);
    const tx = new TransactionBuilder(dummySource, {
      fee: '100',
      networkPassphrase: Networks.TESTNET,
    })
      .addOperation(operation)
      .setTimeout(30)
      .build();
    const sim = await sorobanRpc.simulateTransaction(tx);
    if (rpc.Api.isSimulationSuccess(sim) && sim.result?.retval) {
      return scValToNative(sim.result.retval) as T;
    }
    return null;
  } catch {
    return null;
  }
}

export async function fetchOnChainStats(): Promise<{
  dealsCount: number;
  totalVolumeXlm: number;
  totalSplitsExecuted: number;
}> {
  const contract = new Contract(VELA_CONTRACT_ID);
  const res = await simulateRead<[bigint, bigint, bigint]>(contract.call('get_stats'));
  if (!res) return { dealsCount: 0, totalVolumeXlm: 0, totalSplitsExecuted: 0 };
  return {
    dealsCount: Number(res[0] || 0),
    totalVolumeXlm: stroopsToXlm(res[1]),
    totalSplitsExecuted: Number(res[2] || 0),
  };
}

export async function fetchOnChainDeal(dealId: number): Promise<DealModel | null> {
  const contract = new Contract(VELA_CONTRACT_ID);
  const raw = await simulateRead<Record<string, unknown>>(
    contract.call('get_deal', nativeToScVal(BigInt(dealId), { type: 'u64' }))
  );
  if (!raw) return null;

  const splitsRaw = (raw.splits as Array<Record<string, unknown>>) || [];
  const milestonesRaw = (raw.milestones as Array<Record<string, unknown>>) || [];

  return {
    id: Number(raw.id),
    title: String(raw.title || `Deal #${dealId}`),
    client: String(raw.client),
    arbitrator: String(raw.arbitrator),
    token: String(raw.token),
    totalAmountXlm: stroopsToXlm(raw.total_amount),
    releasedAmountXlm: stroopsToXlm(raw.released_amount),
    status: normalizeStatus(raw.status),
    createdAt: Number(raw.created_at || 0),
    splits: splitsRaw.map((s) => ({
      recipient: String(s.recipient),
      label: String(s.label),
      bps: Number(s.bps),
    })),
    milestones: milestonesRaw.map((m) => ({
      title: String(m.title),
      amountXlm: stroopsToXlm(m.amount),
      released: Boolean(m.released),
      releasedAt: Number(m.released_at || 0),
    })),
  };
}

export async function fetchAllOnChainDeals(): Promise<{
  stats: { dealsCount: number; totalVolumeXlm: number; totalSplitsExecuted: number };
  deals: DealModel[];
}> {
  const stats = await fetchOnChainStats();
  const ids = Array.from({ length: Math.min(stats.dealsCount, 20) }, (_, i) => stats.dealsCount - i);
  const fetched = await Promise.all(ids.map((id) => fetchOnChainDeal(id)));
  return {
    stats,
    deals: fetched.filter((d): d is DealModel => d !== null),
  };
}

async function signAndSend(session: VelaWalletSession, operation: xdr.Operation): Promise<{ hash: string; returnVal: unknown }> {
  const account = await sorobanRpc.getAccount(session.publicKey);
  const tx = new TransactionBuilder(account, {
    fee: '200000',
    networkPassphrase: Networks.TESTNET,
  })
    .addOperation(operation)
    .setTimeout(60)
    .build();

  const prepared = await sorobanRpc.prepareTransaction(tx);

  let signedTx: ReturnType<typeof TransactionBuilder.fromXDR> = prepared;
  if (session.mode === 'friendbot_testnet' && session.secretKey) {
    prepared.sign(Keypair.fromSecret(session.secretKey));
  } else if (session.mode === 'wallet_kit') {
    const signedXdr = await signXdrWithWalletKit(
      prepared.toXDR(),
      NETWORK_PASSPHRASE,
      session.walletId,
      session.publicKey
    );
    signedTx = TransactionBuilder.fromXDR(signedXdr, NETWORK_PASSPHRASE);
  } else {
    const signed = await freighterSignTransaction(prepared.toXDR(), {
      networkPassphrase: NETWORK_PASSPHRASE,
    });
    if (signed?.error || !signed?.signedTxXdr) {
      throw new Error(signed?.error || 'Transaction signature cancelled in Freighter.');
    }
    signedTx = TransactionBuilder.fromXDR(signed.signedTxXdr, NETWORK_PASSPHRASE);
  }

  const sent = await sorobanRpc.sendTransaction(signedTx);
  if (sent.status === 'ERROR') {
    throw new Error(`Soroban transaction failed: ${JSON.stringify(sent.errorResult)}`);
  }

  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 1500));
    const got = await sorobanRpc.getTransaction(sent.hash);
    if (got.status === 'SUCCESS') {
      return {
        hash: sent.hash,
        returnVal: got.returnValue ? scValToNative(got.returnValue) : null,
      };
    }
    if (got.status === 'FAILED') {
      throw new Error(`On-chain execution failed (${sent.hash})`);
    }
  }
  throw new Error('Timed out waiting for Stellar ledger confirmation.');
}

export async function createDealOnChain(
  session: VelaWalletSession,
  params: {
    title: string;
    arbitrator: string;
    splits: SplitRecipientModel[];
    milestones: Array<{ title: string; amountXlm: number }>;
  }
): Promise<{ dealId: number; txHash: string }> {
  const contract = new Contract(VELA_CONTRACT_ID);
  const splitsScVal = xdr.ScVal.scvVec(
    params.splits.map((s) =>
      xdr.ScVal.scvMap([
        new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol('bps'), val: nativeToScVal(s.bps, { type: 'u32' }) }),
        new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol('label'), val: nativeToScVal(s.label, { type: 'string' }) }),
        new xdr.ScMapEntry({
          key: xdr.ScVal.scvSymbol('recipient'),
          val: Address.fromString(s.recipient).toScVal(),
        }),
      ])
    )
  );

  const op = contract.call(
    'create_deal',
    Address.fromString(session.publicKey).toScVal(),
    Address.fromString(params.arbitrator || session.publicKey).toScVal(),
    Address.fromString(NATIVE_XLM_SAC).toScVal(),
    nativeToScVal(params.title, { type: 'string' }),
    splitsScVal,
    xdr.ScVal.scvVec(params.milestones.map((m) => nativeToScVal(m.title, { type: 'string' }))),
    xdr.ScVal.scvVec(
      params.milestones.map((m) => nativeToScVal(BigInt(Math.round(m.amountXlm * 1e7)), { type: 'i128' }))
    )
  );

  const res = await signAndSend(session, op);
  return { dealId: Number(res.returnVal || 1), txHash: res.hash };
}

export async function fundDealOnChain(session: VelaWalletSession, dealId: number): Promise<string> {
  const contract = new Contract(VELA_CONTRACT_ID);
  const res = await signAndSend(
    session,
    contract.call('fund_deal', nativeToScVal(BigInt(dealId), { type: 'u64' }))
  );
  return res.hash;
}

export async function releaseMilestoneOnChain(
  session: VelaWalletSession,
  dealId: number,
  milestoneIndex: number
): Promise<string> {
  const contract = new Contract(VELA_CONTRACT_ID);
  const res = await signAndSend(
    session,
    contract.call(
      'release_milestone',
      nativeToScVal(BigInt(dealId), { type: 'u64' }),
      nativeToScVal(milestoneIndex, { type: 'u32' })
    )
  );
  return res.hash;
}

export async function raiseDisputeOnChain(session: VelaWalletSession, dealId: number): Promise<string> {
  const contract = new Contract(VELA_CONTRACT_ID);
  const res = await signAndSend(
    session,
    contract.call(
      'raise_dispute',
      nativeToScVal(BigInt(dealId), { type: 'u64' }),
      Address.fromString(session.publicKey).toScVal()
    )
  );
  return res.hash;
}

export async function resolveDisputeOnChain(
  session: VelaWalletSession,
  dealId: number,
  refundClient: boolean
): Promise<string> {
  const contract = new Contract(VELA_CONTRACT_ID);
  const res = await signAndSend(
    session,
    contract.call(
      'resolve_dispute',
      nativeToScVal(BigInt(dealId), { type: 'u64' }),
      nativeToScVal(refundClient, { type: 'bool' })
    )
  );
  return res.hash;
}

export function shortKey(k: string, head = 6, tail = 5): string {
  if (!k || k.length <= head + tail + 3) return k;
  return `${k.slice(0, head)}…${k.slice(-tail)}`;
}

export function explorerTxUrl(hash: string): string {
  const net = ACTIVE_NETWORK === 'mainnet' ? 'mainnet' : 'testnet';
  return `https://lab.stellar.org/r/${net}/transactions/${hash}`;
}

export function stellarExpertTxUrl(hash: string): string {
  const net = ACTIVE_NETWORK === 'mainnet' ? 'public' : 'testnet';
  return `https://stellar.expert/explorer/${net}/tx/${hash}`;
}

export function explorerContractUrl(id = VELA_CONTRACT_ID): string {
  const net = ACTIVE_NETWORK === 'mainnet' ? 'public' : 'testnet';
  return `https://stellar.expert/explorer/${net}/contract/${id}`;
}

export { deploymentData };
