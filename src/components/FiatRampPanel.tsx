import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Building2,
  CheckCircle2,
  ExternalLink,
  Info,
  RefreshCw,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import {
  DEFAULT_SEP24_ANCHOR_DOMAIN,
  launchSep24InteractiveFlow,
  type Sep24InteractiveResult,
} from '../lib/sep24';
import type { VelaWalletSession } from '../lib/stellar';

interface PaystackBank {
  name: string;
  code: string;
}

interface FiatRampPanelProps {
  session: VelaWalletSession;
  xlmUsdRate: number;
  usdcBalance: number;
  fxRates: Record<string, { symbol: string; perUsd: number; label: string }>;
  onToast: (msg: string) => void;
}

export const FiatRampPanel: React.FC<FiatRampPanelProps> = ({
  session,
  xlmUsdRate,
  usdcBalance,
  fxRates,
  onToast,
}) => {
  const [mode, setMode] = useState<'withdraw' | 'deposit'>('withdraw');
  const [fiatCurrency, setFiatCurrency] = useState<'NGN' | 'KES' | 'USD' | 'EUR' | 'GBP'>('NGN');
  const [assetCode, setAssetCode] = useState<'USDC' | 'XLM'>('XLM');
  const [amount, setAmount] = useState('10');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastFlow, setLastFlow] = useState<Sep24InteractiveResult | null>(null);

  // Real Paystack Nigerian Bank & NUBAN account resolution
  const [banks, setBanks] = useState<PaystackBank[]>([]);
  const [banksLoading, setBanksLoading] = useState(false);
  const [paystackReady, setPaystackReady] = useState<boolean | null>(null);
  const [bankCode, setBankCode] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [resolvingBank, setResolvingBank] = useState(false);
  const [resolvedName, setResolvedName] = useState<string | null>(null);
  const [bankError, setBankError] = useState<string | null>(null);

  useEffect(() => {
    if (fiatCurrency !== 'NGN' || banks.length > 0) return;
    setBanksLoading(true);
    fetch('/api/paystack/banks')
      .then((r) => r.json())
      .then((d: { banks?: PaystackBank[]; paystackConfigured?: boolean }) => {
        if (Array.isArray(d.banks)) setBanks(d.banks);
        setPaystackReady(Boolean(d.paystackConfigured));
      })
      .catch(() => {})
      .finally(() => setBanksLoading(false));
  }, [fiatCurrency, banks.length]);

  const fx = fxRates[fiatCurrency] || { symbol: '₦', perUsd: 1580, label: 'Nigerian Naira' };

  const estimatedFiat = useMemo(() => {
    const n = Number(amount);
    if (!Number.isFinite(n) || n <= 0) return 0;
    const usdVal = assetCode === 'USDC' ? n : n * xlmUsdRate;
    return usdVal * fx.perUsd;
  }, [amount, assetCode, xlmUsdRate, fx.perUsd]);

  const handleResolveAccount = async (targetBank = bankCode, targetAcc = accountNumber, signal?: AbortSignal) => {
    setBankError(null);
    setResolvedName(null);
    const digits = targetAcc.replace(/\D/g, '');
    if (digits.length !== 10 || !targetBank) return;

    setResolvingBank(true);
    try {
      const res = await fetch(
        `/api/paystack/resolve?account_number=${encodeURIComponent(digits)}&bank_code=${encodeURIComponent(targetBank)}`,
        { signal }
      );
      const data = (await res.json()) as { accountName?: string; error?: string };
      if (!res.ok || !data.accountName) {
        setBankError(data.error || 'Could not resolve account name.');
        return;
      }
      setResolvedName(data.accountName);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      setBankError('Network error while resolving account via Paystack.');
    } finally {
      setResolvingBank(false);
    }
  };

  // Auto-verify account name immediately once bank is selected & 10 digits are entered
  useEffect(() => {
    if (fiatCurrency !== 'NGN' || mode !== 'withdraw') return;
    const digits = accountNumber.replace(/\D/g, '');
    if (digits.length !== 10 || !bankCode) {
      setResolvedName(null);
      setBankError(null);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void handleResolveAccount(bankCode, digits, controller.signal);
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bankCode, accountNumber, fiatCurrency, mode]);

  const handleStartSep24 = async () => {
    setError(null);
    setBusy(true);
    try {
      const res = await launchSep24InteractiveFlow(session, {
        type: mode,
        assetCode: assetCode === 'USDC' ? 'USDC' : 'native',
        amount,
        anchorDomain: DEFAULT_SEP24_ANCHOR_DOMAIN,
      });
      setLastFlow(res);
      onToast(
        `SEP-10 authenticated! Opening live Stellar SEP-24 ${mode === 'withdraw' ? 'Off-Ramp' : 'On-Ramp'} anchor window.`
      );
      window.open(res.url, '_blank', 'noopener,noreferrer,width=520,height=740');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'SEP-24 anchor launch failed.');
    } finally {
      setBusy(false);
    }
  };

  const selectedBankName = banks.find((b) => b.code === bankCode)?.name || '';

  return (
    <div className="space-y-5">
      <div className="vela-card rounded-3xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 text-[11px] font-extrabold text-[#6052D8]">
              <Building2 className="h-3.5 w-3.5" /> Stellar SEP-10 + SEP-24 · Paystack NUBAN Verification
            </span>
            <h2 className="mt-2 text-2xl font-extrabold text-slate-900">
              Cash Out to Bank &amp; Fiat Deposit
            </h2>
            <p className="mt-1 text-xs text-slate-500 max-w-xl">
              Verify your Nigerian bank account name live via Paystack, estimate real-time Naira
              payouts, and launch Stellar&apos;s non-custodial SEP-10 / SEP-24 anchor rail.
            </p>
          </div>

          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 text-xs font-extrabold">
            <button
              type="button"
              onClick={() => {
                setMode('withdraw');
                setError(null);
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 transition ${
                mode === 'withdraw' ? 'bg-[#6052D8] text-white' : 'text-slate-600'
              }`}
            >
              <ArrowUpRight className="h-3.5 w-3.5" /> Off-Ramp (Cash Out)
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('deposit');
                setError(null);
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 transition ${
                mode === 'deposit' ? 'bg-[#6052D8] text-white' : 'text-slate-600'
              }`}
            >
              <ArrowDownLeft className="h-3.5 w-3.5" /> On-Ramp (Deposit)
            </button>
          </div>
        </div>

        {/* Amount & Asset Row */}
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className="block text-xs font-bold text-slate-700">
              {mode === 'withdraw' ? 'Crypto to Cash Out' : 'Crypto to Receive'}
            </label>
            <select
              value={assetCode}
              onChange={(e) => setAssetCode(e.target.value as 'USDC' | 'XLM')}
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-bold"
            >
              <option value="XLM">XLM (Bal: {session.balanceXlm.toLocaleString()})</option>
              <option value="USDC">USDC (Bal: {usdcBalance.toLocaleString()})</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700">Amount ({assetCode})</label>
            <input
              type="number"
              min="1"
              step="any"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-bold"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700">Local Bank Currency</label>
            <select
              value={fiatCurrency}
              onChange={(e) =>
                setFiatCurrency(e.target.value as 'NGN' | 'KES' | 'USD' | 'EUR' | 'GBP')
              }
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-bold"
            >
              <option value="NGN">NGN — Nigerian Naira (₦)</option>
              <option value="KES">KES — Kenyan Shilling (KSh)</option>
              <option value="USD">USD — US Dollar ($)</option>
              <option value="EUR">EUR — Euro (€)</option>
              <option value="GBP">GBP — British Pound (£)</option>
            </select>
          </div>
        </div>

        {/* Live Conversion Card */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-[#F8F9FE] px-5 py-4">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Estimated {mode === 'withdraw' ? 'Bank Payout' : 'Fiat Deposit'} ({fx.label})
            </div>
            <div className="mt-1 font-mono text-2xl font-extrabold text-[#6052D8]">
              {fx.symbol}
              {estimatedFiat.toLocaleString(undefined, { maximumFractionDigits: 2 })}
            </div>
          </div>
          <div className="text-right text-xs text-slate-500">
            <div className="inline-flex items-center gap-1 font-bold text-emerald-700">
              <ShieldCheck className="h-3.5 w-3.5" /> Non-Custodial SEP-10 Auth
            </div>
            <div className="mt-0.5 font-mono text-[11px]">
              1 USD ≈ {fx.symbol}
              {fx.perUsd.toLocaleString()}
            </div>
          </div>
        </div>

        {/* Real Paystack NUBAN Bank & Account Holder Verification (for NGN Off-Ramp) */}
        {fiatCurrency === 'NGN' && mode === 'withdraw' && (
          <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                Nigerian Bank Account Verification (Live Paystack NUBAN)
              </div>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${
                  paystackReady
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'bg-amber-50 text-amber-700'
                }`}
              >
                {paystackReady ? 'Paystack Resolver Live' : 'Set PAYSTACK_SECRET_KEY'}
              </span>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-bold text-slate-600">Select Bank</label>
                <select
                  value={bankCode}
                  onChange={(e) => {
                    setBankCode(e.target.value);
                    setResolvedName(null);
                    setBankError(null);
                  }}
                  disabled={banksLoading}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-bold"
                >
                  <option value="">
                    {banksLoading ? 'Loading Nigerian banks…' : 'Choose bank (GTBank, OPay, Kuda…)'}
                  </option>
                  {banks.map((b) => (
                    <option key={`${b.code}-${b.name}`} value={b.code}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600">
                  10-Digit Account Number (auto-verifies)
                </label>
                <div className="relative mt-1">
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={10}
                    value={accountNumber}
                    onChange={(e) => {
                      setAccountNumber(e.target.value.replace(/\D/g, '').slice(0, 10));
                      setResolvedName(null);
                      setBankError(null);
                    }}
                    placeholder="0123456789"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 pr-9 font-mono text-xs font-bold"
                  />
                  {resolvingBank && (
                    <RefreshCw className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 animate-spin text-[#6052D8]" />
                  )}
                </div>
              </div>
            </div>

            {resolvingBank && (
              <div className="flex items-center gap-2 rounded-xl border border-indigo-100 bg-[#F8F9FE] px-3.5 py-2 text-xs font-semibold text-[#6052D8]">
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                Looking up account name with Paystack…
              </div>
            )}

            {resolvedName && (
              <div className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-bold text-emerald-800">
                <UserCheck className="h-4 w-4 text-emerald-600 shrink-0" />
                <span>
                  Verified Account Holder: <strong>{resolvedName}</strong> ({selectedBankName} · {accountNumber})
                </span>
              </div>
            )}

            {bankError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
                {bankError}
              </div>
            )}
          </div>
        )}

        {/* Transparent Testnet vs Mainnet Notice */}
        <div className="flex items-start gap-2.5 rounded-2xl border border-indigo-200 bg-[#F8F9FE] px-4 py-3 text-xs text-slate-700">
          <Info className="h-4 w-4 shrink-0 text-[#6052D8] mt-0.5" />
          <div>
            <strong>Stellar Testnet Anchor ({DEFAULT_SEP24_ANCHOR_DOMAIN}):</strong> Authenticates
            your wallet via SEP-10 and opens the real SEP-24 interactive flow with test funds. On
            Mainnet, set <code className="font-mono">VITE_SEP24_ANCHOR_DOMAIN</code> to a licensed
            NGN anchor for live bank settlement.
          </div>
        </div>

        {error && (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">
            {error}
          </div>
        )}

        {lastFlow && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-bold text-emerald-800">
            <span className="inline-flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              SEP-24 {lastFlow.type.toUpperCase()} session ready ({lastFlow.assetCode} via {lastFlow.anchorDomain})
            </span>
            <a
              href={lastFlow.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-[11px] font-extrabold text-white hover:bg-emerald-700"
            >
              Open Anchor Window <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        )}

        <button
          type="button"
          disabled={busy}
          onClick={handleStartSep24}
          className="flex w-full items-center justify-center gap-2 rounded-2xl vela-gradient py-3.5 text-sm font-extrabold text-white shadow-lg shadow-[#6052D8]/25 hover:opacity-95 disabled:opacity-55 transition"
        >
          {busy ? (
            <>
              <RefreshCw className="h-4 w-4 animate-spin" /> Authenticating SEP-10 Challenge…
            </>
          ) : mode === 'withdraw' ? (
            <>
              <ArrowUpRight className="h-4 w-4" /> Cash Out to {fiatCurrency} via Stellar SEP-24 Anchor
            </>
          ) : (
            <>
              <ArrowDownLeft className="h-4 w-4" /> Deposit {fiatCurrency} → {assetCode} via Stellar SEP-24 Anchor
            </>
          )}
        </button>
      </div>
    </div>
  );
};
