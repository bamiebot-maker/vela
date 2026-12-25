import React, { useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  Copy,
  Download,
  ExternalLink,
  GitBranch,
  Globe2,
  Layers,
  Lock,
  Moon,
  ShieldCheck,
  Sliders,
  Sparkles,
  Sun,
  Terminal,
  Wallet,
  Zap,
} from 'lucide-react';
import { VelaLogo } from './VelaLogo';
import { explorerContractUrl, shortKey, VELA_CONTRACT_ID } from '../lib/stellar';

interface LandingPageProps {
  onLaunchApp: () => void;
  stats: { dealsCount: number; totalVolumeXlm: number; totalSplitsExecuted: number };
  darkMode?: boolean;
  onToggleDarkMode?: () => void;
}

const CAPABILITIES = [
  {
    num: '01',
    tag: 'INSTANT SPLITS',
    title: 'Pay everyone. In one click.',
    desc: 'Split a single XLM payout straight into every teammate’s Freighter wallet in 5 seconds — zero spreadsheets or manual transfers.',
  },
  {
    num: '02',
    tag: 'MILESTONE ESCROW',
    title: 'Lock funds. Auto-split on approval.',
    desc: 'Client funds sit in an audited Rust Soroban escrow contract and distribute atomically the moment a milestone is approved.',
  },
  {
    num: '03',
    tag: 'MULTI-WALLET WATERFALLS',
    title: 'Exact shares, enforced on-chain.',
    desc: 'Set percentage shares for engineers, designers, and treasury reserves once. Every release settles simultaneously across borders.',
  },
  {
    num: '04',
    tag: 'NON-CUSTODIAL PROOF',
    title: 'Verifiable on Stellar Expert.',
    desc: 'Every split and escrow release produces a cryptographic ledger hash and shareable receipt — zero middlemen, ~$0.00001 gas.',
  },
];

const PAYOUT_FLOWS = [
  {
    id: 'instant',
    eyebrow: 'INSTANT 5s SPLIT',
    title: 'Split straight to wallets',
    desc: 'Send one native Stellar multi-operation payout directly into teammates’ Freighter wallets in 5 seconds.',
    image: '/landing/flow-collab.jpg',
    badge: '5s Finality · Native Stellar',
  },
  {
    id: 'escrow',
    eyebrow: 'SOROBAN SMART CONTRACT',
    title: 'Lock milestone escrow',
    desc: 'Protect both client and agency with Rust smart-contract milestones that release and split atomically on approval.',
    image: '/landing/team-daos.jpg',
    badge: 'Audited Rust · Auto-Split',
  },
  {
    id: 'api',
    eyebrow: 'PROGRAMMABLE WATERFALLS',
    title: 'Inspect on-chain ledger',
    desc: 'Every transaction, recipient share, and Soroban contract invocation is permanently verifiable on Stellar Testnet.',
    image: '/landing/team-engineers.jpg',
    badge: 'Zero Custodial Risk',
  },
];

const TEAM_CARDS = [
  {
    title: 'Agencies & Studios',
    subtitle: 'Split client retainers across designers, devs & ops automatically.',
    image: '/landing/team-agencies.jpg',
  },
  {
    title: 'Remote Engineers',
    subtitle: 'Receive XLM straight in Freighter with zero 5-day wire delays.',
    image: '/landing/team-engineers.jpg',
  },
  {
    title: 'Web3 Teams & DAOs',
    subtitle: 'Lock grant milestones in Soroban escrow with on-chain receipts.',
    image: '/landing/team-daos.jpg',
  },
  {
    title: 'Global Creators',
    subtitle: 'Lagos, London, Nairobi & New York settled in one 5-second block.',
    image: '/landing/team-global.jpg',
  },
];

const CODE_TABS = [
  {
    id: 'split',
    label: 'Instant Split',
    code: `// Native Stellar multi-operation atomic payout (5s finality)
const tx = new TransactionBuilder(sourceAccount, { fee: BASE_FEE })
  .addOperation(Operation.payment({
    destination: "GB7X...LAGOS_DEV",
    asset: Asset.native(),
    amount: "2500.00", // 50% Lead Engineer
  }))
  .addOperation(Operation.payment({
    destination: "GD4M...LONDON_UI",
    asset: Asset.native(),
    amount: "1500.00", // 30% Product Designer
  }))
  .addOperation(Operation.payment({
    destination: "GC9P...TREASURY",
    asset: Asset.native(),
    amount: "1000.00", // 20% Reserve
  }))
  .setTimeout(30)
  .build();`,
  },
  {
    id: 'escrow',
    label: 'Create Escrow',
    code: `// Invoke Vela Soroban Escrow Contract on Stellar Testnet
const contract = new Contract("${VELA_CONTRACT_ID}");

contract.call(
  "create_deal",
  nativeToScVal(clientPublicKey, { type: "address" }),
  nativeToScVal(totalAmountStroops, { type: "i128" }),
  nativeToScVal(milestoneCount, { type: "u32" }),
  nativeToScVal(recipientsVec) // [5000 bps, 3000 bps, 2000 bps]
);`,
  },
  {
    id: 'release',
    label: 'Approve & Auto-Split',
    code: `// Client signs milestone approval -> Soroban splits atomically
contract.call(
  "release_milestone",
  nativeToScVal(dealId, { type: "u64" }),
  nativeToScVal(milestoneIndex, { type: "u32" })
);
// ✓ Settled in 1 Stellar ledger (~5 seconds)
// ✓ Gas fee: ~0.00001 XLM`,
  },
];

export const LandingPage: React.FC<LandingPageProps> = ({
  onLaunchApp,
  stats,
  darkMode = false,
  onToggleDarkMode,
}) => {
  const [simAmount, setSimAmount] = useState(5000);
  const [activeCap, setActiveCap] = useState(0);
  const [activeFlow, setActiveFlow] = useState(0);
  const [activeCode, setActiveCode] = useState(0);
  const [copiedCode, setCopiedCode] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<any>(null);
  const [installHint, setInstallHint] = useState<string | null>(null);

  React.useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const handleInstallApp = async () => {
    if (installPrompt) {
      installPrompt.prompt();
      const choice = await installPrompt.userChoice.catch(() => null);
      if (choice?.outcome === 'accepted') {
        setInstallHint('Vela is installing to your home screen!');
      }
      setInstallPrompt(null);
      return;
    }
    const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
    setInstallHint(
      isIos
        ? 'On iPhone/iPad: tap the Share button in Safari, then tap "Add to Home Screen".'
        : 'Open your browser menu (⋮) and tap "Install app" or "Add to Home screen" to install Vela.'
    );
  };

  const splits = [
    { label: 'Lead Engineer', loc: 'Lagos · NGN', pct: 50, dot: '#6C5CE7' },
    { label: 'Product Designer', loc: 'London · GBP', pct: 30, dot: '#38BDF8' },
    { label: 'Tax & Reserve', loc: 'Treasury · USD', pct: 20, dot: '#10B981' },
  ];

  const handleCopyCode = () => {
    navigator.clipboard?.writeText(CODE_TABS[activeCode].code).catch(() => {});
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  return (
    <div
      className={`font-urbanist min-h-screen overflow-x-clip selection:bg-[#6C5CE7] selection:text-white transition-colors duration-300 ${
        darkMode ? 'bg-[#06060C] text-white' : 'bg-[#FAF9F5] text-[#0B0B14]'
      }`}
    >
      {/* ================================================================= */}
      {/* 1. FLOATING HEADER (Adapts cleanly between Dark & Light mode)      */}
      {/* ================================================================= */}
      <header
        className={`fixed inset-x-0 top-0 z-50 border-b backdrop-blur-xl transition-colors duration-300 ${
          darkMode
            ? 'border-white/10 bg-[#06060C]/80'
            : 'border-[#E9E6F4] bg-white/85'
        }`}
      >
        <div className="mx-auto flex h-[76px] max-w-7xl items-center justify-between px-5 sm:px-8">
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="flex items-center text-left"
          >
            <VelaLogo size="md" light={darkMode} />
          </button>

          <nav
            className={`hidden md:flex items-center gap-8 text-[15px] font-medium ${
              darkMode ? 'text-white/75' : 'text-[#4B5563]'
            }`}
          >
            <a
              href="#features"
              className={darkMode ? 'hover:text-white transition' : 'hover:text-[#0B0B14] transition'}
            >
              Features
            </a>
            <a
              href="#simulator"
              className={darkMode ? 'hover:text-white transition' : 'hover:text-[#0B0B14] transition'}
            >
              Split Simulator
            </a>
            <a
              href="#teams"
              className={darkMode ? 'hover:text-white transition' : 'hover:text-[#0B0B14] transition'}
            >
              For Teams
            </a>
            <button
              type="button"
              onClick={handleInstallApp}
              className={darkMode ? 'hover:text-white transition' : 'hover:text-[#0B0B14] transition'}
            >
              Install App
            </button>
            <a
              href={explorerContractUrl()}
              target="_blank"
              rel="noreferrer"
              className={`inline-flex items-center gap-1.5 transition ${
                darkMode ? 'hover:text-white' : 'hover:text-[#0B0B14]'
              }`}
            >
              Soroban Contract <ExternalLink className="h-3.5 w-3.5 opacity-70" />
            </a>
          </nav>

          <div className="flex items-center gap-2.5">
            {onToggleDarkMode && (
              <button
                type="button"
                onClick={onToggleDarkMode}
                aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
                className={`inline-flex h-10 w-10 items-center justify-center rounded-full border transition ${
                  darkMode
                    ? 'border-white/15 bg-white/5 text-white/80 hover:bg-white/10 hover:text-white'
                    : 'border-[#E2DCF7] bg-[#F5F3FF] text-[#6052D8] hover:bg-[#EBE6FF]'
                }`}
                title={darkMode ? 'Switch to Light mode' : 'Switch to Dark mode'}
              >
                {darkMode ? <Sun className="h-4 w-4 text-amber-300" /> : <Moon className="h-4 w-4" />}
              </button>
            )}
            <button
              type="button"
              onClick={onLaunchApp}
              className={`group inline-flex items-center gap-3 rounded-full py-1.5 pl-5 pr-1.5 text-sm font-semibold shadow-lg transition hover:scale-[1.02] ${
                darkMode
                  ? 'vela-pill-white shadow-black/30'
                  : 'bg-[#0B0B14] text-white shadow-[#6052D8]/15'
              }`}
            >
              <span>Launch App</span>
              <span
                className={`flex h-8 w-8 items-center justify-center rounded-full transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 ${
                  darkMode ? 'bg-[#0A0A0F] text-white' : 'bg-white text-[#0B0B14]'
                }`}
              >
                <ArrowUpRight className="h-4 w-4" />
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* ================================================================= */}
      {/* 2. ARCHITECTURAL HERO (Dark Obsidian OR Light Editorial Ivory)     */}
      {/* ================================================================= */}
      <section
        className={`relative flex min-h-[92vh] items-center justify-center overflow-hidden pt-[96px] pb-24 transition-colors duration-300 ${
          darkMode ? 'bg-[#06060C]' : 'bg-[#FAF9F5]'
        }`}
      >
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background: darkMode
              ? 'radial-gradient(ellipse 75% 60% at 14% 88%, rgba(108, 92, 231, 0.42), transparent 62%), radial-gradient(ellipse 68% 58% at 88% 22%, rgba(96, 82, 216, 0.36), transparent 58%), radial-gradient(ellipse 50% 45% at 50% 45%, rgba(20, 16, 46, 0.72), #06060C 78%)'
              : 'radial-gradient(ellipse 75% 60% at 14% 88%, rgba(124, 106, 246, 0.22), transparent 62%), radial-gradient(ellipse 68% 58% at 88% 22%, rgba(96, 82, 216, 0.18), transparent 58%), linear-gradient(180deg, #FAF9F5 0%, #F3F0FF 65%, #FFFFFF 100%)',
          }}
        />
        <svg
          className={`pointer-events-none absolute inset-0 h-full w-full ${
            darkMode ? 'opacity-100' : 'opacity-45'
          }`}
          viewBox="0 0 1440 900"
          fill="none"
          preserveAspectRatio="xMidYMid slice"
          aria-hidden="true"
        >
          <path d="M-80 220 Q 320 460 540 960 L -80 960 Z" fill="url(#wingLeft)" opacity="0.72" />
          <path d="M-80 220 Q 320 460 540 960" stroke="url(#rimLight)" strokeWidth="2.5" opacity="0.7" />
          <path d="M-80 350 Q 250 560 440 960" stroke="#A78BFA" strokeWidth="1" opacity="0.25" />
          <path d="M1040 -40 Q 980 460 1120 960 L 1520 960 L 1520 -40 Z" fill="url(#wingRight)" opacity="0.78" />
          <path d="M1040 -40 Q 980 460 1120 960" stroke="url(#rimLight)" strokeWidth="2.2" opacity="0.65" />
          <path d="M1140 -40 Q 1090 460 1230 960" stroke="#C4B5FD" strokeWidth="0.9" opacity="0.16" />
          <path d="M1260 -40 Q 1220 460 1350 960" stroke="#C4B5FD" strokeWidth="0.9" opacity="0.14" />
          <path d="M1010 260 L 1500 200" stroke="#C4B5FD" strokeWidth="0.8" opacity="0.12" />
          <path d="M1020 480 L 1500 420" stroke="#C4B5FD" strokeWidth="0.8" opacity="0.12" />
          <path d="M1050 700 L 1500 650" stroke="#C4B5FD" strokeWidth="0.8" opacity="0.12" />
          <defs>
            <linearGradient id="wingLeft" x1="0" y1="220" x2="520" y2="900" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor={darkMode ? '#3B2D7A' : '#C4B5FD'} stopOpacity="0.55" />
              <stop offset="55%" stopColor={darkMode ? '#1B1438' : '#DDD6FE'} stopOpacity="0.75" />
              <stop offset="100%" stopColor={darkMode ? '#080712' : '#FAF9F5'} stopOpacity="0.95" />
            </linearGradient>
            <linearGradient id="wingRight" x1="1000" y1="0" x2="1440" y2="900" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor={darkMode ? '#43348A' : '#C4B5FD'} stopOpacity="0.5" />
              <stop offset="50%" stopColor={darkMode ? '#1A1533' : '#E9D5FF'} stopOpacity="0.72" />
              <stop offset="100%" stopColor={darkMode ? '#06060C' : '#FFFFFF'} stopOpacity="0.95" />
            </linearGradient>
            <linearGradient id="rimLight" x1="0" y1="0" x2="1440" y2="900" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#C4B5FD" stopOpacity="0.15" />
              <stop offset="45%" stopColor={darkMode ? '#A78BFA' : '#6052D8'} stopOpacity="0.85" />
              <stop offset="100%" stopColor="#6052D8" stopOpacity="0.2" />
            </linearGradient>
          </defs>
        </svg>
        <div
          className={`pointer-events-none absolute inset-0 bg-gradient-to-b ${
            darkMode
              ? 'from-[#06060C]/65 via-transparent to-[#06060C]'
              : 'from-[#FAF9F5]/55 via-transparent to-white'
          }`}
        />

        <div className="relative z-10 mx-auto max-w-5xl px-5 text-center sm:px-8">
          <div
            className={`mb-7 inline-flex items-center gap-2 rounded-full border px-4 py-1.5 text-xs font-semibold tracking-wide backdrop-blur-md ${
              darkMode
                ? 'border-white/15 bg-white/[0.06] text-white/85'
                : 'border-[#D8D0FA] bg-white/85 text-[#4C3BB3] shadow-sm'
            }`}
          >
            <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
            Live on Stellar Soroban Testnet · Full Orbit 2026
          </div>

          <h1
            className={`font-syne text-5xl font-medium leading-[1.03] tracking-[-0.03em] sm:text-7xl lg:text-[84px] ${
              darkMode ? 'text-white' : 'text-[#0B0B14]'
            }`}
          >
            Split money globally.
            <br />
            On your terms.
          </h1>

          <p
            className={`mx-auto mt-7 max-w-2xl text-base leading-relaxed sm:text-lg ${
              darkMode ? 'text-white/75' : 'text-[#4B5563]'
            }`}
          >
            Vela gives remote teams, agencies, and builders the tools to split payouts, lock
            milestone escrow, and settle straight to every Stellar wallet in 5 seconds.
          </p>

          <div className="mt-10 flex flex-col items-center justify-center gap-4 sm:flex-row">
            <button
              type="button"
              onClick={onLaunchApp}
              className={`group inline-flex items-center gap-4 rounded-full py-2 pl-7 pr-2 text-base font-semibold shadow-2xl transition hover:scale-[1.02] ${
                darkMode
                  ? 'vela-pill-white shadow-[#6C5CE7]/25'
                  : 'bg-[#0B0B14] text-white shadow-[#6052D8]/20'
              }`}
            >
              <span>Open Vela App</span>
              <span
                className={`flex h-10 w-10 items-center justify-center rounded-full transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 ${
                  darkMode ? 'bg-[#0A0A0F] text-white' : 'bg-white text-[#0B0B14]'
                }`}
              >
                <ArrowUpRight className="h-5 w-5" />
              </span>
            </button>

            <button
              type="button"
              onClick={handleInstallApp}
              className={`inline-flex items-center gap-2.5 rounded-full border px-7 py-3.5 text-sm font-semibold backdrop-blur-md transition ${
                darkMode
                  ? 'border-white/20 bg-white/[0.06] text-white hover:bg-white/[0.12]'
                  : 'border-[#D8D0FA] bg-white/90 text-[#0B0B14] hover:bg-[#F3F0FF]'
              }`}
            >
              <Download className={`h-4 w-4 ${darkMode ? 'text-[#A78BFA]' : 'text-[#6052D8]'}`} />
              Install Mobile App
            </button>
          </div>

          {installHint && (
            <div
              className={`mx-auto mt-4 max-w-md rounded-2xl border px-4 py-2.5 text-xs font-medium backdrop-blur-md ${
                darkMode
                  ? 'border-[#8B7BFF]/40 bg-[#6052D8]/20 text-white'
                  : 'border-[#C4B5FD] bg-[#F3F0FF] text-[#3B2B9E]'
              }`}
            >
              {installHint}
            </div>
          )}

          <p
            className={`mt-5 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs ${
              darkMode ? 'text-white/55' : 'text-[#6B7280]'
            }`}
          >
            <span className="inline-flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-[#6052D8]" />
              Installable on Android &amp; iOS · v1.0.0
            </span>
            <span>·</span>
            <span>Non-custodial Freighter &amp; Lobstr</span>
            <span>·</span>
            <span>5-second Stellar finality</span>
          </p>
        </div>
      </section>

      {/* ================================================================= */}
      {/* 3. WHITE STATS STRIP + PASTEL 4-CARD BENTO GRID                    */}
      {/* ================================================================= */}
      <section id="features" className="vela-surface-light py-20 sm:py-24">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          {/* 4-Column Metric Strip */}
          <div className="grid grid-cols-2 gap-8 pb-16 text-center md:grid-cols-4 md:pb-20">
            <div>
              <div className="font-syne text-4xl font-semibold tracking-tight text-[#0B0B14] sm:text-5xl">
                5s
              </div>
              <div className="mt-2 text-sm font-medium text-[#6B7280]">Stellar Ledger Finality</div>
            </div>
            <div>
              <div className="font-syne text-4xl font-semibold tracking-tight text-[#0B0B14] sm:text-5xl">
                $0.00001
              </div>
              <div className="mt-2 text-sm font-medium text-[#6B7280]">Average Split Fee</div>
            </div>
            <div>
              <div className="font-syne text-4xl font-semibold tracking-tight text-[#0B0B14] sm:text-5xl">
                {stats.dealsCount > 0 ? `${stats.dealsCount}+` : '100%'}
              </div>
              <div className="mt-2 text-sm font-medium text-[#6B7280]">
                {stats.dealsCount > 0 ? 'Live Escrow Deals' : 'Non-Custodial On-Chain'}
              </div>
            </div>
            <div>
              <div className="font-syne text-4xl font-semibold tracking-tight text-[#0B0B14] sm:text-5xl">
                {stats.totalSplitsExecuted > 0 ? `${stats.totalSplitsExecuted}+` : '170+'}
              </div>
              <div className="mt-2 text-sm font-medium text-[#6B7280]">
                {stats.totalSplitsExecuted > 0 ? 'Atomic Splits Executed' : 'Countries Reachable'}
              </div>
            </div>
          </div>

          {/* Fundable-style 4-Card Pastel Bento Grid */}
          <div className="grid gap-5 lg:grid-cols-12">
            {/* Large Left Card: Sky Ice (#E6F4FE) */}
            <div className="flex flex-col justify-between overflow-hidden rounded-[28px] bg-[#E6F4FE] p-8 sm:p-10 lg:col-span-6">
              <div>
                <div className="mb-8 inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0B0B14]/10 text-[#0B0B14]">
                  <Zap className="h-6 w-6" />
                </div>
                <h2 className="font-syne text-3xl font-semibold tracking-tight text-[#0B0B14]">
                  Instant Payment Splits
                </h2>
                <p className="mt-3 max-w-md text-[15px] leading-relaxed text-[#374151]">
                  Pay your entire team, vendor network, or collaborators in one click — straight
                  into their Freighter wallets without spreadsheets or repeated transfers.
                </p>
              </div>

              {/* Embedded Dark Vela Mini-Dashboard Preview */}
              <div className="mt-9 overflow-hidden rounded-2xl border border-white/10 bg-[#0D0F18] p-5 text-white shadow-2xl shadow-[#0B0B14]/20">
                <div className="flex items-center justify-between border-b border-white/10 pb-3.5">
                  <div className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
                    <span className="text-xs font-semibold text-white/85">Vela · Instant Split</span>
                  </div>
                  <span className="rounded-full bg-[#6C5CE7]/25 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#C4B5FD]">
                    STELLAR TESTNET
                  </span>
                </div>
                <div className="mt-4 grid grid-cols-3 gap-2.5">
                  <div className="rounded-xl bg-white/[0.04] p-3">
                    <div className="text-[10px] uppercase tracking-wider text-white/45">Total Split</div>
                    <div className="mt-1 font-mono text-base font-bold text-white">5,000 XLM</div>
                  </div>
                  <div className="rounded-xl bg-white/[0.04] p-3">
                    <div className="text-[10px] uppercase tracking-wider text-white/45">Recipients</div>
                    <div className="mt-1 font-mono text-base font-bold text-[#A78BFA]">3 Wallets</div>
                  </div>
                  <div className="rounded-xl bg-white/[0.04] p-3">
                    <div className="text-[10px] uppercase tracking-wider text-white/45">Finality</div>
                    <div className="mt-1 font-mono text-base font-bold text-emerald-400">4.8s</div>
                  </div>
                </div>
                <div className="mt-4 space-y-2">
                  {splits.map((s) => (
                    <div
                      key={s.label}
                      className="flex items-center justify-between rounded-xl bg-white/[0.03] px-3 py-2 text-xs"
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: s.dot }}
                        />
                        <span className="font-medium text-white/90">{s.label}</span>
                        <span className="text-[11px] text-white/40">{s.loc}</span>
                      </div>
                      <span className="font-mono font-semibold text-emerald-400">
                        +{(5000 * s.pct) / 100} XLM ({s.pct}%)
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Right Column: 1 Wide Lilac Card on top + 2 Cards below */}
            <div className="grid gap-5 lg:col-span-6">
              {/* Top Wide Card: Soft Lilac (#F2D6FB) */}
              <div className="rounded-[28px] bg-[#F2D6FB] p-8 sm:p-10">
                <div className="mb-7 inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0B0B14]/10 text-[#0B0B14]">
                  <Lock className="h-6 w-6" />
                </div>
                <h3 className="font-syne text-2xl font-semibold tracking-tight text-[#0B0B14] sm:text-3xl">
                  Milestone Escrow
                </h3>
                <p className="mt-3 max-w-lg text-[15px] leading-relaxed text-[#374151]">
                  Lock client funds in our Rust Soroban smart contract. When a deliverable is
                  approved, funds release and auto-split to every contributor atomically.
                </p>
              </div>

              {/* Bottom 2-Card Split: Warm Cream (#FEF6C7) + Periwinkle (#CADCFF) */}
              <div className="grid gap-5 sm:grid-cols-2">
                <div className="rounded-[28px] bg-[#FEF6C7] p-8">
                  <div className="mb-7 inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0B0B14]/10 text-[#0B0B14]">
                    <GitBranch className="h-6 w-6" />
                  </div>
                  <h3 className="font-syne text-2xl font-semibold tracking-tight text-[#0B0B14]">
                    Automated Waterfalls
                  </h3>
                  <p className="mt-3 text-[15px] leading-relaxed text-[#374151]">
                    Define exact percentage shares once so salaries, agency splits, and treasury
                    reserves route automatically on every payout.
                  </p>
                </div>

                <div className="rounded-[28px] bg-[#CADCFF] p-8">
                  <div className="mb-7 inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0B0B14]/10 text-[#0B0B14]">
                    <Wallet className="h-6 w-6" />
                  </div>
                  <h3 className="font-syne text-2xl font-semibold tracking-tight text-[#0B0B14]">
                    Freighter Native
                  </h3>
                  <p className="mt-3 text-[15px] leading-relaxed text-[#374151]">
                    Connect Freighter on desktop or mobile, fund with 10,000 free Testnet XLM via
                    Friendbot, and sign real ledger transactions.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* =============================================================== */}
          {/* 4. BOLD TYPOGRAPHIC STATEMENT BAND                              */}
          {/* =============================================================== */}
          <div className="mx-auto max-w-4xl pt-24 pb-6 text-center sm:pt-28">
            <h2 className="font-syne text-4xl font-semibold leading-[1.12] tracking-[-0.02em] text-[#0B0B14] sm:text-5xl lg:text-6xl">
              The <span className="text-[#7C6AF6]">rails</span> are complex.
              <br />
              Your <span className="text-[#7C6AF6]">splits</span> shouldn&apos;t be.
            </h2>
            <p className="mx-auto mt-5 max-w-xl text-base leading-relaxed text-[#4B5563] sm:text-lg">
              Vela handles the Soroban contracts, basis-point math, and multi-wallet settlement so
              your team can simply ship and get paid.
            </p>
          </div>
        </div>
      </section>

      {/* ================================================================= */}
      {/* 5. FULL-BLEED ROYAL PURPLE INTERACTIVE SPLIT HUB (#6052D8)         */}
      {/* ================================================================= */}
      <section id="simulator" className="bg-[#6052D8] py-20 text-white sm:py-28">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <div className="grid gap-8 lg:grid-cols-12 lg:items-end">
            <div className="lg:col-span-7">
              <div className="text-xs font-bold uppercase tracking-[0.18em] text-white/75">
                ONE OPERATING PROTOCOL
              </div>
              <h2 className="font-syne mt-3 text-4xl font-semibold leading-[1.06] tracking-[-0.02em] text-white sm:text-6xl">
                All your splits,
                <br />
                One Place.
              </h2>
            </div>
            <div className="lg:col-span-5 lg:pb-2">
              <p className="max-w-md text-base leading-relaxed text-white/85">
                Move, automate, and settle team payouts across markets without adding operational
                noise or chasing bank wires.
              </p>
            </div>
          </div>

          {/* Interactive Split Card + Capabilities Switcher */}
          <div className="mt-12 grid overflow-hidden rounded-[30px] shadow-2xl shadow-black/25 lg:grid-cols-12">
            {/* Left Cream Live Split Simulator */}
            <div className="vela-surface-cream p-7 sm:p-10 lg:col-span-7">
              <div className="flex items-center justify-between border-b border-black/10 pb-4">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#0B0B14] font-syne text-xs font-bold text-white">
                    V
                  </span>
                  <span className="text-sm font-semibold text-[#0B0B14]">Live Split Simulator</span>
                </div>
                <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#6052D8]">
                  <span className="h-2 w-2 rounded-full bg-[#6052D8] animate-pulse" />
                  LIVE
                </span>
              </div>

              <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#6B7280]">
                    ATOMIC WATERFALL
                  </div>
                  <h3 className="font-syne mt-1 text-2xl font-semibold text-[#0B0B14] sm:text-3xl">
                    Sprint team payout
                  </h3>
                </div>
                <span className="rounded-full border border-[#6052D8]/40 bg-[#6052D8]/10 px-4 py-1.5 text-xs font-semibold text-[#6052D8]">
                  5s settlement
                </span>
              </div>

              {/* Interactive Slider */}
              <div className="mt-6 rounded-2xl border border-black/10 bg-white p-5">
                <div className="flex items-baseline justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-[#6B7280]">
                    Payout Pool (XLM / USDC)
                  </span>
                  <span className="font-mono text-2xl font-bold text-[#6052D8]">
                    ${simAmount.toLocaleString()}
                  </span>
                </div>
                <input
                  type="range"
                  min={500}
                  max={50000}
                  step={500}
                  value={simAmount}
                  onChange={(e) => setSimAmount(Number(e.target.value))}
                  aria-label="Simulate payout amount"
                  className="mt-3 w-full accent-[#6052D8] cursor-pointer"
                />
                <div className="mt-1 flex justify-between text-[11px] font-medium text-[#6B7280]">
                  <span>$500</span>
                  <span>$25,000</span>
                  <span>$50,000</span>
                </div>
              </div>

              {/* Calculated Shares */}
              <div className="mt-5 space-y-2.5">
                {splits.map((s) => (
                  <div
                    key={s.label}
                    className="flex items-center justify-between rounded-2xl border border-black/[0.08] bg-white px-4 py-3.5"
                  >
                    <div className="flex items-center gap-3">
                      <span
                        className="h-3 w-3 rounded-full"
                        style={{ backgroundColor: s.dot }}
                      />
                      <div>
                        <div className="text-sm font-bold text-[#0B0B14]">{s.label}</div>
                        <div className="text-xs text-[#6B7280]">{s.loc}</div>
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-mono text-base font-bold text-[#0B0B14]">
                        ${((simAmount * s.pct) / 100).toLocaleString()}
                      </div>
                      <div className="text-[11px] font-semibold text-[#6052D8]">
                        {s.pct}% share
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-6 flex flex-wrap items-center justify-between gap-3 pt-2">
                <span className="text-xs font-medium text-[#6B7280]">
                  Traditional wire fee: <span className="line-through">${Math.round(simAmount * 0.08)}</span>{' '}
                  → Vela fee: <strong className="text-emerald-700">$0.00001</strong>
                </span>
                <button
                  type="button"
                  onClick={onLaunchApp}
                  className="inline-flex items-center gap-2 rounded-full bg-[#0B0B14] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#1E1B4B] transition"
                >
                  Run this split live <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* Right Deep Indigo Capabilities Panel */}
            <div className="flex flex-col justify-between bg-[#251C6B] p-7 sm:p-9 lg:col-span-5">
              <div>
                <div className="flex items-center justify-between text-xs font-bold uppercase tracking-[0.16em] text-white/60">
                  <span>CAPABILITIES</span>
                  <span className="font-mono">0{activeCap + 1} — 04</span>
                </div>

                <div className="mt-6 space-y-3">
                  {CAPABILITIES.map((cap, idx) => {
                    const isActive = idx === activeCap;
                    return (
                      <button
                        key={cap.num}
                        type="button"
                        onClick={() => setActiveCap(idx)}
                        className={`w-full rounded-2xl p-5 text-left transition ${
                          isActive
                            ? 'vela-surface-cream shadow-xl'
                            : 'border border-white/10 bg-white/[0.04] text-white hover:bg-white/[0.08]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <div
                              className={`text-[10px] font-bold uppercase tracking-[0.16em] ${
                                isActive ? 'text-[#6052D8]' : 'text-white/55'
                              }`}
                            >
                              {cap.num} · {cap.tag}
                            </div>
                            <div
                              className={`font-syne mt-1 text-lg font-semibold ${
                                isActive ? 'text-[#0B0B14]' : 'text-white'
                              }`}
                            >
                              {cap.title}
                            </div>
                            {isActive && (
                              <p className="mt-2 text-xs leading-relaxed text-[#4B5563]">
                                {cap.desc}
                              </p>
                            )}
                          </div>
                          <span
                            className={`mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                              isActive
                                ? 'bg-[#0B0B14] text-white'
                                : 'bg-white/10 text-white/70'
                            }`}
                          >
                            <ArrowRight className="h-4 w-4" />
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ================================================================= */}
      {/* 6. PITCH BLACK 4-COLUMN EDITORIAL TEAM STRIP                       */}
      {/* ================================================================= */}
      <section id="teams" className="bg-[#000000] pt-24 pb-20 text-white">
        <div className="mx-auto max-w-4xl px-5 text-center sm:px-8">
          <h2 className="font-syne text-4xl font-semibold leading-[1.08] tracking-[-0.02em] text-white sm:text-5xl lg:text-6xl">
            Built For Teams
            <br />
            Splitting Revenue At Scale.
          </h2>
          <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-white/65">
            Whether you&apos;re paying remote engineers, agency partners, or global DAO
            contributors, Vela gives you the Stellar infrastructure to split money reliably.
          </p>
        </div>

        <div className="mx-auto mt-14 grid max-w-[1440px] grid-cols-1 gap-2 px-2 sm:grid-cols-2 lg:grid-cols-4">
          {TEAM_CARDS.map((card) => (
            <div
              key={card.title}
              className="group relative h-[430px] overflow-hidden rounded-xl bg-[#111118]"
            >
              <img
                src={card.image}
                alt={card.title}
                className="h-full w-full object-cover object-center transition duration-700 group-hover:scale-105"
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/70 via-black/15 to-black/85" />
              <div className="absolute inset-x-0 top-0 p-6 text-center">
                <h3 className="font-syne text-xl font-semibold text-white drop-shadow">
                  {card.title}
                </h3>
              </div>
              <div className="absolute inset-x-0 bottom-0 p-6">
                <p className="text-sm leading-relaxed text-white/85">{card.subtitle}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ================================================================= */}
      {/* 7. WHITE INTERACTIVE PAYOUT FLOW SHOWCASE                          */}
      {/* ================================================================= */}
      <section id="how-it-works" className="vela-surface-light py-24 sm:py-28">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <div className="mx-auto max-w-3xl text-center">
            <h2 className="font-syne text-4xl font-semibold leading-[1.08] tracking-[-0.02em] text-[#0B0B14] sm:text-5xl lg:text-6xl">
              Split Money
              <br />
              Without The Complexity.
            </h2>
            <p className="mx-auto mt-5 max-w-xl text-base leading-relaxed text-[#4B5563]">
              For agencies, builders, and global teams. Send, split, escrow, and verify on-chain
              with Stellar Soroban infrastructure that handles the math for you.
            </p>
          </div>

          <div className="mt-14 grid overflow-hidden rounded-[30px] bg-[#160F29] shadow-2xl shadow-black/15 lg:grid-cols-12">
            {/* Left Editorial Photo */}
            <div className="relative min-h-[340px] lg:col-span-7">
              <img
                src={PAYOUT_FLOWS[activeFlow].image}
                alt={PAYOUT_FLOWS[activeFlow].title}
                className="h-full w-full object-cover"
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#160F29]/75 via-transparent to-transparent" />
              <div className="absolute bottom-6 left-6 inline-flex items-center gap-2 rounded-full border border-white/20 bg-black/55 px-4 py-2 text-xs font-semibold text-white backdrop-blur-md">
                <ShieldCheck className="h-4 w-4 text-emerald-400" />
                {PAYOUT_FLOWS[activeFlow].badge}
              </div>
            </div>

            {/* Right Interactive Flow Switcher */}
            <div className="flex flex-col justify-between p-7 text-white sm:p-9 lg:col-span-5">
              <div>
                <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-[0.16em] text-white/55">
                  <span>CHOOSE A PAYOUT FLOW</span>
                  <span>INTERACTIVE</span>
                </div>

                <div className="mt-6 space-y-3.5">
                  {PAYOUT_FLOWS.map((flow, idx) => {
                    const selected = idx === activeFlow;
                    return (
                      <button
                        key={flow.id}
                        type="button"
                        onClick={() => setActiveFlow(idx)}
                        className={`flex w-full items-center justify-between gap-4 rounded-2xl p-4 text-left transition ${
                          selected
                            ? 'vela-pill-white shadow-xl'
                            : 'border border-white/10 bg-white/[0.04] text-white hover:bg-white/[0.09]'
                        }`}
                      >
                        <div className="flex items-center gap-3.5">
                          <img
                            src={flow.image}
                            alt=""
                            className="h-12 w-16 shrink-0 rounded-xl object-cover"
                          />
                          <div>
                            <div
                              className={`text-[10px] font-bold uppercase tracking-[0.14em] ${
                                selected ? 'text-[#6052D8]' : 'text-white/50'
                              }`}
                            >
                              {flow.eyebrow}
                            </div>
                            <div
                              className={`font-syne mt-0.5 text-base font-semibold ${
                                selected ? 'text-[#0B0B14]' : 'text-white'
                              }`}
                            >
                              {flow.title}
                            </div>
                            <p
                              className={`mt-1 text-xs leading-snug ${
                                selected ? 'text-[#4B5563]' : 'text-white/60'
                              }`}
                            >
                              {flow.desc}
                            </p>
                          </div>
                        </div>
                        <span
                          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                            selected ? 'bg-[#0B0B14] text-white' : 'text-white/60'
                          }`}
                        >
                          <ArrowRight className="h-4 w-4" />
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                type="button"
                onClick={onLaunchApp}
                className="mt-7 inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#6052D8] py-3.5 text-sm font-semibold text-white hover:bg-[#5243C7] transition"
              >
                Try {PAYOUT_FLOWS[activeFlow].title} Live <ArrowUpRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* ================================================================= */}
      {/* 8. PITCH BLACK SOROBAN DEVELOPER TERMINAL                          */}
      {/* ================================================================= */}
      <section className="bg-[#000000] py-20 text-white sm:py-24">
        <div className="mx-auto max-w-5xl px-5 sm:px-8">
          <div className="mb-10 text-center">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#6C5CE7]/40 bg-[#6C5CE7]/15 px-3.5 py-1 text-xs font-semibold text-[#C4B5FD]">
              <Terminal className="h-3.5 w-3.5" />
              Verified Rust Contract · {shortKey(VELA_CONTRACT_ID, 8)}
            </div>
            <h2 className="font-syne mt-4 text-3xl font-semibold text-white sm:text-5xl">
              Transparent On-Chain Settlement
            </h2>
          </div>

          <div className="overflow-hidden rounded-[24px] border border-white/10 bg-[#0B0816] shadow-2xl">
            {/* Tabs */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-5 pt-4">
              <div className="flex items-center gap-6">
                {CODE_TABS.map((tab, idx) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveCode(idx)}
                    className={`border-b-2 pb-3.5 text-xs font-semibold transition sm:text-sm ${
                      idx === activeCode
                        ? 'border-[#7C6AF6] text-white'
                        : 'border-transparent text-white/50 hover:text-white/80'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <a
                href={explorerContractUrl()}
                target="_blank"
                rel="noreferrer"
                className="mb-3 inline-flex items-center gap-1.5 text-xs font-medium text-[#A78BFA] hover:text-white transition"
              >
                Stellar Expert <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>

            {/* Terminal Bar */}
            <div className="flex items-center justify-between border-b border-white/[0.06] bg-white/[0.02] px-5 py-3">
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-rose-500/80" />
                <span className="h-2.5 w-2.5 rounded-full bg-amber-400/80" />
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-400/80" />
                <span className="ml-2 font-mono text-xs text-white/45">soroban-cli</span>
              </div>
              <button
                type="button"
                onClick={handleCopyCode}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-white/80 hover:bg-white/10 transition"
              >
                {copiedCode ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedCode ? 'Copied' : 'Copy'}
              </button>
            </div>

            <pre className="overflow-x-auto p-6 font-mono text-xs leading-relaxed text-[#93C5FD] sm:text-[13px]">
              <code>{CODE_TABS[activeCode].code}</code>
            </pre>
          </div>
        </div>
      </section>

      {/* ================================================================= */}
      {/* 9. FLOATING PURPLE CTA CARD + MINIMAL DARK FOOTER                  */}
      {/* ================================================================= */}
      <footer className="relative bg-[#111214] pt-24 pb-14 text-white">
        {/* White top strip behind upper half of purple CTA card */}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-white" />

        <div className="relative z-10 mx-auto max-w-5xl px-5 sm:px-8">
          <div className="rounded-[28px] bg-[#6052D8] px-7 py-14 text-center shadow-2xl shadow-black/40 sm:px-14">
            <h2 className="font-syne text-3xl font-semibold text-white sm:text-5xl">
              Ready to split in 5 seconds?
            </h2>
            <p className="mx-auto mt-3 max-w-lg text-sm text-white/85 sm:text-base">
              Connect Freighter, claim 10,000 free Testnet XLM, and send your first atomic team
              split or milestone escrow live on Stellar.
            </p>
            <div className="mt-8 flex justify-center">
              <button
                type="button"
                onClick={onLaunchApp}
                className="vela-pill-white group inline-flex items-center gap-4 rounded-full py-2 pl-7 pr-2 text-base font-semibold shadow-xl transition hover:scale-[1.02]"
              >
                <span>Launch Vela App</span>
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#0A0A0F] text-white transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5">
                  <ArrowUpRight className="h-5 w-5" />
                </span>
              </button>
            </div>
          </div>
        </div>

        {/* Footer Brand & Links */}
        <div className="mx-auto mt-16 max-w-7xl px-5 sm:px-8">
          <div className="flex flex-col justify-between gap-10 border-t border-white/10 pt-12 md:flex-row md:items-end">
            <div>
              <VelaLogo size="lg" light />
              <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-white/60">
                <a href="#features" className="hover:text-white transition">
                  Features
                </a>
                <span>/</span>
                <a href="#simulator" className="hover:text-white transition">
                  Split Simulator
                </a>
                <span>/</span>
                <a href="#teams" className="hover:text-white transition">
                  For Teams
                </a>
                <span>/</span>
                <a
                  href={explorerContractUrl()}
                  target="_blank"
                  rel="noreferrer"
                  className="hover:text-white transition"
                >
                  Soroban Contract
                </a>
              </div>
            </div>

            <div className="flex flex-col gap-2 text-sm text-white/55 md:text-right">
              <div className="inline-flex items-center gap-2 md:justify-end">
                <Layers className="h-4 w-4 text-[#8B5CF6]" />
                <span>Built on Stellar &amp; Soroban · Full Orbit 2026</span>
              </div>
              <div className="inline-flex items-center gap-2 text-xs text-white/40 md:justify-end">
                <Globe2 className="h-3.5 w-3.5" />
                <span>© 2026 Vela Protocol · Non-Custodial Payment Splits &amp; Escrow</span>
              </div>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
};
