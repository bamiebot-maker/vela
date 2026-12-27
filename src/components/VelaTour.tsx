import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  FileSpreadsheet,
  GitBranch,
  QrCode,
  Send,
  Sparkles,
  Wallet,
  X,
} from 'lucide-react';
import type { DealModel } from '../lib/stellar';

export type VelaTourTab = 'dashboard' | 'instant' | 'deals' | 'create';

const VELA_TOUR_STEPS: Array<{
  tab: VelaTourTab;
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  body: string;
  tip: string;
}> = [
  {
    tab: 'dashboard',
    icon: Wallet,
    title: '1. Connect Any Stellar Wallet',
    body: 'Connect Freighter, Lobstr, xBull, Albedo, Hana, or WalletConnect — or import a Testnet keypair and fund it with 10,000 Testnet XLM via Friendbot.',
    tip: 'Your keys always stay in your wallet. Vela is 100% non-custodial.',
  },
  {
    tab: 'instant',
    icon: FileSpreadsheet,
    title: '2. Bulk Payroll (XLM or USDC) in 1 Signature',
    body: 'Paste up to 50 rows straight from Google Sheets or upload CSV. Vela detects duplicate wallets, skips already-paid rows, and pays everyone in 5 seconds.',
    tip: 'Switch between XLM and Circle Testnet USDC — enable your USDC trustline in 1 click.',
  },
  {
    tab: 'create',
    icon: GitBranch,
    title: '3. Launch a Soroban Milestone Escrow',
    body: 'Define milestones and exact team split percentages (10,000 BPS = 100%). Funds lock on-chain in our verified Rust Soroban contract on Stellar Testnet.',
    tip: 'When the client approves a milestone, every teammate gets paid atomically in 1 transaction.',
  },
  {
    tab: 'deals',
    icon: Send,
    title: '4. Share Client Links & Export Receipts',
    body: 'Tap "Share Link / QR" on any deal to send a direct funding & approval link to your client, and export verifiable PNG/PDF receipts with Stellar Expert hashes.',
    tip: 'Replay this tour anytime from the "? Guide" button in the header.',
  },
];

export const VelaTourModal: React.FC<{
  open: boolean;
  onSelectTab: (tab: VelaTourTab) => void;
  onFinish: () => void;
}> = ({ open, onSelectTab, onFinish }) => {
  const [idx, setIdx] = useState(0);
  if (!open) return null;

  const step = VELA_TOUR_STEPS[idx];
  const Icon = step.icon;
  const isLast = idx === VELA_TOUR_STEPS.length - 1;

  const go = (next: number) => {
    setIdx(next);
    onSelectTab(VELA_TOUR_STEPS[next].tab);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div className="vela-card w-full max-w-md rounded-3xl p-6 space-y-4 border-2 border-[#6052D8]/40 shadow-2xl">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#6052D8] px-3 py-1 font-mono text-[10px] font-extrabold text-white">
            <Sparkles className="h-3 w-3" /> VELA TOUR · {idx + 1} / {VELA_TOUR_STEPS.length}
          </span>
          <button
            type="button"
            onClick={onFinish}
            aria-label="Close tour"
            className="rounded-full p-1 text-slate-400 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
          <div
            className="h-full rounded-full bg-[#6052D8] transition-all duration-300"
            style={{ width: `${((idx + 1) / VELA_TOUR_STEPS.length) * 100}%` }}
          />
        </div>

        <div className="flex items-start gap-3.5 pt-1">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl vela-gradient text-white shadow">
            <Icon className="h-5 w-5" />
          </div>
          <div className="space-y-1">
            <h3 className="text-base font-extrabold text-slate-900">{step.title}</h3>
            <p className="text-xs leading-relaxed text-slate-600">{step.body}</p>
          </div>
        </div>

        <div className="flex items-start gap-2 rounded-2xl bg-[#F1EFFD] px-3.5 py-2.5 text-xs font-semibold text-[#4B3FC2]">
          <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-[#6052D8]" />
          <span>{step.tip}</span>
        </div>

        <div className="flex items-center justify-between pt-1">
          <button
            type="button"
            onClick={onFinish}
            className="text-xs font-bold text-slate-400 hover:text-slate-700"
          >
            Skip
          </button>
          <div className="flex items-center gap-2">
            {idx > 0 && (
              <button
                type="button"
                onClick={() => go(idx - 1)}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-bold text-slate-700"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Back
              </button>
            )}
            <button
              type="button"
              onClick={() => (isLast ? onFinish() : go(idx + 1))}
              className="inline-flex items-center gap-1.5 rounded-xl vela-gradient px-4 py-2 text-xs font-extrabold text-white shadow"
            >
              {isLast ? 'Start Using Vela' : 'Next'}
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export const ShareDealModal: React.FC<{
  deal: DealModel | null;
  onClose: () => void;
}> = ({ deal, onClose }) => {
  const [copied, setCopied] = useState(false);
  if (!deal) return null;

  const shareUrl = `${window.location.origin}/app/deals?deal=${deal.id}`;
  const qrSrc = `https://api.qrserver.com/v1/create-qr-code/?size=220x220&margin=8&data=${encodeURIComponent(
    shareUrl
  )}`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // ignore
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm">
      <div className="vela-card w-full max-w-md rounded-3xl p-6 space-y-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 text-[11px] font-extrabold text-[#6052D8]">
              <QrCode className="h-3.5 w-3.5" /> Client Escrow Payment Link
            </span>
            <h3 className="mt-2 text-lg font-extrabold text-slate-900">
              Deal #{deal.id} · {deal.title}
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Send this link or QR code to your client so they can connect their Stellar wallet and
              fund or approve milestones directly on-chain.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1 text-slate-400 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-col items-center rounded-2xl border border-slate-200 bg-white p-5">
          <img
            src={qrSrc}
            alt={`QR code for Vela Deal #${deal.id}`}
            className="h-48 w-48 rounded-xl"
          />
          <div className="mt-3 text-center">
            <div className="font-mono text-sm font-extrabold text-[#6052D8]">
              {deal.totalAmountXlm.toLocaleString()} XLM · {deal.splits.length}-Way Atomic Split
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">Status: {deal.status}</div>
          </div>
        </div>

        <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-[#F8F9FE] p-2">
          <input
            type="text"
            readOnly
            value={shareUrl}
            className="flex-1 bg-transparent px-2 font-mono text-xs text-slate-700 focus:outline-none"
          />
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 rounded-xl vela-gradient px-3.5 py-2 text-xs font-extrabold text-white"
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'Copied!' : 'Copy Link'}
          </button>
        </div>
      </div>
    </div>
  );
};
