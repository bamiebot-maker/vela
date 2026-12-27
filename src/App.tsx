import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowLeftRight,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  GitBranch,
  Globe,
  HelpCircle,
  Home,
  KeyRound,
  LayoutGrid,
  ListChecks,
  Lock,
  LogOut,
  Moon,
  Plus,
  QrCode,
  Receipt,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Sun,
  Trash2,
  UserCheck,
  Users,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import { Capacitor } from '@capacitor/core';
import { VelaLogo } from './components/VelaLogo';
import { LandingPage } from './components/LandingPage';
import { PasskeyGate } from './components/PasskeyGate';
import { ReceiptModal } from './components/ReceiptModal';
import { SheetPayrollPanel } from './components/SheetPayrollPanel';
import { FiatRampPanel } from './components/FiatRampPanel';
import { PitchDemo } from './components/PitchDemo';
import { ShareDealModal, VelaTourModal } from './components/VelaTour';
import { isPasskeySessionUnlocked, lockPasskeySession } from './lib/passkey';
import {
  VELA_CONTRACT_ID,
  connectFreighterWallet,
  connectMultiWallet,
  createDealOnChain,
  disconnectActiveWallet,
  enableUsdcTrustlineOnChain,
  explorerContractUrl,
  explorerTxUrl,
  fetchAllOnChainDeals,
  fetchCloudLedger,
  fetchCloudProfiles,
  fetchHorizonBalances,
  fetchLiveMarketRates,
  fundConnectedTestnetWallet,
  fundDealOnChain,
  importTestnetSecretWallet,
  isValidStellarPublicKey,
  loadSavedSession,
  persistVerifiedTx,
  raiseDisputeOnChain,
  releaseMilestoneOnChain,
  resolveDisputeOnChain,
  saveCloudProfile,
  saveSession,
  sendInstantSplitOnChain,
  shortKey,
  type DealModel,
  type PayoutAssetCode,
  type SplitRecipientModel,
  type TxLogEntry,
  type VelaUserProfile,
  type VelaWalletSession,
} from './lib/stellar';

type ViewMode = 'landing' | 'app' | 'pitch';
type TabId = 'dashboard' | 'instant' | 'cashout' | 'deals' | 'create' | 'ledger' | 'profile';

const TAB_PATHS: Record<TabId, string> = {
  dashboard: '/app',
  instant: '/app/instant',
  cashout: '/app/cashout',
  deals: '/app/deals',
  create: '/app/create',
  ledger: '/app/ledger',
  profile: '/app/profile',
};

function isStandaloneApp(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (Capacitor.isNativePlatform()) return true;
  } catch {
    // ignore
  }
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: minimal-ui)').matches ||
    nav.standalone === true ||
    document.referrer.startsWith('android-app://')
  );
}

function readInitialRoute(): { view: ViewMode; tab: TabId } {
  const p = window.location.pathname.replace(/\/+$/, '') || '/';
  const standalone = isStandaloneApp();
  if (p === '/pitch-demo' && !standalone) return { view: 'pitch', tab: 'dashboard' };
  if (p === '/app/instant') return { view: 'app', tab: 'instant' };
  if (p === '/app/cashout') return { view: 'app', tab: 'cashout' };
  if (p === '/app/deals') return { view: 'app', tab: 'deals' };
  if (p === '/app/create') return { view: 'app', tab: 'create' };
  if (p === '/app/ledger') return { view: 'app', tab: 'ledger' };
  if (p === '/app/profile') return { view: 'app', tab: 'profile' };
  if (p === '/app' || standalone) return { view: 'app', tab: 'dashboard' };
  return { view: 'landing', tab: 'dashboard' };
}

const FALLBACK_FX: Record<string, { symbol: string; perUsd: number; label: string }> = {
  USD: { symbol: '$', perUsd: 1, label: 'US Dollar' },
  EUR: { symbol: '€', perUsd: 0.92, label: 'Euro' },
  GBP: { symbol: '£', perUsd: 0.78, label: 'British Pound' },
  NGN: { symbol: '₦', perUsd: 1580, label: 'Nigerian Naira' },
  KES: { symbol: 'KSh ', perUsd: 129, label: 'Kenyan Shilling' },
};

function dealParticipants(deal: DealModel): string[] {
  return Array.from(
    new Set([deal.client, deal.arbitrator, ...deal.splits.map((s) => s.recipient)].filter(Boolean))
  );
}

export default function App() {
  const initialRoute = useMemo(() => readInitialRoute(), []);
  const [view, setView] = useState<ViewMode>(initialRoute.view);
  const [tab, setTab] = useState<TabId>(initialRoute.tab);

  useEffect(() => {
    const target = view === 'landing' ? '/' : view === 'pitch' ? '/pitch-demo' : TAB_PATHS[tab];
    if (window.location.pathname !== target) {
      window.history.pushState(null, '', target);
    }
  }, [view, tab]);

  useEffect(() => {
    const onPop = () => {
      const next = readInitialRoute();
      setView(next.view);
      setTab(next.tab);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const [session, setSession] = useState<VelaWalletSession | null>(() => loadSavedSession());
  const [deals, setDeals] = useState<DealModel[]>([]);
  const [stats, setStats] = useState({ dealsCount: 0, totalVolumeXlm: 0, totalSplitsExecuted: 0 });
  const [txLog, setTxLog] = useState<TxLogEntry[]>([]);
  const [profiles, setProfiles] = useState<VelaUserProfile[]>([]);
  const [loadingChain, setLoadingChain] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeReceipt, setActiveReceipt] = useState<TxLogEntry | null>(null);
  const [xlmUsdRate, setXlmUsdRate] = useState(0.12);
  const [fxRates, setFxRates] = useState(FALLBACK_FX);
  const [priceSource, setPriceSource] = useState('loading');

  // Scope toggles: default STRICTLY to the connected user's own wallet!
  const [dealsScope, setDealsScope] = useState<'mine' | 'all'>('mine');
  const [ledgerScope, setLedgerScope] = useState<'mine' | 'all'>('mine');

  // Wallet Import & Mobile Freighter Handoff
  const [showImportForm, setShowImportForm] = useState(false);
  const [showMobileFreighterGuide, setShowMobileFreighterGuide] = useState(false);
  const [importSecret, setImportSecret] = useState('');
  const [revealSecret, setRevealSecret] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Profile Editor state
  const [profileHandle, setProfileHandle] = useState('');
  const [profileName, setProfileName] = useState('');
  const [profileRole, setProfileRole] = useState<VelaUserProfile['role']>('Client');

  // Dark mode state (persisted in localStorage)
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('vela_theme') === 'dark';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    try {
      localStorage.setItem('vela_theme', darkMode ? 'dark' : 'light');
    } catch {
      // ignore
    }
  }, [darkMode]);

  // Mobile bottom-nav "More" sheet
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);

  // Real WebAuthn Hardware Passkey Vault Lock (zero mocks)
  const [passkeyUnlocked, setPasskeyUnlocked] = useState<boolean>(() => isPasskeySessionUnlocked());

  // Quick Global FX widget (zero prefilled values)
  const [fxAmountXlm, setFxAmountXlm] = useState('');
  const [fxTarget, setFxTarget] = useState<'USD' | 'EUR' | 'GBP' | 'NGN' | 'KES'>('EUR');

  // Instant Split state (zero prefilled values — 1-click direct wallet-to-wallet settlement)
  const [instantMode, setInstantMode] = useState<'split' | 'sheet'>('split');
  const [instantAmountXlm, setInstantAmountXlm] = useState('');
  const [instantMemo, setInstantMemo] = useState('');
  const [instantRecipients, setInstantRecipients] = useState<
    Array<{ label: string; recipient: string; percent: string }>
  >([{ label: '', recipient: '', percent: '' }]);

  // Create Deal Wizard state (zero prefilled titles, amounts, or addresses!)
  const [dealTitle, setDealTitle] = useState('');
  const [arbitratorAddr, setArbitratorAddr] = useState('');
  const [milestones, setMilestones] = useState([{ title: '', amountXlm: '' }]);
  const [splits, setSplits] = useState<SplitRecipientModel[]>([
    { label: '', recipient: '', bps: 0 },
  ]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 5000);
  };

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(label);
      showToast(`Copied ${label} to clipboard`);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      showToast('Copy failed — please copy manually');
    }
  };

  const myProfile = useMemo(
    () => (session ? profiles.find((p) => p.publicKey === session.publicKey) || null : null),
    [profiles, session]
  );

  // Sync profile editor inputs when switching wallets or loading profiles
  useEffect(() => {
    if (myProfile) {
      setProfileHandle(myProfile.handle);
      setProfileName(myProfile.displayName);
      setProfileRole(myProfile.role);
    } else {
      setProfileHandle('');
      setProfileName('');
      setProfileRole('Client');
    }
  }, [myProfile, session?.publicKey]);

  const profileByKey = useMemo(() => {
    const map = new Map<string, VelaUserProfile>();
    for (const p of profiles) map.set(p.publicKey, p);
    return map;
  }, [profiles]);

  const formatAddressLabel = useCallback(
    (addr: string) => {
      const p = profileByKey.get(addr);
      return p ? `@${p.handle} (${shortKey(addr, 5, 4)})` : shortKey(addr, 6, 5);
    },
    [profileByKey]
  );

  const refreshChain = useCallback(async (overrideSession?: VelaWalletSession | null) => {
    const activeSession = overrideSession !== undefined ? overrideSession : session;
    setLoadingChain(true);
    try {
      const [data, ledgerEntries, cloudProfiles] = await Promise.all([
        fetchAllOnChainDeals(),
        fetchCloudLedger(),
        fetchCloudProfiles(),
      ]);
      setStats(data.stats);
      setDeals(data.deals);
      setTxLog(ledgerEntries);
      setProfiles(cloudProfiles);
      if (activeSession) {
        const bals = await fetchHorizonBalances(activeSession.publicKey);
        setUsdcBalance(bals.balanceUsdc);
        setHasUsdcTrustline(bals.hasUsdcTrustline);
        const updated = { ...activeSession, balanceXlm: bals.balanceXlm };
        setSession(updated);
        saveSession(updated);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingChain(false);
    }
  }, [session]);

  useEffect(() => {
    fetchAllOnChainDeals()
      .then((data) => {
        setStats(data.stats);
        setDeals(data.deals);
      })
      .catch(() => {});
    fetchCloudLedger()
      .then((entries) => setTxLog(entries))
      .catch(() => {});
    fetchCloudProfiles()
      .then((list) => setProfiles(list))
      .catch(() => {});
    fetchLiveMarketRates()
      .then((r) => {
        setXlmUsdRate(r.xlmUsd);
        setFxRates(r.fx);
        setPriceSource(r.priceSource);
      })
      .catch(() => setPriceSource('cached_fallback'));
  }, []);

  const [usdcBalance, setUsdcBalance] = useState(0);
  const [hasUsdcTrustline, setHasUsdcTrustline] = useState(false);
  const [instantAsset, setInstantAsset] = useState<PayoutAssetCode>('XLM');
  const [shareDeal, setShareDeal] = useState<DealModel | null>(null);
  const [showVelaTour, setShowVelaTour] = useState(false);
  const [highlightedDealId, setHighlightedDealId] = useState<number | null>(() => {
    try {
      const q = new URLSearchParams(window.location.search).get('deal');
      const n = q ? Number(q) : NaN;
      return Number.isInteger(n) && n > 0 ? n : null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    if (highlightedDealId) {
      setView('app');
      setTab('deals');
      setDealsScope('all');
    }
  }, [highlightedDealId]);

  // Refresh live Horizon XLM + USDC balances when session mounts
  useEffect(() => {
    if (!session?.publicKey) {
      setUsdcBalance(0);
      setHasUsdcTrustline(false);
      return;
    }
    fetchHorizonBalances(session.publicKey)
      .then((bals) => {
        setUsdcBalance(bals.balanceUsdc);
        setHasUsdcTrustline(bals.hasUsdcTrustline);
        setSession((prev) => {
          if (!prev || prev.publicKey !== session.publicKey) return prev;
          const next = { ...prev, balanceXlm: bals.balanceXlm };
          saveSession(next);
          return next;
        });
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.publicKey]);

  const handleFundConnectedWallet = async () => {
    if (!session?.publicKey) {
      showToast('Connect your Freighter or Stellar wallet first before requesting Testnet XLM.');
      return;
    }
    setBusyAction('fund_connected');
    try {
      const bal = await fundConnectedTestnetWallet(session.publicKey);
      const updated = { ...session, balanceXlm: bal };
      setSession(updated);
      saveSession(updated);
      showToast(`Funded your connected wallet (${shortKey(session.publicKey, 5, 4)}) with Testnet XLM! Live balance: ${bal.toLocaleString()} XLM`);
      await refreshChain(updated);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Friendbot funding failed');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSendInstantSplit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session) {
      showToast('Connect your Stellar wallet first.');
      return;
    }
    const totalXlm = Number(instantAmountXlm);
    if (!Number.isFinite(totalXlm) || totalXlm <= 0) {
      showToast('Enter a valid total XLM amount greater than 0.');
      return;
    }
    const pctSum = instantRecipients.reduce((sum, r) => sum + Number(r.percent || 0), 0);
    if (Math.abs(pctSum - 100) > 0.01) {
      showToast(`Recipient percentages must total exactly 100% (currently ${pctSum.toFixed(1)}%).`);
      return;
    }
    const resolved = instantRecipients.map((r) => ({
      label: r.label.trim() || shortKey(r.recipient.trim(), 5, 4),
      recipient: r.recipient.trim(),
      amountXlm: Number(((totalXlm * Number(r.percent)) / 100).toFixed(4)),
    }));
    for (const r of resolved) {
      if (!isValidStellarPublicKey(r.recipient)) {
        showToast(`Invalid Stellar address for "${r.label}". Paste a valid G... Freighter address or select a @handle.`);
        return;
      }
    }

    setBusyAction('instant_split');
    try {
      const res = await sendInstantSplitOnChain(session, {
        memo: instantMemo.trim(),
        assetCode: instantAsset,
        recipients: resolved,
      });
      const participants = Array.from(new Set([session.publicKey, ...resolved.map((r) => r.recipient)]));
      const nextLog = await persistVerifiedTx({
        id: `tx-${Date.now()}`,
        dealId: 0,
        action: 'instant_split',
        label: instantMemo.trim()
          ? `Instant ${instantAsset} Split (${resolved.length} wallet${resolved.length > 1 ? 's' : ''}): ${instantMemo.trim()}`
          : `Instant ${instantAsset} Split to ${resolved.length} Stellar wallet${resolved.length > 1 ? 's' : ''}`,
        amountXlm: res.totalXlm,
        txHash: res.txHash,
        timestamp: new Date().toISOString(),
        splitsCount: resolved.length,
        actor: session.publicKey,
        participants,
      });
      setTxLog(nextLog);
      setInstantAmountXlm('');
      setInstantMemo('');
      setInstantRecipients([{ label: '', recipient: '', percent: '' }]);
      showToast(`Sent ${res.totalXlm} ${instantAsset} straight to ${resolved.length} wallet(s) on Stellar!`);
      await refreshChain(session);
      setTab('ledger');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Instant split transaction failed');
    } finally {
      setBusyAction(null);
    }
  };

  const handleImportWallet = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyAction('import');
    try {
      const s = await importTestnetSecretWallet(importSecret);
      setSession(s);
      setImportSecret('');
      setShowImportForm(false);
      setDealsScope('mine');
      setLedgerScope('mine');
      showToast(`Signed into wallet ${shortKey(s.publicKey, 6, 5)} (${s.balanceXlm.toLocaleString()} XLM)`);
      await refreshChain(s);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to import Stellar secret key');
    } finally {
      setBusyAction(null);
    }
  };

  const handleFreighter = async () => {
    setBusyAction('freighter');
    try {
      const s = await connectMultiWallet();
      setSession(s);
      setShowMobileFreighterGuide(false);
      setDealsScope('mine');
      setLedgerScope('mine');
      showToast(`Connected Stellar wallet ${shortKey(s.publicKey)}`);
      await refreshChain(s);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Wallet connection cancelled';
      if (!msg.toLowerCase().includes('closed') && !msg.toLowerCase().includes('cancel')) {
        showToast(msg);
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleDisconnect = () => {
    void disconnectActiveWallet();
    setSession(null);
    setRevealSecret(false);
    showToast('Disconnected wallet');
  };

  const handleLockVault = () => {
    lockPasskeySession();
    setPasskeyUnlocked(false);
    setMobileMoreOpen(false);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session) return;
    setBusyAction('save_profile');
    try {
      const res = await saveCloudProfile({
        publicKey: session.publicKey,
        handle: profileHandle.trim(),
        displayName: profileName.trim(),
        role: profileRole,
      });
      setProfiles(res.profiles);
      showToast(`Profile @${res.profile.handle} saved to Vela Cloud Directory!`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save profile');
    } finally {
      setBusyAction(null);
    }
  };

  const totalBps = useMemo(() => splits.reduce((acc, s) => acc + Number(s.bps || 0), 0), [splits]);
  const totalDealXlm = useMemo(
    () => milestones.reduce((acc, m) => acc + Math.max(0, Number(m.amountXlm || 0)), 0),
    [milestones]
  );

  // =========================================================================
  // STRICT PER-WALLET SCOPING — Zero leakage from other wallets!
  // =========================================================================
  const myDeals = useMemo(() => {
    if (!session) return [];
    const me = session.publicKey;
    return deals.filter(
      (d) =>
        d.client === me ||
        d.arbitrator === me ||
        d.splits.some((s) => s.recipient === me)
    );
  }, [deals, session]);

  const myDealIds = useMemo(() => new Set(myDeals.map((d) => d.id)), [myDeals]);

  const myTxLog = useMemo(() => {
    if (!session) return [];
    const me = session.publicKey;
    return txLog.filter(
      (tx) =>
        tx.actor === me ||
        (Array.isArray(tx.participants) && tx.participants.includes(me)) ||
        myDealIds.has(tx.dealId)
    );
  }, [txLog, session, myDealIds]);

  const myLockedXlm = useMemo(
    () =>
      myDeals
        .filter((d) => d.status === 'Funded' || d.status === 'Disputed')
        .reduce((acc, d) => acc + Math.max(0, d.totalAmountXlm - d.releasedAmountXlm), 0),
    [myDeals]
  );

  const myReleasedXlm = useMemo(
    () => myDeals.reduce((acc, d) => acc + d.releasedAmountXlm, 0),
    [myDeals]
  );

  const visibleDeals = useMemo(() => {
    const base = dealsScope === 'mine' ? myDeals : deals;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (d) =>
        d.title.toLowerCase().includes(q) ||
        String(d.id).includes(q) ||
        d.status.toLowerCase().includes(q)
    );
  }, [dealsScope, myDeals, deals, searchQuery]);

  const visibleTxLog = useMemo(
    () => (ledgerScope === 'mine' ? myTxLog : txLog),
    [ledgerScope, myTxLog, txLog]
  );

  // 100% REAL chart computed strictly from THIS connected wallet's verified on-chain Soroban transactions
  const myChartSeries = useMemo(() => {
    const ordered = [...myTxLog].reverse();
    if (ordered.length === 0) return [];
    let running = 0;
    return ordered.map((entry, idx) => {
      if (entry.action === 'fund_deal' || entry.action === 'release_milestone') {
        running += entry.amountXlm;
      }
      return {
        date: `Tx #${idx + 1}`,
        volume: Number(running.toFixed(2)),
      };
    });
  }, [myTxLog]);

  const handleCreateDeal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session) {
      showToast('Connect a Stellar wallet first.');
      return;
    }
    if (totalBps !== 10000) {
      showToast(`Waterfall splits must total exactly 100% (currently ${(totalBps / 100).toFixed(1)}%).`);
      return;
    }
    for (const s of splits) {
      if (!isValidStellarPublicKey(s.recipient)) {
        showToast(`Invalid Stellar address for "${s.label}". Select a registered @handle or paste a valid G... address.`);
        return;
      }
    }
    const arb = arbitratorAddr.trim() || session.publicKey;
    if (!isValidStellarPublicKey(arb)) {
      showToast('Invalid Arbitrator Stellar address (must start with G...).');
      return;
    }
    setBusyAction('create_deal');
    try {
      const res = await createDealOnChain(session, {
        title: dealTitle.trim(),
        arbitrator: arb,
        splits,
        milestones: milestones.map((m) => ({
          title: m.title.trim(),
          amountXlm: Number(m.amountXlm),
        })),
      });
      const participants = Array.from(
        new Set([session.publicKey, arb, ...splits.map((s) => s.recipient)])
      );
      const nextLog = await persistVerifiedTx({
        id: `tx-${Date.now()}`,
        dealId: res.dealId,
        action: 'create_deal',
        label: `Created Deal #${res.dealId}: ${dealTitle.trim()}`,
        amountXlm: totalDealXlm,
        txHash: res.txHash,
        timestamp: new Date().toISOString(),
        actor: session.publicKey,
        participants,
      });
      setTxLog(nextLog);
      showToast(`Deal #${res.dealId} created on Stellar Testnet! Now click "Fund Escrow" to lock XLM.`);
      await refreshChain(session);
      setDealsScope('mine');
      setTab('deals');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to create deal on-chain');
    } finally {
      setBusyAction(null);
    }
  };

  const handleFundDeal = async (deal: DealModel) => {
    if (!session) return;
    setBusyAction(`fund-${deal.id}`);
    try {
      const hash = await fundDealOnChain(session, deal.id);
      const nextLog = await persistVerifiedTx({
        id: `tx-${Date.now()}`,
        dealId: deal.id,
        action: 'fund_deal',
        label: `Locked ${deal.totalAmountXlm} XLM into Escrow — ${deal.title}`,
        amountXlm: deal.totalAmountXlm,
        txHash: hash,
        timestamp: new Date().toISOString(),
        actor: session.publicKey,
        participants: dealParticipants(deal),
      });
      setTxLog(nextLog);
      showToast(`Locked ${deal.totalAmountXlm} XLM on-chain into Vela Escrow #${deal.id}!`);
      await refreshChain(session);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Funding failed (only the deal client can fund)');
    } finally {
      setBusyAction(null);
    }
  };

  const handleReleaseMilestone = async (deal: DealModel, idx: number) => {
    if (!session) return;
    const ms = deal.milestones[idx];
    setBusyAction(`rel-${deal.id}-${idx}`);
    try {
      const hash = await releaseMilestoneOnChain(session, deal.id, idx);
      const entry: TxLogEntry = {
        id: `tx-${Date.now()}`,
        dealId: deal.id,
        action: 'release_milestone',
        label: `Released "${ms.title}" → Atomic ${deal.splits.length}-Way Split`,
        amountXlm: ms.amountXlm,
        txHash: hash,
        timestamp: new Date().toISOString(),
        splitsCount: deal.splits.length,
        actor: session.publicKey,
        participants: dealParticipants(deal),
      };
      setTxLog(await persistVerifiedTx(entry));
      setActiveReceipt(entry);
      showToast(`Atomically split ${ms.amountXlm} XLM across ${deal.splits.length} recipients in 5 seconds!`);
      await refreshChain(session);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Release failed (only the deal client can approve)');
    } finally {
      setBusyAction(null);
    }
  };

  const handleRaiseDispute = async (deal: DealModel) => {
    if (!session) return;
    setBusyAction(`disp-${deal.id}`);
    try {
      const hash = await raiseDisputeOnChain(session, deal.id);
      setTxLog(
        await persistVerifiedTx({
          id: `tx-${Date.now()}`,
          dealId: deal.id,
          action: 'raise_dispute',
          label: `Dispute Frozen on Deal #${deal.id} — Awaiting Arbitrator`,
          amountXlm: deal.totalAmountXlm - deal.releasedAmountXlm,
          txHash: hash,
          timestamp: new Date().toISOString(),
          actor: session.publicKey,
          participants: dealParticipants(deal),
        })
      );
      showToast(`Deal #${deal.id} frozen on-chain for arbitrator review.`);
      await refreshChain(session);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Dispute call failed');
    } finally {
      setBusyAction(null);
    }
  };

  const handleResolveDispute = async (deal: DealModel, refundClient: boolean) => {
    if (!session) return;
    setBusyAction(`res-${deal.id}-${refundClient ? 'ref' : 'pay'}`);
    try {
      const hash = await resolveDisputeOnChain(session, deal.id, refundClient);
      setTxLog(
        await persistVerifiedTx({
          id: `tx-${Date.now()}`,
          dealId: deal.id,
          action: 'resolve_dispute',
          label: refundClient
            ? `Arbitrator Refunded Remaining Escrow on Deal #${deal.id}`
            : `Arbitrator Released Remaining Waterfall on Deal #${deal.id}`,
          amountXlm: deal.totalAmountXlm - deal.releasedAmountXlm,
          txHash: hash,
          timestamp: new Date().toISOString(),
          actor: session.publicKey,
          participants: dealParticipants(deal),
        })
      );
      showToast(
        refundClient
          ? `Arbitrator refunded remaining balance on Deal #${deal.id}!`
          : `Arbitrator split remaining balance across the waterfall on Deal #${deal.id}!`
      );
      await refreshChain(session);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Arbitrator resolution failed (only arbitrator can resolve)');
    } finally {
      setBusyAction(null);
    }
  };

  const fxConverted = useMemo(() => {
    const amt = Number(fxAmountXlm || 0);
    const usd = amt * xlmUsdRate;
    const target = fxRates[fxTarget] || FALLBACK_FX.EUR;
    return `${target.symbol}${(usd * target.perUsd).toLocaleString(undefined, {
      maximumFractionDigits: fxTarget === 'NGN' || fxTarget === 'KES' ? 0 : 2,
    })}`;
  }, [fxAmountXlm, fxTarget, xlmUsdRate, fxRates]);

  if (view === 'pitch' && !isStandaloneApp()) {
    return <PitchDemo onLaunchApp={() => setView('app')} />;
  }

  if (view === 'landing' && !isStandaloneApp()) {
    return (
      <LandingPage
        onLaunchApp={() => setView('app')}
        stats={stats}
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode((v) => !v)}
      />
    );
  }

  // Strict Hardware Passkey Gate: nobody enters the Vela app without real WebAuthn verification
  if (!passkeyUnlocked) {
    return <PasskeyGate onUnlocked={() => setPasskeyUnlocked(true)} />;
  }

  const navItems: Array<{ id: TabId; label: string; short: string; icon: typeof Home }> = [
    { id: 'dashboard', label: 'Dashboard', short: 'Home', icon: Home },
    { id: 'instant', label: 'Instant Split', short: 'Send', icon: Send },
    { id: 'cashout', label: 'Cash Out / Bank', short: 'Bank', icon: Building2 },
    { id: 'deals', label: 'Escrow Deals', short: 'Escrow', icon: Lock },
    { id: 'create', label: 'Create Escrow', short: 'Create', icon: Plus },
    { id: 'ledger', label: 'Activity Ledger', short: 'Ledger', icon: ListChecks },
    { id: 'profile', label: 'Profile & Wallet', short: 'Wallet', icon: UserCheck },
  ];

  const receiptDeal = activeReceipt ? deals.find((d) => d.id === activeReceipt.dealId) || null : null;

  return (
    <div className="min-h-screen bg-[#FAF9F5] text-[#0B0B14] flex overflow-x-clip">
      {/* Left Sidebar — Obsidian & Royal Violet matching Vela Landing */}
      <aside className="hidden lg:flex sticky top-0 h-screen w-64 shrink-0 flex-col justify-between border-r border-white/10 bg-[#06060C] px-4 py-6 text-white overflow-y-auto">
        <div className="space-y-7">
          <div className="px-2 flex items-center justify-between">
            <button
              type="button"
              onClick={() => (isStandaloneApp() ? setTab('dashboard') : setView('landing'))}
              className="hover:opacity-90"
            >
              <VelaLogo size="md" light />
            </button>
            <span className="rounded-full bg-[#6052D8]/25 border border-[#7C6AF6]/40 px-2.5 py-0.5 text-[10px] font-bold text-[#C4B5FD]">
              TESTNET
            </span>
          </div>

          <nav className="space-y-1.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition ${
                    active
                      ? 'bg-[#6052D8] text-white shadow-lg shadow-[#6052D8]/30'
                      : 'text-white/60 hover:bg-white/[0.06] hover:text-white'
                  }`}
                >
                  <Icon className={`h-4 w-4 ${active ? 'text-white' : 'text-white/45'}`} />
                  {item.label}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Royal-Violet Soroban Card */}
        <div className="rounded-2xl bg-gradient-to-br from-[#6052D8] to-[#3B2B9E] p-4 text-white shadow-lg shadow-[#6052D8]/25 space-y-3 border border-white/10">
          <div>
            <div className="font-syne text-sm font-bold">Vela Soroban</div>
            <div className="text-[11px] text-white/75 mt-0.5">
              Rust Escrow &amp; Atomic Waterfall Live on Stellar Testnet
            </div>
          </div>
          <div className="rounded-lg bg-black/25 px-2.5 py-1.5 font-mono text-[10px] text-[#E9D5FF] truncate">
            {shortKey(VELA_CONTRACT_ID, 8, 6)}
          </div>
          <a
            href={explorerContractUrl()}
            target="_blank"
            rel="noreferrer"
            className="vela-pill-white flex w-full items-center justify-center gap-1.5 rounded-full py-2 text-xs font-bold hover:opacity-95 transition"
          >
            View Contract <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0 pb-20 lg:pb-8">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 border-b border-[#ECEEF6] bg-white/95 backdrop-blur-md px-3.5 sm:px-7 py-2.5 sm:py-3.5">
          <div className="flex flex-nowrap items-center justify-between gap-2">
            <div className="flex items-center gap-3 min-w-0 shrink-0">
              <div className="lg:hidden">
                <VelaLogo size="sm" />
              </div>
              <div className="hidden sm:block min-w-0">
                <h1 className="text-lg font-extrabold text-slate-900 leading-tight truncate">
                  {session
                    ? myProfile
                      ? `Welcome back, @${myProfile.handle}`
                      : `Welcome back, ${shortKey(session.publicKey, 4, 4)}`
                    : 'Connect Wallet to Access Vela'}
                </h1>
                <p className="text-xs text-slate-400">
                  {session
                    ? 'Your private Stellar Soroban escrow & atomic waterfall account.'
                    : 'Non-custodial Stellar Soroban escrow — zero balances until you connect.'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowVelaTour(true)}
                className="hidden sm:inline-flex items-center gap-1 rounded-xl border border-[#ECEEF6] bg-[#F6F7FC] px-2.5 py-2 text-xs font-bold text-slate-700 hover:border-[#6052D8] transition"
                title="Open 4-step Vela Guide"
              >
                <HelpCircle className="h-3.5 w-3.5 text-[#6052D8]" />
                <span>Guide</span>
              </button>
              {session && (
                <>
                  <div className="relative hidden md:block">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search my deals…"
                      className="w-48 rounded-xl border border-[#ECEEF6] bg-[#F6F7FC] pl-9 pr-3 py-2 text-xs text-slate-700 focus:border-[#6C5CE7] focus:outline-none"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => refreshChain()}
                    disabled={loadingChain}
                    className="hidden sm:inline-flex rounded-xl border border-[#ECEEF6] bg-white p-2 text-slate-500 hover:text-[#6C5CE7] transition"
                    title="Refresh live Stellar Testnet state"
                  >
                    <RefreshCw className={`h-4 w-4 ${loadingChain ? 'animate-spin' : ''}`} />
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={() => setDarkMode((v) => !v)}
                aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
                className="rounded-xl border border-[#ECEEF6] bg-white p-2 text-slate-600 hover:text-[#6C5CE7] transition"
                title={darkMode ? 'Light mode' : 'Dark mode'}
              >
                {darkMode ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
              </button>

              <button
                type="button"
                onClick={handleLockVault}
                aria-label="Lock Vela Vault"
                className="hidden sm:inline-flex rounded-xl border border-[#ECEEF6] bg-white p-2 text-slate-600 hover:text-[#6C5CE7] transition"
                title="Lock Vault (Require Passkey)"
              >
                <Lock className="h-4 w-4" />
              </button>

              {session ? (
                <div className="flex items-center gap-1.5 sm:gap-2">
                  {session.balanceXlm < 100 && (
                    <button
                      type="button"
                      onClick={handleFundConnectedWallet}
                      disabled={busyAction === 'fund_connected'}
                      className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-2.5 sm:px-3 py-1.5 sm:py-2 text-[11px] sm:text-xs font-extrabold text-white shadow-sm hover:bg-emerald-700 transition"
                      title="Fund your connected Freighter/Stellar Testnet wallet via Friendbot"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">{busyAction === 'fund_connected' ? 'Funding…' : 'Fund +10k XLM'}</span>
                      <span className="sm:hidden">+10k</span>
                    </button>
                  )}
                  <div className="flex items-center gap-1.5 sm:gap-2 rounded-xl border border-indigo-100 bg-[#F1EFFD] px-2.5 sm:px-3 py-1 sm:py-1.5">
                    <button
                      type="button"
                      onClick={() => setTab('profile')}
                      className="text-right hover:opacity-80 transition"
                      title="Open Profile & Wallet Settings"
                    >
                      <div className="font-mono text-[11px] font-bold text-[#6052D8] whitespace-nowrap">
                        {session.balanceXlm.toLocaleString()} XLM
                      </div>
                      <div className="font-mono text-[10px] text-slate-600 truncate max-w-[92px] sm:max-w-none">
                        {myProfile ? `@${myProfile.handle}` : shortKey(session.publicKey, 4, 4)}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => copyText(session.publicKey, 'Wallet Address')}
                      className="hidden sm:inline-flex rounded-lg p-1 text-slate-500 hover:bg-white hover:text-[#6052D8] transition"
                      title="Copy Stellar Public Key"
                    >
                      {copiedKey === 'Wallet Address' ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={handleDisconnect}
                      className="rounded-lg p-1 text-slate-500 hover:bg-white hover:text-rose-600 transition"
                      title="Disconnect / Switch Wallet"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleFreighter}
                    disabled={busyAction === 'freighter'}
                    className="inline-flex items-center gap-1.5 rounded-xl vela-gradient px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:opacity-95 transition"
                  >
                    <Wallet className="h-3.5 w-3.5" />
                    {busyAction === 'freighter' ? 'Connecting…' : 'Connect Freighter'}
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Main Workspace Body */}
        <main className="mx-auto w-full max-w-7xl px-4 sm:px-7 py-6 space-y-6">
          {/* ==================== STRICT WALLET GATE (NO PHANTOM BALANCES!) ==================== */}
          {!session ? (
            <div className="mx-auto max-w-xl py-3 sm:py-10">
              <div className="vela-card rounded-3xl p-5 sm:p-9 text-center space-y-5 sm:space-y-6">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl vela-gradient text-white shadow-lg shadow-indigo-500/25">
                  <Wallet className="h-7 w-7" />
                </div>

                <div className="space-y-2">
                  <h2 className="text-2xl font-extrabold text-slate-900">Connect Your Stellar Wallet</h2>
                  <p className="text-sm text-slate-500 max-w-md mx-auto">
                    Vela is strictly non-custodial. Connect Freighter or create a real Stellar Testnet wallet to view
                    your own on-chain balance, claim your <span className="font-bold text-[#6052D8]">@handle</span>,
                    and run atomic escrow splits with other wallets.
                  </p>
                </div>

                <div className="grid gap-3 sm:grid-cols-3 text-left">
                  {[
                    { title: 'Zero Fake Data', desc: 'Balances & deals are strictly scoped to your key.' },
                    { title: '5s Atomic Splits', desc: 'Single Soroban tx pays up to 8 wallets at once.' },
                    { title: 'Real P2P Accounts', desc: 'Send & receive across different wallets by @handle.' },
                  ].map((f) => (
                    <div key={f.title} className="rounded-2xl border border-slate-100 bg-[#F8F9FE] p-3.5">
                      <div className="text-xs font-extrabold text-slate-900">{f.title}</div>
                      <div className="mt-1 text-[11px] text-slate-500">{f.desc}</div>
                    </div>
                  ))}
                </div>

                <div className="space-y-3 pt-1">
                  <button
                    type="button"
                    onClick={handleFreighter}
                    disabled={busyAction === 'freighter'}
                    className="flex w-full items-center justify-center gap-2 rounded-2xl vela-gradient py-3.5 text-sm font-extrabold text-white shadow-lg shadow-[#6052D8]/25 hover:opacity-95 transition"
                  >
                    <Wallet className="h-4 w-4 text-white" />
                    {busyAction === 'freighter'
                      ? 'Opening Wallet Selector…'
                      : 'Connect Stellar Wallet (Freighter, LOBSTR, Albedo, xBull…)'}
                  </button>

                  {showMobileFreighterGuide && (
                    <div className="rounded-2xl border border-indigo-200 bg-[#F1EFFD]/80 p-4 text-left space-y-3">
                      <div className="text-xs font-extrabold text-[#6052D8]">
                        Connect Using Freighter Mobile App
                      </div>
                      <p className="text-[11px] text-slate-600 leading-relaxed">
                        Mobile Chrome/Safari cannot run browser extensions directly. To sign with your Freighter Mobile
                        wallet, open Vela inside <strong>Freighter Mobile&apos;s built-in browser</strong> (or tap
                        Instant Testnet Wallet below to test immediately right here).
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <a
                          href="freighter://"
                          className="inline-flex items-center gap-1.5 rounded-xl vela-gradient px-3.5 py-2 text-[11px] font-extrabold text-white"
                        >
                          Open Freighter App ↗
                        </a>
                        <button
                          type="button"
                          onClick={() => copyText(window.location.href, 'Vela App Link')}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-white px-3.5 py-2 text-[11px] font-bold text-[#6052D8]"
                        >
                          <Copy className="h-3 w-3" /> Copy Link for Freighter Browser
                        </button>
                        <a
                          href="https://www.freighter.app/"
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-[11px] font-bold text-slate-600"
                        >
                          Get Freighter
                        </a>
                      </div>
                    </div>
                  )}

                  <p className="text-[11px] text-slate-500">
                    Need Testnet XLM? Connect your Freighter wallet first (on Stellar Testnet), then click{' '}
                    <strong>Fund +10k XLM</strong> inside your dashboard to fund your real connected address.
                  </p>

                  <button
                    type="button"
                    onClick={() => setShowImportForm((v) => !v)}
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-[#6C5CE7] hover:underline pt-1"
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    {showImportForm ? 'Hide secret key import' : 'Already have a Testnet wallet? Import Secret Key (S...)'}
                  </button>
                </div>

                {showImportForm && (
                  <form
                    onSubmit={handleImportWallet}
                    className="rounded-2xl border border-slate-200 bg-[#F8F9FE] p-4 text-left space-y-3"
                  >
                    <label className="text-xs font-bold text-slate-700">
                      Stellar Testnet Secret Key (stays in your browser only — never sent to server)
                    </label>
                    <input
                      type="password"
                      required
                      value={importSecret}
                      onChange={(e) => setImportSecret(e.target.value)}
                      placeholder="S..."
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 font-mono text-xs focus:border-[#6C5CE7] focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={busyAction === 'import'}
                      className="w-full rounded-xl bg-slate-900 py-2.5 text-xs font-extrabold text-white hover:bg-slate-800 transition"
                    >
                      {busyAction === 'import' ? 'Verifying on Horizon…' : 'Sign In With Testnet Key'}
                    </button>
                  </form>
                )}

                <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-400">
                  <span>Live Soroban Contract: {shortKey(VELA_CONTRACT_ID, 6, 5)}</span>
                  <button
                    type="button"
                    onClick={() => setView('landing')}
                    className="font-bold text-slate-600 hover:text-[#6052D8]"
                  >
                    ← Back to Home
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <>
              {/* Profile Claim Banner if user has not set a @handle yet */}
              {!myProfile && tab !== 'profile' && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-200 bg-[#F1EFFD] px-4 py-3">
                  <div className="flex items-center gap-2.5 text-xs font-semibold text-slate-700">
                    <UserCheck className="h-4 w-4 text-[#6052D8] shrink-0" />
                    <span>
                      Claim your unique <strong className="text-[#6052D8]">@handle</strong> so other wallets can find
                      and pay you in atomic escrow splits.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTab('profile')}
                    className="rounded-xl vela-gradient px-3.5 py-1.5 text-xs font-extrabold text-white"
                  >
                    Claim @handle →
                  </button>
                </div>
              )}

              {/* ==================== INSTANT SPLIT & GOOGLE SHEETS BULK PAYROLL ==================== */}
              {tab === 'instant' && (
                <div className="max-w-3xl mx-auto space-y-4">
                  {/* Mode Switcher: Percentage Split vs Google Sheets / CSV Bulk (Up to 50 Wallets) */}
                  <div className="inline-flex rounded-2xl border border-slate-200 bg-white p-1 shadow-xs">
                    <button
                      type="button"
                      onClick={() => setInstantMode('split')}
                      className={`rounded-xl px-4 py-2 text-xs font-extrabold transition ${
                        instantMode === 'split'
                          ? 'bg-[#6052D8] text-white shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      % Percentage Split
                    </button>
                    <button
                      type="button"
                      onClick={() => setInstantMode('sheet')}
                      className={`rounded-xl px-4 py-2 text-xs font-extrabold transition ${
                        instantMode === 'sheet'
                          ? 'bg-[#6052D8] text-white shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Google Sheets / CSV Bulk (Up to 50)
                    </button>
                  </div>

                  {instantMode === 'sheet' ? (
                    <SheetPayrollPanel
                      session={session}
                      xlmUsdRate={xlmUsdRate}
                      usdcBalance={usdcBalance}
                      hasUsdcTrustline={hasUsdcTrustline}
                      onRefreshBalances={async () => {
                        await refreshChain(session);
                        showToast('Testnet USDC trustline enabled on your Stellar wallet!');
                      }}
                      onPaid={async (updatedLog, msg) => {
                        setTxLog(updatedLog);
                        showToast(msg);
                        await refreshChain(session);
                      }}
                    />
                  ) : (
                <form onSubmit={handleSendInstantSplit} className="space-y-5">
                  <div className="vela-card rounded-3xl p-6 space-y-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 text-[11px] font-extrabold text-[#6052D8]">
                          <Send className="h-3 w-3" /> 5-Second Direct Stellar Settlement (XLM &amp; USDC)
                        </span>
                        <h2 className="mt-2 text-xl font-extrabold text-slate-900">
                          Instant Split &amp; Direct Send
                        </h2>
                        <p className="mt-1 text-xs text-slate-500">
                          Send XLM or Testnet USDC to 1 friend or split across multiple Freighter / Lobstr / Stellar wallets in one on-chain transaction.
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="inline-flex rounded-xl border border-slate-200 bg-white p-0.5 text-xs font-extrabold">
                          {(['XLM', 'USDC'] as const).map((code) => (
                            <button
                              key={code}
                              type="button"
                              onClick={() => setInstantAsset(code)}
                              className={`rounded-lg px-2.5 py-1 transition ${
                                instantAsset === code ? 'bg-[#6052D8] text-white' : 'text-slate-600'
                              }`}
                            >
                              {code}
                            </button>
                          ))}
                        </div>
                        <div className="rounded-xl border border-slate-200 bg-[#F8F9FE] px-3.5 py-2 text-right">
                          <div className="text-[10px] font-bold uppercase text-slate-400">Available</div>
                          <div className="font-mono text-sm font-extrabold text-[#6052D8]">
                            {instantAsset === 'USDC'
                              ? `${usdcBalance.toLocaleString()} USDC`
                              : `${session.balanceXlm.toLocaleString()} XLM`}
                          </div>
                        </div>
                      </div>
                    </div>

                    {instantAsset === 'USDC' && !hasUsdcTrustline && (
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-200 bg-[#F1EFFD] px-4 py-3 text-xs">
                        <span className="font-semibold text-[#4B3FC2]">
                          Enable a Circle Testnet USDC trustline on your wallet to hold &amp; send USDC.
                        </span>
                        <button
                          type="button"
                          disabled={busyAction === 'usdc_trust'}
                          onClick={async () => {
                            setBusyAction('usdc_trust');
                            try {
                              await enableUsdcTrustlineOnChain(session);
                              await refreshChain(session);
                              showToast('Testnet USDC trustline enabled!');
                            } catch (err) {
                              showToast(err instanceof Error ? err.message : 'Trustline failed');
                            } finally {
                              setBusyAction(null);
                            }
                          }}
                          className="rounded-xl bg-[#6052D8] px-3.5 py-1.5 text-xs font-extrabold text-white"
                        >
                          {busyAction === 'usdc_trust' ? 'Enabling…' : 'Enable USDC Trustline (1-Click)'}
                        </button>
                      </div>
                    )}

                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <label className="text-xs font-bold text-slate-700">Total Amount to Send ({instantAsset})</label>
                        <input
                          type="number"
                          min="0.1"
                          step="any"
                          required
                          value={instantAmountXlm}
                          onChange={(e) => setInstantAmountXlm(e.target.value)}
                          placeholder={`Enter ${instantAsset} amount`}
                          className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-bold focus:border-[#6C5CE7] focus:outline-none"
                        />
                        {Number(instantAmountXlm) > 0 && (
                          <div className="mt-1 text-[11px] text-slate-500">
                            ≈ ${(Number(instantAmountXlm) * xlmUsdRate).toFixed(2)} USD
                          </div>
                        )}
                      </div>
                      <div>
                        <label className="text-xs font-bold text-slate-700">Memo / Note (optional)</label>
                        <input
                          type="text"
                          maxLength={28}
                          value={instantMemo}
                          onChange={(e) => setInstantMemo(e.target.value)}
                          placeholder="e.g. Dinner split or Sprint bonus"
                          className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm focus:border-[#6C5CE7] focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="space-y-3 pt-2 border-t border-slate-100">
                      <div className="flex items-center justify-between">
                        <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                          Recipients (Must Total 100%)
                        </h3>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-extrabold ${
                            Math.abs(
                              instantRecipients.reduce((a, b) => a + Number(b.percent || 0), 0) - 100
                            ) < 0.01
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-amber-50 text-amber-700'
                          }`}
                        >
                          Total:{' '}
                          {instantRecipients
                            .reduce((a, b) => a + Number(b.percent || 0), 0)
                            .toFixed(1)}
                          %
                        </span>
                      </div>

                      {instantRecipients.map((row, idx) => {
                        const rowXlm =
                          Number(instantAmountXlm) > 0 && Number(row.percent) > 0
                            ? ((Number(instantAmountXlm) * Number(row.percent)) / 100).toFixed(2)
                            : '0.00';
                        return (
                          <div
                            key={idx}
                            className="rounded-2xl border border-slate-200 bg-[#F8F9FE] p-3.5 space-y-2.5"
                          >
                            <div className="grid gap-2.5 sm:grid-cols-12">
                              <input
                                type="text"
                                value={row.label}
                                onChange={(e) => {
                                  const copy = [...instantRecipients];
                                  copy[idx] = { ...copy[idx], label: e.target.value };
                                  setInstantRecipients(copy);
                                }}
                                placeholder="Label (e.g. Friend name)"
                                className="sm:col-span-4 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs focus:border-[#6C5CE7] focus:outline-none"
                              />
                              <input
                                type="text"
                                required
                                value={row.recipient}
                                onChange={(e) => {
                                  const copy = [...instantRecipients];
                                  copy[idx] = { ...copy[idx], recipient: e.target.value };
                                  setInstantRecipients(copy);
                                }}
                                placeholder="Recipient Stellar G... address"
                                className="sm:col-span-5 rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs focus:border-[#6C5CE7] focus:outline-none"
                              />
                              <div className="sm:col-span-3 flex items-center gap-1.5">
                                <input
                                  type="number"
                                  min="1"
                                  max="100"
                                  step="any"
                                  required
                                  value={row.percent}
                                  onChange={(e) => {
                                    const copy = [...instantRecipients];
                                    copy[idx] = { ...copy[idx], percent: e.target.value };
                                    setInstantRecipients(copy);
                                  }}
                                  placeholder="%"
                                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold focus:border-[#6C5CE7] focus:outline-none"
                                />
                                {instantRecipients.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setInstantRecipients(instantRecipients.filter((_, i) => i !== idx))
                                    }
                                    className="rounded-lg p-2 text-rose-500 hover:bg-rose-50"
                                    aria-label="Remove recipient"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                              <span className="font-bold text-emerald-600">Receives: {rowXlm} XLM</span>
                              {profiles.length > 0 && (
                                <select
                                  value=""
                                  onChange={(e) => {
                                    const picked = profiles.find((p) => p.publicKey === e.target.value);
                                    if (!picked) return;
                                    const copy = [...instantRecipients];
                                    copy[idx] = {
                                      ...copy[idx],
                                      label: picked.displayName || `@${picked.handle}`,
                                      recipient: picked.publicKey,
                                    };
                                    setInstantRecipients(copy);
                                  }}
                                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600"
                                >
                                  <option value="">Pick registered @handle…</option>
                                  {profiles.map((p) => (
                                    <option key={p.publicKey} value={p.publicKey}>
                                      @{p.handle} ({p.displayName})
                                    </option>
                                  ))}
                                </select>
                              )}
                            </div>
                          </div>
                        );
                      })}

                      <button
                        type="button"
                        onClick={() =>
                          setInstantRecipients([...instantRecipients, { label: '', recipient: '', percent: '' }])
                        }
                        className="inline-flex items-center gap-1.5 rounded-xl border border-dashed border-indigo-300 px-3.5 py-2 text-xs font-bold text-[#6052D8] hover:bg-indigo-50 transition"
                      >
                        <Plus className="h-3.5 w-3.5" /> Add Another Recipient
                      </button>
                    </div>

                    <button
                      type="submit"
                      disabled={busyAction === 'instant_split'}
                      className="flex w-full items-center justify-center gap-2 rounded-2xl vela-gradient py-3.5 text-sm font-extrabold text-white shadow-lg shadow-indigo-500/25 hover:opacity-95 disabled:opacity-50 transition"
                    >
                      <Send className="h-4 w-4" />
                      {busyAction === 'instant_split'
                        ? 'Signing & Broadcasting on Stellar Testnet…'
                        : 'Send Instant Split Straight to Wallets'}
                    </button>
                  </div>
                </form>
                  )}
                </div>
              )}

              {/* ==================== DASHBOARD (100% WALLET-SCOPED!) ==================== */}
              {tab === 'dashboard' && (
                <>
                  {/* 4 KPI Cards — strictly THIS wallet's live numbers! */}
                  <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                    <div className="vela-card rounded-2xl p-5">
                      <div className="flex items-center justify-between text-xs font-semibold text-slate-400">
                        <span>My Wallet Balance</span>
                        <Wallet className="h-4 w-4 text-[#6C5CE7]" />
                      </div>
                      <div className="mt-2 text-2xl font-extrabold text-slate-900 tabular-nums">
                        {session.balanceXlm.toLocaleString()} XLM
                      </div>
                      <div className="mt-1 text-[11px] font-semibold text-emerald-600">
                        ≈ ${(session.balanceXlm * xlmUsdRate).toFixed(2)} USD · Live Horizon
                      </div>
                    </div>

                    <div className="vela-card rounded-2xl p-5">
                      <div className="flex items-center justify-between text-xs font-semibold text-slate-400">
                        <span>My Locked in Escrow</span>
                        <Lock className="h-4 w-4 text-indigo-500" />
                      </div>
                      <div className="mt-2 text-2xl font-extrabold text-slate-900 tabular-nums">
                        {myLockedXlm.toLocaleString()} XLM
                      </div>
                      <div className="mt-1 text-[11px] font-semibold text-slate-500">
                        ≈ ${(myLockedXlm * xlmUsdRate).toFixed(2)} USD across your active deals
                      </div>
                    </div>

                    <div className="vela-card rounded-2xl p-5">
                      <div className="flex items-center justify-between text-xs font-semibold text-slate-400">
                        <span>My Released &amp; Split</span>
                        <ArrowDownLeft className="h-4 w-4 text-emerald-500" />
                      </div>
                      <div className="mt-2 text-2xl font-extrabold text-slate-900 tabular-nums">
                        {myReleasedXlm.toLocaleString()} XLM
                      </div>
                      <div className="mt-1 text-[11px] font-semibold text-emerald-600">
                        {myTxLog.filter((t) => t.action === 'release_milestone').length} atomic settlement(s)
                      </div>
                    </div>

                    <div className="vela-card rounded-2xl p-5">
                      <div className="flex items-center justify-between text-xs font-semibold text-slate-400">
                        <span>My Escrow Deals</span>
                        <Zap className="h-4 w-4 text-amber-500" />
                      </div>
                      <div className="mt-2 text-2xl font-extrabold text-slate-900 tabular-nums">
                        {myDeals.length}
                      </div>
                      <div className="mt-1 text-[11px] font-semibold text-slate-500">
                        ~5.0s Soroban finality · {profiles.length} directory user(s)
                      </div>
                    </div>
                  </div>

                  {/* Middle Row: My Treasury Chart (7) + Global Payout Estimator (5) */}
                  <div className="grid gap-5 lg:grid-cols-12">
                    <div className="vela-card rounded-2xl p-5 lg:col-span-7 min-w-0">
                      <div className="flex items-center justify-between gap-2 mb-4">
                        <div>
                          <h2 className="text-sm font-extrabold text-slate-900">My Treasury &amp; Escrow Activity</h2>
                          <p className="text-[11px] text-slate-400">
                            Verified Soroban volume strictly for {myProfile ? `@${myProfile.handle}` : shortKey(session.publicKey, 6, 4)}
                          </p>
                        </div>
                        <span className="rounded-lg bg-[#F1EFFD] px-2.5 py-1 text-[11px] font-bold text-[#6052D8]">
                          Live RPC
                        </span>
                      </div>
                      {myChartSeries.length === 0 ? (
                        <div className="h-56 w-full flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-[#F8F9FE] p-6 text-center space-y-2.5">
                          <GitBranch className="h-7 w-7 text-[#6C5CE7]" />
                          <div className="text-sm font-extrabold text-slate-800">No escrow activity on this wallet yet</div>
                          <p className="text-xs text-slate-500 max-w-sm">
                            Create your first atomic split deal or share your Stellar address / @handle to receive a milestone payout.
                          </p>
                          <button
                            type="button"
                            onClick={() => setTab('create')}
                            className="mt-1 rounded-xl vela-gradient px-4 py-2 text-xs font-extrabold text-white"
                          >
                            + Create Your First Split Deal
                          </button>
                        </div>
                      ) : (
                        <div className="h-56 w-full">
                          <ResponsiveContainer width="100%" height="100%">
                            <AreaChart data={myChartSeries}>
                              <defs>
                                <linearGradient id="velaArea" x1="0" y1="0" x2="0" y2="1">
                                  <stop offset="5%" stopColor="#6C5CE7" stopOpacity={0.28} />
                                  <stop offset="95%" stopColor="#6C5CE7" stopOpacity={0.01} />
                                </linearGradient>
                              </defs>
                              <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" vertical={false} />
                              <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#94A3B8' }} axisLine={false} tickLine={false} />
                              <YAxis tick={{ fontSize: 11, fill: '#94A3B8' }} axisLine={false} tickLine={false} />
                              <Tooltip />
                              <Area
                                type="monotone"
                                dataKey="volume"
                                stroke="#6C5CE7"
                                strokeWidth={2.5}
                                fill="url(#velaArea)"
                              />
                            </AreaChart>
                          </ResponsiveContainer>
                        </div>
                      )}
                    </div>

                    {/* Global Payout Estimator */}
                    <div className="vela-card rounded-2xl p-5 lg:col-span-5 flex flex-col justify-between gap-4 min-w-0">
                      <div className="flex items-center justify-between">
                        <h2 className="text-sm font-extrabold text-slate-900">Global Payout Estimator</h2>
                        <span className="text-[11px] font-bold text-emerald-600">
                          ● {priceSource === 'live_market_oracle' ? `Live 1 XLM = $${xlmUsdRate}` : `1 XLM = $${xlmUsdRate}`}
                        </span>
                      </div>

                      <div className="space-y-3">
                        <div className="rounded-xl border border-[#ECEEF6] bg-[#F8F9FE] p-3.5">
                          <div className="text-[11px] font-semibold text-slate-400">Escrow Asset (XLM)</div>
                          <div className="mt-1 flex items-center justify-between gap-2">
                            <span className="rounded-lg bg-white border border-slate-200 px-2.5 py-1 text-xs font-extrabold text-slate-800">
                              ⚡ XLM
                            </span>
                            <input
                              type="number"
                              min="1"
                              value={fxAmountXlm}
                              onChange={(e) => setFxAmountXlm(e.target.value)}
                              className="w-32 bg-transparent text-right font-mono text-lg font-extrabold text-slate-900 focus:outline-none"
                            />
                          </div>
                        </div>

                        <div className="flex justify-center -my-1">
                          <div className="rounded-full border border-[#ECEEF6] bg-white p-1.5 text-[#6C5CE7] shadow-sm">
                            <ArrowLeftRight className="h-3.5 w-3.5" />
                          </div>
                        </div>

                        <div className="rounded-xl border border-[#ECEEF6] bg-[#F8F9FE] p-3.5">
                          <div className="text-[11px] font-semibold text-slate-400">Recipient Local Equivalent</div>
                          <div className="mt-1 flex items-center justify-between gap-2">
                            <select
                              value={fxTarget}
                              onChange={(e) => setFxTarget(e.target.value as typeof fxTarget)}
                              className="rounded-lg bg-white border border-slate-200 px-2.5 py-1 text-xs font-extrabold text-slate-800 focus:outline-none"
                            >
                              {Object.entries(fxRates).map(([code, meta]) => (
                                <option key={code} value={code}>
                                  {code} — {meta.label}
                                </option>
                              ))}
                            </select>
                            <div className="font-mono text-lg font-extrabold text-[#6052D8]">{fxConverted}</div>
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => setTab('create')}
                        className="w-full rounded-xl vela-gradient py-3 text-xs font-extrabold text-white shadow-md shadow-indigo-500/20 hover:opacity-95 transition"
                      >
                        Create Atomic Split Deal →
                      </button>
                    </div>
                  </div>

                  {/* Bottom 3-Column Row */}
                  <div className="grid gap-5 lg:grid-cols-3">
                    {/* My Recent Settlements */}
                    <div className="vela-card rounded-2xl p-5 space-y-3.5 min-w-0">
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-extrabold text-slate-900">My Recent Settlements</h3>
                        <button
                          type="button"
                          onClick={() => setTab('ledger')}
                          className="text-xs font-bold text-[#6C5CE7] hover:underline"
                        >
                          View all
                        </button>
                      </div>
                      {myTxLog.length === 0 ? (
                        <div className="rounded-xl border border-dashed border-slate-200 bg-[#F8F9FE] p-5 text-center text-xs text-slate-500">
                          No settlements for your wallet yet.
                        </div>
                      ) : (
                        <div className="space-y-2.5">
                          {myTxLog.slice(0, 4).map((tx) => (
                            <button
                              key={tx.id}
                              type="button"
                              onClick={() => setActiveReceipt(tx)}
                              className="flex w-full items-center justify-between gap-2 rounded-xl border border-slate-100 bg-[#F8F9FE] p-3 text-left hover:border-indigo-200 transition"
                            >
                              <div className="min-w-0">
                                <div className="truncate text-xs font-bold text-slate-900">{tx.label}</div>
                                <div className="font-mono text-[10px] text-slate-400">
                                  {shortKey(tx.txHash, 8, 6)}
                                </div>
                              </div>
                              <div className="text-right shrink-0">
                                <div className="font-mono text-xs font-extrabold text-slate-900">
                                  {tx.amountXlm} XLM
                                </div>
                                <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                                  Confirmed
                                </span>
                              </div>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* My Active Escrow Deals */}
                    <div className="vela-card rounded-2xl p-5 space-y-3.5 min-w-0">
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-extrabold text-slate-900">My Active Deals</h3>
                        <button
                          type="button"
                          onClick={() => setTab('deals')}
                          className="text-xs font-bold text-[#6C5CE7] hover:underline"
                        >
                          Manage
                        </button>
                      </div>
                      {myDeals.length === 0 ? (
                        <div className="rounded-xl border border-dashed border-slate-200 bg-[#F8F9FE] p-5 text-center text-xs text-slate-500">
                          No active escrow deals linked to your wallet yet.
                        </div>
                      ) : (
                        <div className="space-y-2.5">
                          {myDeals.slice(0, 3).map((d) => {
                            const roleLabel =
                              d.client === session.publicKey
                                ? 'Client'
                                : d.splits.some((s) => s.recipient === session.publicKey)
                                ? 'Recipient'
                                : 'Arbitrator';
                            return (
                              <div
                                key={d.id}
                                className="rounded-xl border border-slate-100 bg-[#F8F9FE] p-3 space-y-1.5"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="truncate text-xs font-extrabold text-slate-900">
                                    #{d.id} · {d.title}
                                  </span>
                                  <span className="rounded-full bg-[#F1EFFD] px-2 py-0.5 text-[10px] font-bold text-[#6052D8] shrink-0">
                                    {roleLabel}
                                  </span>
                                </div>
                                <div className="flex items-center justify-between text-[11px] text-slate-500">
                                  <span>{d.status} · {d.splits.length}-way split</span>
                                  <span className="font-mono font-bold text-slate-800">
                                    {d.releasedAmountXlm} / {d.totalAmountXlm} XLM
                                  </span>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* Protocol Health & Public Explorer Summary */}
                    <div className="vela-card rounded-2xl p-5 space-y-4 min-w-0">
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-extrabold text-slate-900">Protocol Status</h3>
                        <a
                          href={explorerContractUrl()}
                          target="_blank"
                          rel="noreferrer"
                          className="text-xs font-bold text-[#6C5CE7] hover:underline"
                        >
                          Explorer →
                        </a>
                      </div>
                      {[
                        { label: 'Atomic Split Accuracy', pct: 100, val: '100%' },
                        { label: 'Stroop Conservation', pct: 100, val: 'Exact' },
                        { label: 'Ledger Finality Speed', pct: 95, val: '~5.0s' },
                        { label: 'Wallet Isolation', pct: 100, val: 'Strict' },
                      ].map((m) => (
                        <div key={m.label} className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold text-slate-600">{m.label}</span>
                            <span className="font-extrabold text-slate-900">{m.val}</span>
                          </div>
                          <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-[#6C5CE7]"
                              style={{ width: `${m.pct}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              )}

              {/* ==================== CASH OUT / BANK RAMP (/app/cashout) ==================== */}
              {tab === 'cashout' && (
                <FiatRampPanel
                  session={session}
                  xlmUsdRate={xlmUsdRate}
                  usdcBalance={usdcBalance}
                  fxRates={fxRates}
                  onToast={showToast}
                />
              )}

              {/* ==================== DEALS & ESCROW ROOM ==================== */}
              {tab === 'deals' && (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-xl font-extrabold text-slate-900">On-Chain Escrow Deals</h2>
                      <p className="text-xs text-slate-500">
                        Showing {dealsScope === 'mine' ? 'only deals involving your connected wallet' : 'all public on-chain deals on Soroban contract'}{' '}
                        <code className="font-mono text-[#6052D8]">{shortKey(VELA_CONTRACT_ID, 8, 6)}</code>.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1">
                        <button
                          type="button"
                          onClick={() => setDealsScope('mine')}
                          className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                            dealsScope === 'mine' ? 'bg-[#F1EFFD] text-[#6052D8]' : 'text-slate-500'
                          }`}
                        >
                          My Deals ({myDeals.length})
                        </button>
                        <button
                          type="button"
                          onClick={() => setDealsScope('all')}
                          className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                            dealsScope === 'all' ? 'bg-[#F1EFFD] text-[#6052D8]' : 'text-slate-500'
                          }`}
                        >
                          <Globe className="h-3.5 w-3.5" /> Public Explorer ({deals.length})
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => setTab('create')}
                        className="inline-flex items-center gap-1.5 rounded-xl vela-gradient px-4 py-2.5 text-xs font-bold text-white shadow-sm"
                      >
                        <Plus className="h-4 w-4" /> New Split Deal
                      </button>
                    </div>
                  </div>

                  {visibleDeals.length === 0 ? (
                    <div className="vela-card rounded-3xl p-10 text-center space-y-3">
                      <div className="text-sm font-extrabold text-slate-800">
                        No escrow deals found for your wallet yet
                      </div>
                      <p className="text-xs text-slate-500 max-w-md mx-auto">
                        Create a new deal and add another wallet&apos;s <span className="font-bold">@handle</span> or{' '}
                        <code className="font-mono">G...</code> address as a split recipient, or share your address so
                        someone can include you in an escrow.
                      </p>
                      <div className="flex flex-wrap justify-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setTab('create')}
                          className="rounded-xl vela-gradient px-4 py-2 text-xs font-extrabold text-white"
                        >
                          + Create Split Deal
                        </button>
                        <button
                          type="button"
                          onClick={() => setDealsScope('all')}
                          className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700"
                        >
                          Inspect Public Contract Deals ({deals.length})
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="grid gap-5">
                      {visibleDeals.map((deal) => {
                        const isClient = session.publicKey === deal.client;
                        const isArbitrator = session.publicKey === deal.arbitrator;
                        const mySplit = deal.splits.find((s) => s.recipient === session.publicKey);
                        return (
                          <div
                            key={deal.id}
                            className={`vela-card rounded-3xl p-5 sm:p-6 space-y-5 ${
                              highlightedDealId === deal.id ? 'ring-2 ring-[#6052D8]' : ''
                            }`}
                          >
                            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                              <div>
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="rounded-lg bg-[#F1EFFD] px-2.5 py-0.5 font-mono text-xs font-bold text-[#6052D8]">
                                    DEAL #{deal.id}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setHighlightedDealId(deal.id);
                                      setShareDeal(deal);
                                    }}
                                    className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-white px-2.5 py-0.5 text-[11px] font-bold text-[#6052D8] hover:bg-[#F1EFFD] transition"
                                  >
                                    <QrCode className="h-3 w-3" /> Share Client Link / QR
                                  </button>
                                  <span
                                    className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                                      deal.status === 'Completed'
                                        ? 'bg-emerald-50 text-emerald-700'
                                        : deal.status === 'Disputed'
                                        ? 'bg-rose-50 text-rose-700'
                                        : deal.status === 'Funded'
                                        ? 'bg-indigo-50 text-[#6052D8]'
                                        : 'bg-amber-50 text-amber-700'
                                    }`}
                                  >
                                    {deal.status}
                                  </span>
                                  {isClient && (
                                    <span className="rounded-full bg-slate-900 px-2.5 py-0.5 text-[10px] font-bold text-white">
                                      You: Client (Payer)
                                    </span>
                                  )}
                                  {mySplit && (
                                    <span className="rounded-full bg-emerald-600 px-2.5 py-0.5 text-[10px] font-bold text-white">
                                      You: Recipient ({(mySplit.bps / 100).toFixed(0)}% Share)
                                    </span>
                                  )}
                                  {isArbitrator && !isClient && (
                                    <span className="rounded-full bg-amber-500 px-2.5 py-0.5 text-[10px] font-bold text-white">
                                      You: Arbitrator
                                    </span>
                                  )}
                                  {!isClient && !mySplit && !isArbitrator && (
                                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-bold text-slate-500">
                                      Public On-Chain Deal (Read-Only)
                                    </span>
                                  )}
                                </div>
                                <h3 className="mt-1.5 text-lg font-extrabold text-slate-900">{deal.title}</h3>
                                <p className="text-xs text-slate-500 font-mono mt-0.5">
                                  Client: {formatAddressLabel(deal.client)} · Arbitrator: {formatAddressLabel(deal.arbitrator)}
                                </p>
                              </div>

                              <div className="text-right">
                                <div className="text-xs font-semibold text-slate-400">Escrow Progress</div>
                                <div className="font-mono text-xl font-extrabold text-slate-900">
                                  {deal.releasedAmountXlm} / {deal.totalAmountXlm} XLM
                                </div>
                                {deal.status === 'Unfunded' && (
                                  <button
                                    type="button"
                                    onClick={() => handleFundDeal(deal)}
                                    disabled={busyAction === `fund-${deal.id}` || !isClient}
                                    className="mt-2 inline-flex items-center gap-1.5 rounded-xl vela-gradient px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
                                  >
                                    <Lock className="h-3.5 w-3.5" />
                                    {busyAction === `fund-${deal.id}`
                                      ? 'Locking XLM…'
                                      : isClient
                                      ? `Fund ${deal.totalAmountXlm} XLM On-Chain`
                                      : 'Only Deal Client Can Fund'}
                                  </button>
                                )}
                              </div>
                            </div>

                            <div className="grid gap-5 lg:grid-cols-12">
                              {/* Milestones */}
                              <div className="lg:col-span-7 space-y-2.5">
                                <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
                                  Milestones ({deal.milestones.length})
                                </div>
                                {deal.milestones.map((m, idx) => (
                                  <div
                                    key={`${deal.id}-m-${idx}`}
                                    className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-100 bg-[#F8F9FE] p-3.5"
                                  >
                                    <div>
                                      <div className="text-sm font-bold text-slate-900">{m.title}</div>
                                      <div className="font-mono text-xs font-semibold text-[#6C5CE7]">
                                        {m.amountXlm} XLM (≈ ${(m.amountXlm * xlmUsdRate).toFixed(2)})
                                        {mySplit && (
                                          <span className="ml-2 text-emerald-600">
                                            · Your share: {((m.amountXlm * mySplit.bps) / 10000).toFixed(2)} XLM
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                    {m.released ? (
                                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-bold text-emerald-700">
                                        <CheckCircle2 className="h-3.5 w-3.5" /> Released &amp; Split
                                      </span>
                                    ) : deal.status === 'Funded' ? (
                                      <button
                                        type="button"
                                        onClick={() => handleReleaseMilestone(deal, idx)}
                                        disabled={busyAction === `rel-${deal.id}-${idx}` || !isClient}
                                        className="inline-flex items-center gap-1.5 rounded-xl vela-gradient px-3.5 py-2 text-xs font-bold text-white disabled:opacity-50"
                                      >
                                        <Zap className="h-3.5 w-3.5" />
                                        {busyAction === `rel-${deal.id}-${idx}`
                                          ? 'Splitting On-Chain…'
                                          : isClient
                                          ? 'Approve & Split Now'
                                          : 'Awaiting Client Approval'}
                                      </button>
                                    ) : (
                                      <span className="text-xs font-semibold text-slate-400">Waiting for funding</span>
                                    )}
                                  </div>
                                ))}

                                {deal.status === 'Funded' && isClient && (
                                  <button
                                    type="button"
                                    onClick={() => handleRaiseDispute(deal)}
                                    disabled={busyAction === `disp-${deal.id}`}
                                    className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-600 hover:underline pt-1"
                                  >
                                    <AlertTriangle className="h-3.5 w-3.5" /> Freeze Remaining Funds (Dispute)
                                  </button>
                                )}

                                {deal.status === 'Disputed' && isArbitrator && (
                                  <div className="flex flex-wrap gap-2 pt-2">
                                    <button
                                      type="button"
                                      onClick={() => handleResolveDispute(deal, true)}
                                      disabled={busyAction === `res-${deal.id}-ref`}
                                      className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 transition"
                                    >
                                      {busyAction === `res-${deal.id}-ref` ? 'Refunding…' : 'Arbitrator: Refund Client'}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleResolveDispute(deal, false)}
                                      disabled={busyAction === `res-${deal.id}-pay`}
                                      className="rounded-xl vela-gradient px-3.5 py-2 text-xs font-bold text-white hover:opacity-95 transition"
                                    >
                                      {busyAction === `res-${deal.id}-pay` ? 'Splitting…' : 'Arbitrator: Split to Team'}
                                    </button>
                                  </div>
                                )}
                              </div>

                              {/* Atomic Split Waterfall */}
                              <div className="lg:col-span-5 space-y-2.5">
                                <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
                                  Atomic Payout Waterfall (100%)
                                </div>
                                <div className="rounded-2xl border border-indigo-100 bg-[#F8F9FE] p-4 space-y-2.5">
                                  {deal.splits.map((s) => {
                                    const isMe = s.recipient === session.publicKey;
                                    return (
                                      <div key={`${s.recipient}-${s.label}`} className="flex items-center justify-between gap-2 text-xs">
                                        <div className="min-w-0">
                                          <div className="font-bold text-slate-900 truncate">
                                            {s.label}{' '}
                                            {isMe && (
                                              <span className="ml-1 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-extrabold text-emerald-700">
                                                YOU
                                              </span>
                                            )}
                                          </div>
                                          <div className="font-mono text-[10px] text-slate-500">
                                            {formatAddressLabel(s.recipient)}
                                          </div>
                                        </div>
                                        <span className="rounded-lg bg-white border border-indigo-100 px-2.5 py-1 font-mono font-extrabold text-[#6052D8] shrink-0">
                                          {(s.bps / 100).toFixed(0)}%
                                        </span>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* ==================== CREATE SPLIT DEAL WIZARD ==================== */}
              {tab === 'create' && (
                <form onSubmit={handleCreateDeal} className="grid gap-6 lg:grid-cols-12">
                  <div className="vela-card rounded-3xl p-6 lg:col-span-7 space-y-5">
                    <div>
                      <h2 className="text-lg font-extrabold text-slate-900">1. Deal &amp; Milestones</h2>
                      <p className="text-xs text-slate-500">
                        Deploys a real multi-milestone escrow record onto Stellar Soroban Testnet from your wallet.
                      </p>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <label className="text-xs font-bold text-slate-600">Deal Title</label>
                        <input
                          required
                          value={dealTitle}
                          onChange={(e) => setDealTitle(e.target.value)}
                          className="mt-1 w-full rounded-xl border border-slate-200 bg-[#F8F9FE] px-3.5 py-2.5 text-sm font-semibold focus:border-[#6C5CE7] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="text-xs font-bold text-slate-600">Arbitrator Address (Optional)</label>
                        <input
                          value={arbitratorAddr}
                          onChange={(e) => setArbitratorAddr(e.target.value)}
                          placeholder="G... (defaults to your wallet)"
                          className="mt-1 w-full rounded-xl border border-slate-200 bg-[#F8F9FE] px-3.5 py-2.5 font-mono text-xs focus:border-[#6C5CE7] focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-bold uppercase tracking-wider text-slate-400">Milestones</label>
                        <button
                          type="button"
                          onClick={() =>
                            setMilestones((prev) => [
                              ...prev,
                              { title: `Milestone ${prev.length + 1}`, amountXlm: '50' },
                            ])
                          }
                          className="text-xs font-bold text-[#6C5CE7] hover:underline"
                        >
                          + Add Milestone
                        </button>
                      </div>
                      {milestones.map((m, idx) => (
                        <div key={idx} className="flex flex-col sm:grid sm:grid-cols-12 gap-2 sm:items-center">
                          <input
                            required
                            value={m.title}
                            onChange={(e) => {
                              const next = [...milestones];
                              next[idx] = { ...m, title: e.target.value };
                              setMilestones(next);
                            }}
                            className="w-full sm:col-span-7 rounded-xl border border-slate-200 bg-[#F8F9FE] px-3 py-2 text-xs font-semibold"
                          />
                          <div className="flex items-center gap-2 sm:col-span-5">
                            <input
                              required
                              type="number"
                              min="1"
                              value={m.amountXlm}
                              onChange={(e) => {
                                const next = [...milestones];
                                next[idx] = { ...m, amountXlm: e.target.value };
                                setMilestones(next);
                              }}
                              className="w-full rounded-xl border border-slate-200 bg-[#F8F9FE] px-3 py-2 font-mono text-xs font-bold text-right"
                            />
                            <span className="text-[11px] font-bold text-slate-400 shrink-0">XLM</span>
                            {milestones.length > 1 && (
                              <button
                                type="button"
                                onClick={() => setMilestones(milestones.filter((_, i) => i !== idx))}
                                className="p-1.5 text-rose-500 hover:text-rose-700 shrink-0"
                                aria-label="Remove milestone"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Right Column: Real Multi-Wallet Atomic Waterfall Builder */}
                  <div className="vela-card rounded-3xl p-6 lg:col-span-5 space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h2 className="text-lg font-extrabold text-slate-900">2. Atomic Split</h2>
                        <p className="text-xs text-slate-500">Pick registered @handles or paste real G... wallets</p>
                      </div>
                      <div className="flex items-center gap-2">
                        {splits.length < 8 && (
                          <button
                            type="button"
                            onClick={() =>
                              setSplits((prev) => [
                                ...prev,
                                { label: `Recipient ${prev.length + 1}`, recipient: '', bps: 0 },
                              ])
                            }
                            className="text-xs font-bold text-[#6C5CE7] hover:underline"
                          >
                            + Add
                          </button>
                        )}
                        <span
                          className={`rounded-full px-3 py-1 font-mono text-xs font-extrabold ${
                            totalBps === 10000 ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                          }`}
                        >
                          {(totalBps / 100).toFixed(0)}% / 100%
                        </span>
                      </div>
                    </div>

                    <div className="space-y-3">
                      {splits.map((s, idx) => {
                        const validAddr = isValidStellarPublicKey(s.recipient);
                        return (
                          <div key={idx} className="rounded-2xl border border-slate-100 bg-[#F8F9FE] p-3 space-y-2">
                            <div className="flex items-center justify-between gap-2">
                              <input
                                required
                                value={s.label}
                                onChange={(e) => {
                                  const next = [...splits];
                                  next[idx] = { ...s, label: e.target.value };
                                  setSplits(next);
                                }}
                                className="w-full bg-transparent text-xs font-bold text-slate-900 focus:outline-none"
                              />
                              <div className="flex items-center gap-1 shrink-0">
                                <input
                                  type="number"
                                  min="1"
                                  max="100"
                                  value={Math.round(s.bps / 100)}
                                  onChange={(e) => {
                                    const next = [...splits];
                                    next[idx] = { ...s, bps: Math.max(0, Number(e.target.value)) * 100 };
                                    setSplits(next);
                                  }}
                                  className="w-14 rounded-lg border border-slate-200 bg-white px-2 py-1 text-right font-mono text-xs font-bold text-[#6052D8]"
                                />
                                <span className="text-xs font-bold text-slate-500">%</span>
                                {splits.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => setSplits(splits.filter((_, i) => i !== idx))}
                                    className="p-1 text-rose-400 hover:text-rose-600"
                                    aria-label="Remove recipient"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>

                            {/* Quick-pick from Registered Vela Users */}
                            {profiles.length > 0 && (
                              <select
                                value={profiles.some((p) => p.publicKey === s.recipient) ? s.recipient : ''}
                                onChange={(e) => {
                                  const chosen = profiles.find((p) => p.publicKey === e.target.value);
                                  if (!chosen) return;
                                  const next = [...splits];
                                  next[idx] = {
                                    ...s,
                                    label: chosen.displayName || `@${chosen.handle}`,
                                    recipient: chosen.publicKey,
                                  };
                                  setSplits(next);
                                }}
                                className="w-full rounded-lg border border-indigo-100 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 focus:border-[#6C5CE7] focus:outline-none"
                              >
                                <option value="">Select registered @handle (or paste G... below)</option>
                                {profiles.map((p) => (
                                  <option key={p.publicKey} value={p.publicKey}>
                                    @{p.handle} — {p.displayName} ({shortKey(p.publicKey, 5, 4)})
                                  </option>
                                ))}
                              </select>
                            )}

                            <input
                              required
                              value={s.recipient}
                              placeholder="Paste recipient Stellar public key (G...)"
                              onChange={(e) => {
                                const next = [...splits];
                                next[idx] = { ...s, recipient: e.target.value.trim() };
                                setSplits(next);
                              }}
                              className={`w-full rounded-lg border bg-white px-2.5 py-1.5 font-mono text-[10px] focus:outline-none ${
                                !s.recipient
                                  ? 'border-slate-200 text-slate-600'
                                  : validAddr
                                  ? 'border-emerald-300 text-emerald-800'
                                  : 'border-rose-300 text-rose-700'
                              }`}
                            />
                          </div>
                        );
                      })}
                    </div>

                    <div className="rounded-2xl bg-[#F1EFFD] p-3.5 flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-700">Total Escrow Value</span>
                      <span className="font-mono text-base font-extrabold text-[#6052D8]">
                        {totalDealXlm.toLocaleString()} XLM
                      </span>
                    </div>

                    <button
                      type="submit"
                      disabled={busyAction === 'create_deal' || totalBps !== 10000}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-2xl vela-gradient py-3.5 text-sm font-extrabold text-white shadow-lg shadow-indigo-500/25 hover:opacity-95 transition disabled:opacity-50"
                    >
                      <GitBranch className="h-4 w-4" />
                      {busyAction === 'create_deal'
                        ? 'Deploying Deal On-Chain…'
                        : 'Deploy Escrow & Waterfall On-Chain'}
                    </button>
                  </div>
                </form>
              )}

              {/* ==================== WATERFALL LEDGER ==================== */}
              {tab === 'ledger' && (
                <div className="vela-card rounded-3xl p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-lg font-extrabold text-slate-900">Verified On-Chain Waterfall Ledger</h2>
                      <p className="text-xs text-slate-500">
                        Click any row to open its downloadable PNG/PDF settlement receipt or verify directly on Stellar Expert.
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1">
                        <button
                          type="button"
                          onClick={() => setLedgerScope('mine')}
                          className={`rounded-lg px-3 py-1 text-xs font-bold transition ${
                            ledgerScope === 'mine' ? 'bg-[#F1EFFD] text-[#6052D8]' : 'text-slate-500'
                          }`}
                        >
                          My Activity ({myTxLog.length})
                        </button>
                        <button
                          type="button"
                          onClick={() => setLedgerScope('all')}
                          className={`rounded-lg px-3 py-1 text-xs font-bold transition ${
                            ledgerScope === 'all' ? 'bg-[#F1EFFD] text-[#6052D8]' : 'text-slate-500'
                          }`}
                        >
                          All Contract ({txLog.length})
                        </button>
                      </div>
                      <span className="hidden sm:inline-flex items-center gap-1 rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700">
                        <ShieldCheck className="h-3.5 w-3.5" /> Stellar Testnet
                      </span>
                    </div>
                  </div>

                  {visibleTxLog.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-slate-200 bg-[#F8F9FE] p-8 text-center text-xs text-slate-500">
                      No verified on-chain transactions for your wallet yet.
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {visibleTxLog.map((tx) => (
                        <div
                          key={tx.id}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-100 bg-[#F8F9FE] p-4"
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-slate-900">{tx.label}</div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
                              <span>Deal #{tx.dealId}</span>
                              <span>{new Date(tx.timestamp).toLocaleString()}</span>
                              <a
                                href={explorerTxUrl(tx.txHash)}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 font-mono font-bold text-[#6C5CE7] hover:underline"
                              >
                                {shortKey(tx.txHash, 10, 8)} <ExternalLink className="h-3 w-3" />
                              </a>
                            </div>
                          </div>
                          <div className="flex items-center gap-3">
                            <span className="font-mono text-sm font-extrabold text-slate-900">
                              {tx.amountXlm} XLM
                            </span>
                            <button
                              type="button"
                              onClick={() => setActiveReceipt(tx)}
                              className="inline-flex items-center gap-1 rounded-xl border border-indigo-200 bg-white px-3 py-1.5 text-xs font-bold text-[#6052D8] hover:bg-[#F1EFFD] transition"
                            >
                              <Receipt className="h-3.5 w-3.5" /> Receipt
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* ==================== PROFILE, WALLET & DIRECTORY ==================== */}
              {tab === 'profile' && (
                <div className="grid gap-6 lg:grid-cols-12">
                  {/* Left: Claim / Update Profile + Wallet Keys */}
                  <div className="lg:col-span-7 space-y-6">
                    <form onSubmit={handleSaveProfile} className="vela-card rounded-3xl p-6 space-y-4">
                      <div>
                        <h2 className="text-lg font-extrabold text-slate-900">My Vela Identity</h2>
                        <p className="text-xs text-slate-500">
                          Link a unique <code className="font-mono text-[#6052D8]">@handle</code> to your Stellar wallet
                          so other users can discover and pay you in real multi-wallet escrow splits.
                        </p>
                      </div>

                      <div className="grid gap-4 sm:grid-cols-2">
                        <div>
                          <label className="text-xs font-bold text-slate-600">@handle (unique)</label>
                          <input
                            required
                            value={profileHandle}
                            onChange={(e) => setProfileHandle(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
                            placeholder="e.g. bami_dev"
                            className="mt-1 w-full rounded-xl border border-slate-200 bg-[#F8F9FE] px-3.5 py-2.5 font-mono text-sm font-bold focus:border-[#6C5CE7] focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="text-xs font-bold text-slate-600">Display Name</label>
                          <input
                            required
                            value={profileName}
                            onChange={(e) => setProfileName(e.target.value)}
                            placeholder="e.g. Bami Studio"
                            className="mt-1 w-full rounded-xl border border-slate-200 bg-[#F8F9FE] px-3.5 py-2.5 text-sm font-semibold focus:border-[#6C5CE7] focus:outline-none"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="text-xs font-bold text-slate-600">Account Role</label>
                        <select
                          value={profileRole}
                          onChange={(e) => setProfileRole(e.target.value as VelaUserProfile['role'])}
                          className="mt-1 w-full rounded-xl border border-slate-200 bg-[#F8F9FE] px-3.5 py-2.5 text-sm font-semibold focus:border-[#6C5CE7] focus:outline-none"
                        >
                          <option value="Client">Client (Funds Escrows)</option>
                          <option value="Freelancer">Freelancer (Receives Splits)</option>
                          <option value="Agency">Agency / Team Lead</option>
                          <option value="Arbitrator">Independent Arbitrator</option>
                        </select>
                      </div>

                      <button
                        type="submit"
                        disabled={busyAction === 'save_profile'}
                        className="inline-flex items-center justify-center gap-2 rounded-xl vela-gradient px-5 py-2.5 text-xs font-extrabold text-white shadow-md shadow-indigo-500/20 hover:opacity-95 transition"
                      >
                        <UserCheck className="h-4 w-4" />
                        {busyAction === 'save_profile' ? 'Saving to Cloud…' : 'Save Public Profile'}
                      </button>
                    </form>

                    {/* Connected Wallet Credentials & Multi-Wallet Switcher */}
                    <div className="vela-card rounded-3xl p-6 space-y-4">
                      <div className="flex items-center justify-between">
                        <div>
                          <h3 className="text-base font-extrabold text-slate-900">Connected Stellar Wallet</h3>
                          <p className="text-xs text-slate-500">
                            Mode: {session.mode === 'freighter' ? 'Freighter Extension' : 'Testnet Friendbot Wallet'} ·
                            Live Balance: <strong>{session.balanceXlm.toLocaleString()} XLM</strong>
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={handleDisconnect}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100"
                        >
                          <LogOut className="h-3.5 w-3.5" /> Switch Wallet
                        </button>
                      </div>

                      <div className="rounded-2xl border border-slate-100 bg-[#F8F9FE] p-3.5 space-y-1.5">
                        <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
                          <span>Public Key (Share to Receive Instant Splits &amp; Escrow Payouts)</span>
                          <button
                            type="button"
                            onClick={() => copyText(session.publicKey, 'Public Key')}
                            className="inline-flex items-center gap-1 text-[#6052D8] hover:underline"
                          >
                            <Copy className="h-3 w-3" /> Copy
                          </button>
                        </div>
                        <div className="font-mono text-xs text-slate-800 break-all">{session.publicKey}</div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5">
                        <div className="text-xs text-emerald-900">
                          <strong>Stellar Testnet Faucet:</strong> Fund your connected wallet address with 10,000 free Testnet XLM directly via Friendbot.
                        </div>
                        <button
                          type="button"
                          onClick={handleFundConnectedWallet}
                          disabled={busyAction === 'fund_connected'}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-extrabold text-white hover:bg-emerald-700 transition"
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                          {busyAction === 'fund_connected' ? 'Funding…' : 'Fund Connected Wallet (+10,000 XLM)'}
                        </button>
                      </div>

                      {session.secretKey && (
                        <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-3.5 space-y-1.5">
                          <div className="flex items-center justify-between text-[11px] font-bold text-amber-800">
                            <span>Testnet Secret Key (Save to re-open this wallet on any device)</span>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setRevealSecret((v) => !v)}
                                className="inline-flex items-center gap-1 hover:underline"
                              >
                                {revealSecret ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                                {revealSecret ? 'Hide' : 'Reveal'}
                              </button>
                              <button
                                type="button"
                                onClick={() => copyText(session.secretKey!, 'Secret Key')}
                                className="inline-flex items-center gap-1 hover:underline"
                              >
                                <Copy className="h-3 w-3" /> Copy
                              </button>
                            </div>
                          </div>
                          <div className="font-mono text-xs text-amber-950 break-all">
                            {revealSecret ? session.secretKey : 'S•••••••••••••••••••••••••••••••••••••••••••••••••••••••'}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Right: Real Registered Vela Directory */}
                  <div className="vela-card rounded-3xl p-6 lg:col-span-5 space-y-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <h3 className="text-base font-extrabold text-slate-900">Vela User Directory</h3>
                        <p className="text-xs text-slate-500">Real wallets registered on Stellar Testnet</p>
                      </div>
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#F1EFFD] px-2.5 py-1 text-xs font-bold text-[#6052D8]">
                        <Users className="h-3.5 w-3.5" /> {profiles.length}
                      </span>
                    </div>

                    {profiles.length === 0 ? (
                      <div className="rounded-2xl border border-dashed border-slate-200 bg-[#F8F9FE] p-6 text-center text-xs text-slate-500">
                        No handles claimed yet. Save your profile on the left to be the first verified user in the directory!
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {profiles.map((p) => {
                          const isMe = p.publicKey === session.publicKey;
                          return (
                            <div
                              key={p.publicKey}
                              className="flex items-center justify-between gap-2 rounded-2xl border border-slate-100 bg-[#F8F9FE] p-3"
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-extrabold text-slate-900 truncate">
                                  @{p.handle}{' '}
                                  <span className="font-semibold text-slate-500">· {p.displayName}</span>
                                </div>
                                <div className="font-mono text-[10px] text-slate-400">
                                  {p.role} · {shortKey(p.publicKey, 6, 5)}
                                </div>
                              </div>
                              {isMe ? (
                                <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-bold text-emerald-700 shrink-0">
                                  You
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSplits([
                                      { label: p.displayName || `@${p.handle}`, recipient: p.publicKey, bps: 10000 },
                                    ]);
                                    setTab('create');
                                    showToast(`Added @${p.handle} to new atomic split!`);
                                  }}
                                  className="rounded-xl bg-white border border-indigo-200 px-3 py-1.5 text-[11px] font-bold text-[#6052D8] hover:bg-[#F1EFFD] shrink-0"
                                >
                                  Pay →
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </main>
      </div>

      {/* Mobile "More" Slide-Up Sheet */}
      {mobileMoreOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            aria-label="Close menu"
            onClick={() => setMobileMoreOpen(false)}
            className="absolute inset-0 bg-black/50 backdrop-blur-xs"
          />
          <div className="absolute inset-x-3 bottom-20 rounded-3xl border border-[#E9E6F4] bg-white p-4 shadow-2xl">
            <div className="flex items-center justify-between px-1 pb-3 border-b border-[#ECEEF6]">
              <span className="font-syne text-sm font-bold text-[#0B0B14]">More Tools</span>
              <button
                type="button"
                onClick={() => setMobileMoreOpen(false)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-3 grid grid-cols-1 gap-2">
              {navItems.slice(3).map((item) => {
                const Icon = item.icon;
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setTab(item.id);
                      setMobileMoreOpen(false);
                    }}
                    className={`flex items-center gap-3 rounded-2xl px-4 py-3 text-left text-sm font-bold transition ${
                      active
                        ? 'bg-[#6052D8] text-white shadow-md shadow-[#6052D8]/25'
                        : 'bg-[#FAF9F5] text-slate-800 hover:bg-[#F1EFFD]'
                    }`}
                  >
                    <Icon className={`h-4 w-4 ${active ? 'text-white' : 'text-[#6052D8]'}`} />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Mobile Bottom Navigation (3 Primary Tabs + More) */}
      <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t border-[#ECEEF6] bg-white/95 pb-[env(safe-area-inset-bottom,0px)] backdrop-blur-md lg:hidden">
        {navItems.slice(0, 3).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id && !mobileMoreOpen;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                setMobileMoreOpen(false);
              }}
              className={`flex flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-bold transition ${
                active ? 'text-[#6052D8]' : 'text-slate-400'
              }`}
            >
              <Icon className="h-4.5 w-4.5 shrink-0" />
              <span>{item.short}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileMoreOpen((v) => !v)}
          className={`flex flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-bold transition ${
            mobileMoreOpen || ['create', 'ledger', 'profile'].includes(tab)
              ? 'text-[#6052D8]'
              : 'text-slate-400'
          }`}
        >
          <LayoutGrid className="h-4.5 w-4.5 shrink-0" />
          <span>More</span>
        </button>
      </nav>

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-20 right-4 lg:bottom-6 lg:right-6 z-50 max-w-sm rounded-2xl bg-slate-900 px-4 py-3 text-xs font-bold text-white shadow-2xl border border-white/10">
          {toast}
        </div>
      )}

      {/* Downloadable On-Chain Settlement Receipt Modal */}
      <ReceiptModal
        tx={activeReceipt}
        deal={receiptDeal}
        xlmUsdRate={xlmUsdRate}
        onClose={() => setActiveReceipt(null)}
      />

      {/* Shareable Client Escrow Link & QR Modal */}
      <ShareDealModal deal={shareDeal} onClose={() => setShareDeal(null)} />

      {/* 4-Step Interactive Vela Guided Tour */}
      <VelaTourModal
        open={showVelaTour}
        onSelectTab={(nextTab) => setTab(nextTab)}
        onFinish={() => setShowVelaTour(false)}
      />
    </div>
  );
}
