// Catalogue d'actifs. Les cryptos passent par Binance (temps réel),
// le reste par Yahoo Finance via le Worker.

const C = (base, name) => ({ symbol: base + 'USDT', base, name, type: 'crypto', short: base });
const S = (symbol, name, short) => ({ symbol, name, type: 'stock', short: short || symbol.replace(/\..*$/, '') });
const E = (symbol, name, short) => ({ symbol, name, type: 'etf', short: short || symbol.replace(/\..*$/, '') });
const I = (symbol, name, short) => ({ symbol, name, type: 'index', short });
const F = (symbol, name, short) => ({ symbol, name, type: 'fx', short });

export const CATALOG = [
  C('BTC', 'Bitcoin'), C('ETH', 'Ethereum'), C('SOL', 'Solana'), C('BNB', 'BNB'), C('XRP', 'XRP'),
  C('DOGE', 'Dogecoin'), C('ADA', 'Cardano'), C('AVAX', 'Avalanche'), C('LINK', 'Chainlink'),
  C('TRX', 'TRON'), C('DOT', 'Polkadot'), C('LTC', 'Litecoin'), C('BCH', 'Bitcoin Cash'),
  C('SUI', 'Sui'), C('TON', 'Toncoin'), C('NEAR', 'NEAR Protocol'), C('APT', 'Aptos'),
  C('ARB', 'Arbitrum'), C('OP', 'Optimism'), C('UNI', 'Uniswap'), C('AAVE', 'Aave'),
  C('ATOM', 'Cosmos'), C('XLM', 'Stellar'), C('HBAR', 'Hedera'), C('FIL', 'Filecoin'),
  C('INJ', 'Injective'), C('PEPE', 'Pepe'), C('SHIB', 'Shiba Inu'), C('ETC', 'Ethereum Classic'),
  C('RENDER', 'Render'),

  S('AAPL', 'Apple'), S('NVDA', 'NVIDIA'), S('MSFT', 'Microsoft'), S('TSLA', 'Tesla'),
  S('AMZN', 'Amazon'), S('GOOGL', 'Alphabet'), S('META', 'Meta Platforms'), S('NFLX', 'Netflix'),
  S('AMD', 'AMD'), S('AVGO', 'Broadcom'), S('PLTR', 'Palantir'), S('COIN', 'Coinbase'),
  S('JPM', 'JPMorgan Chase'), S('V', 'Visa'), S('KO', 'Coca-Cola'), S('DIS', 'Disney'),
  S('UBER', 'Uber'), S('SPOT', 'Spotify'),
  S('MC.PA', 'LVMH', 'MC'), S('RMS.PA', 'Hermès', 'RMS'), S('OR.PA', "L'Oréal", 'OR'),
  S('AIR.PA', 'Airbus', 'AIR'), S('TTE.PA', 'TotalEnergies', 'TTE'), S('SAN.PA', 'Sanofi', 'SAN'),
  S('BNP.PA', 'BNP Paribas', 'BNP'), S('SU.PA', 'Schneider Electric', 'SU'), S('ASML', 'ASML'),

  E('SPY', 'SPDR S&P 500'), E('QQQ', 'Invesco QQQ (Nasdaq 100)'), E('VOO', 'Vanguard S&P 500'),
  E('VTI', 'Vanguard Total Stock Market'), E('IWDA.AS', 'iShares Core MSCI World', 'IWDA'),
  E('CW8.PA', 'Amundi MSCI World', 'CW8'), E('EWLD.PA', 'Amundi PEA MSCI World', 'EWLD'),
  E('GLD', 'SPDR Gold Shares'), E('ARKK', 'ARK Innovation'), E('SMH', 'VanEck Semiconductor'),

  I('^GSPC', 'S&P 500', 'SPX'), I('^IXIC', 'Nasdaq Composite', 'IXIC'), I('^DJI', 'Dow Jones', 'DJI'),
  I('^FCHI', 'CAC 40', 'CAC'), I('^GDAXI', 'DAX', 'DAX'), I('^STOXX50E', 'Euro Stoxx 50', 'SX5E'),
  I('^N225', 'Nikkei 225', 'N225'), I('^VIX', 'VIX', 'VIX'),

  F('EURUSD=X', 'Euro / Dollar', 'EUR/USD'), F('GBPUSD=X', 'Livre / Dollar', 'GBP/USD'),
  F('USDJPY=X', 'Dollar / Yen', 'USD/JPY'), F('GC=F', 'Or', 'GOLD'), F('SI=F', 'Argent', 'SILVER'),
  F('CL=F', 'Pétrole WTI', 'WTI'), F('BZ=F', 'Pétrole Brent', 'BRENT'), F('NG=F', 'Gaz naturel', 'NATGAS'),
];

const BY = new Map(CATALOG.map((x) => [x.symbol, x]));
const extra = new Map(); // actifs découverts via la recherche

try {
  const saved = JSON.parse(localStorage.getItem('nt_extra_instruments') || '[]');
  saved.forEach((x) => extra.set(x.symbol, x));
} catch {}

export function remember(inst) {
  if (!inst || BY.has(inst.symbol)) return;
  extra.set(inst.symbol, inst);
  try { localStorage.setItem('nt_extra_instruments', JSON.stringify([...extra.values()].slice(-200))); } catch {}
}

export const isCrypto = (sym) => /USDT$/.test(sym);

export function info(sym) {
  if (BY.has(sym)) return BY.get(sym);
  if (extra.has(sym)) return extra.get(sym);
  if (isCrypto(sym)) {
    const base = sym.replace(/USDT$/, '');
    return { symbol: sym, base, name: base, type: 'crypto', short: base };
  }
  return { symbol: sym, name: sym, type: 'stock', short: sym.replace(/^\^/, '').replace(/[.=].*$/, '') };
}

export const display = (sym) => {
  const i = info(sym);
  return i.type === 'crypto' ? i.short + '/USDT' : i.short;
};

export const TYPE_LABEL = { crypto: 'Crypto', stock: 'Action', etf: 'ETF', index: 'Indice', fx: 'Forex · Matière' };

const GLYPH = {
  '^GSPC': '500', '^IXIC': 'NQ', '^DJI': 'DJ', '^FCHI': 'CAC', '^GDAXI': 'DAX', '^STOXX50E': '50',
  '^N225': 'NK', '^VIX': 'VIX', 'EURUSD=X': '€$', 'GBPUSD=X': '£$', 'USDJPY=X': '$¥',
  'GC=F': 'Au', 'SI=F': 'Ag', 'CL=F': 'Oil', 'BZ=F': 'Br', 'NG=F': 'Gas',
};

export function logoUrl(sym) {
  const i = info(sym);
  if (i.type === 'crypto' && i.base)
    return `https://cdn.jsdelivr.net/gh/spothq/cryptocurrency-icons@master/svg/color/${i.base.toLowerCase()}.svg`;
  if ((i.type === 'stock' || i.type === 'etf') && !sym.startsWith('^'))
    return `https://financialmodelingprep.com/image-stock/${encodeURIComponent(sym)}.png`;
  return null;
}

export function glyph(sym) {
  if (GLYPH[sym]) return GLYPH[sym];
  const i = info(sym);
  return (i.short || sym).replace(/[^A-Za-z0-9]/g, '').slice(0, 2);
}

export function logoHTML(sym, size = '') {
  const i = info(sym);
  const url = logoUrl(sym);
  const round = i.type === 'crypto' ? ' round' : '';
  const g = glyph(sym);
  const fallback = `this.parentNode.textContent='${g.replace(/'/g, '')}'`;
  return `<span class="logo ${size}${round}">${
    url ? `<img src="${url}" alt="" loading="lazy" onerror="${fallback}">` : g
  }</span>`;
}

export function searchLocal(q, filter = 'all') {
  const s = q.trim().toLowerCase();
  const pool = [...CATALOG, ...extra.values()].filter((x) => filter === 'all' || x.type === filter);
  if (!s) return pool.slice(0, 40);
  return pool
    .map((x) => {
      const sym = x.symbol.toLowerCase(), sh = (x.short || '').toLowerCase(), n = x.name.toLowerCase();
      let score = 0;
      if (sh === s || sym === s) score = 100;
      else if (sh.startsWith(s) || sym.startsWith(s)) score = 80;
      else if (n.startsWith(s)) score = 60;
      else if (n.includes(s) || sym.includes(s)) score = 30;
      return { x, score };
    })
    .filter((r) => r.score)
    .sort((a, b) => b.score - a.score)
    .map((r) => r.x)
    .slice(0, 30);
}

export function fromYahoo(r) {
  const t = (r.type || '').toUpperCase();
  if (t === 'CRYPTOCURRENCY') {
    const base = r.symbol.replace(/-USD$/, '');
    const known = BY.get(base + 'USDT');
    if (known) return known;
    return { symbol: r.symbol, name: r.name, type: 'crypto', short: base, viaYahoo: true };
  }
  const type = t === 'ETF' || t === 'MUTUALFUND' ? 'etf' : t === 'INDEX' ? 'index' : t === 'CURRENCY' || t === 'FUTURE' ? 'fx' : 'stock';
  const short = type === 'index' ? r.symbol.replace(/^\^/, '') : r.symbol.replace(/\.[A-Z]+$/, '').replace(/=.*$/, '');
  return { symbol: r.symbol, name: r.name, type, short, exchange: r.exchange };
}

export const DEFAULT_WATCHLIST = [
  'BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'XRPUSDT', 'DOGEUSDT',
  'NVDA', 'AAPL', 'TSLA', 'MSFT', 'META',
  'SPY', 'QQQ', 'CW8.PA', 'MC.PA',
  '^GSPC', '^FCHI', 'GC=F', 'EURUSD=X',
];

export const TAPE = ['^GSPC', '^IXIC', '^DJI', '^FCHI', '^GDAXI', 'BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'NVDA', 'AAPL', 'TSLA', 'GC=F', 'CL=F', 'EURUSD=X', '^VIX'];
