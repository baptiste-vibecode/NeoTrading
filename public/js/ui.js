import { $, esc } from './util.js';

export function toast(title, text = '', kind = '') {
  const box = $('#toasts');
  const el = document.createElement('div');
  el.className = 'toast ' + kind;
  el.innerHTML = `<i></i><div><b>${esc(title)}</b>${text ? `<span>${esc(text)}</span>` : ''}</div>`;
  box.appendChild(el);
  const kill = () => { el.classList.add('out'); setTimeout(() => el.remove(), 260); };
  el.addEventListener('click', kill);
  setTimeout(kill, 4800);
  while (box.children.length > 4) box.firstElementChild.remove();
}

let modalClose = null;
export function openModal(html, onMount) {
  const ov = $('#modalOverlay'), m = $('#modal');
  m.innerHTML = html;
  ov.hidden = false;
  const close = () => { ov.hidden = true; m.innerHTML = ''; document.removeEventListener('keydown', esc_); modalClose = null; };
  const esc_ = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', esc_);
  ov.onclick = (e) => { if (e.target === ov) close(); };
  modalClose = close;
  onMount?.(m, close);
  setTimeout(() => m.querySelector('input')?.focus(), 30);
  return close;
}
export const closeModal = () => modalClose?.();

export function confirmDialog(title, text, okLabel = 'Confirmer', danger = false) {
  return new Promise((resolve) => {
    openModal(
      `<h2>${esc(title)}</h2><p class="lead">${esc(text)}</p>
       <div class="row"><button class="btn btn-ghost" data-x>Annuler</button><button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-ok>${esc(okLabel)}</button></div>`,
      (m, close) => {
        m.querySelector('[data-x]').onclick = () => { close(); resolve(false); };
        m.querySelector('[data-ok]').onclick = () => { close(); resolve(true); };
      }
    );
  });
}

let openMenu = null;
export function menu(anchor, html, onMount) {
  closeMenu();
  const el = document.createElement('div');
  el.className = 'menu';
  el.innerHTML = html;
  document.body.appendChild(el);
  const r = anchor.getBoundingClientRect();
  const w = el.offsetWidth;
  el.style.left = Math.min(r.left, window.innerWidth - w - 10) + 'px';
  el.style.top = r.bottom + 6 + 'px';
  openMenu = el;
  const off = (e) => { if (!el.contains(e.target) && e.target !== anchor && !anchor.contains(e.target)) closeMenu(); };
  setTimeout(() => document.addEventListener('mousedown', off), 0);
  el._off = off;
  onMount?.(el);
  return el;
}
export function closeMenu() {
  if (!openMenu) return;
  document.removeEventListener('mousedown', openMenu._off);
  openMenu.remove();
  openMenu = null;
}

export const ICON = {
  star: '<svg viewBox="0 0 20 20"><path d="m10 2.5 2.3 4.7 5.2.8-3.8 3.6.9 5.2L10 14.4l-4.6 2.4.9-5.2L2.5 8l5.2-.8z"/></svg>',
  bell: '<svg viewBox="0 0 20 20"><path d="M5 8a5 5 0 0 1 10 0c0 4 2 5 2 5H3s2-1 2-5"/><path d="M8.5 16.5a1.6 1.6 0 0 0 3 0"/></svg>',
  plus: '<svg viewBox="0 0 20 20"><path d="M10 4v12M4 10h12"/></svg>',
  minus: '<svg viewBox="0 0 20 20"><path d="M4 10h12"/></svg>',
  reset: '<svg viewBox="0 0 20 20"><path d="M3.5 10a6.5 6.5 0 1 0 2-4.7"/><path d="M3 3v4h4"/></svg>',
  chart: '<svg viewBox="0 0 20 20"><path d="M3 15l4-5 3 3 5-7"/><path d="M3 17h14"/></svg>',
  layers: '<svg viewBox="0 0 20 20"><path d="m10 3 7 4-7 4-7-4z"/><path d="m3 11 7 4 7-4"/></svg>',
  chev: '<svg viewBox="0 0 20 20"><path d="m6 8 4 4 4-4"/></svg>',
  fit: '<svg viewBox="0 0 20 20"><path d="M3 7V3h4M17 7V3h-4M3 13v4h4M17 13v4h-4"/></svg>',
  shot: '<svg viewBox="0 0 20 20"><rect x="3" y="5" width="14" height="11" rx="2"/><circle cx="10" cy="10.5" r="3"/><path d="M7 5l1-2h4l1 2"/></svg>',
  logout: '<svg viewBox="0 0 20 20"><path d="M8 4H4v12h4M13 6l4 4-4 4M17 10H8"/></svg>',
  x: '<svg viewBox="0 0 20 20"><path d="m5 5 10 10M15 5 5 15"/></svg>',
};
