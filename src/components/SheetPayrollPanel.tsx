import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Send,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  enableUsdcTrustlineOnChain,
  explorerTxUrl,
  isValidStellarPublicKey,
  persistVerifiedTx,
  sendInstantSplitOnChain,
  shortKey,
  type PayoutAssetCode,
  type TxLogEntry,
  type VelaWalletSession,
} from '../lib/stellar';

interface ParsedSheetRow {
  id: string;
  name: string;
  address: string;
  amountXlm: number;
  rawAmount: string;
  alreadyPaid: boolean;
  selected: boolean;
  txHash?: string;
}

interface SheetPayrollPanelProps {
  session: VelaWalletSession;
  xlmUsdRate: number;
  usdcBalance?: number;
  hasUsdcTrustline?: boolean;
  onRefreshBalances?: () => Promise<void>;
  onPaid: (updatedLog: TxLogEntry[], message: string) => Promise<void>;
}

const PAID_ROWS_KEY = 'vela_sheet_paid_fingerprints_v1';

function loadPaidFingerprints(): Record<string, string> {
  try {
    const raw = localStorage.getItem(PAID_ROWS_KEY);
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function savePaidFingerprints(map: Record<string, string>) {
  try {
    localStorage.setItem(PAID_ROWS_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

function rowFingerprint(name: string, address: string, amountXlm: number): string {
  return `${address.trim()}|${amountXlm.toFixed(4)}|${name.trim().toLowerCase()}`;
}

function parseSpreadsheetText(rawText: string, paidMap: Record<string, string>): ParsedSheetRow[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const out: ParsedSheetRow[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const cols = line.includes('\t')
      ? line.split('\t').map((c) => c.trim().replace(/^"|"$/g, ''))
      : line.split(',').map((c) => c.trim().replace(/^"|"$/g, ''));

    if (cols.length < 2) continue;

    // Skip header rows automatically
    const firstLower = cols[0].toLowerCase();
    const secondLower = (cols[1] || '').toLowerCase();
    if (
      firstLower === 'name' ||
      firstLower === 'recipient' ||
      secondLower.includes('wallet') ||
      secondLower.includes('address')
    ) {
      continue;
    }

    // Support both (Name, Address, Amount, Status?) and (Address, Amount)
    let name = '';
    let address = '';
    let rawAmount = '';
    let rawStatus = '';

    if (cols[0].startsWith('G') && cols[0].length >= 50) {
      name = `Recipient ${out.length + 1}`;
      address = cols[0];
      rawAmount = cols[1] || '';
      rawStatus = cols[2] || '';
    } else {
      name = cols[0] || `Recipient ${out.length + 1}`;
      address = cols[1] || '';
      rawAmount = cols[2] || '';
      rawStatus = cols[3] || '';
    }

    const cleanedAmt = rawAmount.replace(/[^0-9.]/g, '');
    const amountXlm = Number(cleanedAmt);
    const fp = rowFingerprint(name, address, Number.isFinite(amountXlm) ? amountXlm : 0);
    const sheetMarkedPaid = rawStatus.toLowerCase() === 'paid' || rawStatus.toLowerCase() === 'settled';
    const prevHash = paidMap[fp];
    const alreadyPaid = sheetMarkedPaid || Boolean(prevHash);

    out.push({
      id: `${i}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name,
      address,
      amountXlm: Number.isFinite(amountXlm) ? amountXlm : 0,
      rawAmount,
      alreadyPaid,
      selected: !alreadyPaid,
      txHash: prevHash,
    });
  }

  return out.slice(0, 50);
}

export const SheetPayrollPanel: React.FC<SheetPayrollPanelProps> = ({
  session,
  xlmUsdRate,
  usdcBalance = 0,
  hasUsdcTrustline = false,
  onRefreshBalances,
  onPaid,
}) => {
  const [assetCode, setAssetCode] = useState<PayoutAssetCode>('XLM');
  const [trustBusy, setTrustBusy] = useState(false);
  const [pasteInput, setPasteInput] = useState('');
  const [memo, setMemo] = useState('');
  const [rows, setRows] = useState<ParsedSheetRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastBatchHash, setLastBatchHash] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const duplicateAddresses = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of rows) {
      const k = r.address.trim();
      if (k) counts.set(k, (counts.get(k) || 0) + 1);
    }
    const dups = new Set<string>();
    for (const [k, c] of counts.entries()) {
      if (c > 1) dups.add(k);
    }
    return dups;
  }, [rows]);

  const payableRows = useMemo(
    () =>
      rows.filter(
        (r) =>
          r.selected &&
          !r.alreadyPaid &&
          isValidStellarPublicKey(r.address) &&
          Number.isFinite(r.amountXlm) &&
          r.amountXlm > 0
      ),
    [rows]
  );

  const totalPayableXlm = useMemo(
    () => payableRows.reduce((sum, r) => sum + r.amountXlm, 0),
    [payableRows]
  );

  const skippedPaidCount = useMemo(() => rows.filter((r) => r.alreadyPaid).length, [rows]);
  const invalidCount = useMemo(
    () =>
      rows.filter(
        (r) => !r.alreadyPaid && (!isValidStellarPublicKey(r.address) || r.amountXlm <= 0)
      ).length,
    [rows]
  );

  const handleParse = (text: string) => {
    setError(null);
    setLastBatchHash(null);
    const paidMap = loadPaidFingerprints();
    const parsed = parseSpreadsheetText(text, paidMap);
    setRows(parsed);
    if (text.trim() && parsed.length === 0) {
      setError('No valid rows found. Use columns: Name, Stellar G... Address, Amount XLM');
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '');
      setPasteInput(text);
      handleParse(text);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleDownloadTemplate = () => {
    const csv = 'Name,WalletAddress,AmountXLM,Status\n';
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'vela-payroll-template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportUpdatedCsv = () => {
    const header = 'Name,WalletAddress,AmountXLM,Status,StellarTxHash\n';
    const body = rows
      .map(
        (r) =>
          `"${r.name.replace(/"/g, '""')}",${r.address},${r.amountXlm},${
            r.alreadyPaid ? 'PAID' : 'PENDING'
          },${r.txHash || ''}`
      )
      .join('\n');
    const blob = new Blob([header + body], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vela-payroll-receipts-${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExecuteBatch = async () => {
    setError(null);
    if (payableRows.length === 0) {
      setError('Select at least one valid unpaid row to pay.');
      return;
    }
    if (payableRows.length > 50) {
      setError('Maximum 50 recipients per atomic Stellar batch.');
      return;
    }
    const available = assetCode === 'USDC' ? usdcBalance : session.balanceXlm;
    if (totalPayableXlm > available) {
      setError(
        `Batch total (${totalPayableXlm.toFixed(2)} ${assetCode}) exceeds your available ${assetCode} balance (${available.toLocaleString()} ${assetCode}).`
      );
      return;
    }

    setBusy(true);
    try {
      const res = await sendInstantSplitOnChain(session, {
        memo: memo.trim() || `Vela ${assetCode} (${payableRows.length})`,
        assetCode,
        recipients: payableRows.map((r) => ({
          label: r.name,
          recipient: r.address.trim(),
          amountXlm: r.amountXlm,
        })),
      });

      const paidMap = loadPaidFingerprints();
      const paidIds = new Set(payableRows.map((r) => r.id));
      for (const r of payableRows) {
        paidMap[rowFingerprint(r.name, r.address, r.amountXlm)] = res.txHash;
      }
      savePaidFingerprints(paidMap);

      setRows((prev) =>
        prev.map((r) =>
          paidIds.has(r.id) ? { ...r, alreadyPaid: true, selected: false, txHash: res.txHash } : r
        )
      );
      setLastBatchHash(res.txHash);

      const updatedLog = await persistVerifiedTx({
        id: `sheet-${Date.now()}`,
        dealId: 0,
        action: 'instant_split',
        label: `Bulk ${assetCode} Payroll (${payableRows.length} wallets)${memo.trim() ? ` · ${memo.trim()}` : ''}`,
        amountXlm: res.totalXlm,
        txHash: res.txHash,
        timestamp: new Date().toISOString(),
        splitsCount: payableRows.length,
        actor: session.publicKey,
        participants: Array.from(
          new Set([session.publicKey, ...payableRows.map((r) => r.address.trim())])
        ),
      });

      await onPaid(
        updatedLog,
        `Paid ${res.totalXlm.toLocaleString()} ${assetCode} to ${payableRows.length} wallets in 1 atomic Stellar tx!`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bulk Stellar payroll failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="vela-card rounded-3xl p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 text-[11px] font-extrabold text-[#6052D8]">
            <FileSpreadsheet className="h-3.5 w-3.5" /> Google Sheets &amp; CSV Bulk Payroll · Up to 50 Wallets
          </span>
          <h2 className="mt-2 text-xl font-extrabold text-slate-900">
            Paste From Google Sheets → Pay Everyone Once
          </h2>
          <p className="mt-1 text-xs text-slate-500 max-w-xl">
            Highlight rows in Google Sheets or Excel (<code className="font-mono">Name, Stellar G... Address, Amount XLM</code>),
            paste below or upload CSV. Vela auto-skips already-paid rows, warns on duplicate wallets, and settles up to 50 people in one 5-second non-custodial signature.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadTemplate}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:border-[#6052D8] transition"
          >
            <Download className="h-3.5 w-3.5" /> CSV Template
          </button>
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-[#F1EFFD] px-3 py-2 text-xs font-bold text-[#6052D8] hover:opacity-90 transition"
          >
            <Upload className="h-3.5 w-3.5" /> Upload CSV / TSV
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".csv,.tsv,.txt"
            onChange={handleFileUpload}
            className="hidden"
          />
        </div>
      </div>

      {/* Asset Switcher (XLM / Circle Testnet USDC) + 1-Click Trustline */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-[#F8F9FE] px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
            Payout Asset
          </span>
          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-0.5 text-xs font-extrabold">
            {(['XLM', 'USDC'] as const).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => {
                  setAssetCode(code);
                  setError(null);
                }}
                className={`rounded-lg px-3 py-1 transition ${
                  assetCode === code
                    ? 'bg-[#6052D8] text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {code}
              </button>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {assetCode === 'USDC' ? (
            hasUsdcTrustline ? (
              <span className="font-mono font-bold text-emerald-700">
                ✓ USDC Enabled · {usdcBalance.toLocaleString()} USDC
              </span>
            ) : (
              <button
                type="button"
                disabled={trustBusy}
                onClick={async () => {
                  setError(null);
                  setTrustBusy(true);
                  try {
                    await enableUsdcTrustlineOnChain(session);
                    if (onRefreshBalances) await onRefreshBalances();
                  } catch (e) {
                    setError(e instanceof Error ? e.message : 'Could not enable USDC trustline.');
                  } finally {
                    setTrustBusy(false);
                  }
                }}
                className="rounded-xl bg-[#6052D8] px-3 py-1.5 text-xs font-extrabold text-white hover:opacity-90 disabled:opacity-50"
              >
                {trustBusy ? 'Enabling USDC Trustline…' : 'Enable Testnet USDC Trustline (1-Click)'}
              </button>
            )
          ) : (
            <span className="font-mono font-bold text-slate-700">
              Balance: {session.balanceXlm.toLocaleString()} XLM
            </span>
          )}
        </div>
      </div>

      {/* Paste Box */}
      <div className="space-y-2">
        <label className="block text-xs font-bold text-slate-700">
          Paste rows from Google Sheets / Excel (Tab or Comma separated)
        </label>
        <textarea
          rows={4}
          value={pasteInput}
          onChange={(e) => {
            setPasteInput(e.target.value);
            handleParse(e.target.value);
          }}
          placeholder={'Paste directly from Google Sheets:\nName\tG...StellarAddress\t150\nName\tG...StellarAddress\t200'}
          className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 font-mono text-xs focus:border-[#6C5CE7] focus:outline-none"
        />
      </div>

      {/* Optional Batch Memo */}
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="block text-xs font-bold text-slate-700">Payroll Batch Memo (optional)</label>
          <input
            type="text"
            maxLength={28}
            value={memo}
            onChange={(e) => setMemo(e.target.value)}
            placeholder="e.g. Dec 2026 Team Payroll"
            className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs focus:border-[#6C5CE7] focus:outline-none"
          />
        </div>
        <div className="flex items-end justify-between rounded-xl border border-slate-200 bg-[#F8F9FE] px-4 py-2.5">
          <div>
            <div className="text-[10px] font-bold uppercase text-slate-400">Selected Batch Total</div>
            <div className="font-mono text-base font-extrabold text-[#6052D8]">
              {totalPayableXlm.toLocaleString(undefined, { maximumFractionDigits: 2 })} {assetCode}
            </div>
          </div>
          <div className="text-right text-[11px] text-slate-500">
            <div>
              ≈ $
              {(assetCode === 'USDC' ? totalPayableXlm : totalPayableXlm * xlmUsdRate).toFixed(2)}{' '}
              USD
            </div>
            <div className="font-bold text-emerald-700">{payableRows.length} ready to pay</div>
          </div>
        </div>
      </div>

      {/* Pre-flight Safety Banners */}
      {duplicateAddresses.size > 0 && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-800">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
          <span>
            Duplicate wallet warning: <strong>{duplicateAddresses.size}</strong> Stellar address(es)
            appear more than once in your sheet. Uncheck duplicates below before approving.
          </span>
        </div>
      )}

      {(skippedPaidCount > 0 || invalidCount > 0) && (
        <div className="flex flex-wrap gap-2 text-[11px] font-bold">
          {skippedPaidCount > 0 && (
            <span className="rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-emerald-700">
              ✓ Auto-skipping {skippedPaidCount} already-paid row(s)
            </span>
          )}
          {invalidCount > 0 && (
            <span className="rounded-full bg-rose-50 border border-rose-200 px-3 py-1 text-rose-700">
              {invalidCount} invalid row(s) excluded
            </span>
          )}
        </div>
      )}

      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">
          {error}
        </div>
      )}

      {lastBatchHash && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-bold text-emerald-700">
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4" />
            Batch settled on Stellar Testnet in 1 atomic transaction!
          </span>
          <div className="flex items-center gap-3">
            <a
              href={explorerTxUrl(lastBatchHash)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 underline"
            >
              Stellar Expert <ExternalLink className="h-3.5 w-3.5" />
            </a>
            <button
              type="button"
              onClick={handleExportUpdatedCsv}
              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-extrabold text-white hover:bg-emerald-700"
            >
              <Download className="h-3 w-3" /> Export Paid CSV
            </button>
          </div>
        </div>
      )}

      {/* Parsed Rows Table */}
      {rows.length > 0 && (
        <div className="overflow-x-auto rounded-2xl border border-slate-200">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F8F9FE] text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-3 py-2.5 w-10">Pay</th>
                <th className="px-3 py-2.5">Name</th>
                <th className="px-3 py-2.5">Stellar Wallet</th>
                <th className="px-3 py-2.5 text-right">Amount</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5 w-10"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {rows.map((r) => {
                const validAddr = isValidStellarPublicKey(r.address);
                const validAmt = r.amountXlm > 0;
                const isDup = duplicateAddresses.has(r.address.trim());
                return (
                  <tr key={r.id} className={r.alreadyPaid ? 'opacity-65' : ''}>
                    <td className="px-3 py-2.5">
                      <input
                        type="checkbox"
                        checked={r.selected && !r.alreadyPaid}
                        disabled={r.alreadyPaid || !validAddr || !validAmt}
                        onChange={(e) =>
                          setRows((prev) =>
                            prev.map((x) =>
                              x.id === r.id ? { ...x, selected: e.target.checked } : x
                            )
                          )
                        }
                        className="h-4 w-4 accent-[#6052D8]"
                      />
                    </td>
                    <td className="px-3 py-2.5 font-bold text-slate-900">{r.name}</td>
                    <td className="px-3 py-2.5 font-mono text-[11px] text-slate-600">
                      {validAddr ? shortKey(r.address, 6, 6) : r.address || 'Missing'}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono font-bold text-slate-900">
                      {validAmt ? `${r.amountXlm.toLocaleString()} ${assetCode}` : r.rawAmount || '0'}
                    </td>
                    <td className="px-3 py-2.5">
                      {r.alreadyPaid ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[10px] font-extrabold text-emerald-700">
                          PAID · SKIPPED
                        </span>
                      ) : !validAddr || !validAmt ? (
                        <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-[10px] font-extrabold text-rose-700">
                          {!validAddr ? 'BAD KEY' : 'BAD AMT'}
                        </span>
                      ) : isDup ? (
                        <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-[10px] font-extrabold text-amber-700">
                          DUPLICATE
                        </span>
                      ) : (
                        <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[10px] font-extrabold text-[#6052D8]">
                          READY
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      <button
                        type="button"
                        onClick={() => setRows((prev) => prev.filter((x) => x.id !== r.id))}
                        className="text-slate-400 hover:text-rose-500"
                        title="Remove row"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Execute Button */}
      <button
        type="button"
        disabled={busy || payableRows.length === 0}
        onClick={handleExecuteBatch}
        className="flex w-full items-center justify-center gap-2 rounded-2xl vela-gradient py-3.5 text-sm font-extrabold text-white shadow-lg shadow-[#6052D8]/25 hover:opacity-95 disabled:opacity-50 transition"
      >
        <Send className="h-4 w-4" />
        {busy
          ? `Paying ${payableRows.length} Wallets on Stellar…`
          : payableRows.length > 0
          ? `Approve Once & Pay ${payableRows.length} Wallets (${totalPayableXlm.toLocaleString(undefined, { maximumFractionDigits: 2 })} ${assetCode})`
          : 'Paste Google Sheets Rows Above to Start'}
      </button>
    </div>
  );
};
