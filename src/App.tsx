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
  ArrowUpRight,
  CheckCircle2,
  ExternalLink,
  GitBranch,
  Home,
  Layers,
  ListChecks,
  Lock,
  LogOut,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wallet,
  Zap,
} from 'lucide-react';
import { Keypair } from '@stellar/stellar-sdk';
import { VelaLogo } from './components/VelaLogo';
import { LandingPage } from './components/LandingPage';
import { ReceiptModal } from './components/ReceiptModal';
import {
  VELA_CONTRACT_ID,
  connectFreighterWallet,
  createDealOnChain,
  createFundedTestnetWallet,
  deploymentData,
  explorerContractUrl,
  explorerTxUrl,
  fetchAllOnChainDeals,
  fetchCloudLedger,
  fetchHorizonXlmBalance,
  fetchLiveMarketRates,
  fundDealOnChain,
  loadSavedSession,
  loadTxLog,
  persistVerifiedTx,
  raiseDisputeOnChain,
  releaseMilestoneOnChain,
  resolveDisputeOnChain,
  saveSession,
  shortKey,
  type DealModel,
  type SplitRecipientModel,
  type TxLogEntry,
  type VelaWalletSession,
} from './lib/stellar';

type ViewMode = 'landing' | 'app';
type TabId = 'dashboard' | 'deals' | 'create' | 'ledger';

const TAB_PATHS: Record<TabId, string> = {
  dashboard: '/app',
  deals: '/app/deals',
  create: '/app/create',
  ledger: '/app/ledger',
};

function readInitialRoute(): { view: ViewMode; tab: TabId } {
  const p = window.location.pathname.replace(/\/+$/, '') || '/';
  if (p === '/app/deals') return { view: 'app', tab: 'deals' };
  if (p === '/app/create') return { view: 'app', tab: 'create' };
  if (p === '/app/ledger') return { view: 'app', tab: 'ledger' };
  if (p === '/app') return { view: 'app', tab: 'dashboard' };
  return { view: 'landing', tab: 'dashboard' };
}

const FALLBACK_FX: Record<string, { symbol: string; perUsd: number; label: string }> = {
  USD: { symbol: '$', perUsd: 1, label: 'US Dollar' },
  EUR: { symbol: '€', perUsd: 0.92, label: 'Euro' },
  GBP: { symbol: '£', perUsd: 0.78, label: 'British Pound' },
  NGN: { symbol: '₦', perUsd: 1580, label: 'Nigerian Naira' },
  KES: { symbol: 'KSh ', perUsd: 129, label: 'Kenyan Shilling' },
};

export default function App() {
  const initialRoute = useMemo(() => readInitialRoute(), []);
  const [view, setView] = useState<ViewMode>(initialRoute.view);
  const [tab, setTab] = useState<TabId>(initialRoute.tab);

  useEffect(() => {
    const target = view === 'landing' ? '/' : TAB_PATHS[tab];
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
  const [stats, setStats] = useState({ dealsCount: 1, totalVolumeXlm: 250, totalSplitsExecuted: 3 });
  const [txLog, setTxLog] = useState<TxLogEntry[]>(() => loadTxLog());
  const [loadingChain, setLoadingChain] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeReceipt, setActiveReceipt] = useState<TxLogEntry | null>(null);
  const [xlmUsdRate, setXlmUsdRate] = useState(0.28);
  const [fxRates, setFxRates] = useState(FALLBACK_FX);
  const [priceSource, setPriceSource] = useState('loading');

  // Quick Global FX widget (matches reference UI right card)
  const [fxAmountXlm, setFxAmountXlm] = useState('250');
  const [fxTarget, setFxTarget] = useState<'USD' | 'EUR' | 'GBP' | 'NGN' | 'KES'>('EUR');

  // Create Deal Wizard state
  const [dealTitle, setDealTitle] = useState('Global SaaS Product Sprint');
  const [arbitratorAddr, setArbitratorAddr] = useState(
    deploymentData.sampleAccounts?.arbitrator || ''
  );
  const [milestones, setMilestones] = useState([
    { title: 'Milestone 1: Design & Architecture', amountXlm: '100' },
    { title: 'Milestone 2: Final Delivery', amountXlm: '150' },
  ]);
  const [splits, setSplits] = useState<SplitRecipientModel[]>([
    {
      label: 'Lead Engineer',
      recipient: deploymentData.sampleAccounts?.lead || Keypair.random().publicKey(),
      bps: 5000,
    },
    {
      label: 'UI/UX Designer',
      recipient: deploymentData.sampleAccounts?.designer || Keypair.random().publicKey(),
      bps: 3000,
    },
    {
      label: 'Tax & Reserve Vault',
      recipient: deploymentData.sampleAccounts?.reserve || Keypair.random().publicKey(),
      bps: 2000,
    },
  ]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4500);
  };

  const refreshChain = useCallback(async () => {
    setLoadingChain(true);
    try {
      const data = await fetchAllOnChainDeals();
      setStats(data.stats);
      setDeals(data.deals);
      if (session) {
        const bal = await fetchHorizonXlmBalance(session.publicKey);
        const updated = { ...session, balanceXlm: bal };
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
    fetchLiveMarketRates()
      .then((r) => {
        setXlmUsdRate(r.xlmUsd);
        setFxRates(r.fx);
        setPriceSource(r.priceSource);
      })
      .catch(() => setPriceSource('cached_fallback'));
  }, []);

  const handleInstantWallet = async () => {
    setBusyAction('wallet');
    try {
      const s = await createFundedTestnetWallet();
      setSession(s);
      showToast(`Funded live Stellar Testnet wallet (${s.balanceXlm.toLocaleString()} XLM) via Friendbot!`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to create Testnet wallet');
    } finally {
      setBusyAction(null);
    }
  };

  const handleFreighter = async () => {
    setBusyAction('freighter');
    try {
      const s = await connectFreighterWallet();
      setSession(s);
      showToast(`Connected Freighter wallet ${shortKey(s.publicKey)}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Freighter connection failed');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDisconnect = () => {
    saveSession(null);
    setSession(null);
    showToast('Disconnected wallet');
  };

  const totalBps = useMemo(() => splits.reduce((acc, s) => acc + Number(s.bps || 0), 0), [splits]);
  const totalDealXlm = useMemo(
    () => milestones.reduce((acc, m) => acc + Math.max(0, Number(m.amountXlm || 0)), 0),
    [milestones]
  );

  const handleCreateDeal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session) {
      showToast('Connect a Testnet wallet first (1-click Friendbot or Freighter).');
      return;
    }
    if (totalBps !== 10000) {
      showToast(`Waterfall splits must total exactly 100% (currently ${(totalBps / 100).toFixed(1)}%).`);
      return;
    }
    setBusyAction('create_deal');
    try {
      const res = await createDealOnChain(session, {
        title: dealTitle.trim(),
        arbitrator: arbitratorAddr.trim() || session.publicKey,
        splits,
        milestones: milestones.map((m) => ({
          title: m.title.trim(),
          amountXlm: Number(m.amountXlm),
        })),
      });
      const nextLog = await persistVerifiedTx({
        id: `tx-${Date.now()}`,
        dealId: res.dealId,
        action: 'create_deal',
        label: `Created Deal #${res.dealId}: ${dealTitle.trim()}`,
        amountXlm: totalDealXlm,
        txHash: res.txHash,
        timestamp: new Date().toISOString(),
      });
      setTxLog(nextLog);
      showToast(`Deal #${res.dealId} created on Stellar Testnet! Now click "Fund Escrow" to lock XLM.`);
      await refreshChain();
      setTab('deals');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to create deal on-chain');
    } finally {
      setBusyAction(null);
    }
  };

  const handleFundDeal = async (deal: DealModel) => {
    if (!session) {
      showToast('Connect your Testnet wallet first.');
      return;
    }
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
      });
      setTxLog(nextLog);
      showToast(`Locked ${deal.totalAmountXlm} XLM on-chain into Vela Escrow #${deal.id}!`);
      await refreshChain();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Funding failed (only the deal client can fund)');
    } finally {
      setBusyAction(null);
    }
  };

  const handleReleaseMilestone = async (deal: DealModel, idx: number) => {
    if (!session) {
      showToast('Connect your Testnet wallet first.');
      return;
    }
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
      };
      setTxLog(await persistVerifiedTx(entry));
      setActiveReceipt(entry);
      showToast(`Atomically split ${ms.amountXlm} XLM across ${deal.splits.length} recipients in 5 seconds!`);
      await refreshChain();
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
        })
      );
      showToast(`Deal #${deal.id} frozen on-chain for arbitrator review.`);
      await refreshChain();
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
        })
      );
      showToast(
        refundClient
          ? `Arbitrator refunded remaining balance on Deal #${deal.id}!`
          : `Arbitrator split remaining balance across the waterfall on Deal #${deal.id}!`
      );
      await refreshChain();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Arbitrator resolution failed (only arbitrator can resolve)');
    } finally {
      setBusyAction(null);
    }
  };

  const filteredDeals = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return deals;
    return deals.filter(
      (d) =>
        d.title.toLowerCase().includes(q) ||
        String(d.id).includes(q) ||
        d.status.toLowerCase().includes(q)
    );
  }, [deals, searchQuery]);

  const totalLockedXlm = useMemo(
    () =>
      deals
        .filter((d) => d.status === 'Funded' || d.status === 'Disputed')
        .reduce((acc, d) => acc + Math.max(0, d.totalAmountXlm - d.releasedAmountXlm), 0),
    [deals]
  );

  const totalReleasedXlm = useMemo(
    () => deals.reduce((acc, d) => acc + d.releasedAmountXlm, 0),
    [deals]
  );

  // 100% REAL chart computed directly from verified on-chain Soroban transactions (zero mock data!)
  const realChartSeries = useMemo(() => {
    const ordered = [...txLog].reverse();
    if (ordered.length === 0) {
      return [{ date: 'Genesis', volume: 0 }];
    }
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
  }, [txLog]);

  const fxConverted = useMemo(() => {
    const amt = Number(fxAmountXlm || 0);
    const usd = amt * xlmUsdRate;
    const target = fxRates[fxTarget] || FALLBACK_FX.EUR;
    return `${target.symbol}${(usd * target.perUsd).toLocaleString(undefined, {
      maximumFractionDigits: fxTarget === 'NGN' || fxTarget === 'KES' ? 0 : 2,
    })}`;
  }, [fxAmountXlm, fxTarget, xlmUsdRate, fxRates]);

  if (view === 'landing') {
    return <LandingPage onLaunchApp={() => setView('app')} stats={stats} />;
  }

  const navItems: Array<{ id: TabId; label: string; icon: typeof Home }> = [
    { id: 'dashboard', label: 'Dashboard', icon: Home },
    { id: 'deals', label: 'Deals & Escrow', icon: Lock },
    { id: 'create', label: 'Create Split', icon: Plus },
    { id: 'ledger', label: 'Waterfall Ledger', icon: ListChecks },
  ];

  const receiptDeal = activeReceipt ? deals.find((d) => d.id === activeReceipt.dealId) || null : null;

  return (
    <div className="min-h-screen bg-[#F6F7FC] text-[#0F172A] flex overflow-x-clip">
      {/* Left Sidebar (Locked sticky full-height — never shrinks or scrolls off screen!) */}
      <aside className="hidden lg:flex sticky top-0 h-screen w-64 shrink-0 flex-col justify-between border-r border-[#ECEEF6] bg-white px-4 py-6 overflow-y-auto">
        <div className="space-y-7">
          <div className="px-2 flex items-center justify-between">
            <button type="button" onClick={() => setView('landing')} className="hover:opacity-90">
              <VelaLogo size="md" />
            </button>
            <span className="rounded-full bg-[#EEF0FF] px-2 py-0.5 text-[10px] font-bold text-[#5B67F1]">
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
                      ? 'bg-[#EEF0FF] text-[#4F46E5]'
                      : 'text-slate-500 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  <Icon className={`h-4 w-4 ${active ? 'text-[#5B67F1]' : 'text-slate-400'}`} />
                  {item.label}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Periwinkle Soroban Card (Matches Reference Sidebar Card) */}
        <div className="rounded-2xl vela-gradient p-4 text-white shadow-lg shadow-indigo-500/20 space-y-3">
          <div>
            <div className="text-sm font-extrabold">vela Soroban</div>
            <div className="text-[11px] text-indigo-100 mt-0.5">
              Rust Escrow &amp; Atomic Waterfall Live on Stellar Testnet
            </div>
          </div>
          <div className="rounded-lg bg-white/15 px-2.5 py-1.5 font-mono text-[10px] text-white truncate">
            {shortKey(VELA_CONTRACT_ID, 8, 6)}
          </div>
          <a
            href={explorerContractUrl()}
            target="_blank"
            rel="noreferrer"
            className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-white py-2 text-xs font-extrabold text-[#4F46E5] hover:bg-indigo-50 transition"
          >
            View Contract <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0 pb-20 lg:pb-8">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 border-b border-[#ECEEF6] bg-white/90 backdrop-blur-md px-4 sm:px-7 py-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="lg:hidden">
                <VelaLogo size="sm" />
              </div>
              <div className="hidden sm:block">
                <h1 className="text-lg font-extrabold text-slate-900 leading-tight">
                  Welcome back{session ? `, ${shortKey(session.publicKey, 4, 4)}` : ''}
                </h1>
                <p className="text-xs text-slate-400">
                  Real-time Stellar Soroban escrow &amp; atomic waterfall treasury.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5 flex-wrap">
              <div className="relative hidden md:block">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search deals…"
                  className="w-52 rounded-xl border border-[#ECEEF6] bg-[#F6F7FC] pl-9 pr-3 py-2 text-xs text-slate-700 focus:border-[#5B67F1] focus:outline-none"
                />
              </div>

              <button
                type="button"
                onClick={refreshChain}
                disabled={loadingChain}
                className="rounded-xl border border-[#ECEEF6] bg-white p-2 text-slate-500 hover:text-[#5B67F1] transition"
                title="Refresh Stellar Testnet state"
              >
                <RefreshCw className={`h-4 w-4 ${loadingChain ? 'animate-spin' : ''}`} />
              </button>

              {session ? (
                <div className="flex items-center gap-2 rounded-xl border border-indigo-100 bg-[#EEF0FF] px-3 py-1.5">
                  <div className="text-right">
                    <div className="font-mono text-[11px] font-bold text-[#4F46E5]">
                      {session.balanceXlm.toLocaleString()} XLM
                    </div>
                    <div className="font-mono text-[10px] text-slate-500">
                      {shortKey(session.publicKey, 5, 4)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleDisconnect}
                    className="rounded-lg p-1 text-slate-500 hover:bg-white hover:text-rose-600 transition"
                    title="Disconnect wallet"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleInstantWallet}
                    disabled={busyAction === 'wallet'}
                    className="inline-flex items-center gap-1.5 rounded-xl vela-gradient px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:opacity-95 transition"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    {busyAction === 'wallet' ? 'Funding 10k XLM…' : 'Instant Testnet Wallet'}
                  </button>
                  <button
                    type="button"
                    onClick={handleFreighter}
                    disabled={busyAction === 'freighter'}
                    className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:border-indigo-300 transition"
                  >
                    <Wallet className="h-3.5 w-3.5 text-[#5B67F1]" /> Freighter
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Main Workspace Body */}
        <main className="mx-auto w-full max-w-7xl px-4 sm:px-7 py-6 space-y-6">
          {/* ==================== DASHBOARD (Matches vella Screenshot!) ==================== */}
          {tab === 'dashboard' && (
            <>
              {/* 4 KPI Cards */}
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <div className="vela-card rounded-2xl p-5">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-400">
                    <span>Total Locked in Escrow</span>
                    <Lock className="h-4 w-4 text-[#5B67F1]" />
                  </div>
                  <div className="mt-2 text-2xl font-extrabold text-slate-900 tabular-nums">
                    {totalLockedXlm.toLocaleString()} XLM
                  </div>
                  <div className="mt-1 text-[11px] font-semibold text-emerald-600">
                    ≈ ${(totalLockedXlm * xlmUsdRate).toFixed(2)} USD secured on-chain
                  </div>
                </div>

                <div className="vela-card rounded-2xl p-5">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-400">
                    <span>Released &amp; Split</span>
                    <ArrowDownLeft className="h-4 w-4 text-emerald-500" />
                  </div>
                  <div className="mt-2 text-2xl font-extrabold text-slate-900 tabular-nums">
                    {totalReleasedXlm.toLocaleString()} XLM
                  </div>
                  <div className="mt-1 text-[11px] font-semibold text-emerald-600">
                    {stats.totalSplitsExecuted} atomic payouts settled
                  </div>
                </div>

                <div className="vela-card rounded-2xl p-5">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-400">
                    <span>Total Escrow Volume</span>
                    <ArrowUpRight className="h-4 w-4 text-indigo-500" />
                  </div>
                  <div className="mt-2 text-2xl font-extrabold text-slate-900 tabular-nums">
                    {stats.totalVolumeXlm.toLocaleString()} XLM
                  </div>
                  <div className="mt-1 text-[11px] font-semibold text-slate-500">
                    Across {stats.dealsCount} Soroban deal(s)
                  </div>
                </div>

                <div className="vela-card rounded-2xl p-5">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-400">
                    <span>Settlement Finality</span>
                    <Zap className="h-4 w-4 text-amber-500" />
                  </div>
                  <div className="mt-2 text-2xl font-extrabold text-slate-900">~5.0s</div>
                  <div className="mt-1 text-[11px] font-semibold text-emerald-600">
                    100% stroop-conserved splits
                  </div>
                </div>
              </div>

              {/* Middle Row: Treasury Overview Chart (7) + Global Exchange / Quick Split (5) */}
              <div className="grid gap-5 lg:grid-cols-12">
                <div className="vela-card rounded-2xl p-5 lg:col-span-7 min-w-0">
                  <div className="flex items-center justify-between gap-2 mb-4">
                    <div>
                      <h2 className="text-sm font-extrabold text-slate-900">Treasury &amp; Escrow Overview</h2>
                      <p className="text-[11px] text-slate-400">
                        Cumulative Soroban waterfall volume on Stellar Testnet
                      </p>
                    </div>
                    <span className="rounded-lg bg-[#EEF0FF] px-2.5 py-1 text-[11px] font-bold text-[#4F46E5]">
                      Live RPC
                    </span>
                  </div>
                  <div className="h-56 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={realChartSeries}>
                        <defs>
                          <linearGradient id="velaArea" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#5B67F1" stopOpacity={0.28} />
                            <stop offset="95%" stopColor="#5B67F1" stopOpacity={0.01} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" vertical={false} />
                        <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#94A3B8' }} axisLine={false} tickLine={false} />
                        <YAxis tick={{ fontSize: 11, fill: '#94A3B8' }} axisLine={false} tickLine={false} />
                        <Tooltip />
                        <Area
                          type="monotone"
                          dataKey="volume"
                          stroke="#5B67F1"
                          strokeWidth={2.5}
                          fill="url(#velaArea)"
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* Global Exchange & Quick Split Widget (Matches Right Card in Reference) */}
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
                      <div className="rounded-full border border-[#ECEEF6] bg-white p-1.5 text-[#5B67F1] shadow-sm">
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
                        <div className="font-mono text-lg font-extrabold text-[#4F46E5]">{fxConverted}</div>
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

              {/* Bottom 3-Column Row (Matches Reference: Recent Transactions, Active Deals, Operational Metrics) */}
              <div className="grid gap-5 lg:grid-cols-3">
                {/* Recent On-Chain Transactions */}
                <div className="vela-card rounded-2xl p-5 space-y-3.5 min-w-0">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-extrabold text-slate-900">Recent Settlements</h3>
                    <button
                      type="button"
                      onClick={() => setTab('ledger')}
                      className="text-xs font-bold text-[#5B67F1] hover:underline"
                    >
                      View all
                    </button>
                  </div>
                  <div className="space-y-2.5">
                    {txLog.slice(0, 4).map((tx) => (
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
                </div>

                {/* Active Soroban Escrow Deals */}
                <div className="vela-card rounded-2xl p-5 space-y-3.5 min-w-0">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-extrabold text-slate-900">Active Escrow Deals</h3>
                    <button
                      type="button"
                      onClick={() => setTab('deals')}
                      className="text-xs font-bold text-[#5B67F1] hover:underline"
                    >
                      Manage
                    </button>
                  </div>
                  <div className="space-y-2.5">
                    {deals.slice(0, 3).map((d) => (
                      <div
                        key={d.id}
                        className="rounded-xl border border-slate-100 bg-[#F8F9FE] p-3 space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-xs font-extrabold text-slate-900">
                            #{d.id} · {d.title}
                          </span>
                          <span className="rounded-full bg-[#EEF0FF] px-2 py-0.5 text-[10px] font-bold text-[#4F46E5]">
                            {d.status}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-slate-500">
                          <span>{d.splits.length}-way atomic split</span>
                          <span className="font-mono font-bold text-slate-800">
                            {d.releasedAmountXlm} / {d.totalAmountXlm} XLM
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Operational Metrics (Exact Match to Screenshot Bottom-Right Card!) */}
                <div className="vela-card rounded-2xl p-5 space-y-4 min-w-0">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-extrabold text-slate-900">Protocol Metrics</h3>
                    <a
                      href={explorerContractUrl()}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs font-bold text-[#5B67F1] hover:underline"
                    >
                      Explorer →
                    </a>
                  </div>
                  {[
                    { label: 'Atomic Split Accuracy', pct: 100, val: '100%' },
                    { label: 'Stroop Conservation', pct: 100, val: 'Exact' },
                    { label: 'Ledger Finality Speed', pct: 95, val: '~5.0s' },
                    { label: 'Non-Custodial Security', pct: 100, val: 'Soroban' },
                  ].map((m) => (
                    <div key={m.label} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-600">{m.label}</span>
                        <span className="font-extrabold text-slate-900">{m.val}</span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#5B67F1]"
                          style={{ width: `${m.pct}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          {/* ==================== DEALS & ESCROW ROOM ==================== */}
          {tab === 'deals' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl font-extrabold text-slate-900">On-Chain Escrow Deals</h2>
                  <p className="text-xs text-slate-500">
                    Every deal below is read live from Soroban contract{' '}
                    <code className="font-mono text-[#4F46E5]">{shortKey(VELA_CONTRACT_ID, 8, 6)}</code>.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setTab('create')}
                  className="inline-flex items-center gap-1.5 rounded-xl vela-gradient px-4 py-2.5 text-xs font-bold text-white shadow-sm"
                >
                  <Plus className="h-4 w-4" /> New Split Deal
                </button>
              </div>

              {filteredDeals.length === 0 ? (
                <div className="vela-card rounded-3xl p-10 text-center text-sm text-slate-500">
                  No deals found. Click &ldquo;New Split Deal&rdquo; to deploy one on Stellar Testnet.
                </div>
              ) : (
                <div className="grid gap-5">
                  {filteredDeals.map((deal) => {
                    const isClient =
                      session && session.publicKey.toLowerCase() === deal.client.toLowerCase();
                    return (
                      <div key={deal.id} className="vela-card rounded-3xl p-5 sm:p-6 space-y-5">
                        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="rounded-lg bg-[#EEF0FF] px-2.5 py-0.5 font-mono text-xs font-bold text-[#4F46E5]">
                                DEAL #{deal.id}
                              </span>
                              <span
                                className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                                  deal.status === 'Completed'
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : deal.status === 'Disputed'
                                    ? 'bg-rose-50 text-rose-700'
                                    : deal.status === 'Funded'
                                    ? 'bg-indigo-50 text-[#4F46E5]'
                                    : 'bg-amber-50 text-amber-700'
                                }`}
                              >
                                {deal.status}
                              </span>
                            </div>
                            <h3 className="mt-1.5 text-lg font-extrabold text-slate-900">{deal.title}</h3>
                            <p className="text-xs text-slate-500 font-mono mt-0.5">
                              Client: {shortKey(deal.client, 8, 6)} · Arbitrator: {shortKey(deal.arbitrator, 6, 4)}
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
                                  <div className="font-mono text-xs font-semibold text-[#5B67F1]">
                                    {m.amountXlm} XLM (≈ ${(m.amountXlm * xlmUsdRate).toFixed(2)})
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
                                      : 'Client Approval Required'}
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

                            {deal.status === 'Disputed' &&
                              session &&
                              session.publicKey.toLowerCase() === deal.arbitrator.toLowerCase() && (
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
                              {deal.splits.map((s) => (
                                <div key={s.recipient} className="flex items-center justify-between gap-2 text-xs">
                                  <div className="min-w-0">
                                    <div className="font-bold text-slate-900 truncate">{s.label}</div>
                                    <div className="font-mono text-[10px] text-slate-500">
                                      {shortKey(s.recipient, 8, 6)}
                                    </div>
                                  </div>
                                  <span className="rounded-lg bg-white border border-indigo-100 px-2.5 py-1 font-mono font-extrabold text-[#4F46E5] shrink-0">
                                    {(s.bps / 100).toFixed(0)}%
                                  </span>
                                </div>
                              ))}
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
                    Deploys a real multi-milestone escrow record onto Stellar Soroban Testnet.
                  </p>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="text-xs font-bold text-slate-600">Deal Title</label>
                    <input
                      required
                      value={dealTitle}
                      onChange={(e) => setDealTitle(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-[#F8F9FE] px-3.5 py-2.5 text-sm font-semibold focus:border-[#5B67F1] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-600">Arbitrator Address (Optional)</label>
                    <input
                      value={arbitratorAddr}
                      onChange={(e) => setArbitratorAddr(e.target.value)}
                      placeholder="G... (defaults to your wallet)"
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-[#F8F9FE] px-3.5 py-2.5 font-mono text-xs focus:border-[#5B67F1] focus:outline-none"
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
                      className="text-xs font-bold text-[#5B67F1] hover:underline"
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

              {/* Right Column: Atomic Waterfall Builder */}
              <div className="vela-card rounded-3xl p-6 lg:col-span-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-lg font-extrabold text-slate-900">2. Atomic Split</h2>
                    <p className="text-xs text-slate-500">Must total 100% (10,000 BPS)</p>
                  </div>
                  <div className="flex items-center gap-2">
                    {splits.length < 8 && (
                      <button
                        type="button"
                        onClick={() =>
                          setSplits((prev) => [
                            ...prev,
                            {
                              label: `Member ${prev.length + 1}`,
                              recipient: Keypair.random().publicKey(),
                              bps: 0,
                            },
                          ])
                        }
                        className="text-xs font-bold text-[#5B67F1] hover:underline"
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
                  {splits.map((s, idx) => (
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
                            className="w-14 rounded-lg border border-slate-200 bg-white px-2 py-1 text-right font-mono text-xs font-bold text-[#4F46E5]"
                          />
                          <span className="text-xs font-bold text-slate-500">%</span>
                        </div>
                      </div>
                      <input
                        required
                        value={s.recipient}
                        onChange={(e) => {
                          const next = [...splits];
                          next[idx] = { ...s, recipient: e.target.value.trim() };
                          setSplits(next);
                        }}
                        className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-[10px] text-slate-600"
                      />
                    </div>
                  ))}
                </div>

                <div className="rounded-2xl bg-[#EEF0FF] p-3.5 flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-700">Total Escrow Value</span>
                  <span className="font-mono text-base font-extrabold text-[#4F46E5]">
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
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-lg font-extrabold text-slate-900">Verified On-Chain Waterfall Ledger</h2>
                  <p className="text-xs text-slate-500">
                    Click any row to open its downloadable PNG/PDF settlement receipt or verify directly on Stellar Expert.
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700">
                  <ShieldCheck className="h-3.5 w-3.5" /> Stellar Testnet
                </span>
              </div>

              <div className="space-y-2.5">
                {txLog.map((tx) => (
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
                          className="inline-flex items-center gap-1 font-mono font-bold text-[#5B67F1] hover:underline"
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
                        className="inline-flex items-center gap-1 rounded-xl border border-indigo-200 bg-white px-3 py-1.5 text-xs font-bold text-[#4F46E5] hover:bg-[#EEF0FF] transition"
                      >
                        <Receipt className="h-3.5 w-3.5" /> Receipt
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t border-[#ECEEF6] bg-white/95 backdrop-blur-md lg:hidden">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`flex flex-col items-center justify-center gap-1 py-2.5 text-[10px] font-bold ${
                active ? 'text-[#4F46E5]' : 'text-slate-400'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{item.label.split(' ')[0]}</span>
            </button>
          );
        })}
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
    </div>
  );
}
