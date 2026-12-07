import { $, esc, fmtPrice, fmtPct, cls, sparkSVG, fmtCompact } from '../util.js';
import { CATALOG, info, display, logoHTML, isCrypto } from '../instruments.js';
import { quotes, cryptoAll, bus, track, cryptoSpark } from '../market.js';

const TABS = [['crypto', 'Crypto'], ['stock', 'Actions'], ['etf', 'ETF'], ['index', 'Indices'], ['fx', 'Forex & matières']];

export function mountMarkets(root) {
  let tab = 'crypto';
  root.innerHTML = `<div class="page">
    <div class="page-head">
      <div><div class="eyebrow">Marchés</div><h1 class="display">Le monde, <span class="dim">en direct.</span></h1></div>
    </div>
    <div class="movers">
      <div class="card"><div class="card-head" style="padding-bottom:8px"><span class="serif-title">Plus fortes hausses</span><span class="eyebrow" style="margin:0">Crypto · 24 h</span></div><div id="gainers"></div></div>
      <div class="card"><div class="card-head" style="padding-bottom:8px"><span class="serif-title">Plus fortes baisses</span><span class="eyebrow" style="margin:0">Crypto · 24 h</span></div><div id="losers"></div></div>
    </div>
    <div class="mk-tabs" id="mkTabs">${TABS.map(([k, l]) => `<button class="chip${k === tab ? ' on' : ''}" data-k="${k}">${l}</button>`).join('')}</div>
    <div class="mk-grid" id="mkGrid"></div>
  </div>`;

  const grid = $('#mkGrid', root);
  const list = () => CATALOG.filter((x) => x.type === tab).map((x) => x.symbol);

  function card(s) {
    const q = quotes.get(s) || {};
    const up = (q.changePct ?? 0) >= 0;
    return `<div class="card mk-card" data-sym="${esc(s)}">
      <div class="mk-top">${logoHTML(s)}<div style="min-width:0"><b>${esc(display(s))}</b><small>${esc(info(s).name)}</small></div></div>
      <div class="mk-price"><span class="p num" data-f="p">${fmtPrice(q.price)}</span><span class="c ${cls(q.changePct)}" data-f="c">${q.price != null ? fmtPct(q.changePct) : ''}</span></div>
      <div data-f="s">${sparkSVG(q.spark, up, s)}</div>
    </div>`;
  }

  function renderGrid() {
    const syms = list();
    track('markets', syms);
    grid.innerHTML = syms.map(card).join('');
    if (tab === 'crypto') syms.forEach(async (s) => { await cryptoSpark(s); updateCard(s, true); });
  }

  function updateCard(s, spark) {
    const el = grid.querySelector(`[data-sym="${CSS.escape(s)}"]`);
    if (!el) return;
    const q = quotes.get(s);
    if (!q) return;
    el.querySelector('[data-f="p"]').textContent = fmtPrice(q.price);
    const c = el.querySelector('[data-f="c"]');
    c.textContent = fmtPct(q.changePct);
    c.className = 'c ' + cls(q.changePct);
    if (spark || !el.dataset.sp) {
      if (q.spark?.length) {
        el.querySelector('[data-f="s"]').innerHTML = sparkSVG(q.spark, (q.changePct ?? 0) >= 0, s);
        el.dataset.sp = '1';
      }
    }
  }

  function renderMovers() {
    const all = [...cryptoAll.values()].filter((x) => x.quoteVolume > 2e7 && !/^(USDC|FDUSD|TUSD|BUSD|DAI|USDP|EUR|AEUR|USD1)USDT$/.test(x.symbol));
    if (!all.length) return;
    all.sort((a, b) => b.changePct - a.changePct);
    const row = (x) => `<div class="mover-row" data-sym="${x.symbol}">${logoHTML(x.symbol)}<div><b>${esc(display(x.symbol))}</b> <span class="muted" style="font-size:11px">Vol. ${fmtCompact(x.quoteVolume)} $</span></div><span class="p">${fmtPrice(x.price)}</span><span class="c ${cls(x.changePct)}">${fmtPct(x.changePct)}</span></div>`;
    $('#gainers', root).innerHTML = all.slice(0, 6).map(row).join('');
    $('#losers', root).innerHTML = all.slice(-6).reverse().map(row).join('');
  }

  root.addEventListener('click', (e) => {
    const t = e.target.closest('#mkTabs [data-k]');
    if (t) {
      tab = t.dataset.k;
      root.querySelectorAll('#mkTabs .chip').forEach((x) => x.classList.toggle('on', x === t));
      renderGrid();
      return;
    }
    const c = e.target.closest('[data-sym]');
    if (c) location.hash = '#/trade/' + encodeURIComponent(c.dataset.sym);
  });

  const onQ = (e) => updateCard(e.detail);
  let lastMov = 0;
  const onAll = () => { const n = Date.now(); if (n - lastMov > 3000) { lastMov = n; renderMovers(); } };
  bus.addEventListener('quote', onQ);
  bus.addEventListener('crypto-all', onAll);
  renderGrid();
  renderMovers();
  $('#gainers', root).innerHTML ||= '<div class="empty">Connexion au flux en direct…</div>';
  $('#losers', root).innerHTML ||= '<div class="empty">Connexion au flux en direct…</div>';
  return () => {
    bus.removeEventListener('quote', onQ);
    bus.removeEventListener('crypto-all', onAll);
  };
}
