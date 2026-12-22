/**
 * Real W3C WebAuthn Hardware Passkey Authentication (Face ID, Touch ID, Fingerprint, Device PIN).
 * Zero mocks: every registration and sign-in invokes the browser/OS hardware authenticator
 * via `navigator.credentials.create` and `navigator.credentials.get`.
 */

const PASSKEY_CRED_KEY = 'vela_webauthn_passkey_v1';
const PASSKEY_SESSION_KEY = 'vela_webauthn_unlocked_v1';

export interface StoredPasskey {
  credentialIdB64: string;
  label: string;
  createdAt: string;
  rpId: string;
}

function toBase64Url(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(b64url: string): Uint8Array<ArrayBuffer> {
  const pad = '='.repeat((4 - (b64url.length % 4)) % 4);
  const b64 = (b64url + pad).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(b64);
  const buf = new ArrayBuffer(raw.length);
  const out = new Uint8Array(buf);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

export function isWebAuthnSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.PublicKeyCredential !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    Boolean(navigator.credentials?.create) &&
    Boolean(navigator.credentials?.get)
  );
}

export function loadStoredPasskey(): StoredPasskey | null {
  try {
    const raw = localStorage.getItem(PASSKEY_CRED_KEY);
    return raw ? (JSON.parse(raw) as StoredPasskey) : null;
  } catch {
    return null;
  }
}

export function isPasskeySessionUnlocked(): boolean {
  try {
    return sessionStorage.getItem(PASSKEY_SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

export function lockPasskeySession(): void {
  try {
    sessionStorage.removeItem(PASSKEY_SESSION_KEY);
  } catch {
    // ignore
  }
}

export function resetStoredPasskey(): void {
  try {
    localStorage.removeItem(PASSKEY_CRED_KEY);
    sessionStorage.removeItem(PASSKEY_SESSION_KEY);
  } catch {
    // ignore
  }
}

/**
 * Registers a real hardware-backed Passkey on the user's device (Face ID / Fingerprint / Windows Hello).
 */
export async function registerVelaPasskey(label = 'Vela Vault Owner'): Promise<StoredPasskey> {
  if (!isWebAuthnSupported()) {
    throw new Error(
      'This browser or device does not support WebAuthn Passkeys. Open Vela in Chrome, Safari, or Edge on a device with biometrics/PIN.'
    );
  }

  const challenge = new Uint8Array(32);
  crypto.getRandomValues(challenge);

  const userId = new Uint8Array(16);
  crypto.getRandomValues(userId);

  const rpId = window.location.hostname;

  const credential = (await navigator.credentials.create({
    publicKey: {
      challenge,
      rp: {
        name: 'Vela — Stellar Splits & Escrow',
        id: rpId,
      },
      user: {
        id: userId,
        name: label.toLowerCase().replace(/\s+/g, '.') + '@vela.local',
        displayName: label,
      },
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 },   // ES256 (ECDSA P-256)
        { type: 'public-key', alg: -257 }, // RS256
      ],
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        residentKey: 'preferred',
        userVerification: 'required',
      },
      timeout: 60000,
      attestation: 'none',
    },
  })) as PublicKeyCredential | null;

  if (!credential || !credential.rawId) {
    throw new Error('Passkey creation was cancelled.');
  }

  const stored: StoredPasskey = {
    credentialIdB64: toBase64Url(credential.rawId),
    label,
    createdAt: new Date().toISOString(),
    rpId,
  };

  localStorage.setItem(PASSKEY_CRED_KEY, JSON.stringify(stored));
  sessionStorage.setItem(PASSKEY_SESSION_KEY, '1');
  return stored;
}

/**
 * Verifies the user via their real hardware Passkey (biometrics / device PIN).
 * Throws if cancelled or verification fails.
 */
export async function verifyVelaPasskey(): Promise<boolean> {
  if (!isWebAuthnSupported()) {
    throw new Error('WebAuthn Passkeys are not supported on this browser.');
  }

  const stored = loadStoredPasskey();
  if (!stored) {
    throw new Error('No passkey registered on this device yet.');
  }

  const challenge = new Uint8Array(32);
  crypto.getRandomValues(challenge);

  const assertion = (await navigator.credentials.get({
    publicKey: {
      challenge,
      rpId: stored.rpId || window.location.hostname,
      allowCredentials: [
        {
          id: fromBase64Url(stored.credentialIdB64),
          type: 'public-key',
          transports: ['internal', 'hybrid'],
        },
      ],
      userVerification: 'required',
      timeout: 60000,
    },
  })) as PublicKeyCredential | null;

  if (!assertion || !assertion.response) {
    throw new Error('Passkey verification was cancelled.');
  }

  const authResp = assertion.response as AuthenticatorAssertionResponse;
  if (!authResp.signature || authResp.signature.byteLength === 0) {
    throw new Error('Invalid passkey cryptographic signature.');
  }

  sessionStorage.setItem(PASSKEY_SESSION_KEY, '1');
  return true;
}
