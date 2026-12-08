// DSA Drills: links into the paid practice sites (never their content), progress, self-rating, notes,
// spaced review (3 / 7 / 21 days) and an interview-mode timer.
import { $, $$, esc, md, D, store, save, touch, today, addDays, toast, fmtTime } from './util.js';

const REVIEW = [3, 7, 21];
const FREQ = { '30d': ['Last 30 days', 0], '3m': ['Last 3 months', 1], '6m': ['Last 6 months', 2], undated: ['Reported, undated', 3], theme: ['Write-up theme', 4] };
const P = () => store().problems;
const st = id => P()[id] || {};
export const isSolved = id => !!st(id).done;

export function dueProblems(day = today()) {
  return D().PROBLEMS.filter(p => { const s = st(p.id); return s.done && s.reviewAt?.some((d, i) => !s.reviewed?.[i] && d <= day); });
}
const nextReview = s => s.reviewAt?.find((d, i) => !s.reviewed?.[i]);

function markSolved(id, on, imported = false) {
  const s = P()[id] || (P()[id] = {});
  if (on) {
    s.done = true; s.solvedAt = today(); s.imported = imported || undefined;
    s.reviewAt = imported ? [] : REVIEW.map(n => addDays(s.solvedAt, n)); s.reviewed = [];
    if (!imported) touch();
  } else { s.done = false; delete s.reviewAt; delete s.reviewed; delete s.solvedAt; delete s.imported; }
  save();
}
function markReviewed(id) {
  const s = st(id), i = s.reviewAt?.findIndex((d, k) => !s.reviewed?.[k]);
  if (i == null || i < 0) return;
  (s.reviewed = s.reviewed || [])[i] = today(); save(); touch();
  toast(i + 1 < s.reviewAt.length ? `Reviewed. Next review on ${s.reviewAt[i + 1]}.` : 'Final review done. This one is locked in.');
}

const g = (site, t) => `https://www.google.com/search?q=${encodeURIComponent(`site:${site} ${t}`)}`;
function links(p) {
  const nc = p.nc ? `<a class="lk nc" href="https://neetcode.io/problems/${esc(p.nc)}/question" target="_blank" rel="noopener" title="Open on NeetCode">NeetCode ↗</a>` : `<a class="lk nc dim" href="${g('neetcode.io', p.t)}" target="_blank" rel="noopener" title="Not in the NeetCode lists we checked: search for it">search NC</a>`;
  const tuf = p.tuf ? `<a class="lk tuf" href="${esc(p.tuf)}" target="_blank" rel="noopener" title="Open on takeUforward">TUF ↗</a>` : `<a class="lk tuf dim" href="${g('takeuforward.org', p.t)}" target="_blank" rel="noopener" title="Search takeUforward">search TUF</a>`;
  const lc = p.lc ? `<a class="lk lc" href="https://leetcode.com/problems/${esc(p.lc)}/" target="_blank" rel="noopener" title="Open on LeetCode">LC ↗</a>` : '';
  return nc + tuf + lc;
}

let filt = JSON.parse(sessionStorage.getItem('loop:dfilt') || '{"topic":"all","status":"all","diff":"all","q":"","view":"topics"}');
let openRow = null;

export function renderDrills(view, parts) {
  const DD = D(), F = DD.FACTS.drills;
  if (parts[1] === 'due') filt.status = 'due', filt.view = 'list';
  if (parts[1] === 'p' && parts[2]) { openRow = parts[2]; filt = { ...filt, q: '', status: 'all', topic: 'all', diff: 'all' }; }
  const all = DD.PROBLEMS, solved = all.filter(p => isSolved(p.id)).length, due = dueProblems().length;
  view.innerHTML = `<div class="page wide drills">
    <div class="crumb">DRILLS · LINKS INTO YOUR PRACTICE SITES</div>
    <h1 style="font-size:30px;margin:4px 0">DSA Drills</h1>
    <p class="note">${md(F.intro)}</p>
    <div class="stats s4 inline"><div><b>${solved}/${all.length}</b><small>solved here</small></div><div><b>${all.filter(p => p.pri).length}</b><small>core list</small></div><div><b>${due}</b><small>due for review</small></div><div><b>${all.filter(p => p.freq || p.tuf90).length}</b><small>reported for this company</small></div></div>
    <div class="card sync-card"><b>Progress on the sites (as recorded):</b> ${md(F.sync)}${tufTodo().length ? ` <button class="btn mini" id="tufImport" title="Marks the problems takeUforward showed as solved on 2026-12-08, without review dates">Import takeUforward solved (${tufTodo().length})</button>` : ''}</div>
    <div class="dfilters">
      <div class="seg" role="group" aria-label="View">${[['topics', 'By topic'], ['priority', 'Company priority'], ['tuf', 'takeUforward · 90 days'], ['list', 'All']].map(([k, t]) => `<button data-view="${k}" class="${filt.view === k ? 'on' : ''}">${t}</button>`).join('')}</div>
      <select id="fTopic" aria-label="Topic"><option value="all">All topics</option>${DD.TOPICS.map(([id, t]) => `<option value="${id}" ${filt.topic === id ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>
      <select id="fDiff" aria-label="Difficulty">${['all', 'Easy', 'Medium', 'Hard'].map(d => `<option ${filt.diff === d ? 'selected' : ''} value="${d}">${d === 'all' ? 'Any difficulty' : d}</option>`).join('')}</select>
      <select id="fStatus" aria-label="Status">${[['all', 'Any status'], ['todo', 'Unsolved'], ['done', 'Solved'], ['due', 'Due for review']].map(([k, t]) => `<option value="${k}" ${filt.status === k ? 'selected' : ''}>${t}</option>`).join('')}</select>
      <input class="inp" id="fQ" placeholder="Filter by title…" value="${esc(filt.q)}" aria-label="Filter by title">
      <button class="btn primary" id="timerBtn">⏱ Interview timer</button>
    </div>
    <div id="dlist"></div>
    <div class="card" style="margin-top:16px;padding:14px 16px"><h3 style="font-size:15px">Build-a-game practice</h3><p class="note">${md(F.games)}</p></div>
    <p class="note src-note">${md(F.source)}</p></div>`;
  $$('[data-view]', view).forEach(b => b.onclick = () => { filt.view = b.dataset.view; persist(); renderDrills(view, []); });
  $('#fTopic').onchange = e => { filt.topic = e.target.value; persist(); list(); };
  $('#fDiff').onchange = e => { filt.diff = e.target.value; persist(); list(); };
  $('#fStatus').onchange = e => { filt.status = e.target.value; persist(); list(); };
  $('#fQ').oninput = e => { filt.q = e.target.value; persist(); list(); };
  $('#timerBtn').onclick = () => openTimer(null);
  const ti = $('#tufImport'); if (ti) ti.onclick = () => { const ids = tufTodo(); ids.forEach(p => markSolved(p.id, true, true)); toast(`${ids.length} marked as already solved from takeUforward.`); renderDrills(view, []); };
  list();
  if (openRow) setTimeout(() => $(`[data-row="${CSS.escape(openRow)}"]`)?.scrollIntoView({ block: 'center' }), 50);
}
const tufTodo = () => D().PROBLEMS.filter(p => p.tufSolved && !isSolved(p.id));
const persist = () => sessionStorage.setItem('loop:dfilt', JSON.stringify(filt));

function pass(p) {
  const s = st(p.id), day = today();
  if (filt.topic !== 'all' && p.topic !== filt.topic) return false;
  if (filt.diff !== 'all' && p.diff !== filt.diff) return false;
  if (filt.status === 'todo' && s.done) return false;
  if (filt.status === 'done' && !s.done) return false;
  if (filt.status === 'due' && !(s.done && s.reviewAt?.some((d, i) => !s.reviewed?.[i] && d <= day))) return false;
  if (filt.q && !p.t.toLowerCase().includes(filt.q.toLowerCase())) return false;
  return true;
}

function row(p) {
  const s = st(p.id), nr = nextReview(s), dueNow = nr && nr <= today(), open = openRow === p.id;
  return `<div class="prow ${s.done ? 'done' : ''} ${open ? 'open' : ''}" data-row="${esc(p.id)}">
    <div class="pmain">
      <input type="checkbox" class="pck" ${s.done ? 'checked' : ''} aria-label="Solved: ${esc(p.t)}" title="Solved">
      <button class="ptitle" aria-expanded="${open}">${esc(p.t)}</button>
      <span class="pchips">${p.pri ? '<span class="chipx pri" title="In the core priority list">core</span>' : ''}${p.freq ? `<span class="chipx f-${p.freq}" title="${esc(FREQ[p.freq][0])} (candidate-reported)">${esc(FREQ[p.freq][0])}</span>` : ''}${p.tuf90 ? `<span class="chipx tufc" title="Rank ${p.tuf90} on takeUforward’s company page, last 90 days (${esc(p.tufTopic || '')}, fetched 2026-12-08)">TUF #${p.tuf90}</span>` : ''}${p.topic === 'tuf' ? `<span class="chipx t-${esc(p.tufDiff)}" title="takeUforward difficulty (filters treat Basic as Easy, Core as Medium, Pro as Hard)">${esc(p.tufDiff)}</span>` : `<span class="chipx d-${p.diff}">${p.diff}</span>`}</span>
      <span class="plinks">${links(p)}</span>
      <span class="prate" role="group" aria-label="Self-rating">${[1, 2, 3].map(n => `<button data-rate="${n}" class="${s.rating === n ? 'on' : ''}" title="${['', 'Shaky: needed help', 'OK: solved with effort', 'Solid: clean and fast'][n]}">${n}</button>`).join('')}</span>
      <span class="prev">${s.done ? (s.imported ? '<small title="Marked as already solved">imported</small>' : nr ? (dueNow ? '<button class="btn mini warn" data-rev>Review now</button>' : `<small>review ${nr}</small>`) : '<small>✓ reviewed ×3</small>') : ''}</span>
      <button class="btn mini" data-time title="Interview-mode timer for this problem">⏱${s.best ? ' ' + fmtTime(s.best) : ''}</button>
    </div>
    ${open ? `<div class="pmore"><textarea class="inp" data-notes rows="4" placeholder="Your notes: pattern, edge cases, mistakes, the one line that unlocks it…">${esc(s.notes || '')}</textarea>
      <div class="note">${p.note ? md(p.note) + ' · ' : ''}${s.solvedAt ? `Solved ${s.solvedAt}. ` : ''}${s.reviewAt?.length ? 'Reviews: ' + s.reviewAt.map((d, i) => s.reviewed?.[i] ? `<s>${d}</s>` : d).join(' → ') : ''}</div></div>` : ''}
  </div>`;
}

function list() {
  const el = $('#dlist'); if (!el) return;
  const DD = D(), ps = DD.PROBLEMS.filter(pass);
  if (!ps.length) { el.innerHTML = '<div class="card" style="padding:16px"><p class="note">Nothing matches these filters.</p></div>'; return; }
  if (filt.view === 'topics') {
    el.innerHTML = DD.TOPICS.map(([id, t, why]) => {
      const tp = ps.filter(p => p.topic === id); if (!tp.length) return '';
      const all = DD.PROBLEMS.filter(p => p.topic === id), d = all.filter(p => isSolved(p.id)).length;
      return `<div class="card tsec"><div class="thead"><div><h3>${esc(t)}</h3><p class="note">${md(why)}</p></div>
        <div class="tside"><span class="mono">${d}/${all.length}</span><div class="bar"><i style="width:${d / all.length * 100}%"></i></div>
        <button class="btn mini" data-bulk="${id}" title="For problems you already solved on NeetCode or takeUforward">Mark topic as already solved…</button></div></div>${tp.map(row).join('')}</div>`;
    }).join('');
  } else {
    const sorted = filt.view === 'priority'
      ? ps.filter(p => p.freq).sort((a, b) => (FREQ[a.freq][1] - FREQ[b.freq][1]) || (isSolved(a.id) - isSolved(b.id)) || a.t.localeCompare(b.t))
      : filt.view === 'tuf' ? ps.filter(p => p.tuf90).sort((a, b) => a.tuf90 - b.tuf90) : ps;
    const head = filt.view === 'priority' ? ['Company priority', DD.FACTS.drills.priority] : filt.view === 'tuf' ? ['takeUforward company list · last 90 days', DD.FACTS.drills.tuf] : null;
    if (!sorted.length) { el.innerHTML = '<div class="card" style="padding:16px"><p class="note">Nothing matches these filters.</p></div>'; return; }
    el.innerHTML = `<div class="card tsec">${head ? `<div class="thead"><div><h3>${esc(head[0])}</h3><p class="note">${md(head[1] || '')}</p></div></div>` : ''}${sorted.map(row).join('')}</div>`;
  }
  el.onclick = e => {
    const r = e.target.closest('[data-row]'), b = e.target.closest('button');
    if (b?.dataset.bulk) return bulk(b.dataset.bulk);
    if (!r) return;
    const id = r.dataset.row;
    if (e.target.closest('.ptitle')) { openRow = openRow === id ? null : id; return list(); }
    if (b?.dataset.rate) { const s = P()[id] || (P()[id] = {}); s.rating = s.rating === +b.dataset.rate ? undefined : +b.dataset.rate; save(); return list(); }
    if (b?.hasAttribute('data-rev')) { markReviewed(id); return list(); }
    if (b?.hasAttribute('data-time')) return openTimer(id);
  };
  el.onchange = e => {
    const r = e.target.closest('[data-row]'); if (!r || !e.target.classList.contains('pck')) return;
    markSolved(r.dataset.row, e.target.checked);
    if (e.target.checked) toast('Solved. Reviews scheduled in 3, 7 and 21 days.');
    list();
  };
  el.oninput = e => { const r = e.target.closest('[data-row]'); if (r && e.target.dataset.notes !== undefined) { (P()[r.dataset.row] || (P()[r.dataset.row] = {})).notes = e.target.value; save(); } };
}

function bulk(topic) {
  const DD = D(), ps = DD.PROBLEMS.filter(p => p.topic === topic && !isSolved(p.id));
  if (!ps.length) return toast('Everything in this topic is already marked solved.');
  const dlg = document.createElement('div'); dlg.className = 'modal';
  dlg.innerHTML = `<div class="card mbox" role="dialog" aria-modal="true" aria-label="Mark as already solved"><h3>Already solved elsewhere?</h3>
    <p class="note">Tick the ones you have already solved on NeetCode or takeUforward. They are marked solved without review dates (add a rating later if you want them back in rotation).</p>
    <div class="bulk-list">${ps.map(p => `<label><input type="checkbox" value="${esc(p.id)}" checked> ${esc(p.t)} <small>${p.diff}</small></label>`).join('')}</div>
    <div class="step-nav"><button class="btn" data-x>Cancel</button><button class="btn" data-none>Untick all</button><button class="btn primary" data-ok>Mark ticked as solved</button></div></div>`;
  document.body.appendChild(dlg);
  const close = () => dlg.remove();
  dlg.onclick = e => {
    if (e.target === dlg || e.target.hasAttribute('data-x')) close();
    if (e.target.hasAttribute('data-none')) $$('input', dlg).forEach(i => i.checked = false);
    if (e.target.hasAttribute('data-ok')) { const ids = $$('input:checked', dlg).map(i => i.value); ids.forEach(id => markSolved(id, true, true)); close(); toast(`${ids.length} marked as already solved.`); list(); }
  };
}

/* ---------- interview-mode timer ---------- */
function openTimer(id) {
  const DD = D(), T = DD.FACTS.drills.timer, p = id && DD.PROBLEMS.find(x => x.id === id);
  const phases = T.phases, total = phases.reduce((a, x) => a + x[1], 0) * 60;
  let left = total, run = false, h = null;
  const dlg = document.createElement('div'); dlg.className = 'modal';
  dlg.innerHTML = `<div class="card mbox timer" role="dialog" aria-modal="true" aria-label="Interview timer">
    <div class="crumb">INTERVIEW MODE${p ? ' · ' + esc(p.t) : ''}</div>
    <div class="tbig mono" id="tLeft">${fmtTime(left)}</div><div class="tphase" id="tPhase"></div>
    <div class="tbar">${phases.map(([n, m]) => `<div style="flex:${m}" data-ph="${esc(n)}" title="${esc(n)} · ${m} min"><i></i><small>${m <= 3 ? m + 'm' : esc(n) + ' ' + m + 'm'}</small></div>`).join('')}</div>
    <div class="callout tip"><span class="ci">✓</span><div><small>REMEMBER</small>${md(T.reminder)}</div></div>
    <ul class="sul" id="tTips"></ul>
    <div class="step-nav"><button class="btn" data-reset>Reset</button><button class="btn" data-close>Close</button><button class="btn primary" data-go>Start</button></div>
    ${p ? '<button class="btn" data-stop style="width:100%;margin-top:8px">Stop and save my time</button>' : ''}</div>`;
  document.body.appendChild(dlg);
  const draw = () => {
    const el = total - left; let acc = 0, cur = phases[phases.length - 1];
    $$('[data-ph]', dlg).forEach((b, i) => { const len = phases[i][1] * 60, f = Math.min(1, Math.max(0, (el - acc) / len)); b.querySelector('i').style.width = f * 100 + '%'; if (el >= acc && el < acc + len) cur = phases[i]; acc += len; });
    $('#tLeft', dlg).textContent = left >= 0 ? fmtTime(left) : '+' + fmtTime(-left);
    $('#tLeft', dlg).classList.toggle('over', left < 0);
    $('#tPhase', dlg).textContent = left < 0 ? 'Over time: wrap up and state what you would test next' : `${cur[0]}: ${cur[2]}`;
    $('#tTips', dlg).innerHTML = (cur[3] || []).map(x => `<li>${md(x)}</li>`).join('');
  };
  const stop = () => { clearInterval(h); h = null; run = false; $('[data-go]', dlg).textContent = 'Resume'; };
  const close = () => { stop(); dlg.remove(); window.__pageCleanup = null; };
  window.__pageCleanup = close;
  draw();
  dlg.onclick = e => {
    const b = e.target;
    if (b === dlg || b.hasAttribute('data-close')) close();
    if (b.hasAttribute('data-reset')) { stop(); left = total; $('[data-go]', dlg).textContent = 'Start'; draw(); }
    if (b.hasAttribute('data-go')) { if (run) return stop(); run = true; b.textContent = 'Pause'; h = setInterval(() => { left--; draw(); }, 1000); }
    if (b.hasAttribute('data-stop')) {
      const used = total - left, s = P()[id] || (P()[id] = {});
      s.times = [...(s.times || []), used].slice(-10); s.best = Math.min(s.best || Infinity, used); save(); touch();
      close(); toast(`Saved ${fmtTime(used)} for ${p.t}.`); list();
    }
  };
}
