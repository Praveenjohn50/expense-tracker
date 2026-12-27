export function h(tag, props, ...kids) {
  const svg = /^(svg|g|path|rect|line|text|circle|title)$/.test(tag);
  const e = svg ? document.createElementNS('http://www.w3.org/2000/svg', tag) : document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'style' && typeof v === 'object') for (const [a, b] of Object.entries(v)) e.style.setProperty(a, b);
    else if (['value', 'checked', 'selected', 'disabled'].includes(k) && !svg) e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.flat(Infinity).filter(x => x != null && x !== false));
  return e;
}
export const $ = s => document.querySelector(s);
const nfs = {}, locale = { SEK: 'sv-SE', INR: 'en-IN', EUR: 'de-DE', GBP: 'en-GB', NOK: 'nb-NO', DKK: 'da-DK' };
const fmt = (cur, d) => nfs[cur + d] ||= new Intl.NumberFormat(locale[cur] || 'en-US', { style: 'currency', currency: cur, minimumFractionDigits: d, maximumFractionDigits: d });
export const money = (v, cur) => fmt(cur, 0).format(Math.round(v / 100) || 0), money2 = (v, cur) => fmt(cur, 2).format(v / 100);
const short = v => { const n = v / 100, a = Math.abs(n); return a >= 1e7 ? +(n / 1e7).toFixed(1) + 'Cr' : a >= 1e5 ? +(n / 1e5).toFixed(1) + 'L' : a >= 1000 ? +(n / 1000).toFixed(1) + 'k' : String(Math.round(n)); };
const M = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const monthName = c => `${M[c.slice(5) - 1]} ${c.slice(0, 4)}`, monthShort = c => M[c.slice(5) - 1].slice(0, 3);
export const dayName = iso => iso ? `${Number(iso.slice(8))} ${M[iso.slice(5, 7) - 1].slice(0, 3)}` : 'No date';

const key = async (name, pw) => {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']);
  const b = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode('tivlin-expense-tracker|' + name.trim().toLowerCase()), iterations: 600000 }, k, 256);
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
};
export { key as passKey };
export async function api(path, body) {
  let r;
  try { r = await fetch('/api/' + path, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}); }
  catch { throw new Error('No connection. Nothing was saved. Try again when you are online.'); }
  const d = await r.json().catch(() => ({ error: 'The server gave no answer. Try again.' }));
  if (!r.ok) { const e = new Error(d.error); e.status = r.status; throw e; }
  return d;
}
let timer;
export function toast(text, action, fn) {
  clearTimeout(timer);
  const close = () => $('#toast').replaceChildren();
  $('#toast').replaceChildren(h('div', null, h('span', null, text), action && h('button', { onclick: () => { close(); fn(); } }, action)));
  timer = setTimeout(close, action ? 8000 : 4000);
}
// The phone's back button closes an open dialog first, then goes back a page.
let own = false;
export const isOwnBack = () => { const o = own; own = false; return o; };
export function dialog(title, body) {
  const d = h('dialog', { 'aria-label': title, onclose: () => { d.remove(); if (history.state?.dialog && !d.dataset.back) { own = true; history.back(); } }, onclick: e => { if (e.target === d) d.close(); } }, h('div', { class: 'stack' }, h('h2', null, title), body));
  document.body.append(d); d.showModal(); history.pushState({ ...history.state, dialog: true }, ''); return d;
}
export const tipOn = (el, text) => {
  const show = () => { const t = $('#tip'), b = el.getBoundingClientRect(); t.textContent = text; t.hidden = false; const w = t.offsetWidth, hh = t.offsetHeight; t.style.left = Math.max(8, Math.min(innerWidth - w - 8, b.left + b.width / 2 - w / 2)) + 'px'; t.style.top = Math.max(8, b.top - hh - 8) + 'px'; };
  const hide = () => { $('#tip').hidden = true; };
  el.addEventListener('pointerenter', show); el.addEventListener('focus', show); el.addEventListener('pointerdown', show); el.addEventListener('pointerleave', hide); el.addEventListener('blur', hide);
  return el;
};
addEventListener('scroll', () => { const t = $('#tip'); if (t) t.hidden = true; }, { passive: true });

const nice = m => { if (m <= 0) return 1; const p = 10 ** Math.floor(Math.log10(m)), n = m / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p; };
// Stacked columns. items: [{label, tip, parts: [öre]}], colors: css values per part.
export function columns(items, colors, { height = 170, label, every = 1, axis = true, onpick, mark = null } = {}) {
  const W = 360, L = axis ? 34 : 0, B = 20, T = 8, H = height, top = nice(Math.max(1, ...items.map(i => i.parts.reduce((a, b) => a + Math.max(0, b), 0))));
  const step = (W - L) / items.length, bw = Math.min(24, Math.max(3, step * 0.7)), y = v => T + (H - T - B) * (1 - v / top);
  const s = h('svg', { class: 'chart', viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': label });
  if (axis) for (const f of [0, 0.5, 1]) s.append(h('line', { class: 'grid', x1: L, x2: W, y1: y(top * f), y2: y(top * f) }), h('text', { x: L - 5, y: y(top * f) + 4, 'text-anchor': 'end' }, short(top * f)));
  else s.append(h('line', { class: 'grid', x1: 0, x2: W, y1: y(0), y2: y(0) }));
  items.forEach((it, i) => {
    const x = L + step * i + (step - bw) / 2; let v = 0; const live = it.parts.map((p, k) => [p, k]).filter(([p]) => p > 0);
    live.forEach(([p, k], j) => {
      const y1 = y(v + p), y0 = y(v) - (j ? 2 : 0), hh = Math.max(1, y0 - y1), r = j === live.length - 1 ? Math.min(4, hh, bw / 2) : 0; v += p;
      s.append(h('path', { d: `M${x} ${y1 + hh}V${y1 + r}Q${x} ${y1} ${x + r} ${y1}H${x + bw - r}Q${x + bw} ${y1} ${x + bw} ${y1 + r}V${y1 + hh}Z`, style: { fill: colors[k], 'fill-opacity': mark == null || mark === i ? 1 : 0.45 } }));
    });
    if (i % every === 0) s.append(h('text', { x: L + step * i + step / 2, y: H - 5, 'text-anchor': 'middle' }, it.label));
    const hit = h('rect', { class: 'hit', x: L + step * i, y: 0, width: step, height: H - B, tabindex: 0, 'aria-label': it.tip.replace(/\n/g, ', ') });
    if (onpick) hit.addEventListener('click', () => onpick(it, i));
    s.append(tipOn(hit, it.tip));
  });
  return s;
}

// A ring of parts: [{v, color, tip, open}], with the total in the middle.
export function donut(parts, mid, sub, label) {
  const s = h('svg', { class: 'chart donut', viewBox: '0 0 200 200', role: 'img', 'aria-label': label }), all = parts.reduce((t, p) => t + p.v, 0), at = (r, a) => `${100 + r * Math.sin(a)} ${100 - r * Math.cos(a)}`; let a = 0;
  for (const p of parts) {
    const b = a + Math.min(p.v / all, 0.9999) * 2 * Math.PI, big = b - a > Math.PI ? 1 : 0;
    const e = h('path', { class: 'slice', d: `M${at(96, a)}A96 96 0 ${big} 1 ${at(96, b)}L${at(66, b)}A66 66 0 ${big} 0 ${at(66, a)}Z`, style: { fill: p.color, cursor: p.open ? 'pointer' : 'default' }, tabindex: 0, 'aria-label': p.tip, onclick: p.open });
    s.append(tipOn(e, p.tip)); a = b;
  }
  s.append(h('text', { class: 'mid', x: 100, y: 102, 'text-anchor': 'middle' }, mid), h('text', { x: 100, y: 120, 'text-anchor': 'middle' }, sub));
  return s;
}
