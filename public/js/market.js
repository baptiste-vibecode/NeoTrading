// Moteur de données de marché : Binance WebSocket (crypto, temps réel)
// + Yahoo Finance via le Worker (actions, ETF, indices, forex), en polling court.
import { API, BN_REST, BN_WS } from './config.js';
import { isCrypto, info } from './instruments.js';

export const quotes = new Map();      // symbol -> quote
export const cryptoAll = new Map();   // toutes les paires USDT (pour les « movers »)
export const bus = new EventTarget();

const fx = new Map([['USD', 1], ['USDT', 1]]);
const trackers = new Map();           // owner -> Set(symbols)
let active = null;

const emit = (sym) => bus.dispatchEvent(new CustomEvent('quote', { detail: sym }));

// ------------------------------------------------------------------ FX
const SUB = { GBp: ['GBP', 100], ILA: ['ILS', 100], ZAc: ['ZAR', 100] };
export function fxRate(cur) {
  if (!cur || cur === 'USD' || cur === 'USDT') return 1;
  if (SUB[cur]) {
    const [c, d] = SUB[cur];
    const r = fxRate(c);
    return r == null ? null : r / d;
  }
  if (fx.has(cur)) return fx.get(cur);
  needFx.add(cur);
  return null;
}
const needFx = new Set();

export function priceUSD(sym) {
  const q = quotes.get(sym);
  if (!q?.price) return null;
  const r = fxRate(q.currency);
  return r == null ? null : q.price * r;
}

// ------------------------------------------------------------------ tracking
export function track(owner, symbols) {
  trackers.set(owner, new Set(symbols));
  // premier chargement immédiat des cours encore inconnus
  const missing = symbols.filter((s) => !quotes.get(s)?.price);
  if (missing.length) {
    seedCrypto(missing);
    pollYahoo(missing);
  }
  schedule();
}
export function untrack(owner) {
  trackers.delete(owner);
}
export function setActive(sym) {
  active = sym;
  if (!sym) return;
  if (isCrypto(sym)) seedCrypto([sym]);
  else pollYahoo([sym]);
}
function trackedSet() {
  const s = new Set();
  for (const set of trackers.values()) set.forEach((x) => s.add(x));
  if (active) s.add(active);
  return s;
}

// ------------------------------------------------------------------ Binance
let ws, wsTimer, wsBackoff = 1000;
function connectBinance() {
  try {
    ws = new WebSocket(`${BN_WS}/!miniTicker@arr`);
  } catch {
    return retryBinance();
  }
  ws.onopen = () => { wsBackoff = 1000; bus.dispatchEvent(new CustomEvent('status', { detail: 'live' })); };
  ws.onmessage = (ev) => {
    let arr;
    try { arr = JSON.parse(ev.data); } catch { return; }
    if (!Array.isArray(arr)) return;
    const watched = trackedSet();
    for (const t of arr) {
      if (!t.s.endsWith('USDT')) continue;
      const price = +t.c, open = +t.o;
      const rec = { symbol: t.s, price, prevClose: open, change: price - open, changePct: open ? ((price - open) / open) * 100 : 0, high: +t.h, low: +t.l, volume: +t.v, quoteVolume: +t.q };
      cryptoAll.set(t.s, rec);
      if (watched.has(t.s) || quotes.has(t.s)) {
        const prev = quotes.get(t.s) || {};
        quotes.set(t.s, { ...prev, ...rec, currency: 'USD', open: true, name: prev.name || info(t.s).name, exchange: 'Binance', time: Date.now() / 1000, dir: price > (prev.price ?? price) ? 1 : price < (prev.price ?? price) ? -1 : 0 });
        emit(t.s);
      }
    }
    bus.dispatchEvent(new Event('crypto-all'));
  };
  ws.onclose = retryBinance;
  ws.onerror = () => { try { ws.close(); } catch {} };
}
function retryBinance() {
  clearTimeout(wsTimer);
  wsTimer = setTimeout(connectBinance, wsBackoff);
  wsBackoff = Math.min(wsBackoff * 2, 30000);
}

async function seedCrypto(symbols) {
  const list = symbols.filter((s) => isCrypto(s) && !quotes.get(s)?.price);
  if (!list.length) return;
  try {
    const r = await fetch(`${BN_REST}/ticker/24hr?symbols=${encodeURIComponent(JSON.stringify(list))}`);
    if (!r.ok) {
      // un symbole invalide fait échouer le lot : on retente un par un
      if (list.length > 1) return Promise.all(list.map((s) => seedCrypto([s])));
      return;
    }
    const data = await r.json();
    for (const t of [].concat(data)) {
      const price = +t.lastPrice, open = +t.openPrice;
      quotes.set(t.symbol, {
        ...(quotes.get(t.symbol) || {}),
        symbol: t.symbol, price, prevClose: open, change: price - open, changePct: +t.priceChangePercent,
        high: +t.highPrice, low: +t.lowPrice, volume: +t.volume, quoteVolume: +t.quoteVolume,
        currency: 'USD', open: true, name: info(t.symbol).name, exchange: 'Binance', time: Date.now() / 1000,
      });
      emit(t.symbol);
    }
  } catch {}
}

const sparkCache = new Map();
export async function cryptoSpark(sym) {
  const c = sparkCache.get(sym);
  if (c && Date.now() - c.t < 300000) return c.v;
  try {
    const r = await fetch(`${BN_REST}/klines?symbol=${sym}&interval=1h&limit=24`);
    const k = await r.json();
    const v = k.map((x) => +x[4]);
    sparkCache.set(sym, { t: Date.now(), v });
    const q = quotes.get(sym);
    if (q) { q.spark = v; }
    return v;
  } catch {
    return [];
  }
}

// ------------------------------------------------------------------ Yahoo
let pollTimer, polling = false, lastFull = 0;
async function pollYahoo(list) {
  const syms = [...new Set(list)].filter((s) => s && !isCrypto(s));
  if (!syms.length) return;
  const chunks = [];
  for (let i = 0; i < syms.length; i += 20) chunks.push(syms.slice(i, i + 20));
  await Promise.all(
    chunks.map(async (chunk) => {
      try {
        const r = await fetch(`${API}/quotes?symbols=${encodeURIComponent(chunk.join(','))}`);
        if (!r.ok) return;
        const { quotes: qs } = await r.json();
        for (const q of qs) ingestYahoo(q);
      } catch {}
    })
  );
}

function ingestYahoo(q) {
  const fxm = /^([A-Z]{3})USD=X$/.exec(q.symbol);
  if (fxm && q.price) fx.set(fxm[1], q.price);
  const prev = quotes.get(q.symbol) || {};
  const now = Date.now() / 1000;
  let open = false;
  if (q.period?.start && q.period?.end) open = now >= q.period.start && now <= q.period.end;
  if (q.time && now - q.time > 1800) open = false;
  quotes.set(q.symbol, {
    ...prev, ...q,
    high: q.dayHigh, low: q.dayLow,
    open,
    dir: prev.price != null ? Math.sign(q.price - prev.price) : 0,
    spark: q.spark?.length ? q.spark : prev.spark,
  });
  emit(q.symbol);
  if (q.currency && fxRate(q.currency) == null) lastFull = 0;
}

function schedule() {
  if (polling) return;
  polling = true;
  const loop = async () => {
    if (!document.hidden) {
      const now = Date.now();
      const all = [...trackedSet()];
      const fxSyms = [...needFx].map((c) => c + 'USD=X');
      if (now - lastFull > 9000) {
        lastFull = now;
        await seedCrypto(all);
        await pollYahoo([...all, ...fxSyms]);
      } else if (active && !isCrypto(active)) {
        await pollYahoo([active]);
      }
    }
    pollTimer = setTimeout(loop, 3000);
  };
  loop();
}

export function refreshNow() {
  lastFull = 0;
}

// ------------------------------------------------------------------ Historique (bougies)
export const TF = {
  '1m': { label: '1m', bn: '1m', yi: '1m', yr: '5d', sec: 60 },
  '5m': { label: '5m', bn: '5m', yi: '5m', yr: '1mo', sec: 300 },
  '15m': { label: '15m', bn: '15m', yi: '15m', yr: '1mo', sec: 900 },
  '1h': { label: '1H', bn: '1h', yi: '60m', yr: '6mo', sec: 3600 },
  '4h': { label: '4H', bn: '4h', yi: '60m', yr: '2y', sec: 14400, agg: true },
  '1D': { label: '1J', bn: '1d', yi: '1d', yr: '5y', sec: 86400 },
  '1W': { label: '1S', bn: '1w', yi: '1wk', yr: 'max', sec: 604800 },
};

export const tzShift = () => -new Date().getTimezoneOffset() * 60;

const bnCandle = (k) => ({ time: Math.floor(k[0] / 1000) + tzShift(), open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5] });

export async function getCandles(sym, tfKey, endTime) {
  const tf = TF[tfKey];
  if (isCrypto(sym)) {
    const url = `${BN_REST}/klines?symbol=${sym}&interval=${tf.bn}&limit=1000${endTime ? `&endTime=${endTime}` : ''}`;
    const r = await fetch(url);
    if (!r.ok) throw new Error('Paire indisponible sur Binance');
    const k = await r.json();
    return k.map(bnCandle);
  }
  if (endTime) return [];
  const r = await fetch(`${API}/chart?symbol=${encodeURIComponent(sym)}&interval=${tf.yi}&range=${tf.yr}`);
  const data = await r.json();
  if (!r.ok || data.error) throw new Error(data.error || 'Données indisponibles');
  const shift = tf.sec < 86400 ? tzShift() : 0;
  let candles = data.candles.map((c) => ({ time: c[0] + shift, open: c[1], high: c[2], low: c[3], close: c[4], volume: c[5] }));
  if (tf.agg) candles = aggregate(candles, tf.sec);
  // dédoublonnage et tri (Yahoo renvoie parfois deux points pour la dernière bougie)
  const seen = new Map();
  for (const c of candles) seen.set(c.time, c);
  candles = [...seen.values()].sort((a, b) => a.time - b.time);
  const m = data.meta || {};
  ingestYahoo({
    symbol: sym, name: m.name, currency: m.currency, exchange: m.exchange, type: m.type,
    price: m.price, prevClose: m.prevClose, change: m.price - m.prevClose,
    changePct: m.prevClose ? ((m.price - m.prevClose) / m.prevClose) * 100 : 0,
    dayHigh: m.dayHigh, dayLow: m.dayLow, volume: m.volume, time: m.time, period: m.period,
  });
  return candles;
}

function aggregate(c, sec) {
  const out = [];
  let cur;
  for (const x of c) {
    const t = Math.floor(x.time / sec) * sec;
    if (!cur || cur.time !== t) {
      cur = { time: t, open: x.open, high: x.high, low: x.low, close: x.close, volume: x.volume };
      out.push(cur);
    } else {
      cur.high = Math.max(cur.high, x.high);
      cur.low = Math.min(cur.low, x.low);
      cur.close = x.close;
      cur.volume += x.volume;
    }
  }
  return out;
}

// Bougies en direct (crypto) via WebSocket kline
export function streamKlines(sym, tfKey, cb) {
  if (!isCrypto(sym)) return () => {};
  let sock, closed = false, timer;
  const open = () => {
    sock = new WebSocket(`${BN_WS}/${sym.toLowerCase()}@kline_${TF[tfKey].bn}`);
    sock.onmessage = (ev) => {
      try {
        const k = JSON.parse(ev.data).k;
        cb({ time: Math.floor(k.t / 1000) + tzShift(), open: +k.o, high: +k.h, low: +k.l, close: +k.c, volume: +k.v });
      } catch {}
    };
    sock.onclose = () => { if (!closed) timer = setTimeout(open, 2000); };
  };
  open();
  return () => { closed = true; clearTimeout(timer); try { sock.close(); } catch {} };
}

// ------------------------------------------------------------------ recherche distante
export async function searchRemote(q) {
  try {
    const r = await fetch(`${API}/search?q=${encodeURIComponent(q)}`);
    if (!r.ok) return [];
    return (await r.json()).results || [];
  } catch {
    return [];
  }
}

export function isOpen(sym) {
  if (isCrypto(sym)) return true;
  return !!quotes.get(sym)?.open;
}

export function start() {
  connectBinance();
  schedule();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshNow(); });
}
