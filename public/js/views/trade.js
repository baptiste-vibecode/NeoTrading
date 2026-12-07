import { $, $$, esc, fmtPrice, fmtPct, fmtSigned, fmtMoney, fmtQty, fmtCompact, fmtDate, cls, flash, parseNum, decimalsFor, curSym } from '../util.js';
import { info, display, logoHTML, isCrypto, TYPE_LABEL } from '../instruments.js';
import { quotes, bus, track, untrack, setActive, getCandles, streamKlines, TF, isOpen, tzShift, fxRate } from '../market.js';
import { store, events, savePrefs, changed } from '../store.js';
import { submitOrder, cancelOrder, closePosition, positionStats, lastPrice, fxFor, unrealized, addAlert, removeAlert, equity } from '../trading.js';
import { TradeChart, INDICATORS, SUBS, TYPES } from '../chart.js';
import { toast, openModal, menu, closeMenu, ICON, confirmDialog } from '../ui.js';
import { openSearch } from './search.js';

const nat = (sym) => { const c = quotes.get(sym)?.currency; return c && c !== 'USD' && !isCrypto(sym) ? ' ' + curSym(c) : ''; };
const WL_TABS = [['all', 'Tout'], ['crypto', 'Crypto'], ['stock', 'Actions'], ['etf', 'ETF'], ['index', 'Indices'], ['fx', 'Forex']];

export function mountTrade(root, symbol) {
  const prefs = store.state.prefs;
  symbol = symbol || prefs.last || 'BTCUSDT';
  if (prefs.last !== symbol) { prefs.last = symbol; savePrefs(); }

  root.innerHTML = `
  <div class="trade">
    <aside class="col-left panel">
      <div class="section-title"><span class="serif-title">Liste de suivi</span>
        <button class="icon-btn" id="wlAdd" title="Ajouter un actif">${ICON.plus}</button></div>
      <div class="wl-tabs" id="wlTabs">${WL_TABS.map(([k, l]) => `<button class="chip${k === 'all' ? ' on' : ''}" data-k="${k}">${l}</button>`).join('')}</div>
      <ul class="wl" id="wl"></ul>
    </aside>

    <section class="col-mid">
      <div class="sym-head" id="symHead"></div>
      <div class="chart-toolbar">
        <div class="seg" id="tfSeg">${Object.entries(TF).map(([k, v]) => `<button data-tf="${k}">${v.label}</button>`).join('')}</div>
        <span class="tb-sep"></span>
        <button class="dropdown-btn" id="typeBtn">${ICON.chart}<span></span>${ICON.chev}</button>
        <button class="dropdown-btn" id="indBtn">${ICON.layers}<span>Indicateurs</span>${ICON.chev}</button>
        <button class="dropdown-btn" id="subBtn"><span>Oscillateur</span>${ICON.chev}</button>
        <span class="tb-sep"></span>
        <button class="icon-btn" id="fitBtn" title="Recentrer">${ICON.fit}</button>
        <button class="icon-btn" id="shotBtn" title="Capture du graphique">${ICON.shot}</button>
      </div>
      <div class="chart-wrap">
        <div class="chart-main" id="chartMain"></div>
        <div class="chart-legend" id="legend"></div>
        <div class="chart-loading" id="chartLoading"><div class="bar"></div></div>
        <div class="chart-error" id="chartError" hidden></div>
      </div>
      <div class="chart-sub" hidden><div id="chartSub" style="position:absolute;inset:0"></div><div class="sub-legend" id="subLegend"></div></div>
      <div class="bottom">
        <div class="tabs" id="bTabs">
          <button data-t="pos" class="on">Positions<span class="count" id="cPos"></span></button>
          <button data-t="ord">Ordres en attente<span class="count" id="cOrd"></span></button>
          <button data-t="hist">Historique</button>
          <div class="tabs-right"><span>Liquidités <b id="bCash"></b></span><span>P&amp;L latent <b id="bUpnl"></b></span></div>
        </div>
        <div class="tab-body" id="bBody"></div>
      </div>
    </section>

    <aside class="col-right panel" id="ticket"></aside>
  </div>`;

  const cleanup = [];
  let wlTab = 'all';
  let bTab = 'pos';

  // ------------------------------------------------------------- watchlist
  const wlEl = $('#wl', root);
  function renderWatchlist() {
    const list = prefs.watchlist.filter((s) => wlTab === 'all' || info(s).type === wlTab);
    wlEl.innerHTML = list.length ? list.map((s) => {
      const q = quotes.get(s);
      return `<li class="wl-row${s === symbol ? ' active' : ''}" data-sym="${esc(s)}">
        ${logoHTML(s)}
        <div style="min-width:0"><div class="wl-sym">${esc(display(s))}</div><div class="wl-name">${esc(info(s).name)}</div></div>
        <div><div class="wl-price" data-f="p">${q ? fmtPrice(q.price) : '—'}</div><div class="wl-chg ${cls(q?.changePct)}" data-f="c">${q ? fmtPct(q.changePct) : ''}</div></div>
        <button class="wl-remove" data-rm title="Retirer">×</button>
      </li>`;
    }).join('') : `<li class="empty"><em>Rien ici</em>Ajoute des actifs avec +</li>`;
  }
  wlEl.addEventListener('click', (e) => {
    const row = e.target.closest('.wl-row');
    if (!row) return;
    const s = row.dataset.sym;
    if (e.target.closest('[data-rm]')) {
      prefs.watchlist = prefs.watchlist.filter((x) => x !== s);
      savePrefs();
      renderWatchlist();
      track('watchlist', prefs.watchlist);
      renderHead();
      return;
    }
    location.hash = '#/trade/' + encodeURIComponent(s);
  });
  $('#wlTabs', root).addEventListener('click', (e) => {
    const b = e.target.closest('[data-k]');
    if (!b) return;
    wlTab = b.dataset.k;
    $$('#wlTabs .chip', root).forEach((x) => x.classList.toggle('on', x === b));
    renderWatchlist();
  });
  $('#wlAdd', root).onclick = () =>
    openSearch({
      title: 'Ajouter à la liste',
      onPick: (s) => {
        if (!prefs.watchlist.includes(s)) prefs.watchlist.push(s);
        savePrefs();
        track('watchlist', prefs.watchlist);
        renderWatchlist();
        renderHead();
        toast('Ajouté à ta liste', display(s), 'ok');
      },
    });

  // ------------------------------------------------------------- en-tête symbole
  const head = $('#symHead', root);
  function renderHead() {
    const i = info(symbol);
    const q = quotes.get(symbol) || {};
    const inWl = prefs.watchlist.includes(symbol);
    const alerts = prefs.alerts.filter((a) => a.symbol === symbol).length;
    const live = isOpen(symbol);
    head.innerHTML = `
      <div class="sym-id">
        ${logoHTML(symbol, 'lg')}
        <div class="sym-title">
          <h1>${esc(display(symbol))} <span class="tag">${TYPE_LABEL[i.type] || 'Actif'}</span></h1>
          <div class="sub"><span>${esc(q.name || i.name)}</span><span>·</span><span>${esc(q.exchange || (isCrypto(symbol) ? 'Binance' : ''))}</span>
            <span class="live${live ? '' : ' closed'}"><i></i>${live ? 'EN DIRECT' : 'MARCHÉ FERMÉ'}</span></div>
        </div>
        <div class="sym-actions">
          <button class="icon-btn${inWl ? ' on' : ''}" id="starBtn" title="${inWl ? 'Retirer de la liste' : 'Ajouter à la liste'}">${ICON.star}</button>
          <button class="icon-btn${alerts ? ' on' : ''}" id="bellBtn" title="Alertes de prix">${ICON.bell}</button>
        </div>
      </div>
      <div class="sym-price">
        <div class="big-price num" id="bigPrice">${fmtPrice(q.price)}<span class="cur">${esc(q.currency === 'USD' || isCrypto(symbol) ? 'USD' : q.currency || '')}</span></div>
        <div class="big-chg ${cls(q.changePct)}" id="bigChg">${q.price != null ? fmtSigned(q.change, decimalsFor(q.price), '') + ' · ' + fmtPct(q.changePct) : ''}</div>
      </div>
      <div class="sym-stats" id="symStats">${statsHTML(q)}</div>
`;
    $('#starBtn', head).onclick = () => {
      if (prefs.watchlist.includes(symbol)) prefs.watchlist = prefs.watchlist.filter((x) => x !== symbol);
      else prefs.watchlist.unshift(symbol);
      savePrefs();
      track('watchlist', prefs.watchlist);
      renderHead();
      renderWatchlist();
    };
    $('#bellBtn', head).onclick = alertModal;
  }
  const statsHTML = (q) => {
    const crypto = isCrypto(symbol);
    return `<div class="stat"><span>${crypto ? 'Haut 24h' : 'Haut jour'}</span><span>${fmtPrice(q.high)}</span></div>
      <div class="stat"><span>${crypto ? 'Bas 24h' : 'Bas jour'}</span><span>${fmtPrice(q.low)}</span></div>
      <div class="stat"><span>${crypto ? 'Volume 24h' : 'Volume'}</span><span>${fmtCompact(crypto ? q.quoteVolume : q.volume)}${crypto ? ' $' : ''}</span></div>`;
  };
  let lastHeadPrice = null;
  function tickHead() {
    const q = quotes.get(symbol);
    if (!q) return;
    const bp = $('#bigPrice', head);
    if (!bp) return renderHead();
    bp.firstChild.nodeValue = fmtPrice(q.price);
    if (lastHeadPrice != null && q.price !== lastHeadPrice) flash(bp, q.price - lastHeadPrice);
    lastHeadPrice = q.price;
    const bc = $('#bigChg', head);
    bc.className = 'big-chg ' + cls(q.changePct);
    bc.textContent = fmtSigned(q.change, decimalsFor(q.price), '') + ' · ' + fmtPct(q.changePct);
    $('#symStats', head).innerHTML = statsHTML(q);
    document.title = `${display(symbol)} ${fmtPrice(q.price)} · NeoTrading`;
  }

  function alertModal() {
    const p = lastPrice(symbol);
    const list = () => prefs.alerts.filter((a) => a.symbol === symbol);
    openModal(`<h2>Alerte de prix</h2><p class="lead">Tu seras prévenu quand ${esc(display(symbol))} touchera ce prix (pendant que NeoTrading est ouvert).</p>
      <div class="field"><label>Prix cible <span>actuel ${fmtPrice(p)}</span></label><div class="input"><input id="alP" inputmode="decimal" value="${p != null ? p.toFixed(decimalsFor(p)) : ''}"></div></div>
      <div id="alList"></div>
      <div class="row"><button class="btn btn-ghost" data-x>Fermer</button><button class="btn btn-accent" data-ok>Créer l'alerte</button></div>`,
      (m, close) => {
        const draw = () => {
          const l = list();
          m.querySelector('#alList').innerHTML = l.length ? `<div class="summary" style="margin-top:8px">${l.map((a) => `<div><span>${a.dir === 'above' ? 'Au-dessus de' : 'En dessous de'}</span><b>${fmtPrice(a.price)} <button class="mini-btn danger" data-del="${a.id}" style="margin-left:8px">Suppr.</button></b></div>`).join('')}</div>` : '';
        };
        draw();
        m.addEventListener('click', (e) => {
          const d = e.target.closest('[data-del]');
          if (d) { removeAlert(d.dataset.del); draw(); renderHead(); applyLines(); }
        });
        m.querySelector('[data-x]').onclick = close;
        m.querySelector('[data-ok]').onclick = () => {
          const v = parseNum(m.querySelector('#alP').value);
          if (!(v > 0)) return;
          addAlert(symbol, v);
          toast('Alerte créée', `${display(symbol)} à ${fmtPrice(v)}`, 'ok');
          renderHead(); applyLines(); draw();
        };
      });
  }

  // ------------------------------------------------------------- graphique
  const chart = new TradeChart({ main: $('#chartMain', root), sub: $('#chartSub', root), legend: $('#legend', root), subLegend: $('#subLegend', root) });
  cleanup.push(() => chart.destroy());
  const cp = prefs.chart;
  chart.type = cp.type;
  chart.ind = { ...cp.ind };
  let stopStream = () => {};
  let loadToken = 0, loadingMore = false, noMore = false;

  function syncToolbar() {
    $$('#tfSeg button', root).forEach((b) => b.classList.toggle('on', b.dataset.tf === cp.tf));
    $('#typeBtn span', root).textContent = TYPES[cp.type];
    $('#subBtn span', root).textContent = cp.sub === 'none' ? 'Oscillateur' : SUBS[cp.sub];
    const n = Object.entries(cp.ind).filter(([, v]) => v).length;
    $('#indBtn span', root).textContent = n ? `Indicateurs · ${n}` : 'Indicateurs';
  }

  async function loadChart() {
    const token = ++loadToken;
    stopStream();
    noMore = false;
    $('#chartLoading', root).hidden = false;
    $('#chartError', root).hidden = true;
    try {
      const candles = await getCandles(symbol, cp.tf);
      if (token !== loadToken) return;
      if (!candles.length) throw new Error('Aucune donnée pour cette période');
      chart.setTimeVisible(TF[cp.tf].sec < 86400);
      chart.setData(candles);
      chart.setSub(cp.sub);
      applyMarkers();
      applyLines();
      renderHead();
      if (isCrypto(symbol)) stopStream = streamKlines(symbol, cp.tf, (bar) => token === loadToken && chart.update(bar));
    } catch (e) {
      if (token !== loadToken) return;
      const el = $('#chartError', root);
      el.innerHTML = `<div><em>Graphique indisponible</em>${esc(e.message || e)}</div>`;
      el.hidden = false;
    } finally {
      if (token === loadToken) $('#chartLoading', root).hidden = true;
    }
  }

  chart.onNeedMore = async () => {
    if (!isCrypto(symbol) || loadingMore || noMore || !chart.data.length) return;
    loadingMore = true;
    try {
      const end = (chart.data[0].time - tzShift()) * 1000 - 1;
      const older = await getCandles(symbol, cp.tf, end);
      if (older.length < 2) noMore = true;
      chart.prepend(older);
    } catch { noMore = true; }
    loadingMore = false;
  };

  function applyMarkers() {
    chart.setMarkers(store.state.orders.filter((o) => o.symbol === symbol && o.status === 'filled' && o.filled));
  }
  function applyLines() {
    const lines = [];
    const p = store.state.positions[symbol];
    if (p) lines.push({ price: p.avg, color: '#9a8cff', title: 'PRU', style: 2 });
    for (const o of store.state.orders) {
      if (o.symbol !== symbol || o.status !== 'open') continue;
      const lbl = o.type === 'stop' ? (o.side === 'sell' ? 'Stop loss' : 'Stop achat') : o.side === 'sell' ? (o.bracket ? 'Take profit' : 'Limite vente') : 'Limite achat';
      lines.push({ price: o.limit, color: o.side === 'buy' ? '#2ee6a6' : '#ff4f6d', title: `${lbl} ${fmtQty(o.qty)}`, style: 1 });
    }
    for (const a of prefs.alerts) if (a.symbol === symbol) lines.push({ price: a.price, color: '#f5c26b', title: 'Alerte', style: 3 });
    chart.setLines(lines);
  }

  $('#tfSeg', root).addEventListener('click', (e) => {
    const b = e.target.closest('[data-tf]');
    if (!b || b.dataset.tf === cp.tf) return;
    cp.tf = b.dataset.tf;
    savePrefs(); syncToolbar(); loadChart();
  });
  $('#typeBtn', root).onclick = (e) =>
    menu(e.currentTarget, `<div class="mh">Type de graphique</div>${Object.entries(TYPES).map(([k, v]) => `<button class="mi" data-k="${k}">${v}${k === cp.type ? ' <span style="margin-left:auto;color:var(--accent)">●</span>' : ''}</button>`).join('')}`, (m) => {
      m.onclick = (ev) => {
        const b = ev.target.closest('[data-k]');
        if (!b) return;
        cp.type = b.dataset.k; chart.setType(cp.type); savePrefs(); syncToolbar(); closeMenu();
      };
    });
  $('#indBtn', root).onclick = (e) =>
    menu(e.currentTarget, `<div class="mh">Superposés au graphique</div>${Object.entries(INDICATORS).map(([k, v]) => `<label><input type="checkbox" data-k="${k}" ${cp.ind[k] ? 'checked' : ''}>${v.label}<i class="swatch" style="background:${v.color}"></i></label>`).join('')}`, (m) => {
      m.onchange = (ev) => {
        const k = ev.target.dataset.k;
        cp.ind[k] = ev.target.checked;
        chart.setIndicators(cp.ind); savePrefs(); syncToolbar();
      };
    });
  $('#subBtn', root).onclick = (e) =>
    menu(e.currentTarget, `<div class="mh">Panneau inférieur</div>${Object.entries(SUBS).map(([k, v]) => `<button class="mi" data-k="${k}">${v}${k === cp.sub ? ' <span style="margin-left:auto;color:var(--accent)">●</span>' : ''}</button>`).join('')}`, (m) => {
      m.onclick = (ev) => {
        const b = ev.target.closest('[data-k]');
        if (!b) return;
        cp.sub = b.dataset.k; chart.setSub(cp.sub); savePrefs(); syncToolbar(); closeMenu();
      };
    });
  $('#fitBtn', root).onclick = () => {
    const n = chart.data.length;
    chart.chart.timeScale().setVisibleLogicalRange({ from: Math.max(0, n - 140), to: n + 6 });
    chart.chart.priceScale('right').applyOptions({ autoScale: true });
  };
  $('#shotBtn', root).onclick = () => {
    try {
      const c = chart.chart.takeScreenshot();
      const a = document.createElement('a');
      a.download = `NeoTrading-${display(symbol).replace('/', '-')}-${cp.tf}.png`;
      a.href = c.toDataURL('image/png');
      a.click();
    } catch {}
  };

  // ------------------------------------------------------------- ticket d'ordre
  const T = { side: 'buy', type: 'market', unit: 'qty', qty: '', amount: '', price: '', sltp: false, sl: '', tp: '' };
  const ticket = $('#ticket', root);

  function renderTicket() {
    const i = info(symbol);
    const pos = store.state.positions[symbol];
    const q = quotes.get(symbol);
    const cs = curSym(q?.currency || 'USD');
    const base = i.type === 'crypto' ? i.short : display(symbol);
    ticket.innerHTML = `
      <div class="section-title"><span class="serif-title">Passer un ordre</span><span class="live${isOpen(symbol) ? '' : ' closed'}"><i></i></span></div>
      <div class="ticket">
        <div class="side-switch">
          <button class="buy${T.side === 'buy' ? ' on' : ''}" data-side="buy">Acheter</button>
          <button class="sell${T.side === 'sell' ? ' on' : ''}" data-side="sell">Vendre</button>
        </div>
        <div class="seg" id="otype" style="width:100%">
          ${[['market', 'Marché'], ['limit', 'Limite'], ['stop', 'Stop']].map(([k, l]) => `<button style="flex:1" data-type="${k}" class="${T.type === k ? 'on' : ''}">${l}</button>`).join('')}
        </div>
        ${T.type !== 'market' ? `<div class="field"><label>${T.type === 'limit' ? 'Prix limite' : 'Prix de déclenchement'} <span data-useprice style="cursor:pointer">Cours actuel</span></label>
          <div class="input"><input id="tPrice" inputmode="decimal" placeholder="0" value="${esc(T.price)}"><span class="unit">${esc(cs)}</span></div></div>` : ''}
        <div class="field">
          <label>${T.unit === 'qty' ? 'Quantité' : 'Montant'} <span>${pos ? `Détenu : ${fmtQty(pos.qty)}` : ''}</span></label>
          <div class="input">
            <input id="tQty" inputmode="decimal" placeholder="0" value="${esc(T.unit === 'qty' ? T.qty : T.amount)}">
            <button class="unit-btn" id="tUnit" title="Changer d'unité">${T.unit === 'qty' ? esc(base) : 'USD'}</button>
          </div>
        </div>
        <div class="pct-row">${[10, 25, 50, 75, 100].map((p) => `<button data-pct="${p}">${p === 100 ? 'Max' : p + '%'}</button>`).join('')}</div>
        <input type="range" class="range" id="tRange" min="0" max="100" step="1" value="0">
        ${T.side === 'buy' ? `
        <div class="toggle-row"><span>Stop loss / Take profit</span><button class="switch${T.sltp ? ' on' : ''}" id="tSltp" aria-label="Activer stop loss et take profit"></button></div>
        ${T.sltp ? `<div class="sltp">
          <div class="field"><label>Stop loss</label><div class="input"><input id="tSl" inputmode="decimal" placeholder="—" value="${esc(T.sl)}"></div></div>
          <div class="field"><label>Take profit</label><div class="input"><input id="tTp" inputmode="decimal" placeholder="—" value="${esc(T.tp)}"></div></div>
        </div>` : ''}` : ''}
        <div class="summary" id="tSum"></div>
        <button class="cta ${T.side}" id="tGo">${T.side === 'buy' ? 'Acheter' : 'Vendre'} ${esc(base)}</button>
        ${pos ? `<div class="holding"><span>Ta position</span><b>${fmtQty(pos.qty)} · PRU ${fmtPrice(pos.avg)}</b></div>` : ''}
        <div class="ticket-note">Argent fictif · cours réels ${isCrypto(symbol) ? 'en temps réel (Binance)' : '(Yahoo Finance)'}</div>
      </div>`;
    bindTicket();
    updateSummary();
  }

  function calc() {
    const s = store.state;
    const mkt = lastPrice(symbol);
    const r = fxFor(symbol) ?? null;
    const px = T.type === 'market' ? mkt : parseNum(T.price);
    let qty = NaN;
    if (T.unit === 'qty') qty = parseNum(T.qty);
    else {
      const usd = parseNum(T.amount);
      if (px > 0 && r) qty = usd / (px * r);
    }
    const notional = qty > 0 && px > 0 && r ? qty * px * r : NaN;
    const fee = isFinite(notional) ? notional * (s.prefs.fee || 0) / 100 : 0;
    return { mkt, px, qty, notional, fee, r };
  }

  function updateSummary() {
    const sum = $('#tSum', ticket);
    if (!sum) return;
    const s = store.state;
    const { px, qty, notional, fee, r } = calc();
    const total = T.side === 'buy' ? notional + fee : notional - fee;
    const after = T.side === 'buy' ? s.cash - total : s.cash + total;
    const q = quotes.get(symbol);
    const native = q?.currency && q.currency !== 'USD' && !isCrypto(symbol);
    sum.innerHTML = `
      <div><span>Prix ${T.type === 'market' ? 'estimé' : 'visé'}</span><b>${fmtPrice(px)} ${esc(curSym(q?.currency || 'USD'))}</b></div>
      <div><span>Quantité</span><b>${qty > 0 ? fmtQty(qty) : '—'}</b></div>
      ${native ? `<div><span>Taux ${esc(q.currency)}/USD</span><b>${r ? r.toFixed(4) : '…'}</b></div>` : ''}
      <div><span>Frais (${(s.prefs.fee || 0).toLocaleString('fr-FR')} %)</span><b>${fmtMoney(fee)}</b></div>
      <div><span>Liquidités après</span><b class="${after < 0 ? 'down' : ''}">${isFinite(after) ? fmtMoney(after) : fmtMoney(s.cash)}</b></div>
      <div class="total"><span>${T.side === 'buy' ? 'Coût total' : 'Montant reçu'}</span><b>${isFinite(total) ? fmtMoney(total) : '—'}</b></div>`;
    const go = $('#tGo', ticket);
    go.disabled = !(qty > 0) || (T.side === 'buy' && T.type === 'market' && after < -1e-6);
  }

  function setPct(p) {
    const s = store.state;
    const { px, r } = calc();
    let qty;
    if (T.side === 'buy') {
      if (!(px > 0) || !r) return;
      const feeK = 1 + (s.prefs.fee || 0) / 100;
      qty = (s.cash * p / 100) / (px * r * feeK);
    } else {
      qty = (store.state.positions[symbol]?.qty || 0) * p / 100;
    }
    if (!(qty > 0)) { T.qty = ''; T.amount = ''; }
    else if (T.unit === 'qty') T.qty = String(+qty.toPrecision(8));
    else T.amount = (qty * px * r).toFixed(2);
    const inp = $('#tQty', ticket);
    inp.value = T.unit === 'qty' ? T.qty : T.amount;
    updateRange(p);
    updateSummary();
  }
  function updateRange(p) {
    const rg = $('#tRange', ticket);
    if (!rg) return;
    if (p == null) {
      const s = store.state;
      const { qty, notional } = calc();
      p = T.side === 'buy' ? (s.cash ? (notional / s.cash) * 100 : 0) : (store.state.positions[symbol]?.qty ? (qty / store.state.positions[symbol].qty) * 100 : 0);
    }
    p = Math.max(0, Math.min(100, p || 0));
    rg.value = p;
    rg.style.setProperty('--p', p + '%');
  }

  function bindTicket() {
    ticket.querySelectorAll('[data-side]').forEach((b) => (b.onclick = () => { T.side = b.dataset.side; T.qty = T.amount = ''; renderTicket(); }));
    ticket.querySelectorAll('[data-type]').forEach((b) => (b.onclick = () => {
      T.type = b.dataset.type;
      if (T.type !== 'market' && !T.price) { const p = lastPrice(symbol); if (p) T.price = p.toFixed(decimalsFor(p)); }
      renderTicket();
    }));
    const tp = $('#tPrice', ticket);
    if (tp) tp.oninput = () => { T.price = tp.value; updateSummary(); };
    const up = ticket.querySelector('[data-useprice]');
    if (up) up.onclick = () => { const p = lastPrice(symbol); if (p) { T.price = p.toFixed(decimalsFor(p)); tp.value = T.price; updateSummary(); } };
    const tq = $('#tQty', ticket);
    tq.oninput = () => { if (T.unit === 'qty') T.qty = tq.value; else T.amount = tq.value; updateRange(); updateSummary(); };
    $('#tUnit', ticket).onclick = () => {
      const { qty, notional } = calc();
      if (T.unit === 'qty') { T.unit = 'usd'; T.amount = isFinite(notional) ? notional.toFixed(2) : ''; }
      else { T.unit = 'qty'; T.qty = qty > 0 ? String(+qty.toPrecision(8)) : ''; }
      renderTicket();
    };
    ticket.querySelectorAll('[data-pct]').forEach((b) => (b.onclick = () => setPct(+b.dataset.pct)));
    $('#tRange', ticket).oninput = (e) => setPct(+e.target.value);
    const sw = $('#tSltp', ticket);
    if (sw) sw.onclick = () => {
      T.sltp = !T.sltp;
      const p = lastPrice(symbol);
      if (T.sltp && p && !T.sl) { const d = decimalsFor(p); T.sl = (p * 0.95).toFixed(d); T.tp = (p * 1.1).toFixed(d); }
      renderTicket();
    };
    const sl = $('#tSl', ticket), tpi = $('#tTp', ticket);
    if (sl) sl.oninput = () => (T.sl = sl.value);
    if (tpi) tpi.oninput = () => (T.tp = tpi.value);
    $('#tGo', ticket).onclick = () => {
      const { qty, px } = calc();
      try {
        const sl = T.sltp ? parseNum(T.sl) : null, tp = T.sltp ? parseNum(T.tp) : null;
        if (T.sltp && T.side === 'buy') {
          const ref = px || lastPrice(symbol);
          if (sl > 0 && sl >= ref) throw Object.assign(new Error('Le stop loss doit être sous le prix d\'achat'), { user: true });
          if (tp > 0 && tp <= ref) throw Object.assign(new Error('Le take profit doit être au-dessus du prix d\'achat'), { user: true });
        }
        submitOrder({ symbol, side: T.side, type: T.type, qty, limit: T.type === 'market' ? null : parseNum(T.price), sl, tp });
        T.qty = T.amount = '';
        renderTicket();
      } catch (e) {
        toast('Ordre refusé', e.message, 'err');
      }
    };
  }

  // ------------------------------------------------------------- panneau du bas
  const bBody = $('#bBody', root);
  $('#bTabs', root).addEventListener('click', (e) => {
    const b = e.target.closest('[data-t]');
    if (!b) return;
    bTab = b.dataset.t;
    $$('#bTabs [data-t]', root).forEach((x) => x.classList.toggle('on', x === b));
    renderBottom();
  });

  function renderBottom() {
    const s = store.state;
    const open = s.orders.filter((o) => o.status === 'open');
    $('#cPos', root).textContent = Object.keys(s.positions).length || '';
    $('#cOrd', root).textContent = open.length || '';
    $('#bCash', root).textContent = fmtMoney(s.cash);
    const u = unrealized();
    const bu = $('#bUpnl', root);
    bu.textContent = fmtSigned(u);
    bu.className = cls(u);

    if (bTab === 'pos') {
      const rows = Object.keys(s.positions).map(positionStats).filter(Boolean).sort((a, b) => b.value - a.value);
      bBody.innerHTML = rows.length ? `<table class="grid"><thead><tr><th>Actif</th><th>Quantité</th><th>PRU</th><th>Cours</th><th>Valeur</th><th>P&amp;L</th><th>P&amp;L %</th><th></th></tr></thead><tbody>
        ${rows.map((p) => `<tr class="click" data-sym="${esc(p.symbol)}">
          <td><div class="cell-asset">${logoHTML(p.symbol)}<div><b>${esc(display(p.symbol))}</b><small>${esc(info(p.symbol).name)}</small></div></div></td>
          <td>${fmtQty(p.qty)}</td><td>${fmtPrice(p.avg)}${nat(p.symbol)}</td><td data-live="${esc(p.symbol)}">${fmtPrice(p.price)}${nat(p.symbol)}</td>
          <td>${fmtMoney(p.value)}</td><td class="${cls(p.pnl)}">${fmtSigned(p.pnl)}</td><td class="${cls(p.pnl)}">${fmtPct(p.pnlPct)}</td>
          <td><button class="mini-btn danger" data-close="${esc(p.symbol)}">Clôturer</button></td></tr>`).join('')}
        </tbody></table>` : `<div class="empty"><em>Aucune position ouverte</em>Choisis un actif et passe ton premier ordre.</div>`;
    } else if (bTab === 'ord') {
      bBody.innerHTML = open.length ? `<table class="grid"><thead><tr><th>Actif</th><th>Sens</th><th>Type</th><th>Quantité</th><th>Prix</th><th>Cours</th><th>Créé</th><th></th></tr></thead><tbody>
        ${open.map((o) => `<tr class="click" data-sym="${esc(o.symbol)}">
          <td><div class="cell-asset">${logoHTML(o.symbol)}<b>${esc(display(o.symbol))}</b></div></td>
          <td><span class="side ${o.side}">${o.side === 'buy' ? 'ACHAT' : 'VENTE'}</span></td>
          <td class="txt">${o.type === 'limit' ? (o.bracket ? 'Take profit' : 'Limite') : o.side === 'sell' && o.bracket ? 'Stop loss' : 'Stop'}</td>
          <td>${fmtQty(o.qty)}</td><td>${fmtPrice(o.limit)}</td><td>${fmtPrice(lastPrice(o.symbol))}</td><td class="txt">${fmtDate(o.created)}</td>
          <td><button class="mini-btn danger" data-cancel="${o.id}">Annuler</button></td></tr>`).join('')}
        </tbody></table>` : `<div class="empty"><em>Aucun ordre en attente</em>Les ordres limite et stop s'afficheront ici.</div>`;
    } else {
      const hist = s.orders.filter((o) => o.status !== 'open').slice(0, 200);
      bBody.innerHTML = hist.length ? `<table class="grid"><thead><tr><th>Date</th><th>Actif</th><th>Sens</th><th>Type</th><th>Quantité</th><th>Prix</th><th>Total</th><th>P&amp;L réalisé</th><th>Statut</th></tr></thead><tbody>
        ${hist.map((o) => `<tr class="click" data-sym="${esc(o.symbol)}">
          <td class="txt">${fmtDate(o.filled || o.created)}</td>
          <td><div class="cell-asset">${logoHTML(o.symbol)}<b>${esc(display(o.symbol))}</b></div></td>
          <td><span class="side ${o.side}">${o.side === 'buy' ? 'ACHAT' : 'VENTE'}</span></td>
          <td class="txt">${{ market: 'Marché', limit: 'Limite', stop: 'Stop' }[o.type]}</td>
          <td>${fmtQty(o.qty)}</td><td>${o.fill != null ? fmtPrice(o.fill) : fmtPrice(o.limit)}</td>
          <td>${o.fill != null ? fmtMoney(o.qty * o.fill * (fxFor(o.symbol) ?? 1)) : '—'}</td>
          <td class="${cls(o.pnl)}">${o.pnl != null ? fmtSigned(o.pnl) : '—'}</td>
          <td class="txt ${o.status === 'filled' ? '' : 'muted'}">${o.status === 'filled' ? 'Exécuté' : 'Annulé'}</td></tr>`).join('')}
        </tbody></table>` : `<div class="empty"><em>Pas encore d'historique</em>Tes ordres exécutés apparaîtront ici.</div>`;
    }
  }
  bBody.addEventListener('click', async (e) => {
    const c = e.target.closest('[data-close]');
    if (c) {
      e.stopPropagation();
      const sym = c.dataset.close;
      if (await confirmDialog('Clôturer la position', `Vendre toute ta position ${display(sym)} au prix du marché ?`, 'Clôturer', true)) {
        try { closePosition(sym); } catch (err) { toast('Impossible de clôturer', err.message, 'err'); }
      }
      return;
    }
    const x = e.target.closest('[data-cancel]');
    if (x) { e.stopPropagation(); cancelOrder(x.dataset.cancel); return; }
    const row = e.target.closest('tr[data-sym]');
    if (row && row.dataset.sym !== symbol) location.hash = '#/trade/' + encodeURIComponent(row.dataset.sym);
  });

  // ------------------------------------------------------------- flux temps réel
  let pending = new Set(), raf = 0, lastBottom = 0;
  const onQuote = (e) => {
    pending.add(e.detail);
    if (!raf) raf = requestAnimationFrame(flushQuotes);
  };
  function flushQuotes() {
    raf = 0;
    const set = pending;
    pending = new Set();
    for (const s of set) {
      const row = wlEl.querySelector(`[data-sym="${CSS.escape(s)}"]`);
      if (row) {
        const q = quotes.get(s);
        const p = row.querySelector('[data-f="p"]'), c = row.querySelector('[data-f="c"]');
        const old = p.textContent, nu = fmtPrice(q.price);
        if (old !== nu) { p.textContent = nu; if (old !== '—') flash(p, q.dir || 0); }
        c.textContent = fmtPct(q.changePct);
        c.className = 'wl-chg ' + cls(q.changePct);
      }
      if (s === symbol) {
        tickHead();
        const q = quotes.get(s);
        if (!isCrypto(s) && q?.price != null) chart.tick(q.price, TF[cp.tf].sec);
        if (T.type === 'market') updateSummary();
      }
    }
    const now = performance.now();
    if (bTab !== 'hist' && now - lastBottom > 1000) { lastBottom = now; renderBottom(); }
  }
  bus.addEventListener('quote', onQuote);
  cleanup.push(() => bus.removeEventListener('quote', onQuote));

  const onStore = (e) => {
    renderBottom();
    if (['trade', 'orders', 'all', 'wallet'].includes(e.detail)) { renderTicket(); applyMarkers(); applyLines(); }
    if (e.detail === 'alerts') { applyLines(); renderHead(); }
    if (e.detail === 'all') renderWatchlist();
  };
  events.addEventListener('change', onStore);
  cleanup.push(() => events.removeEventListener('change', onStore));

  // ------------------------------------------------------------- démarrage
  track('watchlist', prefs.watchlist);
  setActive(symbol);
  renderWatchlist();
  renderHead();
  renderTicket();
  renderBottom();
  syncToolbar();
  chart.setIndicators(cp.ind);
  loadChart();

  return () => {
    stopStream();
    loadToken++;
    cleanup.forEach((f) => f());
    setActive(null);
    closeMenu();
  };
}
