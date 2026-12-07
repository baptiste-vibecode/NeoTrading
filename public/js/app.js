import { $, $$, esc, fmtPrice, fmtPct, fmtMoney, fmtSigned, fmtQty, cls, flash, parseNum } from './util.js';
import { TAPE, display } from './instruments.js';
import * as market from './market.js';
import { store, events, load, signIn, signUp, signOut, setDisplayName, savePrefs, sb } from './store.js';
import { equity, startEngine, tradeEvents, symbolsInUse } from './trading.js';
import { mountTrade } from './views/trade.js';
import { mountMarkets } from './views/markets.js';
import { mountPortfolio } from './views/portfolio.js';
import { openSearch } from './views/search.js';
import { toast, openModal, ICON } from './ui.js';
import { installTouchIcon } from './icon.js';

const view = $('#view');
let unmount = null;

// ------------------------------------------------------------------ routage
function route() {
  const [, page = 'trade', arg] = location.hash.replace(/^#/, '').split('/');
  unmount?.();
  unmount = null;
  view.innerHTML = '';
  window.scrollTo(0, 0);
  $$('#nav a').forEach((a) => a.classList.toggle('active', a.dataset.route === page));
  if (page === 'markets') { document.title = 'Marchés · NeoTrading'; unmount = mountMarkets(view); }
  else if (page === 'portfolio') { document.title = 'Portefeuille · NeoTrading'; unmount = mountPortfolio(view); }
  else unmount = mountTrade(view, arg ? decodeURIComponent(arg) : null);
}

// ------------------------------------------------------------------ bandeau
function renderTape() {
  const item = (s) => {
    const q = market.quotes.get(s);
    return `<span class="tape-item" data-sym="${esc(s)}"><span class="t-name">${esc(display(s))}</span><span class="t-price" data-f="p">${fmtPrice(q?.price)}</span><span class="t-chg ${cls(q?.changePct)}" data-f="c">${q ? fmtPct(q.changePct) : ''}</span></span>`;
  };
  const html = TAPE.map(item).join('');
  $('#tapeTrack').innerHTML = html + html;
}
function tickTape(sym) {
  if (!TAPE.includes(sym)) return;
  const q = market.quotes.get(sym);
  $$(`#tapeTrack [data-sym="${CSS.escape(sym)}"]`).forEach((el) => {
    el.querySelector('[data-f="p"]').textContent = fmtPrice(q.price);
    const c = el.querySelector('[data-f="c"]');
    c.textContent = fmtPct(q.changePct);
    c.className = 't-chg ' + cls(q.changePct);
  });
}
$('#tapeTrack').addEventListener('click', (e) => {
  const it = e.target.closest('[data-sym]');
  if (it) location.hash = '#/trade/' + encodeURIComponent(it.dataset.sym);
});

// ------------------------------------------------------------------ en-tête
let lastEq = null;
function renderEquity() {
  const s = store.state;
  const eq = equity();
  const el = $('#equityValue');
  el.textContent = fmtMoney(eq);
  if (lastEq != null && Math.abs(eq - lastEq) > 0.005) flash(el, eq - lastEq);
  lastEq = eq;
  const pct = s.initial ? ((eq - s.initial) / s.initial) * 100 : 0;
  const c = $('#equityChange');
  c.textContent = fmtPct(pct);
  c.className = 'ep-change num ' + cls(pct);
}
function renderAccount() {
  const name = store.user ? store.displayName || store.user.email : 'Invité';
  $('#accountLabel').textContent = store.user ? name : 'Se connecter';
  $('#avatar').textContent = store.user ? (name[0] || 'N').toUpperCase() : 'N';
}

// ------------------------------------------------------------------ compte
function accountModal() {
  if (store.user) return profileModal();
  let mode = 'in';
  openModal('', (m, close) => {
    const draw = () => {
      m.innerHTML = `<h2>${mode === 'in' ? 'Bon retour.' : 'Créer ton compte'}</h2>
        <p class="lead">${mode === 'in' ? 'Retrouve ton portefeuille sur tous tes appareils.' : 'Ton portefeuille fictif sera sauvegardé dans le cloud.'}</p>
        <div class="seg"><button data-m="in" class="${mode === 'in' ? 'on' : ''}">Connexion</button><button data-m="up" class="${mode === 'up' ? 'on' : ''}">Inscription</button></div>
        <form id="authForm">
          <div class="field"><label>E-mail</label><div class="input"><input type="email" name="email" autocomplete="email" required style="font-family:var(--font-ui)"></div></div>
          <div class="field"><label>Mot de passe</label><div class="input"><input type="password" name="password" autocomplete="${mode === 'in' ? 'current-password' : 'new-password'}" minlength="6" required style="font-family:var(--font-ui)"></div></div>
          <div class="form-error" id="authErr"></div>
          <div class="row"><button type="button" class="btn btn-ghost" data-x>Continuer en invité</button><button class="btn btn-primary" type="submit">${mode === 'in' ? 'Se connecter' : 'Créer le compte'}</button></div>
        </form>
        <p class="muted" style="font-size:11.5px;margin:16px 0 0">En mode invité, ton portefeuille reste uniquement dans ce navigateur.</p>`;
      m.querySelectorAll('[data-m]').forEach((b) => (b.onclick = () => { mode = b.dataset.m; draw(); }));
      m.querySelector('[data-x]').onclick = close;
      m.querySelector('input')?.focus();
      m.querySelector('#authForm').onsubmit = async (e) => {
        e.preventDefault();
        const f = new FormData(e.target);
        const btn = e.target.querySelector('[type=submit]');
        const err = m.querySelector('#authErr');
        btn.disabled = true; err.textContent = '';
        try {
          if (mode === 'in') {
            await signIn(f.get('email'), f.get('password'));
            close(); toast('Connecté', 'Ton portefeuille est synchronisé.', 'ok');
          } else {
            const ok = await signUp(f.get('email'), f.get('password'));
            close();
            toast(ok ? 'Compte créé' : 'Vérifie tes e-mails', ok ? 'Bienvenue sur NeoTrading.' : 'Clique sur le lien de confirmation pour activer ton compte.', 'ok');
          }
          onSessionChange();
        } catch (ex) {
          const msg = String(ex.message || ex);
          err.textContent = /Invalid login/i.test(msg) ? 'E-mail ou mot de passe incorrect.'
            : /Inscription fermée|Database error saving/i.test(msg) ? 'Les inscriptions sont fermées pour cette adresse.'
            : /not confirmed/i.test(msg) ? 'Confirme d\'abord ton adresse e-mail.'
            : msg;
        } finally { btn.disabled = false; }
      };
    };
    draw();
  });
}

function profileModal() {
  const s = store.state;
  openModal(`<h2>Ton compte</h2><p class="lead">${esc(store.user.email)}</p>
    <div class="field"><label>Nom affiché</label><div class="input"><input id="pName" value="${esc(store.displayName)}" style="font-family:var(--font-ui)"></div></div>
    <div class="field"><label>Frais de courtage simulés <span>par ordre</span></label><div class="input"><input id="pFee" inputmode="decimal" value="${s.prefs.fee || 0}"><span class="unit">%</span></div></div>
    <div class="row" style="justify-content:space-between"><button class="btn btn-danger" data-out>${ICON.logout}Se déconnecter</button>
      <div style="display:flex;gap:8px"><button class="btn btn-ghost" data-x>Fermer</button><button class="btn btn-primary" data-ok>Enregistrer</button></div></div>`,
    (m, close) => {
      m.querySelector('[data-x]').onclick = close;
      m.querySelector('[data-out]').onclick = async () => { close(); await signOut(); onSessionChange(); toast('Déconnecté', 'Tu es repassé en mode invité.'); };
      m.querySelector('[data-ok]').onclick = () => {
        const fee = parseNum(m.querySelector('#pFee').value);
        s.prefs.fee = fee >= 0 && fee < 10 ? fee : 0;
        savePrefs();
        setDisplayName(m.querySelector('#pName').value.trim());
        close();
        toast('Préférences enregistrées', '', 'ok');
      };
    });
}

function onSessionChange() {
  renderAccount();
  renderEquity();
  market.track('engine', symbolsInUse());
  route();
}

// ------------------------------------------------------------------ notifications d'ordres
tradeEvents.addEventListener('filled', (e) => {
  const o = e.detail;
  const what = `${o.side === 'buy' ? 'Achat' : 'Vente'} ${fmtQty(o.qty)} ${display(o.symbol)} à ${fmtPrice(o.fill)}`;
  toast(o.type === 'market' ? 'Ordre exécuté' : 'Ordre en attente exécuté', o.pnl != null ? `${what} · P&L ${fmtSigned(o.pnl)}` : what, 'ok');
  market.track('engine', symbolsInUse());
});
tradeEvents.addEventListener('placed', (e) => {
  const o = e.detail;
  toast('Ordre placé', `${o.type === 'limit' ? 'Limite' : 'Stop'} ${o.side === 'buy' ? 'achat' : 'vente'} ${fmtQty(o.qty)} ${display(o.symbol)} @ ${fmtPrice(o.limit)}`);
  market.track('engine', symbolsInUse());
});
tradeEvents.addEventListener('rejected', (e) => toast('Ordre annulé', `${display(e.detail.symbol)} — ${e.detail.why}`, 'err'));
tradeEvents.addEventListener('alert', (e) => {
  const a = e.detail;
  toast('Alerte de prix', `${display(a.symbol)} a atteint ${fmtPrice(a.last)}`, 'ok');
  try { if (Notification?.permission === 'granted') new Notification('NeoTrading', { body: `${display(a.symbol)} a atteint ${fmtPrice(a.last)}` }); } catch {}
});
events.addEventListener('sync-error', (e) => toast('Synchronisation impossible', e.detail, 'err'));

// ------------------------------------------------------------------ démarrage
async function boot() {
  market.start();
  await load();
  startEngine();
  market.track('tape', TAPE);
  market.track('engine', symbolsInUse());
  renderTape();
  renderAccount();
  renderEquity();
  route();

  let eqPending = false;
  market.bus.addEventListener('quote', (e) => {
    tickTape(e.detail);
    if (!eqPending) { eqPending = true; setTimeout(() => { eqPending = false; renderEquity(); }, 500); }
  });
  events.addEventListener('change', () => { renderEquity(); renderAccount(); });

  sb?.auth.onAuthStateChange((evt) => {
    if (evt === 'SIGNED_IN' && !store.user) load().then(onSessionChange);
  });
}

window.addEventListener('hashchange', route);
$('#searchTrigger').onclick = () => openSearch();
$('#accountBtn').onclick = accountModal;
$('#equityPill').onclick = () => (location.hash = '#/portfolio');
document.addEventListener('keydown', (e) => {
  const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName);
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openSearch(); }
  else if (e.key === '/' && !typing && $('#searchOverlay').hidden) { e.preventDefault(); openSearch(); }
});

boot();
installTouchIcon();
