// Moteur d'exécution des ordres simulés.
// Prix et PRU en devise de l'actif ; liquidités en dollars (conversion au cours du moment).
import { store, saveAccount, savePosition, saveOrder, snapshotEquity, changed, newOrderId, savePrefs } from './store.js';
import { quotes, fxRate, bus } from './market.js';
import { info } from './instruments.js';

const EPS = 1e-10;
const filling = new Set();
export const tradeEvents = new EventTarget();
const notify = (type, detail) => tradeEvents.dispatchEvent(new CustomEvent(type, { detail }));

export function lastPrice(sym) {
  return quotes.get(sym)?.price ?? null;
}

export function fxFor(sym) {
  const q = quotes.get(sym);
  return fxRate(q?.currency || 'USD');
}

export function equity() {
  const s = store.state;
  let v = s.cash;
  for (const [sym, p] of Object.entries(s.positions)) {
    const px = lastPrice(sym) ?? p.avg;
    const r = fxFor(sym) ?? 1;
    v += p.qty * px * r;
  }
  return v;
}

export function positionStats(sym) {
  const p = store.state.positions[sym];
  if (!p) return null;
  const px = lastPrice(sym) ?? p.avg;
  const r = fxFor(sym) ?? 1;
  const value = p.qty * px * r;
  const cost = p.qty * p.avg * r;
  const q = quotes.get(sym);
  const dayChg = q?.prevClose ? p.qty * (px - q.prevClose) * r : 0;
  return { ...p, symbol: sym, price: px, value, pnl: value - cost, pnlPct: cost ? ((value - cost) / cost) * 100 : 0, dayChg };
}

export function unrealized() {
  return Object.keys(store.state.positions).reduce((a, s) => a + (positionStats(s)?.pnl || 0), 0);
}

export function realized() {
  return store.state.orders.reduce((a, o) => a + (o.status === 'filled' && o.side === 'sell' ? o.pnl || 0 : 0), 0);
}

function fail(msg) {
  const e = new Error(msg);
  e.user = true;
  throw e;
}

// ------------------------------------------------------------------ soumission
export function submitOrder({ symbol, side, type = 'market', qty, limit = null, sl = null, tp = null }) {
  qty = +qty;
  if (!(qty > 0)) fail('Quantité invalide');
  const price = lastPrice(symbol);
  if (price == null) fail('Cours indisponible pour le moment');
  const r = fxFor(symbol);
  if (r == null) fail('Conversion de devise en cours de chargement, réessaie dans un instant');
  const s = store.state;
  const name = info(symbol).name || quotes.get(symbol)?.name || symbol;

  if (side === 'sell') {
    const held = s.positions[symbol]?.qty || 0;
    if (qty > held + EPS) fail(held ? 'Quantité supérieure à ta position' : 'Aucune position à vendre (pas de vente à découvert)');
  }
  if (side === 'buy' && type === 'market') {
    const cost = qty * price * r * (1 + (s.prefs.fee || 0) / 100);
    if (cost > s.cash + 1e-6) fail('Liquidités insuffisantes — ajoute des fonds dans ton portefeuille');
  }
  if (type !== 'market' && !(limit > 0)) fail('Prix de déclenchement invalide');

  const o = {
    id: newOrderId(), symbol, name, side, type, qty, limit: type === 'market' ? null : +limit,
    status: 'open', fill: null, fee: 0, pnl: null, created: Date.now(), filled: null,
    sl: side === 'buy' && sl > 0 ? +sl : null, tp: side === 'buy' && tp > 0 ? +tp : null,
  };
  s.orders.unshift(o);

  if (type === 'market') {
    fill(o, price);
  } else {
    saveOrder(o);
    notify('placed', o);
    changed('orders');
    checkOrders(symbol);
  }
  return o;
}

export function cancelOrder(id) {
  const o = store.state.orders.find((x) => x.id === id);
  if (!o || o.status !== 'open') return;
  o.status = 'cancelled';
  o.filled = Date.now();
  saveOrder(o);
  notify('cancelled', o);
  changed('orders');
}

export function closePosition(sym) {
  const p = store.state.positions[sym];
  if (!p) return;
  // annule d'abord les ordres de sortie attachés
  store.state.orders.filter((o) => o.status === 'open' && o.symbol === sym && o.side === 'sell').forEach((o) => cancelOrder(o.id));
  return submitOrder({ symbol: sym, side: 'sell', type: 'market', qty: p.qty });
}

// ------------------------------------------------------------------ exécution
function fill(o, price) {
  if (filling.has(o.id)) return;
  filling.add(o.id);
  try {
    const s = store.state;
    const r = fxFor(o.symbol) ?? 1;
    const feeRate = (s.prefs.fee || 0) / 100;
    // une sortie en attente plus grande que la position restante est ramenée à la position
    const held = s.positions[o.symbol]?.qty || 0;
    if (o.side === 'sell' && o.type !== 'market' && held > 0 && held < o.qty) o.qty = held;
    const notional = o.qty * price * r;
    const fee = notional * feeRate;

    if (o.side === 'buy') {
      if (notional + fee > s.cash + 1e-6) return reject(o, 'Liquidités insuffisantes');
      s.cash -= notional + fee;
      const p = s.positions[o.symbol];
      if (p) {
        p.avg = (p.qty * p.avg + o.qty * price) / (p.qty + o.qty);
        p.qty += o.qty;
      } else {
        s.positions[o.symbol] = { qty: o.qty, avg: price, name: o.name, opened: Date.now() };
      }
      o.pnl = null;
    } else {
      const p = s.positions[o.symbol];
      if (!p || p.qty + EPS < o.qty) return reject(o, 'Position insuffisante');
      s.cash += notional - fee;
      o.pnl = (price - p.avg) * o.qty * r - fee;
      p.qty -= o.qty;
      if (p.qty <= EPS * Math.max(1, o.qty)) {
        delete s.positions[o.symbol];
        // position soldée : on annule les autres sorties (OCO stop / take-profit)
        s.orders.filter((x) => x !== o && x.status === 'open' && x.symbol === o.symbol && x.side === 'sell').forEach((x) => {
          x.status = 'cancelled';
          x.filled = Date.now();
          saveOrder(x);
        });
      }
    }
    o.status = 'filled';
    o.fill = price;
    o.fee = fee;
    o.filled = Date.now();

    saveOrder(o);
    savePosition(o.symbol);
    saveAccount();

    // ordres de sortie attachés
    if (o.side === 'buy') {
      if (o.sl) addExit(o, 'stop', o.sl);
      if (o.tp) addExit(o, 'limit', o.tp);
    }
    snapshotEquity(equity(), true);
    notify('filled', o);
    changed('trade');
  } finally {
    filling.delete(o.id);
  }
}

function addExit(parent, type, price) {
  const o = {
    id: newOrderId(), symbol: parent.symbol, name: parent.name, side: 'sell', type, qty: parent.qty,
    limit: price, status: 'open', fill: null, fee: 0, pnl: null, created: Date.now(), filled: null, bracket: true,
  };
  store.state.orders.unshift(o);
  saveOrder(o);
}

function reject(o, why) {
  o.status = 'cancelled';
  o.filled = Date.now();
  saveOrder(o);
  notify('rejected', { ...o, why });
  changed('orders');
}

export function checkOrders(sym) {
  const p = lastPrice(sym);
  if (p == null) return;
  for (const o of store.state.orders) {
    if (o.status !== 'open' || o.symbol !== sym) continue;
    let hit = false;
    if (o.type === 'limit') hit = o.side === 'buy' ? p <= o.limit : p >= o.limit;
    else if (o.type === 'stop') hit = o.side === 'buy' ? p >= o.limit : p <= o.limit;
    if (hit) {
      // un ordre limite s'exécute à son prix (ou mieux), un stop au marché
      const px = o.type === 'limit' ? (o.side === 'buy' ? Math.min(p, o.limit) : Math.max(p, o.limit)) : p;
      fill(o, px);
    }
  }
}

// ------------------------------------------------------------------ alertes
export function addAlert(symbol, price) {
  const cur = lastPrice(symbol);
  const a = { id: newOrderId(), symbol, price: +price, dir: cur != null && +price < cur ? 'below' : 'above', created: Date.now() };
  store.state.prefs.alerts.push(a);
  savePrefs();
  changed('alerts');
  return a;
}

export function removeAlert(id) {
  const al = store.state.prefs.alerts;
  const i = al.findIndex((a) => a.id === id);
  if (i >= 0) al.splice(i, 1);
  savePrefs();
  changed('alerts');
}

function checkAlerts(sym) {
  const p = lastPrice(sym);
  if (p == null) return;
  for (const a of [...store.state.prefs.alerts]) {
    if (a.symbol !== sym) continue;
    if ((a.dir === 'above' && p >= a.price) || (a.dir === 'below' && p <= a.price)) {
      removeAlert(a.id);
      notify('alert', { ...a, last: p });
    }
  }
}

// ------------------------------------------------------------------ boucle
let eqTimer;
export function startEngine() {
  bus.addEventListener('quote', (e) => {
    const sym = e.detail;
    checkOrders(sym);
    checkAlerts(sym);
  });
  clearInterval(eqTimer);
  eqTimer = setInterval(() => {
    const ready = Object.keys(store.state.positions).every((s) => lastPrice(s) != null && fxFor(s) != null);
    if (ready) snapshotEquity(equity());
  }, 30000);
}

export function symbolsInUse() {
  const s = store.state;
  return [
    ...Object.keys(s.positions),
    ...s.orders.filter((o) => o.status === 'open').map((o) => o.symbol),
    ...s.prefs.alerts.map((a) => a.symbol),
  ];
}
