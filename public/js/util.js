export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

export function h(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

export function decimalsFor(p) {
  const a = Math.abs(p);
  if (!isFinite(a) || a === 0) return 2;
  if (a >= 1000) return 2;
  if (a >= 10) return 2;
  if (a >= 1) return 3;
  if (a >= 0.1) return 4;
  if (a >= 0.001) return 5;
  if (a >= 0.00001) return 7;
  return 9;
}

const nfCache = new Map();
function nf(min, max) {
  const k = min + ':' + max;
  if (!nfCache.has(k))
    nfCache.set(k, new Intl.NumberFormat('fr-FR', { minimumFractionDigits: min, maximumFractionDigits: max }));
  return nfCache.get(k);
}

export function fmtPrice(p, d) {
  if (p == null || !isFinite(p)) return '—';
  const dd = d ?? decimalsFor(p);
  return nf(dd, dd).format(p);
}

export function fmtNum(v, max = 2, min = 0) {
  if (v == null || !isFinite(v)) return '—';
  return nf(min, max).format(v);
}

export function fmtQty(q) {
  if (q == null || !isFinite(q)) return '—';
  const a = Math.abs(q);
  const d = a >= 1000 ? 2 : a >= 1 ? 4 : 8;
  return nf(0, d).format(q);
}

export const CUR = { USD: '$', EUR: '€', GBP: '£', GBp: 'p', JPY: '¥', CHF: 'CHF', CAD: 'C$', USDT: '$' };
export const curSym = (c) => CUR[c] ?? c ?? '$';

export function fmtMoney(v, d = 2) {
  if (v == null || !isFinite(v)) return '—';
  return nf(d, d).format(v) + ' $';
}

export function fmtSigned(v, d = 2, suffix = ' $') {
  if (v == null || !isFinite(v)) return '—';
  if (Math.abs(v) < 0.5 / 10 ** d) v = 0;
  const s = v > 0 ? '+' : v < 0 ? '−' : '';
  return s + nf(d, d).format(Math.abs(v)) + suffix;
}

export function fmtPct(v, d = 2) {
  if (v == null || !isFinite(v)) return '—';
  if (Math.abs(v) < 0.5 / 10 ** d) v = 0;
  const s = v > 0 ? '+' : v < 0 ? '−' : '';
  return s + nf(d, d).format(Math.abs(v)) + ' %';
}

const compact = new Intl.NumberFormat('fr-FR', { notation: 'compact', maximumFractionDigits: 2 });
export const fmtCompact = (v) => (v == null || !isFinite(v) ? '—' : compact.format(v));

export const cls = (v) => (v > 0 ? 'up' : v < 0 ? 'down' : '');

export function fmtDate(ts) {
  const d = new Date(ts);
  return d.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' }) + ' ' +
    d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

export function debounce(fn, ms) {
  let t;
  return (...a) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...a), ms);
  };
}

export const uid = () =>
  (crypto.randomUUID ? crypto.randomUUID() : 'id-' + Math.random().toString(36).slice(2) + Date.now().toString(36));

export function parseNum(s) {
  if (typeof s === 'number') return s;
  const v = parseFloat(String(s || '').replace(/\s/g, '').replace(',', '.'));
  return isFinite(v) ? v : NaN;
}

export function flash(el, dir) {
  if (!el || !dir) return;
  el.classList.remove('flash-up', 'flash-down');
  void el.offsetWidth;
  el.classList.add(dir > 0 ? 'flash-up' : 'flash-down');
}

export function sparkPath(values, w = 200, h = 44, pad = 2) {
  const v = (values || []).filter((x) => x != null && isFinite(x));
  if (v.length < 2) return { line: '', area: '' };
  const min = Math.min(...v), max = Math.max(...v);
  const span = max - min || 1;
  const step = (w - pad * 2) / (v.length - 1);
  const pts = v.map((y, i) => [pad + i * step, pad + (h - pad * 2) * (1 - (y - min) / span)]);
  const line = 'M' + pts.map((p) => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' L');
  const area = line + ` L${pts.at(-1)[0].toFixed(1)} ${h} L${pts[0][0].toFixed(1)} ${h} Z`;
  return { line, area };
}

export function sparkSVG(values, up, id) {
  const { line, area } = sparkPath(values);
  if (!line) return '<svg class="spark" viewBox="0 0 200 44"></svg>';
  const c = up ? 'var(--up)' : 'var(--down)';
  const gid = 'g' + (id || Math.random().toString(36).slice(2)).replace(/[^a-z0-9]/gi, '');
  return `<svg class="spark" viewBox="0 0 200 44" preserveAspectRatio="none">
    <defs><linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${up ? '#2ee6a6' : '#ff4f6d'}" stop-opacity=".22"/>
      <stop offset="1" stop-color="${up ? '#2ee6a6' : '#ff4f6d'}" stop-opacity="0"/>
    </linearGradient></defs>
    <path d="${area}" fill="url(#${gid})"/>
    <path d="${line}" fill="none" stroke="${c}" stroke-width="1.4" vector-effect="non-scaling-stroke"/>
  </svg>`;
}
