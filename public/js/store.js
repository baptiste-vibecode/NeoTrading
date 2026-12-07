// État du compte (portefeuille, ordres, préférences).
// Invité : localStorage. Connecté : Supabase (tables nt_*).
import { SUPABASE_URL, SUPABASE_KEY, DEFAULT_CAPITAL } from './config.js';
import { DEFAULT_WATCHLIST } from './instruments.js';
import { uid } from './util.js';

export const sb = window.supabase?.createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, storageKey: 'nt-auth' },
});

const GUEST_KEY = 'nt_guest_v1';
export const events = new EventTarget();
export const changed = (what = 'all') => events.dispatchEvent(new CustomEvent('change', { detail: what }));

const defaultPrefs = () => ({
  watchlist: DEFAULT_WATCHLIST.slice(),
  alerts: [],
  fee: 0,
  chart: { tf: '1h', type: 'candles', ind: { vol: true, sma20: false, sma50: false, ema20: false, ema200: false, bb: false }, sub: 'none' },
  last: 'BTCUSDT',
});

function blank(capital = DEFAULT_CAPITAL) {
  return { cash: capital, initial: capital, positions: {}, orders: [], equity: [], prefs: defaultPrefs() };
}

export const store = {
  user: null,
  displayName: '',
  state: blank(),
  get remote() { return !!this.user; },
};

function mergePrefs(p) {
  const d = defaultPrefs();
  return { ...d, ...(p || {}), chart: { ...d.chart, ...(p?.chart || {}), ind: { ...d.chart.ind, ...(p?.chart?.ind || {}) } } };
}

// ------------------------------------------------------------------ chargement
export async function load() {
  let session = null;
  try { session = (await sb?.auth.getSession())?.data?.session; } catch {}
  store.user = session?.user || null;
  if (store.user) {
    try {
      await loadRemote();
    } catch (e) {
      console.error(e);
      store.user = null;
      loadGuest();
    }
  } else loadGuest();
  changed();
}

function loadGuest() {
  try {
    const raw = JSON.parse(localStorage.getItem(GUEST_KEY));
    if (raw && typeof raw.cash === 'number') {
      store.state = { ...blank(), ...raw, prefs: mergePrefs(raw.prefs) };
      return;
    }
  } catch {}
  store.state = blank();
  saveGuest();
}

function saveGuest() {
  if (store.user) return;
  try {
    const s = store.state;
    localStorage.setItem(GUEST_KEY, JSON.stringify({ ...s, orders: s.orders.slice(0, 500), equity: s.equity.slice(-2000) }));
  } catch {}
}

async function loadRemote() {
  const uidv = store.user.id;
  let { data: acc, error } = await sb.from('nt_accounts').select('*').eq('user_id', uidv).maybeSingle();
  if (error) throw error;
  if (!acc) {
    const ins = await sb.from('nt_accounts')
      .insert({ user_id: uidv, cash: DEFAULT_CAPITAL, initial_deposit: DEFAULT_CAPITAL, prefs: defaultPrefs(), display_name: store.user.email?.split('@')[0] })
      .select().single();
    if (ins.error) throw ins.error;
    acc = ins.data;
  }
  const [pos, ord, eq] = await Promise.all([
    sb.from('nt_positions').select('*').eq('user_id', uidv),
    sb.from('nt_orders').select('*').eq('user_id', uidv).order('created_at', { ascending: false }).limit(500),
    sb.from('nt_equity').select('ts,equity').eq('user_id', uidv).order('ts', { ascending: false }).limit(2000),
  ]);
  for (const r of [pos, ord, eq]) if (r.error) throw r.error;
  store.displayName = acc.display_name || '';
  store.state = {
    cash: +acc.cash,
    initial: +acc.initial_deposit,
    prefs: mergePrefs(acc.prefs),
    positions: Object.fromEntries(pos.data.map((p) => [p.symbol, { qty: +p.qty, avg: +p.avg_price, name: p.name, opened: Date.parse(p.opened_at) }])),
    orders: ord.data.map(fromRow),
    equity: eq.data.reverse().map((e) => ({ t: Date.parse(e.ts), v: +e.equity })),
  };
}

const fromRow = (o) => ({
  id: o.id, symbol: o.symbol, name: o.name, side: o.side, type: o.type, qty: +o.qty,
  limit: o.limit_price == null ? null : +o.limit_price, status: o.status,
  fill: o.fill_price == null ? null : +o.fill_price, fee: +(o.fee || 0), pnl: o.pnl == null ? null : +o.pnl,
  created: Date.parse(o.created_at), filled: o.filled_at ? Date.parse(o.filled_at) : null,
});
const toRow = (o) => ({
  id: o.id, user_id: store.user.id, symbol: o.symbol, name: o.name, side: o.side, type: o.type, qty: o.qty,
  limit_price: o.limit, status: o.status, fill_price: o.fill, fee: o.fee || 0, pnl: o.pnl,
  created_at: new Date(o.created).toISOString(), filled_at: o.filled ? new Date(o.filled).toISOString() : null,
});

// ------------------------------------------------------------------ persistance
const queue = [];
let flushing = false;
function enqueue(fn) {
  queue.push(fn);
  if (!flushing) flush();
}
async function flush() {
  flushing = true;
  while (queue.length) {
    const fn = queue.shift();
    try {
      const r = await fn();
      if (r?.error) throw r.error;
    } catch (e) {
      console.error('Sync Supabase', e);
      events.dispatchEvent(new CustomEvent('sync-error', { detail: e.message || String(e) }));
    }
  }
  flushing = false;
}

export function saveAccount() {
  if (!store.user) return saveGuest();
  const s = store.state;
  enqueue(() => sb.from('nt_accounts').update({ cash: s.cash, initial_deposit: s.initial, prefs: s.prefs, updated_at: new Date().toISOString() }).eq('user_id', store.user.id));
}

export function savePosition(sym) {
  if (!store.user) return saveGuest();
  const p = store.state.positions[sym];
  if (!p) enqueue(() => sb.from('nt_positions').delete().eq('user_id', store.user.id).eq('symbol', sym));
  else enqueue(() => sb.from('nt_positions').upsert({ user_id: store.user.id, symbol: sym, name: p.name, qty: p.qty, avg_price: p.avg, opened_at: new Date(p.opened || Date.now()).toISOString() }));
}

export function saveOrder(o) {
  if (!store.user) return saveGuest();
  enqueue(() => sb.from('nt_orders').upsert(toRow(o)));
}

let lastEq = 0;
export function snapshotEquity(v, force = false) {
  const now = Date.now();
  const s = store.state;
  if (!isFinite(v) || v <= 0) return;
  if (!force && now - lastEq < 5 * 60 * 1000) return;
  lastEq = now;
  s.equity.push({ t: now, v });
  if (s.equity.length > 3000) s.equity.splice(0, s.equity.length - 3000);
  if (!store.user) return saveGuest();
  enqueue(() => sb.from('nt_equity').insert({ user_id: store.user.id, equity: v }));
}

let prefTimer;
export function savePrefs() {
  clearTimeout(prefTimer);
  prefTimer = setTimeout(saveAccount, 600);
}

// ------------------------------------------------------------------ porte-monnaie
export function deposit(amount) {
  const s = store.state;
  s.cash += amount;
  s.initial += amount;
  saveAccount();
  changed('wallet');
}

export function withdraw(amount) {
  const s = store.state;
  if (amount > s.cash + 1e-9) throw new Error('Liquidités insuffisantes');
  s.cash -= amount;
  s.initial -= amount;
  saveAccount();
  changed('wallet');
}

export async function resetAccount(capital) {
  const prefs = store.state.prefs;
  store.state = { ...blank(capital), prefs: { ...prefs, alerts: [] } };
  if (store.user) {
    const id = store.user.id;
    enqueue(() => sb.from('nt_positions').delete().eq('user_id', id));
    enqueue(() => sb.from('nt_orders').delete().eq('user_id', id));
    enqueue(() => sb.from('nt_equity').delete().eq('user_id', id));
    saveAccount();
  } else saveGuest();
  lastEq = 0;
  changed();
}

// ------------------------------------------------------------------ auth
export async function signIn(email, password) {
  const { error } = await sb.auth.signInWithPassword({ email, password });
  if (error) throw error;
  await load();
}

export async function signUp(email, password) {
  const { data, error } = await sb.auth.signUp({ email, password, options: { emailRedirectTo: location.origin } });
  if (error) throw error;
  if (data.session) await load();
  return !!data.session;
}

export async function signOut() {
  await sb.auth.signOut();
  store.user = null;
  loadGuest();
  changed();
}

export async function setDisplayName(name) {
  store.displayName = name;
  if (store.user) enqueue(() => sb.from('nt_accounts').update({ display_name: name }).eq('user_id', store.user.id));
  changed('account');
}

export function newOrderId() { return uid(); }
