import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  GitBranch,
  Globe,
  Lock,
  MousePointer2,
  Pause,
  Play,
  Receipt,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Zap,
} from 'lucide-react';
import { VelaLogo } from './VelaLogo';
import { VELA_CONTRACT_ID, shortKey } from '../lib/stellar';

const TOTAL_DURATION = 50; // 50.0 seconds exact

const SCENES = [
  { id: 1, name: '01 · The Hook', start: 0, end: 5 },
  { id: 2, name: '02 · Reveal', start: 5, end: 12 },
  { id: 3, name: '03 · Walkthrough', start: 12, end: 30 },
  { id: 4, name: '04 · Economic ROI', start: 30, end: 42 },
  { id: 5, name: '05 · Call to Action', start: 42, end: 50 },
] as const;

function getSceneId(t: number): number {
  if (t < 5) return 1;
  if (t < 12) return 2;
  if (t < 30) return 3;
  if (t < 42) return 4;
  return 5;
}

const springSmooth = { type: 'spring' as const, stiffness: 260, damping: 24 };
const springSnappy = { type: 'spring' as const, stiffness: 360, damping: 22 };

function AnimatedNumber({ value, prefix = '', suffix = '', decimals = 0 }: { value: number; prefix?: string; suffix?: string; decimals?: number }) {
  return (
    <span className="tabular-nums">
      {prefix}
      {value.toLocaleString(undefined, {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      })}
      {suffix}
    </span>
  );
}

export function PitchDemo({ onLaunchApp }: { onLaunchApp: () => void }) {
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [hideControls, setHideControls] = useState(false);
  const rafRef = useRef<number | null>(null);
  const lastTsRef = useRef<number | null>(null);

  useEffect(() => {
    if (!playing) {
      lastTsRef.current = null;
      return;
    }
    const tick = (ts: number) => {
      if (lastTsRef.current !== null) {
        const dt = (ts - lastTsRef.current) / 1000;
        setTime((prev) => {
          const next = prev + dt;
          if (next >= TOTAL_DURATION) {
            setPlaying(false);
            return TOTAL_DURATION;
          }
          return next;
        });
      }
      lastTsRef.current = ts;
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [playing]);

  // Keyboard shortcuts: Space = Play/Pause, R = Restart, H = Hide/Show Controls
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        e.preventDefault();
        setPlaying((p) => {
          if (!p && time >= TOTAL_DURATION - 0.1) setTime(0);
          return !p;
        });
      } else if (e.key.toLowerCase() === 'r') {
        setTime(0);
        setPlaying(true);
      } else if (e.key.toLowerCase() === 'h') {
        setHideControls((h) => !h);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [time]);

  const sceneId = useMemo(() => getSceneId(time), [time]);

  // Scene 3 sub-beats: 12-18s (Split Builder), 18-24s (Atomic Release), 24-30s (Receipt & Proof)
  const walkthroughStep = time < 18 ? 1 : time < 24 ? 2 : 3;
  const releaseProgress = Math.max(0, Math.min(1, (time - 19.6) / 1.4));

  // Scene 4 live ticking ROI counters (30-42s)
  const roiProgress = Math.max(0, Math.min(1, (time - 31.0) / 5.5));
  const savedPerYear = Math.round(14280 * roiProgress);
  const feeSavedPct = Number((99.9 * Math.min(1, roiProgress * 1.4)).toFixed(1));
  const marketTam = Math.round(190 * Math.min(1, roiProgress * 1.3));

  const restart = () => {
    setTime(0);
    setPlaying(true);
  };

  return (
    <div className="min-h-screen w-full bg-[#05060C] text-white flex flex-col items-center justify-center p-2 sm:p-5 select-none overflow-hidden">
      {/* 16:9 Cinema Stage */}
      <div className="relative w-full max-w-[1440px] aspect-video rounded-2xl sm:rounded-3xl overflow-hidden border border-white/10 bg-[#070812] shadow-[0_30px_120px_-20px_rgba(91,103,241,0.35)]">
        {/* Ambient Animated Background Glows */}
        <motion.div
          animate={{
            scale: [1, 1.12, 1],
            opacity: [0.35, 0.55, 0.35],
          }}
          transition={{ duration: 8, repeat: Infinity, ease: 'easeInOut' }}
          className="pointer-events-none absolute -top-1/4 -left-1/6 h-[75%] w-[65%] rounded-full bg-indigo-600/30 blur-[120px]"
        />
        <motion.div
          animate={{
            scale: [1.08, 0.96, 1.08],
            opacity: [0.22, 0.4, 0.22],
          }}
          transition={{ duration: 10, repeat: Infinity, ease: 'easeInOut' }}
          className="pointer-events-none absolute -bottom-1/4 -right-1/6 h-[70%] w-[60%] rounded-full bg-violet-500/25 blur-[120px]"
        />
        {/* Subtle Precision Grid */}
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.14]"
          style={{
            backgroundImage:
              'linear-gradient(rgba(148,163,184,0.18) 1px, transparent 1px), linear-gradient(90deg, rgba(148,163,184,0.18) 1px, transparent 1px)',
            backgroundSize: '48px 48px',
          }}
        />

        {/* Top Corner Live Watermark (subtle, Apple/Stripe keynote feel) */}
        <div className="absolute top-4 left-5 right-5 z-20 flex items-center justify-between pointer-events-none">
          <div className="flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] backdrop-blur-md px-3 py-1 text-[10px] sm:text-xs font-bold tracking-wider uppercase text-indigo-200">
            <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
            Stellar Soroban · Live Protocol
          </div>
          <div className="font-mono text-[10px] sm:text-xs text-slate-400">
            {time.toFixed(1)}s / {TOTAL_DURATION}.0s
          </div>
        </div>

        {/* ==================== SCENE STAGE ==================== */}
        <div className="relative z-10 h-full w-full flex items-center justify-center px-6 sm:px-14 py-10">
          <AnimatePresence mode="wait">
            {/* ==================== SCENE 1: THE HOOK (0–5s) ==================== */}
            {sceneId === 1 && (
              <motion.div
                key="scene-1"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0, scale: 1.05, filter: 'blur(8px)' }}
                transition={{ duration: 0.4 }}
                className="w-full max-w-5xl text-center space-y-6 sm:space-y-8"
              >
                <motion.div
                  initial={{ opacity: 0, y: -20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={springSnappy}
                  className="inline-flex items-center gap-2 rounded-full border border-rose-500/30 bg-rose-500/10 px-4 py-1.5 text-xs sm:text-sm font-extrabold uppercase tracking-[0.18em] text-rose-300"
                >
                  The $190B Cross-Border Payout Bottleneck
                </motion.div>

                <div className="flex flex-wrap justify-center gap-x-3 sm:gap-x-5 gap-y-2 text-3xl sm:text-6xl lg:text-7xl font-black tracking-tight leading-[1.06]">
                  {['Global', 'teams', 'ship', 'in', 'days.'].map((word, idx) => (
                    <motion.span
                      key={word}
                      initial={{ opacity: 0, y: 40, rotateX: -35 }}
                      animate={{ opacity: 1, y: 0, rotateX: 0 }}
                      transition={{ ...springSnappy, delay: 0.1 + idx * 0.11 }}
                      className="inline-block text-white"
                    >
                      {word}
                    </motion.span>
                  ))}
                  <div className="w-full h-0" />
                  {['Payouts', 'still', 'take', 'a', 'week.'].map((word, idx) => (
                    <motion.span
                      key={word}
                      initial={{ opacity: 0, y: 44, scale: 0.92 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      transition={{ ...springSnappy, delay: 0.9 + idx * 0.11 }}
                      className={
                        idx >= 2
                          ? 'inline-block bg-gradient-to-r from-rose-400 via-amber-300 to-rose-400 bg-clip-text text-transparent'
                          : 'inline-block text-slate-300'
                      }
                    >
                      {word}
                    </motion.span>
                  ))}
                </div>

                <div className="grid grid-cols-3 gap-3 sm:gap-5 max-w-3xl mx-auto pt-2">
                  {[
                    { k: 'Bank Wires', v: '5 Days', sub: 'Locked in transit', delay: 1.8 },
                    { k: 'FX & Wire Fees', v: '6% – 10%', sub: 'Eaten by middlemen', delay: 2.15 },
                    { k: 'Manual Splits', v: '1 → N Chaos', sub: 'Zero trust or proof', delay: 2.5 },
                  ].map((card) => (
                    <motion.div
                      key={card.k}
                      initial={{ opacity: 0, y: 30, scale: 0.92 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      transition={{ ...springSmooth, delay: card.delay }}
                      className="rounded-2xl border border-rose-500/20 bg-white/[0.04] backdrop-blur-xl p-3 sm:p-5 text-left"
                    >
                      <div className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-rose-400">
                        {card.k}
                      </div>
                      <div className="mt-1 text-lg sm:text-3xl font-black text-white">{card.v}</div>
                      <div className="text-[10px] sm:text-xs text-slate-400 mt-0.5">{card.sub}</div>
                    </motion.div>
                  ))}
                </div>
              </motion.div>
            )}

            {/* ==================== SCENE 2: SOLUTION & 3D REVEAL (5–12s) ==================== */}
            {sceneId === 2 && (
              <motion.div
                key="scene-2"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0, y: -30 }}
                transition={{ duration: 0.45 }}
                className="w-full max-w-6xl grid lg:grid-cols-12 gap-6 sm:gap-10 items-center"
              >
                <div className="lg:col-span-5 space-y-4 sm:space-y-5 text-left">
                  <motion.div
                    initial={{ opacity: 0, scale: 0.85, y: 16 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    transition={springSmooth}
                    className="inline-flex items-center gap-3 rounded-2xl border border-indigo-400/30 bg-indigo-500/15 px-4 py-2.5"
                  >
                    <div className="brightness-0 invert">
                      <VelaLogo size="md" />
                    </div>
                    <span className="rounded-full bg-indigo-400/25 px-2.5 py-0.5 text-[10px] font-extrabold tracking-widest text-indigo-200 uppercase">
                      Soroban
                    </span>
                  </motion.div>

                  <motion.h1
                    initial={{ opacity: 0, y: 24 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ ...springSmooth, delay: 0.25 }}
                    className="text-3xl sm:text-5xl font-black tracking-tight leading-[1.08]"
                  >
                    Lock once.{' '}
                    <span className="bg-gradient-to-r from-indigo-300 via-violet-300 to-emerald-300 bg-clip-text text-transparent">
                      Split atomically.
                    </span>
                  </motion.h1>

                  <motion.p
                    initial={{ opacity: 0, y: 18 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ ...springSmooth, delay: 0.45 }}
                    className="text-xs sm:text-base text-slate-300 leading-relaxed"
                  >
                    Non-custodial Milestone Escrow &amp; Atomic Payment Waterfalls on Stellar. Approve one milestone —
                    up to 8 global wallets get paid simultaneously in <strong className="text-white">5 seconds</strong>.
                  </motion.p>

                  <motion.div
                    initial={{ opacity: 0, y: 14 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.65 }}
                    className="flex flex-wrap gap-2"
                  >
                    {['Zero Middlemen', '100% Stroop Conserved', 'Live on Testnet'].map((b) => (
                      <span
                        key={b}
                        className="rounded-full border border-white/10 bg-white/[0.05] px-3 py-1 text-[11px] font-bold text-indigo-200"
                      >
                        ✓ {b}
                      </span>
                    ))}
                  </motion.div>
                </div>

                {/* 3D Perspective Floating Product Reveal */}
                <div className="lg:col-span-7" style={{ perspective: '1200px' }}>
                  <motion.div
                    initial={{ opacity: 0, rotateY: -22, rotateX: 14, scale: 0.86, y: 40 }}
                    animate={{ opacity: 1, rotateY: -6, rotateX: 4, scale: 1, y: 0 }}
                    transition={{ type: 'spring', stiffness: 120, damping: 18, delay: 0.35 }}
                    className="rounded-3xl border border-indigo-400/30 bg-gradient-to-br from-white/[0.09] to-white/[0.02] backdrop-blur-2xl p-5 sm:p-6 shadow-[0_30px_90px_-15px_rgba(91,103,241,0.5)] space-y-4"
                  >
                    <div className="flex items-center justify-between border-b border-white/10 pb-3">
                      <div className="flex items-center gap-2">
                        <span className="h-2.5 w-2.5 rounded-full bg-rose-400" />
                        <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
                        <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
                        <span className="ml-2 font-mono text-[11px] text-slate-400">
                          vela-stellar-alpha.vercel.app/app
                        </span>
                      </div>
                      <span className="rounded-full bg-emerald-500/20 border border-emerald-400/30 px-2.5 py-0.5 font-mono text-[10px] font-bold text-emerald-300">
                        {shortKey(VELA_CONTRACT_ID, 6, 4)}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-3">
                      {[
                        { label: 'My Wallet', val: '10,000 XLM', tone: 'text-white' },
                        { label: 'Locked in Escrow', val: '250 XLM', tone: 'text-indigo-300' },
                        { label: 'Finality Speed', val: '~5.0s', tone: 'text-emerald-300' },
                      ].map((kpi, i) => (
                        <motion.div
                          key={kpi.label}
                          initial={{ opacity: 0, y: 12 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ delay: 0.7 + i * 0.12 }}
                          className="rounded-2xl border border-white/10 bg-white/[0.04] p-3"
                        >
                          <div className="text-[10px] text-slate-400 font-semibold">{kpi.label}</div>
                          <div className={`mt-1 font-mono text-sm sm:text-lg font-extrabold ${kpi.tone}`}>
                            {kpi.val}
                          </div>
                        </motion.div>
                      ))}
                    </div>

                    <div className="rounded-2xl border border-indigo-400/25 bg-indigo-500/10 p-4 flex items-center justify-between">
                      <div>
                        <div className="text-xs font-extrabold text-white">Deal #1 · Global SaaS Sprint</div>
                        <div className="text-[11px] text-indigo-200 mt-0.5">
                          3-Way Atomic Waterfall · @bami 50% · @jemmy 30% · @ops 20%
                        </div>
                      </div>
                      <span className="rounded-xl bg-indigo-500 px-3 py-1.5 text-[11px] font-extrabold text-white shadow-lg shadow-indigo-500/40">
                        Soroban Locked
                      </span>
                    </div>
                  </motion.div>
                </div>
              </motion.div>
            )}

            {/* ==================== SCENE 3: ANIMATED FEATURE WALKTHROUGH (12–30s) ==================== */}
            {sceneId === 3 && (
              <motion.div
                key="scene-3"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0, scale: 0.96 }}
                transition={{ duration: 0.35 }}
                className="w-full max-w-6xl space-y-5"
              >
                {/* Step Indicator Pills */}
                <div className="flex items-center justify-center gap-2 sm:gap-3">
                  {[
                    { n: 1, label: '1. @handle Split Builder' },
                    { n: 2, label: '2. 5s Atomic Release' },
                    { n: 3, label: '3. Verifiable On-Chain Receipt' },
                  ].map((s) => (
                    <div
                      key={s.n}
                      className={`rounded-full px-3 sm:px-4 py-1.5 text-[10px] sm:text-xs font-extrabold transition-all ${
                        walkthroughStep === s.n
                          ? 'bg-indigo-500 text-white shadow-lg shadow-indigo-500/35 scale-105'
                          : 'border border-white/10 bg-white/[0.04] text-slate-400'
                      }`}
                    >
                      {s.label}
                    </div>
                  ))}
                </div>

                <AnimatePresence mode="wait">
                  {/* Walkthrough Sub-beat 1 (12–18s): Split Builder + Cursor Click */}
                  {walkthroughStep === 1 && (
                    <motion.div
                      key="wt-1"
                      initial={{ opacity: 0, x: 40 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: -40 }}
                      transition={springSmooth}
                      className="relative grid lg:grid-cols-12 gap-6 items-center rounded-3xl border border-white/10 bg-white/[0.04] backdrop-blur-2xl p-6 sm:p-8"
                    >
                      <div className="lg:col-span-5 space-y-3 text-left">
                        <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-indigo-300 uppercase tracking-wider">
                          <GitBranch className="h-4 w-4" /> Feature 01
                        </div>
                        <h2 className="text-2xl sm:text-4xl font-black leading-tight">
                          Pick teammates by <span className="text-indigo-300">@handle</span>. Lock 100% math on-chain.
                        </h2>
                        <p className="text-xs sm:text-sm text-slate-300">
                          No raw 56-character Stellar keys to memorize. Soroban enforces exact 10,000 BPS splits before
                          a single stroop moves.
                        </p>
                      </div>

                      <div className="lg:col-span-7 space-y-2.5 relative">
                        {[
                          { handle: '@bami_dev', role: 'Lead Engineer', pct: '50%', xlm: '50.00 XLM', d: 0.2 },
                          { handle: '@jemmy_ui', role: 'Product Designer', pct: '30%', xlm: '30.00 XLM', d: 0.5 },
                          { handle: '@ops_vault', role: 'Tax & Reserve', pct: '20%', xlm: '20.00 XLM', d: 0.8 },
                        ].map((row) => (
                          <motion.div
                            key={row.handle}
                            initial={{ opacity: 0, x: 24 }}
                            animate={{ opacity: 1, x: 0 }}
                            transition={{ ...springSnappy, delay: row.d }}
                            className="flex items-center justify-between rounded-2xl border border-white/10 bg-[#0D1021] px-4 py-3"
                          >
                            <div>
                              <div className="text-sm font-extrabold text-white">{row.handle}</div>
                              <div className="text-[11px] text-slate-400">{row.role}</div>
                            </div>
                            <div className="flex items-center gap-3">
                              <span className="font-mono text-xs text-slate-300">{row.xlm}</span>
                              <span className="rounded-lg bg-indigo-500/20 border border-indigo-400/30 px-2.5 py-1 font-mono text-xs font-extrabold text-indigo-200">
                                {row.pct}
                              </span>
                            </div>
                          </motion.div>
                        ))}

                        <motion.div
                          animate={time > 15.6 ? { scale: [1, 0.96, 1.02, 1] } : {}}
                          transition={{ duration: 0.35 }}
                          className="mt-3 flex items-center justify-between rounded-2xl bg-gradient-to-r from-indigo-500 to-violet-500 px-5 py-3.5 text-sm font-extrabold text-white shadow-lg shadow-indigo-500/35"
                        >
                          <span className="inline-flex items-center gap-2">
                            <Lock className="h-4 w-4" />
                            {time > 16.0 ? 'Deployed & Locked on Stellar Testnet ✓' : 'Deploy Escrow & Waterfall On-Chain'}
                          </span>
                          <span className="font-mono text-xs bg-white/20 px-2.5 py-0.5 rounded-full">100% BPS</span>
                        </motion.div>

                        {/* Simulated Cursor Click */}
                        <motion.div
                          initial={{ x: 60, y: -90, opacity: 0 }}
                          animate={{ x: 210, y: -26, opacity: 1 }}
                          transition={{ duration: 1.4, delay: 1.8, ease: 'easeInOut' }}
                          className="pointer-events-none absolute right-12 bottom-2 text-white drop-shadow-[0_6px_14px_rgba(91,103,241,0.9)]"
                        >
                          <MousePointer2 className="h-7 w-7 fill-white text-indigo-600" />
                        </motion.div>
                      </div>
                    </motion.div>
                  )}

                  {/* Walkthrough Sub-beat 2 (18–24s): 1-Click Atomic Waterfall Release */}
                  {walkthroughStep === 2 && (
                    <motion.div
                      key="wt-2"
                      initial={{ opacity: 0, x: 40 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: -40 }}
                      transition={springSmooth}
                      className="rounded-3xl border border-indigo-400/25 bg-white/[0.04] backdrop-blur-2xl p-6 sm:p-8 space-y-6"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-emerald-300 uppercase tracking-wider">
                            <Zap className="h-4 w-4" /> Feature 02 · Single Soroban Transaction
                          </div>
                          <h2 className="text-2xl sm:text-4xl font-black mt-1">
                            One click splits <span className="text-emerald-300">100 XLM</span> across 3 wallets in 5s.
                          </h2>
                        </div>
                        <motion.div
                          animate={releaseProgress > 0.1 ? { scale: [1, 1.08, 1] } : {}}
                          className={`rounded-2xl px-4 py-2.5 text-xs sm:text-sm font-extrabold ${
                            releaseProgress > 0.85
                              ? 'bg-emerald-500 text-slate-950 shadow-lg shadow-emerald-500/40'
                              : 'bg-indigo-500 text-white'
                          }`}
                        >
                          {releaseProgress > 0.85 ? '✓ Settled in 4.8s' : 'Approve & Split Now →'}
                        </motion.div>
                      </div>

                      <div className="grid grid-cols-12 gap-4 items-center">
                        {/* Escrow Vault Node */}
                        <div className="col-span-4 rounded-2xl border border-indigo-400/40 bg-indigo-500/15 p-4 text-center space-y-1.5">
                          <Lock className="h-6 w-6 text-indigo-300 mx-auto" />
                          <div className="text-xs font-bold text-indigo-200">Soroban Vault</div>
                          <div className="font-mono text-xl sm:text-2xl font-black text-white">
                            <AnimatedNumber value={Math.round(100 * (1 - releaseProgress))} suffix=" XLM" />
                          </div>
                        </div>

                        {/* Animated Splitting Beams */}
                        <div className="col-span-3 flex flex-col gap-4">
                          {[0, 1, 2].map((b) => (
                            <div key={b} className="h-2 w-full rounded-full bg-white/10 overflow-hidden">
                              <motion.div
                                className="h-full rounded-full bg-gradient-to-r from-indigo-400 to-emerald-400"
                                style={{ width: `${Math.round(releaseProgress * 100)}%` }}
                              />
                            </div>
                          ))}
                        </div>

                        {/* 3 Recipient Wallets Simultaneously Credited */}
                        <div className="col-span-5 space-y-2.5">
                          {[
                            { name: '@bami_dev (50%)', target: 50 },
                            { name: '@jemmy_ui (30%)', target: 30 },
                            { name: '@ops_vault (20%)', target: 20 },
                          ].map((r) => (
                            <div
                              key={r.name}
                              className="flex items-center justify-between rounded-xl border border-emerald-400/25 bg-[#0D1021] px-4 py-2.5"
                            >
                              <span className="text-xs font-bold text-slate-200">{r.name}</span>
                              <span className="font-mono text-sm font-black text-emerald-300">
                                +<AnimatedNumber value={Number((r.target * releaseProgress).toFixed(1))} decimals={1} suffix=" XLM" />
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </motion.div>
                  )}

                  {/* Walkthrough Sub-beat 3 (24–30s): Verifiable Receipt & Arbitrator Guard */}
                  {walkthroughStep === 3 && (
                    <motion.div
                      key="wt-3"
                      initial={{ opacity: 0, y: 30 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -30 }}
                      transition={springSmooth}
                      className="grid lg:grid-cols-12 gap-6 items-center rounded-3xl border border-white/10 bg-white/[0.04] backdrop-blur-2xl p-6 sm:p-8"
                    >
                      <div className="lg:col-span-6 space-y-3 text-left">
                        <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-amber-300 uppercase tracking-wider">
                          <ShieldCheck className="h-4 w-4" /> Feature 03 · Trust &amp; Proof
                        </div>
                        <h2 className="text-2xl sm:text-4xl font-black leading-tight">
                          RPC-verified receipts &amp; built-in{' '}
                          <span className="text-amber-300">Arbitrator protection</span>.
                        </h2>
                        <p className="text-xs sm:text-sm text-slate-300">
                          Every payout is independently verified against Stellar Soroban RPC before persistence — zero
                          forged hashes, downloadable PNG/PDF receipts, and on-chain dispute resolution.
                        </p>
                      </div>

                      <motion.div
                        initial={{ opacity: 0, scale: 0.9, y: 20 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        transition={{ ...springSnappy, delay: 0.25 }}
                        className="lg:col-span-6 rounded-2xl border border-emerald-400/30 bg-[#0D1021] p-5 space-y-3.5 shadow-2xl"
                      >
                        <div className="flex items-center justify-between">
                          <div className="inline-flex items-center gap-2 text-xs font-extrabold text-emerald-300">
                            <CheckCircle2 className="h-4 w-4" /> ON-CHAIN SETTLEMENT RECEIPT
                          </div>
                          <Receipt className="h-4 w-4 text-slate-400" />
                        </div>
                        <div className="font-mono text-2xl font-black text-white">100.00 XLM Split</div>
                        <div className="space-y-1.5 border-y border-white/10 py-3 font-mono text-[11px] text-slate-300">
                          <div className="flex justify-between">
                            <span className="text-slate-500">Tx Hash</span>
                            <span className="text-indigo-300">5a8b4c6e…9fa3c9a45</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-slate-500">Verification</span>
                            <span className="text-emerald-300">Stellar Soroban RPC ✓</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-slate-500">Stroops Conserved</span>
                            <span className="text-white">100.0000000%</span>
                          </div>
                        </div>
                        <div className="flex gap-2">
                          <span className="flex-1 rounded-xl bg-indigo-500 py-2 text-center text-xs font-extrabold text-white">
                            Download PNG / PDF
                          </span>
                          <span className="rounded-xl border border-white/15 px-3 py-2 text-xs font-bold text-slate-200">
                            stellar.expert ↗
                          </span>
                        </div>
                      </motion.div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.div>
            )}

            {/* ==================== SCENE 4: ECONOMIC IMPORTANCE & ROI (30–42s) ==================== */}
            {sceneId === 4 && (
              <motion.div
                key="scene-4"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0, scale: 1.04 }}
                transition={{ duration: 0.4 }}
                className="w-full max-w-6xl space-y-6"
              >
                <div className="text-center space-y-2">
                  <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-4 py-1 text-xs font-extrabold uppercase tracking-[0.16em] text-emerald-300">
                    <TrendingUp className="h-3.5 w-3.5" /> Economic Impact &amp; ROI
                  </div>
                  <h2 className="text-3xl sm:text-5xl font-black tracking-tight">
                    Keep the revenue.{' '}
                    <span className="bg-gradient-to-r from-emerald-300 to-indigo-300 bg-clip-text text-transparent">
                      Eliminate cross-border bleed.
                    </span>
                  </h2>
                </div>

                {/* Live Animated ROI Counters */}
                <div className="grid grid-cols-3 gap-4">
                  <div className="rounded-2xl border border-emerald-400/25 bg-white/[0.04] backdrop-blur-xl p-4 sm:p-5 text-center">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">Fee Reduction</div>
                    <div className="mt-1 font-mono text-2xl sm:text-5xl font-black text-white">
                      <AnimatedNumber value={feeSavedPct} decimals={1} suffix="%" />
                    </div>
                    <div className="text-[11px] text-slate-400 mt-1">$0.0001 vs $48 wire</div>
                  </div>
                  <div className="rounded-2xl border border-indigo-400/25 bg-white/[0.04] backdrop-blur-xl p-4 sm:p-5 text-center">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-indigo-300">Saved Per Agency / Yr</div>
                    <div className="mt-1 font-mono text-2xl sm:text-5xl font-black text-white">
                      <AnimatedNumber value={savedPerYear} prefix="$" suffix="+" />
                    </div>
                    <div className="text-[11px] text-slate-400 mt-1">5-person global squad</div>
                  </div>
                  <div className="rounded-2xl border border-violet-400/25 bg-white/[0.04] backdrop-blur-xl p-4 sm:p-5 text-center">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-violet-300">Addressable Market</div>
                    <div className="mt-1 font-mono text-2xl sm:text-5xl font-black text-white">
                      <AnimatedNumber value={marketTam} prefix="$" suffix="B+" />
                    </div>
                    <div className="text-[11px] text-slate-400 mt-1">Global freelance &amp; agency rails</div>
                  </div>
                </div>

                {/* Animated Comparison Bar Charts */}
                <div className="grid sm:grid-cols-2 gap-4">
                  <div className="rounded-2xl border border-white/10 bg-[#0D1021]/90 p-5 space-y-3">
                    <div className="text-xs font-extrabold uppercase tracking-wider text-slate-300">
                      Cost per $1,000 Cross-Border Team Payout
                    </div>
                    <div className="space-y-2.5">
                      <div>
                        <div className="flex justify-between text-xs mb-1">
                          <span className="text-slate-400">Legacy Bank Wire + FX</span>
                          <span className="font-mono font-bold text-rose-400">$68.00</span>
                        </div>
                        <div className="h-3 rounded-full bg-white/10 overflow-hidden">
                          <motion.div
                            initial={{ width: 0 }}
                            animate={{ width: '100%' }}
                            transition={{ duration: 1.1, delay: 0.4 }}
                            className="h-full rounded-full bg-gradient-to-r from-rose-500 to-amber-500"
                          />
                        </div>
                      </div>
                      <div>
                        <div className="flex justify-between text-xs mb-1">
                          <span className="text-white font-bold">Vela Atomic Waterfall (Stellar)</span>
                          <span className="font-mono font-bold text-emerald-300">$0.0001</span>
                        </div>
                        <div className="h-3 rounded-full bg-white/10 overflow-hidden">
                          <motion.div
                            initial={{ width: 0 }}
                            animate={{ width: '3%' }}
                            transition={{ duration: 0.8, delay: 0.8 }}
                            className="h-full rounded-full bg-emerald-400"
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="rounded-2xl border border-white/10 bg-[#0D1021]/90 p-5 space-y-3">
                    <div className="text-xs font-extrabold uppercase tracking-wider text-slate-300">
                      Time to Pay All Team Members
                    </div>
                    <div className="space-y-2.5">
                      <div>
                        <div className="flex justify-between text-xs mb-1">
                          <span className="text-slate-400">Traditional Escrow + Manual Re-send</span>
                          <span className="font-mono font-bold text-rose-400">120 Hours (5 Days)</span>
                        </div>
                        <div className="h-3 rounded-full bg-white/10 overflow-hidden">
                          <motion.div
                            initial={{ width: 0 }}
                            animate={{ width: '100%' }}
                            transition={{ duration: 1.1, delay: 0.5 }}
                            className="h-full rounded-full bg-gradient-to-r from-rose-500 to-orange-400"
                          />
                        </div>
                      </div>
                      <div>
                        <div className="flex justify-between text-xs mb-1">
                          <span className="text-white font-bold">Vela Soroban Finality</span>
                          <span className="font-mono font-bold text-emerald-300">5 Seconds</span>
                        </div>
                        <div className="h-3 rounded-full bg-white/10 overflow-hidden">
                          <motion.div
                            initial={{ width: 0 }}
                            animate={{ width: '4%' }}
                            transition={{ duration: 0.8, delay: 0.9 }}
                            className="h-full rounded-full bg-indigo-400"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </motion.div>
            )}

            {/* ==================== SCENE 5: HIGH-ENERGY CTA (42–50s) ==================== */}
            {sceneId === 5 && (
              <motion.div
                key="scene-5"
                initial={{ opacity: 0, scale: 0.92 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0 }}
                transition={springSmooth}
                className="w-full max-w-4xl text-center space-y-6 sm:space-y-7"
              >
                <motion.div
                  initial={{ opacity: 0, y: -24, scale: 0.85 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={springSnappy}
                  className="inline-flex items-center justify-center rounded-3xl border border-indigo-400/35 bg-indigo-500/15 px-7 py-4 shadow-[0_0_80px_-10px_rgba(91,103,241,0.7)]"
                >
                  <div className="brightness-0 invert scale-125">
                    <VelaLogo size="lg" />
                  </div>
                </motion.div>

                <motion.h2
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ ...springSmooth, delay: 0.25 }}
                  className="text-3xl sm:text-6xl font-black tracking-tight leading-[1.06]"
                >
                  Lock Once. Split Automatically.{' '}
                  <span className="bg-gradient-to-r from-indigo-300 via-violet-300 to-emerald-300 bg-clip-text text-transparent">
                    Settle in 5 Seconds.
                  </span>
                </motion.h2>

                <motion.p
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ delay: 0.45 }}
                  className="text-sm sm:text-lg text-slate-300"
                >
                  Built on Stellar &amp; Soroban · Zero Mock Data · Ready for Global Teams
                </motion.p>

                <motion.div
                  initial={{ opacity: 0, y: 18 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ ...springSnappy, delay: 0.65 }}
                  className="flex flex-wrap items-center justify-center gap-4 pt-2"
                >
                  <button
                    type="button"
                    onClick={onLaunchApp}
                    className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-indigo-500 via-violet-500 to-indigo-500 px-7 py-4 text-sm sm:text-base font-extrabold text-white shadow-[0_14px_45px_-8px_rgba(91,103,241,0.8)] hover:scale-105 transition"
                  >
                    <Sparkles className="h-5 w-5" /> Try Vela Live Now <ArrowRight className="h-5 w-5" />
                  </button>
                  <div className="inline-flex items-center gap-2 rounded-2xl border border-white/15 bg-white/[0.06] px-5 py-4 font-mono text-xs sm:text-sm font-bold text-indigo-200">
                    <Globe className="h-4 w-4 text-emerald-300" />
                    vela-stellar-alpha.vercel.app
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Bottom Progress Hairline (always visible subtly, or hidden when controls hidden) */}
        {!hideControls && (
          <div className="absolute bottom-0 inset-x-0 h-1 bg-white/10 z-20">
            <div
              className="h-full bg-gradient-to-r from-indigo-400 via-violet-400 to-emerald-400 transition-[width] duration-75"
              style={{ width: `${(time / TOTAL_DURATION) * 100}%` }}
            />
          </div>
        )}

        {/* Discrete Restore Controls Pill when Hidden (for clean screen-recording!) */}
        {hideControls && (
          <button
            type="button"
            onClick={() => setHideControls(false)}
            className="absolute bottom-3 right-3 z-30 rounded-full bg-black/40 hover:bg-black/70 border border-white/15 px-3 py-1.5 text-[10px] font-bold text-white/60 hover:text-white transition"
            title="Show controls (or press H)"
          >
            <Eye className="h-3.5 w-3.5 inline mr-1" /> Show Controls (H)
          </button>
        )}
      </div>

      {/* External Studio Controls Bar (hidden cleanly when "Hide Controls" is active!) */}
      {!hideControls && (
        <div className="mt-4 w-full max-w-[1440px] flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.04] backdrop-blur-xl px-4 py-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (!playing && time >= TOTAL_DURATION - 0.1) setTime(0);
                setPlaying((p) => !p);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-500 hover:bg-indigo-400 px-4 py-2 text-xs font-extrabold text-white transition"
            >
              {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              {playing ? 'Pause' : 'Play'}
            </button>
            <button
              type="button"
              onClick={restart}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.06] hover:bg-white/10 px-3.5 py-2 text-xs font-bold text-slate-200 transition"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Restart Animation
            </button>
            <button
              type="button"
              onClick={() => setHideControls(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/30 bg-emerald-500/10 hover:bg-emerald-500/20 px-3.5 py-2 text-xs font-bold text-emerald-300 transition"
            >
              <EyeOff className="h-3.5 w-3.5" /> Hide Controls (Record Mode)
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {SCENES.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  setTime(s.start);
                  setPlaying(true);
                }}
                className={`rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition ${
                  sceneId === s.id
                    ? 'bg-indigo-500/25 text-indigo-200 border border-indigo-400/40'
                    : 'text-slate-400 hover:text-white hover:bg-white/5'
                }`}
              >
                {s.name}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onLaunchApp}
            className="text-xs font-bold text-indigo-300 hover:text-white transition"
          >
            Open Live App →
          </button>
        </div>
      )}
    </div>
  );
}
