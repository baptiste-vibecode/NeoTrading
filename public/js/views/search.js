import { $, $$, esc, debounce, fmtPrice, fmtPct, cls } from '../util.js';
import { searchLocal, fromYahoo, remember, logoHTML, display, TYPE_LABEL } from '../instruments.js';
import { searchRemote, quotes } from '../market.js';

let state = null;

export function openSearch({ onPick, title } = {}) {
  const ov = $('#searchOverlay');
  const input = $('#searchInput');
  const list = $('#searchResults');
  let filter = 'all', sel = 0, items = [], reqId = 0;
  input.value = '';
  input.placeholder = title ? `${title} — Bitcoin, AAPL, CAC 40…` : 'Bitcoin, AAPL, CAC 40, MSCI World…';
  ov.hidden = false;
  setTimeout(() => input.focus(), 10);
  $$('#searchFilters button').forEach((b) => b.classList.toggle('on', b.dataset.f === 'all'));

  const pick = (inst) => {
    remember(inst);
    close();
    if (onPick) onPick(inst.symbol);
    else location.hash = '#/trade/' + encodeURIComponent(inst.symbol);
  };

  const draw = () => {
    if (!items.length) {
      list.innerHTML = `<li class="hint">${input.value.trim() ? 'Recherche en cours ou aucun résultat…' : 'Commence à taper'}</li>`;
      return;
    }
    list.innerHTML = items.map((x, i) => {
      const q = quotes.get(x.symbol);
      return `<li data-i="${i}" class="${i === sel ? 'sel' : ''}">
        ${logoHTML(x.symbol)}
        <div style="min-width:0"><div class="s">${esc(display(x.symbol))}</div><div class="n">${esc(x.name)}</div></div>
        <div class="ex">${esc(TYPE_LABEL[x.type] || '')}${x.exchange ? ' · ' + esc(x.exchange) : ''}</div>
        <div class="num" style="text-align:right;font-family:var(--font-mono);font-size:12px">${q?.price ? `${fmtPrice(q.price)} <span class="${cls(q.changePct)}">${fmtPct(q.changePct)}</span>` : ''}</div>
      </li>`;
    }).join('');
    list.querySelector('.sel')?.scrollIntoView({ block: 'nearest' });
  };

  const run = async () => {
    const q = input.value;
    items = searchLocal(q, filter);
    sel = 0;
    draw();
    if (q.trim().length < 1) return;
    const id = ++reqId;
    const remote = await searchRemote(q);
    if (id !== reqId) return;
    const seen = new Set(items.map((x) => x.symbol));
    for (const r of remote) {
      const inst = fromYahoo(r);
      if (seen.has(inst.symbol)) continue;
      if (filter !== 'all' && inst.type !== filter) continue;
      seen.add(inst.symbol);
      items.push(inst);
    }
    draw();
  };
  const runD = debounce(run, 180);

  const onKey = (e) => {
    if (e.key === 'Escape') return close();
    if (e.key === 'ArrowDown') { sel = Math.min(items.length - 1, sel + 1); draw(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { sel = Math.max(0, sel - 1); draw(); e.preventDefault(); }
    else if (e.key === 'Enter' && items[sel]) pick(items[sel]);
  };
  const onClick = (e) => {
    const li = e.target.closest('li[data-i]');
    if (li) pick(items[+li.dataset.i]);
  };
  const onFilter = (e) => {
    const b = e.target.closest('[data-f]');
    if (!b) return;
    filter = b.dataset.f;
    $$('#searchFilters button').forEach((x) => x.classList.toggle('on', x === b));
    run();
    input.focus();
  };
  const onOv = (e) => { if (e.target === ov) close(); };

  input.addEventListener('input', runD);
  input.addEventListener('keydown', onKey);
  list.addEventListener('click', onClick);
  $('#searchFilters').addEventListener('click', onFilter);
  ov.addEventListener('mousedown', onOv);

  function close() {
    ov.hidden = true;
    input.removeEventListener('input', runD);
    input.removeEventListener('keydown', onKey);
    list.removeEventListener('click', onClick);
    $('#searchFilters').removeEventListener('click', onFilter);
    ov.removeEventListener('mousedown', onOv);
    state = null;
  }
  state = { close };
  run();
}

export function isSearchOpen() { return !!state; }
