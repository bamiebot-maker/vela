export interface LiveRatesPayload {
  xlmUsd: number;
  fx: Record<string, { symbol: string; perUsd: number; label: string }>;
  priceSource: 'live_market_oracle' | 'cached_fallback';
  updatedAt: string;
}

const DEFAULT_FX: Record<string, { symbol: string; perUsd: number; label: string }> = {
  USD: { symbol: '$', perUsd: 1, label: 'US Dollar' },
  EUR: { symbol: '€', perUsd: 0.92, label: 'Euro' },
  GBP: { symbol: '£', perUsd: 0.78, label: 'British Pound' },
  NGN: { symbol: '₦', perUsd: 1580, label: 'Nigerian Naira' },
  KES: { symbol: 'KSh ', perUsd: 129, label: 'Kenyan Shilling' },
  BRL: { symbol: 'R$', perUsd: 5.8, label: 'Brazilian Real' },
};

let cached: LiveRatesPayload | null = null;
let cachedAtMs = 0;
const TTL_MS = 10 * 60 * 1000;

async function fetchLiveXlmUsd(): Promise<number | null> {
  // Primary: Coinbase public spot API (no key, fast, reliable)
  try {
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), 3500);
    const res = await fetch('https://api.coinbase.com/v2/prices/XLM-USD/spot', {
      signal: controller.signal,
    });
    clearTimeout(t);
    if (res.ok) {
      const json = (await res.json()) as { data?: { amount?: string } };
      const val = Number(json.data?.amount);
      if (Number.isFinite(val) && val > 0.01 && val < 100) return Number(val.toFixed(4));
    }
  } catch {
    // try backup
  }

  // Backup: CoinGecko simple price
  try {
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), 3500);
    const res = await fetch('https://api.coingecko.com/api/v3/simple/price?ids=stellar&vs_currencies=usd', {
      signal: controller.signal,
    });
    clearTimeout(t);
    if (res.ok) {
      const json = (await res.json()) as { stellar?: { usd?: number } };
      const val = Number(json.stellar?.usd);
      if (Number.isFinite(val) && val > 0.01 && val < 100) return Number(val.toFixed(4));
    }
  } catch {
    // ignore
  }
  return null;
}

async function fetchLiveFiatFx(): Promise<Record<string, number> | null> {
  try {
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), 3500);
    const res = await fetch('https://open.er-api.com/v6/latest/USD', {
      signal: controller.signal,
    });
    clearTimeout(t);
    if (!res.ok) return null;
    const json = (await res.json()) as { result?: string; rates?: Record<string, number> };
    if (json.result === 'success' && json.rates) return json.rates;
  } catch {
    // ignore
  }
  return null;
}

export async function getLiveMarketRates(force = false): Promise<LiveRatesPayload> {
  if (!force && cached && Date.now() - cachedAtMs < TTL_MS) {
    return cached;
  }

  const [xlmPrice, fiatRates] = await Promise.all([fetchLiveXlmUsd(), fetchLiveFiatFx()]);

  const fx: Record<string, { symbol: string; perUsd: number; label: string }> = {};
  for (const [code, meta] of Object.entries(DEFAULT_FX)) {
    const liveVal = fiatRates?.[code];
    fx[code] = {
      ...meta,
      perUsd:
        code === 'USD'
          ? 1
          : typeof liveVal === 'number' && Number.isFinite(liveVal) && liveVal > 0
          ? Number(liveVal.toFixed(2))
          : meta.perUsd,
    };
  }

  const payload: LiveRatesPayload = {
    xlmUsd: xlmPrice ?? cached?.xlmUsd ?? 0.28,
    fx,
    priceSource: xlmPrice || fiatRates ? 'live_market_oracle' : 'cached_fallback',
    updatedAt: new Date().toISOString(),
  };

  cached = payload;
  cachedAtMs = Date.now();
  return payload;
}
