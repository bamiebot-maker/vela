import { Keypair, TransactionBuilder } from '@stellar/stellar-sdk';
import { signTransaction as freighterSignTransaction } from '@stellar/freighter-api';
import { NETWORK_PASSPHRASE, type VelaWalletSession } from './stellar';
import { signXdrWithWalletKit } from './walletKit';

export const DEFAULT_SEP24_ANCHOR_DOMAIN =
  import.meta.env.VITE_SEP24_ANCHOR_DOMAIN || 'testanchor.stellar.org';

export interface Sep24AnchorMeta {
  domain: string;
  webAuthEndpoint: string;
  transferServerSep24: string;
  supportedDepositAssets: string[];
  supportedWithdrawAssets: string[];
}

export interface Sep24InteractiveResult {
  id: string;
  url: string;
  type: 'deposit' | 'withdraw';
  assetCode: string;
  anchorDomain: string;
}

function parseTomlValue(toml: string, key: string): string | null {
  const re = new RegExp(`^\\s*${key}\\s*=\\s*["']([^"']+)["']`, 'm');
  const m = toml.match(re);
  return m ? m[1].trim() : null;
}

/**
 * Live SEP-1 + SEP-24 discovery against a real Stellar Anchor (default: testanchor.stellar.org).
 */
export async function discoverSep24Anchor(
  domain = DEFAULT_SEP24_ANCHOR_DOMAIN
): Promise<Sep24AnchorMeta> {
  const tomlRes = await fetch(`https://${domain}/.well-known/stellar.toml`);
  if (!tomlRes.ok) {
    throw new Error(`Could not fetch stellar.toml from ${domain} (HTTP ${tomlRes.status}).`);
  }
  const toml = await tomlRes.text();
  const webAuthEndpoint =
    parseTomlValue(toml, 'WEB_AUTH_ENDPOINT') || `https://${domain}/auth`;
  const transferServerSep24 =
    parseTomlValue(toml, 'TRANSFER_SERVER_SEP0024') || `https://${domain}/sep24`;

  let supportedDepositAssets: string[] = ['USDC', 'SRT'];
  let supportedWithdrawAssets: string[] = ['USDC', 'SRT'];

  try {
    const infoRes = await fetch(`${transferServerSep24.replace(/\/+$/, '')}/info`);
    if (infoRes.ok) {
      const info = (await infoRes.json()) as {
        deposit?: Record<string, { enabled?: boolean }>;
        withdraw?: Record<string, { enabled?: boolean }>;
      };
      if (info.deposit) {
        supportedDepositAssets = Object.entries(info.deposit)
          .filter(([, v]) => v?.enabled !== false)
          .map(([k]) => k);
      }
      if (info.withdraw) {
        supportedWithdrawAssets = Object.entries(info.withdraw)
          .filter(([, v]) => v?.enabled !== false)
          .map(([k]) => k);
      }
    }
  } catch {
    // keep discovered defaults
  }

  return {
    domain,
    webAuthEndpoint: webAuthEndpoint.replace(/\/+$/, ''),
    transferServerSep24: transferServerSep24.replace(/\/+$/, ''),
    supportedDepositAssets,
    supportedWithdrawAssets,
  };
}

/**
 * Runs real SEP-10 wallet authentication + SEP-24 interactive Deposit (On-Ramp)
 * or Withdraw (Off-Ramp) against the discovered Stellar Anchor.
 */
export async function launchSep24InteractiveFlow(
  session: VelaWalletSession,
  params: {
    type: 'deposit' | 'withdraw';
    assetCode?: string;
    amount?: string;
    anchorDomain?: string;
  }
): Promise<Sep24InteractiveResult> {
  if (!session?.publicKey) {
    throw new Error('Connect your Stellar wallet first.');
  }

  const anchor = await discoverSep24Anchor(params.anchorDomain || DEFAULT_SEP24_ANCHOR_DOMAIN);

  // 1. SEP-10 Step 1: Request challenge transaction from anchor
  const challengeRes = await fetch(
    `${anchor.webAuthEndpoint}?account=${encodeURIComponent(session.publicKey)}`
  );
  const challengeData = (await challengeRes.json().catch(() => ({}))) as {
    transaction?: string;
    network_passphrase?: string;
    error?: string;
  };
  if (!challengeRes.ok || !challengeData.transaction) {
    throw new Error(challengeData.error || 'Anchor did not return a valid SEP-10 challenge.');
  }

  const passphrase = challengeData.network_passphrase || NETWORK_PASSPHRASE;

  // 2. SEP-10 Step 2: Sign challenge with the user's real connected Stellar wallet
  let signedChallengeXdr: string;
  if (session.mode === 'friendbot_testnet' && session.secretKey) {
    const tx = TransactionBuilder.fromXDR(challengeData.transaction, passphrase);
    tx.sign(Keypair.fromSecret(session.secretKey));
    signedChallengeXdr = tx.toXDR();
  } else if (session.mode === 'wallet_kit') {
    signedChallengeXdr = await signXdrWithWalletKit(
      challengeData.transaction,
      passphrase,
      session.walletId,
      session.publicKey
    );
  } else {
    const signed = await freighterSignTransaction(challengeData.transaction, {
      networkPassphrase: passphrase,
    });
    if (signed?.error || !signed?.signedTxXdr) {
      throw new Error(signed?.error || 'SEP-10 authentication signature cancelled in Freighter.');
    }
    signedChallengeXdr = signed.signedTxXdr;
  }

  // 3. SEP-10 Step 3: Submit signed challenge to receive JWT
  const tokenRes = await fetch(anchor.webAuthEndpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ transaction: signedChallengeXdr }),
  });
  const tokenData = (await tokenRes.json().catch(() => ({}))) as {
    token?: string;
    error?: string;
  };
  if (!tokenRes.ok || !tokenData.token) {
    throw new Error(tokenData.error || 'SEP-10 wallet authentication rejected by anchor.');
  }

  // 4. SEP-24 Interactive Deposit (On-Ramp) or Withdraw (Off-Ramp)
  const supported =
    params.type === 'withdraw' ? anchor.supportedWithdrawAssets : anchor.supportedDepositAssets;
  const requested = params.assetCode || 'USDC';
  const assetCode = supported.includes(requested) ? requested : supported[0] || 'SRT';

  const body: Record<string, string> = {
    asset_code: assetCode,
    account: session.publicKey,
  };
  const numAmt = Number(params.amount);
  if (Number.isFinite(numAmt) && numAmt > 0 && numAmt <= 10) {
    body.amount = String(numAmt);
  }

  const sep24Res = await fetch(
    `${anchor.transferServerSep24}/transactions/${params.type}/interactive`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenData.token}`,
      },
      body: JSON.stringify(body),
    }
  );

  const sep24Data = (await sep24Res.json().catch(() => ({}))) as {
    id?: string;
    url?: string;
    error?: string;
  };
  if (!sep24Res.ok || !sep24Data.url) {
    throw new Error(sep24Data.error || `Anchor SEP-24 ${params.type} failed (HTTP ${sep24Res.status}).`);
  }

  return {
    id: sep24Data.id || `sep24-${Date.now()}`,
    url: sep24Data.url,
    type: params.type,
    assetCode,
    anchorDomain: anchor.domain,
  };
}
