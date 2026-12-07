import { $, esc, fmtPrice, fmtPct, fmtSigned, fmtMoney, fmtQty, fmtNum, cls, parseNum } from '../util.js';
import { info, display, logoHTML, TYPE_LABEL } from '../instruments.js';
import { bus, track, quotes } from '../market.js';
import { isCrypto } from '../instruments.js';
import { curSym } from '../util.js';
const nat = (sym) => { const c = quotes.get(sym)?.currency; return c && c !== 'USD' && !isCrypto(sym) ? ' ' + curSym(c) : ''; };
import { store, events, deposit, withdraw, resetAccount } from '../store.js';
import { equity, positionStats, unrealized, realized } from '../trading.js';
import { areaChart } from '../chart.js';
import { openModal, toast, confirmDialog, ICON } from '../ui.js';

const PALETTE = ['#9a8cff', '#2ee6a6', '#5ab0ff', '#f5c26b', '#f472b6', '#22d3ee', '#fb923c', '#a3e635', '#e879f9', '#94a3b8'];
const RANGES = [['1d', '24 h', 86400e3], ['1w', '7 j', 7 * 86400e3], ['1m', '1 mois', 30 * 86400e3], ['all', 'Tout', Infinity]];

export function mountPortfolio(root) {
  let range = 'all';
  root.innerHTML = `<div class="page">
    <div class="page-head">
      <div><div class="eyebrow">Portefeuille</div><h1 class="display">Ton argent, <span class="dim">en mouvement.</span></h1></div>
      <div class="wallet-actions">
        <button class="btn btn-primary" id="dep">${ICON.plus}Ajouter des fonds</button>
        <button class="btn btn-ghost" id="wd">${ICON.minus}Retirer</button>
        <button class="btn btn-danger" id="rst">${ICON.reset}Réinitialiser</button>
      </div>
    </div>
    <div class="pf-hero">
      <div class="card card-pad">
        <div class="eyebrow">Valeur totale du compte</div>
        <div class="pf-value num" id="pfValue"></div>
        <div class="pf-delta" id="pfDelta"></div>
        <div class="seg range-seg" id="pfRange">${RANGES.map(([k, l]) => `<button data-r="${k}" class="${k === range ? 'on' : ''}">${l}</button>`).join('')}</div>
        <div class="pf-chart" id="pfChart"></div>
      </div>
      <div class="card">
        <div class="card-head"><span class="serif-title">Répartition</span></div>
        <div class="alloc" id="alloc"></div>
      </div>
    </div>
    <div class="kpis" id="kpis"></div>
    <div class="card">
      <div class="card-head" style="padding-bottom:12px"><span class="serif-title">Positions</span><span class="muted" id="posCount"></span></div>
      <div id="posTable"></div>
    </div>
  </div>`;

  let ac = null;
  const chartEl = $('#pfChart', root);

  function series() {
    const s = store.state;
    const cut = Date.now() - RANGES.find((r) => r[0] === range)[2];
    const shift = -new Date().getTimezoneOffset() * 60;
    const pts = s.equity.filter((e) => e.t >= cut).map((e) => ({ time: Math.floor(e.t / 1000) + shift, value: e.v }));
    const now = Math.floor(Date.now() / 1000) + shift;
    const eq = equity();
    if (!pts.length || pts.at(-1).time < now) pts.push({ time: now, value: eq });
    if (pts.length === 1) pts.unshift({ time: now - 3600, value: s.initial });
    // valeurs uniques et triées
    const m = new Map();
    pts.forEach((p) => m.set(p.time, p));
    return [...m.values()].sort((a, b) => a.time - b.time);
  }

  function drawChart() {
    const pts = series();
    if (!ac) ac = areaChart(chartEl, pts);
    else { ac.series.setData(pts); ac.chart.timeScale().fitContent(); }
  }

  function render() {
    const s = store.state;
    const eq = equity();
    const pnl = eq - s.initial;
    const pct = s.initial ? (pnl / s.initial) * 100 : 0;
    const [int, dec] = fmtNum(eq, 2, 2).split(',');
    $('#pfValue', root).innerHTML = `${int}<span class="cents">,${dec} $</span>`;
    $('#pfDelta', root).innerHTML = `<span class="${cls(pnl)}">${fmtSigned(pnl)}</span><span class="big-chg ${cls(pnl)}">${fmtPct(pct)}</span><span class="muted">depuis le dépôt (${fmtMoney(s.initial, 0)})</span>`;

    const pos = Object.keys(s.positions).map(positionStats).filter(Boolean).sort((a, b) => b.value - a.value);
    const invested = pos.reduce((a, p) => a + p.value, 0);
    const day = pos.reduce((a, p) => a + p.dayChg, 0);
    const sells = s.orders.filter((o) => o.status === 'filled' && o.side === 'sell');
    const wins = sells.filter((o) => (o.pnl || 0) > 0).length;
    const trades = s.orders.filter((o) => o.status === 'filled').length;
    const best = sells.reduce((b, o) => ((o.pnl || 0) > (b?.pnl ?? -Infinity) ? o : b), null);

    $('#kpis', root).innerHTML = `
      <div class="card kpi"><div class="k-label">Liquidités</div><div class="k-value num">${fmtMoney(s.cash)}</div><div class="k-sub">${eq ? fmtNum((s.cash / eq) * 100, 1) : 0} % du compte</div></div>
      <div class="card kpi"><div class="k-label">Investi</div><div class="k-value num">${fmtMoney(invested)}</div><div class="k-sub ${cls(day)}">${fmtSigned(day)} aujourd'hui</div></div>
      <div class="card kpi"><div class="k-label">P&amp;L latent / réalisé</div><div class="k-value num ${cls(unrealized())}">${fmtSigned(unrealized())}</div><div class="k-sub ${cls(realized())}">${fmtSigned(realized())} réalisé</div></div>
      <div class="card kpi"><div class="k-label">Trades</div><div class="k-value num">${trades}</div><div class="k-sub">${sells.length ? `${fmtNum((wins / sells.length) * 100, 0)} % gagnants` : 'aucune vente'}${best && best.pnl > 0 ? ` · top ${display(best.symbol)}` : ''}</div></div>`;

    // répartition
    const slices = pos.map((p) => ({ label: display(p.symbol), v: p.value }));
    if (s.cash > 0) slices.push({ label: 'Liquidités', v: s.cash, cash: true });
    const total = slices.reduce((a, x) => a + x.v, 0) || 1;
    const top = slices.filter((x) => !x.cash).slice(0, 7);
    const rest = slices.filter((x) => !x.cash).slice(7).reduce((a, x) => a + x.v, 0);
    const parts = [...top, ...(rest ? [{ label: 'Autres', v: rest }] : []), ...slices.filter((x) => x.cash)];
    const R = 70, C = 2 * Math.PI * R;
    let off = 0;
    const arcs = parts.map((p, i) => {
      const len = (p.v / total) * C;
      const color = p.cash ? '#2a2a33' : PALETTE[i % PALETTE.length];
      p.color = color;
      const a = `<circle r="${R}" cx="84" cy="84" fill="none" stroke="${color}" stroke-width="14" stroke-dasharray="${Math.max(0, len - 2)} ${C}" stroke-dashoffset="${-off}" />`;
      off += len;
      return a;
    }).join('');
    $('#alloc', root).innerHTML = `
      <div class="donut"><svg viewBox="0 0 168 168"><circle r="${R}" cx="84" cy="84" fill="none" stroke="#141419" stroke-width="14"/>${arcs}</svg>
        <div class="donut-center"><div><b>${pos.length}</b><span>actifs</span></div></div></div>
      <ul class="legend-list">${parts.map((p) => `<li><i style="background:${p.color}"></i><span>${esc(p.label)}</span><b>${fmtNum((p.v / total) * 100, 1)} %</b></li>`).join('')}</ul>`;

    // tableau
    $('#posCount', root).textContent = pos.length ? `${pos.length} position${pos.length > 1 ? 's' : ''}` : '';
    $('#posTable', root).innerHTML = pos.length ? `<table class="grid"><thead><tr><th>Actif</th><th>Type</th><th>Quantité</th><th>PRU</th><th>Cours</th><th>Valeur</th><th>Poids</th><th>P&amp;L</th><th>P&amp;L %</th></tr></thead><tbody>
      ${pos.map((p) => `<tr class="click" data-sym="${esc(p.symbol)}">
        <td><div class="cell-asset">${logoHTML(p.symbol)}<div><b>${esc(display(p.symbol))}</b><small>${esc(info(p.symbol).name)}</small></div></div></td>
        <td class="txt muted">${TYPE_LABEL[info(p.symbol).type] || ''}</td>
        <td>${fmtQty(p.qty)}</td><td>${fmtPrice(p.avg)}${nat(p.symbol)}</td><td>${fmtPrice(p.price)}${nat(p.symbol)}</td><td>${fmtMoney(p.value)}</td>
        <td>${fmtNum((p.value / (eq || 1)) * 100, 1)} %</td>
        <td class="${cls(p.pnl)}">${fmtSigned(p.pnl)}</td><td class="${cls(p.pnl)}">${fmtPct(p.pnlPct)}</td></tr>`).join('')}
      </tbody></table>` : `<div class="empty" style="padding:50px"><em>Aucune position pour l'instant</em>Va dans <a href="#/trade" style="color:var(--accent-2)">Trader</a> pour acheter ton premier actif.</div>`;
  }

  $('#posTable', root).addEventListener('click', (e) => {
    const r = e.target.closest('tr[data-sym]');
    if (r) location.hash = '#/trade/' + encodeURIComponent(r.dataset.sym);
  });
  $('#pfRange', root).addEventListener('click', (e) => {
    const b = e.target.closest('[data-r]');
    if (!b) return;
    range = b.dataset.r;
    root.querySelectorAll('#pfRange button').forEach((x) => x.classList.toggle('on', x === b));
    drawChart();
  });

  $('#dep', root).onclick = () => amountModal('Ajouter des fonds', 'Crédite ton compte d’autant d’argent fictif que tu veux.', 'Ajouter', (v) => { deposit(v); toast('Fonds ajoutés', fmtMoney(v), 'ok'); });
  $('#wd', root).onclick = () => amountModal('Retirer des fonds', `Liquidités disponibles : ${fmtMoney(store.state.cash)}`, 'Retirer', (v) => { withdraw(v); toast('Retrait effectué', fmtMoney(v), 'ok'); });
  $('#rst', root).onclick = () => amountModal('Réinitialiser le compte', 'Toutes tes positions, ordres et historique seront effacés. Choisis ton nouveau capital de départ.', 'Réinitialiser', async (v) => {
    if (await confirmDialog('Tout effacer ?', 'Cette action supprime définitivement ton historique de trading simulé.', 'Tout effacer', true)) {
      await resetAccount(v);
      toast('Compte réinitialisé', `Nouveau capital : ${fmtMoney(v)}`, 'ok');
    }
  }, 100000);

  const onQ = () => { if (!pend) { pend = true; setTimeout(() => { pend = false; render(); }, 800); } };
  let pend = false;
  bus.addEventListener('quote', onQ);
  const onS = () => { render(); drawChart(); };
  events.addEventListener('change', onS);
  track('portfolio', Object.keys(store.state.positions));
  render();
  drawChart();
  return () => {
    bus.removeEventListener('quote', onQ);
    events.removeEventListener('change', onS);
    try { ac?.chart.remove(); } catch {}
  };
}

export function amountModal(title, lead, ok, cb, initial = '') {
  openModal(`<h2>${esc(title)}</h2><p class="lead">${esc(lead)}</p>
    <div class="field"><label>Montant</label><div class="input"><input id="amt" inputmode="decimal" placeholder="0" value="${initial}"><span class="unit">USD</span></div>
    <div class="presets">${[1000, 10000, 50000, 100000, 1000000, 1000000000].map((v) => `<button data-v="${v}">${v >= 1e9 ? '1 Md' : v >= 1e6 ? '1 M' : fmtNum(v, 0)}</button>`).join('')}</div></div>
    <div class="form-error" id="err"></div>
    <div class="row"><button class="btn btn-ghost" data-x>Annuler</button><button class="btn btn-primary" data-ok>${esc(ok)}</button></div>`,
    (m, close) => {
      const inp = m.querySelector('#amt');
      m.querySelectorAll('[data-v]').forEach((b) => (b.onclick = () => { inp.value = b.dataset.v; }));
      m.querySelector('[data-x]').onclick = close;
      const go = async () => {
        const v = parseNum(inp.value);
        if (!(v > 0) || v > 1e15) { m.querySelector('#err').textContent = 'Montant invalide'; return; }
        try { close(); await cb(v); } catch (e) { toast('Erreur', e.message, 'err'); }
      };
      m.querySelector('[data-ok]').onclick = go;
      inp.onkeydown = (e) => e.key === 'Enter' && go();
    });
}
