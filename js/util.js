// Shared helpers and the single progress store (localStorage key `loop:v1`, everything stays on this device).
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Tiny markdown: `code`, [text](https://…), **bold**, *italic*. Code spans are protected first.
export const md = s => { const cs = []; return esc(s).replace(/`(.+?)`/g, (_, c) => `\u0000${cs.push(c) - 1}\u0000`).replace(/\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1 ↗</a>').replace(/\[([^\]]+)\]\((#\/[^\s)]*)\)/g, '<a href="$2">$1</a>').replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\*(.+?)\*/g, '<i>$1</i>').replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${cs[i]}</code>`); };
export const D = () => globalThis.LOOP;

const KEY = 'loop:v1';
const blank = () => ({ v: 1, lessons: {}, problems: {}, stories: { slots: [] }, mocks: [], quiz: {}, cards: {}, activity: {}, checkins: {}, timers: [], settings: { role: 'tpm', interviewDate: '', hours: 3 } });
let S;
try { S = { ...blank(), ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { S = blank(); }
S.settings = { ...blank().settings, ...S.settings };
export const store = () => S;
export function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { toast('Could not save: browser storage is full. Export a backup.'); } }
export function replaceStore(o) { S = { ...blank(), ...o }; S.settings = { ...blank().settings, ...o.settings }; save(); }

export const today = (d = new Date()) => { const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000); return z.toISOString().slice(0, 10); };
export const addDays = (iso, n) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return today(d); };
export const daysBetween = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 864e5);
// Any study action counts for the "no zero days" streak.
export function touch(n = 1) { const t = today(); S.activity[t] = (S.activity[t] || 0) + n; save(); }
export function streak() {
  let d = today(), n = 0;
  if (!S.activity[d]) d = addDays(d, -1);               // today not started yet: streak still counts up to yesterday
  while (S.activity[d]) { n++; d = addDays(d, -1); }
  return n;
}
export const role = () => S.settings.role || 'tpm';

export function toast(msg) {
  let t = $('#toast'); if (!t) { t = document.createElement('div'); t.id = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
  t.textContent = msg; t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 2600);
}
export function download(name, text, type = 'application/json') {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
// Stable pseudo-random generator so shuffles are repeatable per seed.
export function rng(seed) { let s = 0; for (const c of String(seed)) s = (s * 31 + c.charCodeAt(0)) >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
export const fmtTime = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
