import React from 'react';
import { CheckCircle2, Download, ExternalLink, FileText, X } from 'lucide-react';
import { explorerTxUrl, shortKey, stellarExpertTxUrl, type DealModel, type TxLogEntry } from '../lib/stellar';
import { VelaLogo } from './VelaLogo';

interface ReceiptModalProps {
  tx: TxLogEntry | null;
  deal: DealModel | null;
  xlmUsdRate: number;
  onClose: () => void;
}

export const ReceiptModal: React.FC<ReceiptModalProps> = ({ tx, deal, xlmUsdRate, onClose }) => {
  if (!tx) return null;

  const usdVal = (tx.amountXlm * xlmUsdRate).toFixed(2);
  const splits = deal?.splits || [];

  const handleDownloadPng = () => {
    const W = 900;
    const H = 1120;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#F6F7FC';
    ctx.fillRect(0, 0, W, H);

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(48, 48, W - 96, H - 96);

    ctx.fillStyle = '#4F46E5';
    ctx.fillRect(48, 48, W - 96, 150);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 42px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('vela', 86, 118);
    ctx.font = '600 16px "Plus Jakarta Sans", sans-serif';
    ctx.fillStyle = '#E0E7FF';
    ctx.fillText('STELLAR SOROBAN ON-CHAIN SETTLEMENT RECEIPT', 86, 156);

    ctx.fillStyle = '#0F172A';
    ctx.font = '800 44px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(`${tx.amountXlm.toLocaleString()} XLM`, 86, 275);
    ctx.fillStyle = '#64748B';
    ctx.font = '600 20px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(`≈ $${usdVal} USD · ${tx.label}`, 86, 314);

    let y = 390;
    const rows: Array<[string, string]> = [
      ['Action', tx.action.toUpperCase()],
      ['Deal ID', `#${tx.dealId}${deal ? ` · ${deal.title}` : ''}`],
      ['Network', 'Stellar Soroban Testnet'],
      ['Timestamp', new Date(tx.timestamp).toLocaleString()],
      ['Tx Hash', shortKey(tx.txHash, 18, 14)],
    ];
    for (const [k, v] of rows) {
      ctx.fillStyle = '#64748B';
      ctx.font = '600 17px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(k, 86, y);
      ctx.fillStyle = '#0F172A';
      ctx.font = '700 17px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(v.slice(0, 46), W - 86, y);
      ctx.textAlign = 'left';
      y += 46;
    }

    if (splits.length > 0 && tx.action === 'release_milestone') {
      y += 24;
      ctx.fillStyle = '#4F46E5';
      ctx.font = '800 16px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('ATOMIC WATERFALL DISTRIBUTION', 86, y);
      y += 38;
      for (const s of splits) {
        const share = ((tx.amountXlm * s.bps) / 10000).toFixed(2);
        ctx.fillStyle = '#0F172A';
        ctx.font = '700 17px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(`${s.label} (${(s.bps / 100).toFixed(0)}%) — ${shortKey(s.recipient, 6, 6)}`, 86, y);
        ctx.textAlign = 'right';
        ctx.fillStyle = '#059669';
        ctx.fillText(`${share} XLM`, W - 86, y);
        ctx.textAlign = 'left';
        y += 38;
      }
    }

    const a = document.createElement('a');
    a.download = `vela-receipt-deal-${tx.dealId}.png`;
    a.href = canvas.toDataURL('image/png');
    a.click();
  };

  const handleDownloadPdf = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-3xl bg-white shadow-2xl overflow-hidden border border-slate-200 max-h-[90vh] overflow-y-auto">
        <div className="vela-gradient px-6 py-5 text-white flex items-start justify-between">
          <div>
            <VelaLogo size="sm" light />
            <div className="mt-1 text-[11px] font-bold uppercase tracking-wider text-indigo-100">
              On-Chain Stellar Soroban Receipt
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-1.5 text-white/80 hover:bg-white/15 hover:text-white transition"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          <div className="flex items-center justify-between border-b border-dashed border-slate-200 pb-4">
            <div>
              <div className="text-xs font-semibold text-slate-400">Settled Amount</div>
              <div className="text-2xl font-extrabold text-slate-900">
                {tx.amountXlm.toLocaleString()} XLM{' '}
                <span className="text-sm font-semibold text-slate-400">(≈ ${usdVal})</span>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-bold text-emerald-700">
              <CheckCircle2 className="h-3.5 w-3.5" /> Confirmed
            </span>
          </div>

          <div className="space-y-2.5 text-xs">
            <div className="flex justify-between">
              <span className="text-slate-500">Description</span>
              <span className="font-bold text-slate-900 text-right">{tx.label}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Deal</span>
              <span className="font-bold text-slate-900">#{tx.dealId} {deal ? `· ${deal.title}` : ''}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Timestamp</span>
              <span className="font-semibold text-slate-800">{new Date(tx.timestamp).toLocaleString()}</span>
            </div>
            <div className="flex justify-between items-center gap-2">
              <span className="text-slate-500">On-Chain Tx</span>
              <div className="flex items-center gap-3">
                <a
                  href={explorerTxUrl(tx.txHash)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-mono font-bold text-[#5B67F1] hover:underline"
                  title="Instant 0-second live proof on Stellar Horizon"
                >
                  Horizon Live ({shortKey(tx.txHash, 6, 4)}) <ExternalLink className="h-3 w-3" />
                </a>
                <a
                  href={stellarExpertTxUrl(tx.txHash)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400 hover:text-slate-700"
                  title="Stellar Expert (may lag 30-90s on Testnet)"
                >
                  Expert <ExternalLink className="h-2.5 w-2.5" />
                </a>
              </div>
            </div>
          </div>

          {splits.length > 0 && tx.action === 'release_milestone' && (
            <div className="rounded-2xl bg-[#F8F9FE] border border-indigo-100 p-4 space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#4F46E5]">
                Atomic Multi-Party Split ({splits.length} Recipients)
              </div>
              {splits.map((s) => (
                <div key={s.recipient} className="flex items-center justify-between text-xs">
                  <div>
                    <span className="font-bold text-slate-900">{s.label}</span>{' '}
                    <span className="text-slate-400">({(s.bps / 100).toFixed(0)}%)</span>
                    <div className="font-mono text-[10px] text-slate-500">{shortKey(s.recipient, 8, 6)}</div>
                  </div>
                  <span className="font-mono font-bold text-emerald-700">
                    {((tx.amountXlm * s.bps) / 10000).toFixed(2)} XLM
                  </span>
                </div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 pt-1">
            <button
              type="button"
              onClick={handleDownloadPng}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white py-2.5 text-xs font-bold text-slate-800 hover:bg-slate-50 transition"
            >
              <Download className="h-4 w-4 text-[#5B67F1]" /> Download PNG
            </button>
            <button
              type="button"
              onClick={handleDownloadPdf}
              className="inline-flex items-center justify-center gap-2 rounded-xl vela-gradient py-2.5 text-xs font-bold text-white hover:opacity-95 transition"
            >
              <FileText className="h-4 w-4" /> Print / Save PDF
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
