import { StellarWalletsKit } from '@creit.tech/stellar-wallets-kit/sdk';
import { Networks as SwkNetworks } from '@creit.tech/stellar-wallets-kit/types';
import { VarialModule } from '@creit.tech/stellar-wallets-kit/modules/varial';
import { LobstrModule } from '@creit.tech/stellar-wallets-kit/modules/lobstr';
import { AlbedoModule } from '@creit.tech/stellar-wallets-kit/modules/albedo';
import { xBullModule } from '@creit.tech/stellar-wallets-kit/modules/xbull';
import { HanaModule } from '@creit.tech/stellar-wallets-kit/modules/hana';
import { RabetModule } from '@creit.tech/stellar-wallets-kit/modules/rabet';
import {
  WalletConnectModule,
  WalletConnectTargetChain,
} from '@creit.tech/stellar-wallets-kit/modules/wallet-connect';

const ACTIVE_NET =
  import.meta.env.VITE_STELLAR_NETWORK === 'mainnet'
    ? SwkNetworks.PUBLIC
    : SwkNetworks.TESTNET;

const WC_PROJECT_ID = (import.meta.env.VITE_WALLETCONNECT_PROJECT_ID || '').trim();

let kitInitialized = false;

export function ensureWalletKitInit(): void {
  if (kitInitialized || typeof window === 'undefined') return;

  const modules: Array<any> = [
    new VarialModule(),
    new LobstrModule(),
    new AlbedoModule(),
    new xBullModule(),
    new HanaModule(),
    new RabetModule(),
  ];

  if (WC_PROJECT_ID) {
    modules.push(
      new WalletConnectModule({
        projectId: WC_PROJECT_ID,
        allowedChains: [
          import.meta.env.VITE_STELLAR_NETWORK === 'mainnet'
            ? WalletConnectTargetChain.PUBLIC
            : WalletConnectTargetChain.TESTNET,
        ],
        metadata: {
          name: 'Vela',
          description: 'Instant Stellar Payment Splits & Soroban Milestone Escrow',
          url: window.location.origin,
          icons: [`${window.location.origin}/icon-512.png`],
        },
      })
    );
  }

  StellarWalletsKit.init({
    network: ACTIVE_NET,
    modules,
  });

  kitInitialized = true;
}

export async function connectWithWalletKit(): Promise<{ address: string; walletId: string }> {
  ensureWalletKitInit();
  const { address } = await StellarWalletsKit.authModal();
  if (!address) {
    throw new Error('Wallet connection was cancelled.');
  }
  const walletId = StellarWalletsKit.selectedModule?.productId || 'wallet_kit';
  return { address, walletId };
}

export async function signXdrWithWalletKit(
  xdr: string,
  networkPassphrase: string,
  walletId?: string,
  address?: string
): Promise<string> {
  ensureWalletKitInit();
  if (walletId) {
    try {
      StellarWalletsKit.setWallet(walletId);
    } catch {
      // ignore if module id already active
    }
  }
  const { signedTxXdr } = await StellarWalletsKit.signTransaction(xdr, {
    networkPassphrase,
    address,
  });
  if (!signedTxXdr) {
    throw new Error('Transaction signing was cancelled in your wallet.');
  }
  return signedTxXdr;
}

export async function disconnectWalletKit(): Promise<void> {
  if (!kitInitialized) return;
  try {
    await StellarWalletsKit.disconnect();
  } catch {
    // ignore
  }
}

export const HAS_WALLET_CONNECT = Boolean(WC_PROJECT_ID);
