import React, { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  GitBranch,
  Globe2,
  Lock,
  Moon,
  Send,
  ShieldCheck,
  Sparkles,
  Sun,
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

export const LandingPage: React.FC<LandingPageProps> = ({
  onLaunchApp,
  stats,
  darkMode = false,
  onToggleDarkMode,
}) => {
  const [simAmount, setSimAmount] = useState(5000);
  const splits = [
    { label: 'Lead Engineer', pct: 50, color: 'bg-[#5B67F1]', loc: 'Lagos · NGN' },
    { label: 'Product Designer', pct: 30, color: 'bg-sky-500', loc: 'London · GBP' },
    { label: 'Tax & Dollar Reserve', pct: 20, color: 'bg-emerald-500', loc: 'Treasury · USD' },
  ];

  return (
    <div className="min-h-screen bg-[#F6F7FC] text-[#0F172A] overflow-x-hidden">
      {/* Sticky Glass Header */}
      <header className="sticky top-0 z-40 border-b border-[#E8EBF5] bg-white/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <VelaLogo size="md" />
          <nav className="hidden md:flex items-center gap-8 text-sm font-semibold text-slate-600">
            <a href="#how-it-works" className="hover:text-[#5B67F1] transition">
              How it Works
            </a>
            <a href="#simulator" className="hover:text-[#5B67F1] transition">
              Split Simulator
            </a>
            <a
              href={explorerContractUrl()}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 hover:text-[#5B67F1] transition"
            >
              Soroban Contract <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </nav>
          <div className="flex items-center gap-2.5">
            {onToggleDarkMode && (
              <button
                type="button"
                onClick={onToggleDarkMode}
                aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:border-indigo-300 transition"
                title={darkMode ? 'Light mode' : 'Dark mode'}
              >
                {darkMode ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
              </button>
            )}
            <button
              type="button"
              onClick={onLaunchApp}
              className="inline-flex items-center gap-2 rounded-xl vela-gradient px-5 py-2.5 text-sm font-bold text-white shadow-md shadow-indigo-500/20 hover:opacity-95 transition"
            >
              Open Vela App <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative vela-hero-glow pt-14 pb-20 sm:pt-20 sm:pb-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid gap-12 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-6 space-y-6">
              <div className="inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-[#EEF0FF] px-3.5 py-1.5 text-xs font-bold text-[#4F46E5]">
                <Sparkles className="h-3.5 w-3.5" />
                Live on Stellar Soroban Testnet · Full Orbit 2026
              </div>

              <h1 className="text-4xl sm:text-5xl lg:text-[3.3rem] font-extrabold leading-[1.08] tracking-tight text-slate-900">
                Split &amp; send any payment on Stellar —{' '}
                <span className="bg-gradient-to-r from-[#5B67F1] to-[#4338CA] bg-clip-text text-transparent">
                  straight to every wallet
                </span>{' '}
                in 5 seconds.
              </h1>

              <p className="text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl">
                <strong className="text-slate-900">Vela</strong> is a programmable payment-split and escrow app built on
                Stellar. Send an <strong className="text-slate-900">Instant Split</strong> straight to friends&apos; or
                teammates&apos; Freighter wallets in 1 click, or lock project funds in a{' '}
                <strong className="text-slate-900">Soroban Milestone Escrow</strong> that auto-splits payouts the second
                work is approved.
              </p>

              {/* Two Crystal-Clear Modes */}
              <div className="grid sm:grid-cols-2 gap-3 pt-1">
                <div className="vela-card rounded-2xl p-4">
                  <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#5B67F1]">
                    <Send className="h-3.5 w-3.5" /> 1. Instant Split (5s)
                  </div>
                  <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                    Split rent, creator revenue, or group bills across 2–10 wallets in one real Stellar transaction.
                  </p>
                </div>
                <div className="vela-card rounded-2xl p-4">
                  <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-emerald-600">
                    <Lock className="h-3.5 w-3.5" /> 2. Milestone Escrow
                  </div>
                  <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                    Lock client XLM in Soroban. One approval releases everyone&apos;s exact % share atomically.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3.5 pt-1">
                <button
                  type="button"
                  onClick={onLaunchApp}
                  className="inline-flex items-center gap-2 rounded-2xl vela-gradient px-7 py-3.5 text-sm font-bold text-white shadow-lg shadow-indigo-500/25 hover:opacity-95 transition"
                >
                  Launch Live Dashboard <ArrowRight className="h-4 w-4" />
                </button>
                <a
                  href={explorerContractUrl()}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 rounded-2xl border border-slate-200 bg-white px-5 py-3.5 text-sm font-bold text-slate-700 hover:border-indigo-300 transition"
                >
                  Verify on Stellar Expert <ExternalLink className="h-4 w-4 text-[#5B67F1]" />
                </a>
              </div>

              {/* Live On-Chain Telemetry Strip */}
              <div className="grid grid-cols-3 gap-3 pt-4 max-w-lg">
                <div className="vela-card rounded-2xl p-3.5">
                  <div className="text-[11px] font-semibold text-slate-400">On-Chain Deals</div>
                  <div className="mt-0.5 text-xl font-extrabold text-slate-900">{stats.dealsCount || 1}</div>
                </div>
                <div className="vela-card rounded-2xl p-3.5">
                  <div className="text-[11px] font-semibold text-slate-400">Escrow Volume</div>
                  <div className="mt-0.5 text-xl font-extrabold text-[#5B67F1]">
                    {(stats.totalVolumeXlm || 250).toLocaleString()} XLM
                  </div>
                </div>
                <div className="vela-card rounded-2xl p-3.5">
                  <div className="text-[11px] font-semibold text-slate-400">Atomic Splits</div>
                  <div className="mt-0.5 text-xl font-extrabold text-emerald-600">
                    {stats.totalSplitsExecuted || 3} settled
                  </div>
                </div>
              </div>
            </div>

            {/* Interactive Animated Split Waterfall Card (Right Hero) */}
            <div id="simulator" className="lg:col-span-6">
              <div className="vela-card rounded-3xl p-6 sm:p-7 animate-float">
                <div className="flex items-center justify-between gap-2 pb-4 border-b border-slate-100">
                  <div>
                    <div className="text-xs font-bold uppercase tracking-wider text-[#5B67F1]">
                      Interactive Waterfall Preview
                    </div>
                    <h2 className="text-lg font-extrabold text-slate-900">1 Milestone Release → 3 Instant Payouts</h2>
                  </div>
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-bold text-emerald-700">
                    <Zap className="h-3.5 w-3.5" /> ~5s Finality
                  </span>
                </div>

                <div className="mt-5">
                  <label className="flex items-center justify-between text-xs font-bold text-slate-600">
                    <span>Milestone Payout Amount (USD Equivalent)</span>
                    <span className="font-mono text-base font-extrabold text-[#5B67F1]">
                      ${simAmount.toLocaleString()}
                    </span>
                  </label>
                  <input
                    type="range"
                    min={500}
                    max={25000}
                    step={500}
                    value={simAmount}
                    onChange={(e) => setSimAmount(Number(e.target.value))}
                    className="mt-2.5 w-full accent-[#5B67F1]"
                  />
                </div>

                {/* Animated flow beam */}
                <div className="my-5 h-1.5 w-full rounded-full flow-beam" />

                <div className="space-y-3">
                  {splits.map((s) => {
                    const share = (simAmount * s.pct) / 100;
                    return (
                      <div
                        key={s.label}
                        className="flex items-center justify-between rounded-2xl border border-slate-100 bg-[#F8F9FE] p-3.5"
                      >
                        <div className="flex items-center gap-3">
                          <span className={`h-3 w-3 rounded-full ${s.color}`} />
                          <div>
                            <div className="text-sm font-bold text-slate-900">{s.label}</div>
                            <div className="text-[11px] font-medium text-slate-500">
                              {s.loc} · {s.pct}% waterfall share
                            </div>
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="font-mono text-sm font-extrabold text-slate-900">
                            ${share.toLocaleString()}
                          </div>
                          <div className="text-[10px] font-bold text-emerald-600">Settled atomically</div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="mt-5 flex items-center justify-between rounded-2xl bg-[#EEF0FF] px-4 py-3 text-xs">
                  <span className="font-semibold text-slate-700">
                    Contract: <code className="font-mono font-bold text-[#4F46E5]">{shortKey(VELA_CONTRACT_ID, 8, 6)}</code>
                  </span>
                  <button
                    type="button"
                    onClick={onLaunchApp}
                    className="font-extrabold text-[#4F46E5] hover:underline"
                  >
                    Try on Testnet →
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3-Step Architecture */}
      <section id="how-it-works" className="py-16 bg-white border-y border-[#ECEEF6]">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto">
            <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900">
              Built for Global Agencies, Exporters &amp; Remote Teams
            </h2>
            <p className="mt-2 text-sm text-slate-500">
              Combining Milestone Escrow protection with Atomic Payment-Waterfalls in one Rust Soroban smart contract.
            </p>
          </div>

          <div className="mt-10 grid gap-6 md:grid-cols-3">
            {[
              {
                icon: Lock,
                title: '1. Lock Funds in Soroban Escrow',
                desc: 'Client funds milestones directly into Vela’s non-custodial Soroban contract. Every stakeholder verifies funds on Stellar Expert before work starts.',
              },
              {
                icon: GitBranch,
                title: '2. Atomic Multi-Party Waterfall',
                desc: 'Approve a milestone in one click. Soroban splits exact basis-point shares (100% conserved down to the last stroop) across up to 8 recipients in 5 seconds.',
              },
              {
                icon: ShieldCheck,
                title: '3. Dispute Guard & Proof Receipts',
                desc: 'Freeze remaining funds if a deliverable stalls, let a neutral arbitrator resolve fairly, and export PNG/PDF receipts with live Stellar Expert tx hashes.',
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.title} className="vela-card rounded-3xl p-6 space-y-3">
                  <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#EEF0FF] text-[#5B67F1]">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="text-base font-extrabold text-slate-900">{item.title}</h3>
                  <p className="text-sm text-slate-600 leading-relaxed">{item.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="py-10 bg-[#F6F7FC]">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <div className="flex items-center gap-3">
            <VelaLogo size="sm" />
            <span>· Stellar Hacks: Full Orbit 2026</span>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
              <CheckCircle2 className="h-3.5 w-3.5" /> Rust Soroban Contract Live
            </span>
            <span className="inline-flex items-center gap-1">
              <Globe2 className="h-3.5 w-3.5 text-[#5B67F1]" /> Non-Custodial Global Settlement
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
};
