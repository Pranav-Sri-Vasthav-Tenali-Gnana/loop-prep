// Stories: a STAR editor with 10 slots, a theme coverage matrix, reported questions mapped to stories,
// and a bar-raiser deep-dive view. Everything typed here stays in this browser (export to back it up).
import { $, $$, esc, md, D, store, save, touch, toast } from './util.js';

const N = 10;
const FIELDS = [['s', 'Situation', 'Where, when, what was at stake. Two sentences.'], ['t', 'Task', 'What you specifically owned.'], ['a', 'Action', 'What *you* did, step by step. Use "I", not "we".'], ['r', 'Result (with a number)', 'Latency −40%, 3 teams unblocked, ₹X saved, shipped 2 weeks early…'], ['l', 'Learning', 'What you do differently now.'], ['v60', '60-second version', 'Hook, action, number. Rehearse out loud.'], ['v180', '3-minute version', 'Adds the trade-offs, the conflict and what you would do differently.']];
const slots = () => { const s = store().stories; s.slots = s.slots || []; for (let i = 0; i < N; i++) s.slots[i] = s.slots[i] || { title: '', src: '', tags: [] }; return s.slots; };
let cur = 0, timer = null;
const saveSoon = () => { clearTimeout(timer); timer = setTimeout(() => { save(); touch(); }, 600); };
const hasNum = s => /\d/.test(s || '');
const filled = s => !!(s.title && s.s && s.a && s.r);

export function renderStories(view, parts) {
  const F = D().FACTS.stories, sub = parts[1] || 'edit';
  const tabs = `<div class="seg" role="tablist">${[['edit', 'STAR editor'], ['matrix', 'Coverage matrix'], ['questions', 'Reported questions'], ['deep', 'Bar-raiser deep dive']].map(([k, t]) => `<a role="tab" href="#/stories/${k}" class="${sub === k ? 'on' : ''}">${t}</a>`).join('')}</div>`;
  view.innerHTML = `<div class="page wide"><div class="crumb">STORIES · YOUR BEHAVIOURAL BANK</div><h1 style="font-size:30px;margin:4px 0">Stories</h1>
    <p class="note">${md(F.intro)}</p>${tabs}<div id="stBody"></div></div>`;
  ({ edit, matrix, questions, deep }[sub] || edit)($('#stBody'), F);
}

function edit(el, F) {
  const ss = slots(), s = ss[cur];
  el.innerHTML = `<div class="st-wrap"><div class="st-list" role="listbox" aria-label="Story slots">${ss.map((x, i) => `<button role="option" aria-selected="${i === cur}" data-i="${i}" class="${i === cur ? 'on' : ''} ${filled(x) ? 'ok' : ''}"><span class="n">${i + 1}</span><span class="t">${esc(x.title || 'Empty slot')}<small>${esc(x.src || '')}${x.tags.length ? ' · ' + x.tags.length + ' themes' : ''}</small></span></button>`).join('')}</div>
    <div class="card st-ed"><div class="st-head"><input class="inp big" id="sTitle" placeholder="Story title, e.g. 'Rebuilt the flaky ingestion pipeline'" value="${esc(s.title)}" aria-label="Story title">
      <select class="inp" id="sSrc" aria-label="Where it happened"><option value="">Where?</option>${F.sources.map(x => `<option ${s.src === x ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></div>
      <div class="tagpick" role="group" aria-label="Themes">${F.themes.map(([k, t]) => `<label class="${s.tags.includes(k) ? 'on' : ''}"><input type="checkbox" value="${k}" ${s.tags.includes(k) ? 'checked' : ''}> ${esc(t)}</label>`).join('')}</div>
      ${FIELDS.map(([k, t, ph]) => `<label class="fld"><span>${t}${k === 'r' ? ` <em id="numWarn" class="${hasNum(s.r) ? 'ok' : ''}">${hasNum(s.r) ? '✓ has a number' : 'needs a number'}</em>` : ''}</span><textarea class="inp" data-f="${k}" rows="${k.startsWith('v') ? 4 : 3}" placeholder="${esc(ph.replace(/\*/g, ''))}">${esc(s[k] || '')}</textarea></label>`).join('')}
      <div class="step-nav"><span class="note">${s.v60 ? `60-second version: ~${Math.round(s.v60.split(/\s+/).length / 2.5)} s spoken` : 'Tip: 150 words ≈ 60 seconds spoken.'}</span><button class="btn" id="sClear">Clear slot</button></div></div></div>`;
  $$('[data-i]', el).forEach(b => b.onclick = () => { cur = +b.dataset.i; edit(el, F); });
  $('#sTitle', el).oninput = e => { s.title = e.target.value; saveSoon(); };
  $('#sSrc', el).onchange = e => { s.src = e.target.value; saveSoon(); };
  $$('.tagpick input', el).forEach(c => c.onchange = () => { s.tags = $$('.tagpick input:checked', el).map(x => x.value); c.parentElement.classList.toggle('on', c.checked); saveSoon(); });
  $$('[data-f]', el).forEach(t => t.oninput = () => { s[t.dataset.f] = t.value; if (t.dataset.f === 'r') { const w = $('#numWarn', el); w.className = hasNum(t.value) ? 'ok' : ''; w.textContent = hasNum(t.value) ? '✓ has a number' : 'needs a number'; } saveSoon(); });
  $('#sClear', el).onclick = () => { if (confirm('Clear everything in this slot?')) { slots()[cur] = { title: '', src: '', tags: [] }; save(); edit(el, F); } };
}

function matrix(el, F) {
  const ss = slots();
  const gaps = F.themes.filter(([k]) => !ss.some(s => s.tags.includes(k) && filled(s)));
  el.innerHTML = `<div class="card" style="padding:14px 16px;overflow:auto"><table class="rtable matrix"><tr><th>Theme</th>${ss.map((s, i) => `<th title="${esc(s.title)}">${i + 1}</th>`).join('')}<th>Covered</th></tr>
    ${F.themes.map(([k, t]) => { const n = ss.filter(s => s.tags.includes(k) && filled(s)).length; return `<tr class="${n ? '' : 'gap'}"><td>${esc(t)}</td>${ss.map(s => `<td>${s.tags.includes(k) ? (filled(s) ? '●' : '○') : ''}</td>`).join('')}<td>${n ? n : '<b>none yet</b>'}</td></tr>`; }).join('')}</table>
    <p class="note">● complete story (title, situation, action and result) · ○ tagged but unfinished. ${gaps.length ? `<b>${gaps.length} theme${gaps.length > 1 ? 's have' : ' has'} no story yet:</b> ${gaps.map(g => esc(g[1])).join(', ')}.` : '<b>Every theme has a story.</b>'}</p>
    <p class="note">${md(F.matrixTip)}</p></div>`;
}

function questions(el, F) {
  const ss = slots(), map = (store().stories.qmap = store().stories.qmap || {});
  const qs = D().QUESTIONS.filter(q => q.round === 'behavioural' || q.round === 'tpm');
  el.innerHTML = `<div class="card" style="padding:14px 16px"><p class="note">${md(F.qIntro)}</p>
    ${qs.map(q => `<div class="qmap"><div><b>${esc(q.text)}</b><small>${esc(q.source)}${q.tags?.length ? ' · ' + q.tags.join(', ') : ''}</small></div>
      <select class="inp" data-q="${q.id}" aria-label="Story for this question"><option value="">Pick a story…</option>${ss.map((s, i) => s.title ? `<option value="${i}" ${map[q.id] === String(i) ? 'selected' : ''}>${i + 1}. ${esc(s.title)}</option>` : '').join('')}</select>
      <a class="btn mini" href="#/mock/q/${q.id}">Practise ↗</a></div>`).join('')}</div>`;
  $$('[data-q]', el).forEach(s => s.onchange = () => { map[s.dataset.q] = s.value; save(); });
}

function deep(el, F) {
  const st = store().stories, dd = (st.deep = st.deep || { slot: '', a: {} }), ss = slots();
  el.innerHTML = `<div class="card" style="padding:16px"><p class="note">${md(F.deepIntro)}</p>
    <label class="fld"><span>Your one deep project</span><select class="inp" id="dSlot"><option value="">Pick a story slot…</option>${ss.map((s, i) => s.title ? `<option value="${i}" ${dd.slot === String(i) ? 'selected' : ''}>${i + 1}. ${esc(s.title)}</option>` : '').join('')}</select></label>
    ${F.deep.map(([k, t, qs]) => `<div class="deepq"><h3>${esc(t)}</h3><ul class="sul">${qs.map(q => `<li>${md(q)}</li>`).join('')}</ul><textarea class="inp" rows="4" data-d="${k}" placeholder="Your answer, with numbers…">${esc(dd.a[k] || '')}</textarea></div>`).join('')}</div>`;
  $('#dSlot', el).onchange = e => { dd.slot = e.target.value; save(); };
  $$('[data-d]', el).forEach(t => t.oninput = () => { dd.a[t.dataset.d] = t.value; saveSoon(); });
}
