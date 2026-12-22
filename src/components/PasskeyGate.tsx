import React, { useState } from 'react';
import { Fingerprint, KeyRound, Lock, RefreshCw, ShieldCheck, Smartphone } from 'lucide-react';
import { VelaLogo } from './VelaLogo';
import {
  isWebAuthnSupported,
  loadStoredPasskey,
  registerVelaPasskey,
  resetStoredPasskey,
  StoredPasskey,
  verifyVelaPasskey,
} from '../lib/passkey';

interface PasskeyGateProps {
  onUnlocked: () => void;
}

export const PasskeyGate: React.FC<PasskeyGateProps> = ({ onUnlocked }) => {
  const [stored, setStored] = useState<StoredPasskey | null>(() => loadStoredPasskey());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deviceLabel, setDeviceLabel] = useState('My Vela Vault');
  const supported = isWebAuthnSupported();

  const handleAction = async () => {
    setError(null);
    setBusy(true);
    try {
      if (stored) {
        await verifyVelaPasskey();
      } else {
        const created = await registerVelaPasskey(deviceLabel.trim() || 'My Vela Vault');
        setStored(created);
      }
      onUnlocked();
    } catch (err: any) {
      const msg = String(err?.message || err || 'Passkey authentication failed.');
      if (msg.toLowerCase().includes('notallowederror') || msg.toLowerCase().includes('cancel')) {
        setError('Biometric / Passkey prompt was cancelled. Tap again to verify.');
      } else {
        setError(msg);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleReset = () => {
    resetStoredPasskey();
    setStored(null);
    setError(null);
  };

  return (
    <div className="font-urbanist relative flex min-h-screen items-center justify-center overflow-hidden bg-[#06060C] px-5 py-10 text-white">
      {/* Subtle Violet Ambient Glow */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 65% 55% at 20% 85%, rgba(108, 92, 231, 0.35), transparent 60%), radial-gradient(ellipse 60% 50% at 85% 15%, rgba(96, 82, 216, 0.30), transparent 58%)',
        }}
      />

      <div className="relative z-10 w-full max-w-md rounded-[30px] border border-white/15 bg-[#0E0B1A]/90 p-7 sm:p-9 shadow-2xl shadow-black/60 backdrop-blur-xl">
        <div className="flex items-center justify-between">
          <VelaLogo size="md" light />
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3 py-1 text-[11px] font-bold text-emerald-300">
            <ShieldCheck className="h-3.5 w-3.5" />
            WebAuthn Passkey
          </span>
        </div>

        {/* Center Biometric Emblem */}
        <div className="mt-8 flex flex-col items-center text-center">
          <div className="relative flex h-24 w-24 items-center justify-center">
            <span className="absolute inset-0 rounded-full bg-[#6052D8]/25 animate-ping" />
            <span className="absolute inset-2 rounded-full border border-[#8B7BFF]/40 bg-[#6052D8]/20" />
            <div className="relative flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-br from-[#7C6AF6] to-[#6052D8] text-white shadow-xl shadow-[#6052D8]/40">
              {stored ? <Fingerprint className="h-8 w-8" /> : <KeyRound className="h-7 w-7" />}
            </div>
          </div>

          <h1 className="font-syne mt-6 text-2xl sm:text-3xl font-semibold tracking-tight text-white">
            {stored ? 'Unlock Vela Vault' : 'Protect Vela with Passkey'}
          </h1>
          <p className="mt-2.5 text-sm leading-relaxed text-white/65">
            {stored
              ? 'Verify your Face ID, fingerprint, or device PIN to access your Stellar wallet, splits, and escrows.'
              : 'Create a hardware-backed Passkey on this device so nobody can open your Vela app without biometric or PIN verification.'}
          </p>
        </div>

        {!stored && (
          <div className="mt-6">
            <label className="block text-[11px] font-bold uppercase tracking-wider text-white/55">
              Device Vault Name
            </label>
            <input
              type="text"
              value={deviceLabel}
              onChange={(e) => setDeviceLabel(e.target.value)}
              placeholder="My Vela Vault"
              className="mt-1.5 w-full rounded-2xl border border-white/15 bg-white/[0.05] px-4 py-3 text-sm font-medium text-white placeholder:text-white/35 focus:border-[#7C6AF6] focus:outline-none"
            />
          </div>
        )}

        {error && (
          <div className="mt-5 rounded-2xl border border-rose-400/30 bg-rose-500/15 px-4 py-3 text-xs font-medium text-rose-200">
            {error}
          </div>
        )}

        {!supported ? (
          <div className="mt-6 rounded-2xl border border-amber-400/30 bg-amber-500/15 p-4 text-xs leading-relaxed text-amber-100">
            Your current browser does not support hardware WebAuthn Passkeys. Open Vela in Chrome,
            Safari, or Edge on a device with Fingerprint, Face ID, or PIN lock.
          </div>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={handleAction}
            className="mt-7 flex w-full items-center justify-center gap-2.5 rounded-full bg-gradient-to-r from-[#7C6AF6] to-[#6052D8] py-4 text-sm font-bold text-white shadow-xl shadow-[#6052D8]/35 transition hover:opacity-95 disabled:opacity-60"
          >
            {busy ? (
              <RefreshCw className="h-4.5 w-4.5 animate-spin" />
            ) : (
              <Fingerprint className="h-5 w-5" />
            )}
            {busy
              ? 'Waiting for device verification…'
              : stored
              ? 'Sign In with Passkey'
              : 'Set Up Passkey & Enter'}
          </button>
        )}

        <div className="mt-6 flex items-center justify-between border-t border-white/10 pt-4 text-[11px] text-white/45">
          <span className="inline-flex items-center gap-1.5">
            <Lock className="h-3.5 w-3.5 text-[#8B7BFF]" />
            Hardware-enforced · Zero mocks
          </span>
          {stored ? (
            <button
              type="button"
              onClick={handleReset}
              className="font-semibold text-white/60 hover:text-white underline underline-offset-2"
            >
              Reset passkey
            </button>
          ) : (
            <span className="inline-flex items-center gap-1">
              <Smartphone className="h-3.5 w-3.5" />
              Face ID / Touch ID / PIN
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
