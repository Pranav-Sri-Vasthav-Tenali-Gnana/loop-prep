// App core: sidebar, home, lesson player, call prep, search, keyboard and router.
// Content comes from globalThis.LOOP (decrypted by boot.js); no company-specific text lives in this file.
import { $, $$, esc, md, D, store, save, touch, streak, role, today, daysBetween, toast, download, replaceStore } from './util.js';
import { Scene } from './scene.js';
import { renderBoard, boardFromLesson } from './board.js';
import { renderDrills, dueProblems } from './drills.js';
import { renderPlan } from './plan.js';
import { renderStories } from './stories.js';
import { renderMock } from './mock.js';
import { renderTest } from './test.js';

const L0 = D();
const view = $('#view'), side = $('#side');
document.title = L0.FACTS.title;
$('#brandName').textContent = L0.FACTS.brand;

/* ---------- lessons index (ordered by role) ---------- */
const MODS = L0.MODULES;
const modsFor = r => (L0.ORDER[r] || MODS.map(m => m.id)).map(id => MODS.find(m => m.id === id)).filter(Boolean);
let LESSONS = [];
function indexLessons() {
  LESSONS = [];
  modsFor(role()).forEach((m, mi) => m.ls.forEach(([id, t, sub], li) => LESSONS.push({ id, t, sub, m, mi, li })));
}
indexLessons();
const byId = id => LESSONS.find(l => l.id === id);
const isDone = id => !!store().lessons[id];
function setDone(id, on = true) {
  const s = store();
  if (on && !s.lessons[id]) { s.lessons[id] = Date.now(); touch(); }
  else if (!on) delete s.lessons[id];
  save();
}

/* ---------- theme, role, menu ---------- */
$('#themeBtn').onclick = () => {
  const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = t; localStorage.setItem('loop:theme', t);
};
$('#menuBtn').onclick = () => side.classList.toggle('open');
const roleSel = $('#roleSel');
roleSel.value = role();
roleSel.onchange = () => { store().settings.role = roleSel.value; save(); indexLessons(); toast(`Role: ${roleSel.selectedOptions[0].text}. Modules and the plan are reordered.`); route(); };

/* ---------- sidebar ---------- */
let openMods = new Set(JSON.parse(localStorage.getItem('loop:open') || '["m00"]'));
export function renderSide(curId) {
  const cur = byId(curId); if (cur) openMods.add(cur.m.id);
  const total = LESSONS.length, done = LESSONS.filter(l => isDone(l.id)).length;
  const mods = modsFor(role());
  side.innerHTML = `<div class="side-head">Course <small>${total} lessons</small></div>` +
    mods.map((m, i) => {
      const d = m.ls.filter(([id]) => isDone(id)).length;
      const head = m.g !== mods[i - 1]?.g ? `<div class="grp">${esc(m.g)}</div>` : '';
      return head + `<div class="mod ${openMods.has(m.id) ? 'open' : ''}" data-m="${m.id}">
        <button class="mod-btn" aria-expanded="${openMods.has(m.id)}"><span class="car">›</span><span class="dot" style="background:${m.c}"></span>${String(i).padStart(2, '0')}. ${esc(m.t)}<span class="cnt">${d}/${m.ls.length}</span></button>
        <ul>${m.ls.map(([id, t]) => `<li><a href="#/${id}/1" class="${id === curId ? 'on' : ''}"><span class="ck ${isDone(id) ? 'done' : ''}"></span>${esc(t)}</a></li>`).join('')}</ul></div>`;
    }).join('') +
    `<div class="grp">Pages</div><div class="side-links"><a href="#/call">☎ Call prep</a><a href="#/drills/due">↻ Due for review</a><a href="#/stories/matrix">▦ Story coverage</a></div>
    <div class="progress-card"><div class="row"><span>PROGRESS</span><span>${done} / ${total}</span></div><div class="bar"><i style="width:${done / total * 100}%"></i></div>
      <div class="side-backup"><button class="btn" id="expBtn" title="Download all progress, notes, stories and mocks as JSON">⇩ Export</button><button class="btn" id="impBtn" title="Restore from an exported JSON">⇧ Import</button><input type="file" id="impFile" accept="application/json" hidden></div></div>`;
  $$('.mod-btn', side).forEach(b => b.onclick = () => {
    const m = b.parentElement; m.classList.toggle('open'); b.setAttribute('aria-expanded', m.classList.contains('open'));
    m.classList.contains('open') ? openMods.add(m.dataset.m) : openMods.delete(m.dataset.m);
    localStorage.setItem('loop:open', JSON.stringify([...openMods]));
  });
  $$('a', side).forEach(a => a.addEventListener('click', () => side.classList.remove('open')));
  $('#expBtn').onclick = () => download(`loop-backup-${today()}.json`, JSON.stringify({ app: 'loop', exported: new Date().toISOString(), data: store() }, null, 2));
  $('#impBtn').onclick = () => $('#impFile').click();
  $('#impFile').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try { const o = JSON.parse(await f.text()); if (o.app !== 'loop' || !o.data) throw 0; if (!confirm('Replace all progress on this device with the backup from ' + (o.exported || 'the file') + '?')) return; replaceStore(o.data); toast('Backup restored.'); route(); }
    catch { toast('That file is not a Loop backup.'); }
  };
}

/* ---------- lesson player (scene engine from Fanout) ---------- */
function stateAt(L, idx) {
  let st = { show: Object.keys(L.nodes || {}), n: {}, f: [], m: [] };
  for (let i = 0; i <= idx; i++) {
    const s = L.steps[i];
    if (s.show) st.show = s.show;
    if (s.add) st.show = [...new Set([...st.show, ...s.add])];
    if (s.hide) st.show = st.show.filter(x => !s.hide.includes(x));
    if (s.o) { st.n = { ...st.n }; for (const k in s.o) st.n[k] = s.o[k] === null ? {} : { ...(st.n[k] || {}), ...s.o[k] }; }
    if (s.f) st.f = s.f;
    if (s.m) st.m = s.m;
  }
  return st;
}
let scene = null, curL = null, curIdx = 0, paused = false;

function loadLesson(id) {
  const meta = byId(id), c = L0.lessons[id]; if (!meta || !c) return null;
  // Steps marked with a role only show for that role (e.g. the loop overview shows TPM or SWE rounds).
  return { ...meta, ...c, steps: c.steps.filter(s => !s.role || s.role === role()) };
}
const callIco = { key: '✦', warn: '!', tip: '✓' }, callName = { key: 'KEY IDEA', warn: 'WATCH OUT', tip: 'GOOD TO KNOW' };

function lessonShell(L) {
  const crumb = `${String(L.mi).padStart(2, '0')}. ${esc(L.m.t)} / Lesson ${L.li + 1} of ${L.m.ls.length}`;
  return `<div class="lesson">
    <div class="lesson-main">
      <div class="lhead"><div><div class="crumb">${crumb}</div><h1>${esc(L.t)}</h1><p>${esc(L.sub)}</p></div>
        <div class="lhr"><div class="badges"><span class="badge">⏱ ${L.min || 8} min</span><span class="badge lv">${esc(L.lv || L.m.lv)}</span><span class="badge st">${L.steps.length} steps</span></div>
        <button class="btn ${isDone(L.id) ? 'on' : ''}" id="doneBtn" title="Mark complete (M)">${isDone(L.id) ? '✓ Completed' : 'Mark complete'}</button></div></div>
      <div class="card stage" id="stage">
        <div class="stage-top"><div class="metrics" id="metrics"></div>
          <div class="stage-ctl"><button class="btn" id="boardBtn" title="Copy this diagram onto the Design Board and edit it">⧉ Open on board</button><button class="btn" id="replayBtn">↻ Replay</button><button class="btn" id="pauseBtn">❚❚ Pause</button></div></div>
        <div class="svgwrap"><svg id="svg" role="img" aria-label="Animated diagram for this step"></svg></div>
        <div class="legend"><span><i style="background:var(--acc)"></i>flow</span><span><i style="background:var(--warn)"></i>busy / risk</span><span><i style="background:var(--bad)"></i>failure</span><span><i style="background:var(--acc2)"></i>request / event</span></div>
      </div>
      <div class="card timeline"><div class="tl-head"><span>IN THIS LESSON</span><span id="tlCount"></span></div><div class="tl" id="tl">
        ${L.steps.map((s, i) => `<button data-i="${i}"><span class="n">${i + 1}</span><span class="t">${esc(s.n)}</span></button>`).join('')}</div></div>
    </div>
    <div class="rcol">
      <div class="card step" id="stepPanel" aria-live="polite"></div>
      <div class="card learn"><h3>YOU'LL LEARN</h3><ul id="learnList">${(L.learn || []).map(x => `<li><i>✓</i><span>${md(x)}</span></li>`).join('')}</ul></div>
      ${L.template ? `<div class="card learn tpl"><h3>HOW TO ANSWER</h3><ol>${L.template.map(x => `<li>${md(x)}</li>`).join('')}</ol></div>` : ''}
      ${L.check ? `<div class="card learn"><h3>DESIGN CHECKLIST</h3><ul class="checkl">${L.check.map((x, k) => `<li><label><input type="checkbox" data-ck="${k}" ${store().lessons['ck:' + L.id + ':' + k] ? 'checked' : ''}> <span>${md(x)}</span></label></li>`).join('')}</ul></div>` : ''}
      ${L.next ? `<div class="card learn donext"><h3>DO THIS NEXT</h3>${L.next.map(([t, h]) => `<a class="btn" href="${esc(h)}">${md(t)} →</a>`).join('')}</div>` : ''}
      ${L.links?.length ? `<div class="card learn"><h3>GO DEEPER</h3><ul class="links">${L.links.map(([t, u, src]) => `<li><a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)} ↗</a>${src ? ` <small>${esc(src)}</small>` : ''}</li>`).join('')}</ul></div>` : ''}
    </div></div>`;
}

function renderStep(instantPrev = false) {
  const L = curL, i = curIdx, s = L.steps[i], st = stateAt(L, i), sc = scene;
  if (instantPrev && i > 0) sc.render(L.nodes, stateAt(L, i - 1), true);
  requestAnimationFrame(() => { if (sc === scene && curL === L) sc.render(L.nodes, st); });
  const mEl = $('#metrics'), old = mEl.dataset.vals ? JSON.parse(mEl.dataset.vals) : [];
  mEl.innerHTML = (L.met || []).map((lab, k) => {
    let v = st.m[k] ?? '–', cls = '';
    if (String(v)[0] === '!') { cls = 'bad'; v = v.slice(1); } else if (String(v)[0] === '+') { cls = 'good'; v = v.slice(1); }
    return `<div class="metric ${cls}${old.length && old[k] !== st.m[k] ? ' flash' : ''}"><small>${esc(lab)}</small><b>${esc(v)}</b></div>`;
  }).join('');
  mEl.dataset.vals = JSON.stringify(st.m);
  $$('#tl button').forEach((b, k) => b.className = k < i ? 'past' : k === i ? 'cur' : '');
  $('#tlCount').textContent = `Step ${i + 1} of ${L.steps.length}`;
  const items = $('#learnList').children, n = items.length;
  [...items].forEach((li, k) => li.classList.toggle('ok', i >= Math.ceil((k + 1) * (L.steps.length - 1) / n)));
  const next = L.steps[i + 1], nextLesson = LESSONS[LESSONS.findIndex(x => x.id === L.id) + 1];
  $('#stepPanel').innerHTML = `
    <div class="step-top"><span>STEP ${i + 1} / ${L.steps.length}</span><span class="tag ${s.tag}">${s.tag}</span></div>
    <h2>${md(s.h)}</h2>
    ${(s.p || []).filter(Boolean).map(p => `<p>${md(p)}</p>`).join('')}
    ${s.ul ? `<ul class="sul">${s.ul.map(x => `<li>${md(x)}</li>`).join('')}</ul>` : ''}
    ${s.table ? `<table class="rtable"><tr>${s.table[0].map(h => `<th>${md(h)}</th>`).join('')}</tr>${s.table.slice(1).map(r => `<tr>${r.map(c => `<td>${md(c)}</td>`).join('')}</tr>`).join('')}</table>` : ''}
    ${s.code ? `<pre class="scode">${esc(s.code)}</pre>` : ''}
    ${s.c ? `<div class="callout ${s.c[0]}"><span class="ci">${callIco[s.c[0]]}</span><div><small>${callName[s.c[0]]}</small>${md(s.c[1])}</div></div>` : ''}
    ${s.src ? `<div class="foot">${md(s.src)}</div>` : ''}
    <div class="step-nav"><button class="btn" id="backBtn" ${i === 0 ? 'disabled' : ''}>← Back</button>
      <button class="btn primary" id="nextBtn">${next ? `Next: ${esc(next.n)}` : nextLesson ? `Next lesson: ${esc(nextLesson.t)}` : 'Back to home'} <span>→</span></button></div>
    <div class="hint">← → step · J/K lesson · M complete · R replay</div>`;
  $('#backBtn').onclick = () => go(i - 1);
  $('#nextBtn').onclick = () => next ? go(i + 1) : (location.hash = nextLesson ? `#/${nextLesson.id}/1` : '#/');
  if (i === L.steps.length - 1 && !isDone(L.id)) { setDone(L.id); renderSide(L.id); syncDone(); }
}
function syncDone() { const b = $('#doneBtn'); if (b && curL) { b.classList.toggle('on', isDone(curL.id)); b.textContent = isDone(curL.id) ? '✓ Completed' : 'Mark complete'; } }
function toggleDone() { if (!curL) return; setDone(curL.id, !isDone(curL.id)); renderSide(curL.id); syncDone(); }
function go(i) {
  if (!curL || i < 0 || i >= curL.steps.length) return;
  history.replaceState(null, '', `#/${curL.id}/${i + 1}`);
  curIdx = i; renderStep();
}
function showLesson(id, step) {
  const L = loadLesson(id); if (!L) return showHome();
  renderSide(id);
  curL = L; curIdx = Math.min(Math.max(0, step - 1), L.steps.length - 1); paused = false;
  view.innerHTML = lessonShell(L); view.scrollTop = 0;
  scene = new Scene($('#svg'));
  scene.render(L.nodes, stateAt(L, Math.max(0, curIdx - 1)), true);
  renderStep();
  $('#tl').onclick = e => { const b = e.target.closest('button'); if (b) go(+b.dataset.i); };
  $('#replayBtn').onclick = replay;
  $('#pauseBtn').onclick = togglePause;
  $('#doneBtn').onclick = toggleDone;
  $('#boardBtn').onclick = () => { boardFromLesson(L, stateAt(L, curIdx)); location.hash = '#/board'; };
  $$('[data-ck]', view).forEach(c => c.onchange = () => { const k = 'ck:' + L.id + ':' + c.dataset.ck; c.checked ? store().lessons[k] = 1 : delete store().lessons[k]; save(); });
}
function replay() { if (curL) renderStep(true); }
function togglePause() {
  if (!scene) return; paused = !paused;
  paused ? scene.svg.pauseAnimations() : scene.svg.unpauseAnimations();
  $('#pauseBtn').innerHTML = paused ? '▶ Play' : '❚❚ Pause';
}

/* ---------- home ---------- */
function daysLeft() { const d = store().settings.interviewDate; return d ? daysBetween(today(), d) : null; }
function showHome() {
  curL = null; renderSide(null);
  const F = L0.FACTS, done = LESSONS.filter(l => isDone(l.id)).length, dl = daysLeft(), due = dueProblems().length;
  const nextL = LESSONS.find(l => !isDone(l.id)) || LESSONS[0];
  const mods = modsFor(role()), ci = store().checkins[today()];
  view.innerHTML = `<div class="page">
    <div class="hero"><div><div class="crumb">${esc(F.kicker)} · ROLE: ${role() === 'tpm' ? 'TPM' : 'BACKEND / SDE'}</div>
      <h1>${esc(F.hero[0])}<br><em>${esc(F.hero[1])}</em></h1>
      <p>${md(F.intro)}</p>
      <div class="cta"><a class="btn primary" href="#/${nextL.id}/1">${done ? 'Continue' : 'Start'}: ${esc(nextL.t)} →</a><a class="btn" href="#/plan">Today's plan</a><a class="btn" href="#/drills">Drills</a><a class="btn" href="#/mock">Mock round</a><a class="btn" href="#/call">Call prep</a></div></div>
      <div class="stats s4"><div><b>${LESSONS.length}</b><small>lessons</small></div><div><b>${done}</b><small>completed</small></div>
        <div><b>${dl === null ? '–' : dl < 0 ? 'done' : dl}</b><small>${dl === null ? '<a href="#/plan">set interview date</a>' : 'days to interview'}</small></div><div><b>${streak()}🔥</b><small>day streak</small></div></div></div>
    <div class="home-row">
      ${due ? `<a class="card due-card" href="#/drills/due"><b>↻ ${due} problem${due > 1 ? 's' : ''} due for review today</b><span>Spaced repetition: 3, 7 and 21 days after you solve one.</span></a>` : `<div class="card due-card calm"><b>No reviews due today</b><span>Solve a drill and it comes back in 3, 7 and 21 days.</span></div>`}
      ${ci ? `<div class="card due-card calm"><b>✓ Morning check-in done</b><span>${esc(ci.plan || 'Plan set')}</span></div>` : `<a class="card due-card warn" href="#/plan"><b>☀ Morning check-in</b><span>What did you study yesterday? Did the morning session happen? Takes 30 seconds.</span></a>`}
    </div>
    ${[...new Set(mods.map(m => m.g))].map(g => `<div class="section-title">${esc(g.toUpperCase())}</div>
    <div class="grid">${mods.map((m, i) => m.g !== g ? '' : `<div class="card mcard"><div class="hd"><span class="num"><i class="mdot" style="background:${m.c}"></i>MODULE ${String(i).padStart(2, '0')}</span><span class="badge" style="border-color:${m.c};color:${m.c}">${esc(m.lv)}</span></div>
      <h3>${esc(m.t)}</h3><p>${esc(m.d)}</p>${m.rn ? `<p class="mref">Read next: ${md(m.rn)}</p>` : ''}<ol>${m.ls.map(([id, t]) => `<li class="${isDone(id) ? 'done' : ''}"><a href="#/${id}/1">${esc(t)}</a></li>`).join('')}</ol></div>`).join('')}</div>`).join('')}
    <p class="note src-note">${md(F.sourceNote)}</p></div>`;
}

/* ---------- call prep ---------- */
function showCall() {
  curL = null; renderSide(null);
  const C = L0.FACTS.call, s = store(), cp = s.callprep || (s.callprep = { ck: {}, notes: '' });
  const block = (h, items, key) => `<div class="card cp-card"><h3>${esc(h)}</h3><ul class="checkl">${items.map((x, k) => `<li><label><input type="checkbox" data-cp="${key}:${k}" ${cp.ck[key + ':' + k] ? 'checked' : ''}> <span>${md(x)}</span></label></li>`).join('')}</ul></div>`;
  view.innerHTML = `<div class="page"><div class="crumb">PAGES</div><h1 style="font-size:30px;margin:4px 0">${esc(C.title)}</h1><p class="note">${md(C.intro)}</p>
    <div class="cp-grid">${C.blocks.map(([h, items], i) => block(h, items, 'b' + i)).join('')}
      <div class="card cp-card dont"><h3>What not to say</h3><ul>${C.dont.map(x => `<li>${md(x)}</li>`).join('')}</ul></div>
      <div class="card cp-card"><h3>Your notes for the call</h3><p class="note">Saved on this device only.</p><textarea class="inp" id="cpNotes" rows="9" placeholder="Names, team details, what they said, follow-ups…">${esc(cp.notes)}</textarea></div></div>
    <div class="callout warn" style="margin-top:14px"><span class="ci">!</span><div><small>BEFORE YOU RESIGN</small>${md(C.reminder)}</div></div></div>`;
  $$('[data-cp]', view).forEach(c => c.onchange = () => { cp.ck[c.dataset.cp] = c.checked; save(); });
  $('#cpNotes').oninput = e => { cp.notes = e.target.value; save(); };
}

/* ---------- search ---------- */
const pop = $('#searchPop'), input = $('#searchInput'), results = $('#searchResults');
let sel = 0;
function openSearch() { pop.hidden = false; input.value = ''; doSearch(); input.focus(); }
function closeSearch() { pop.hidden = true; }
function doSearch() {
  const q = input.value.trim().toLowerCase(), has = s => !q || s.toLowerCase().includes(q);
  const hits = [
    ...LESSONS.filter(l => has(l.t + ' ' + l.sub + ' ' + l.m.t)).map(l => [`#/${l.id}/1`, l.t, `Lesson · ${l.m.t}`]),
    ...(q ? L0.PROBLEMS.filter(p => has(p.t + ' ' + p.topic)).map(p => [`#/drills/p/${p.id}`, p.t, `Drill · ${p.diff}`]) : []),
    ...(q ? L0.QUESTIONS.filter(x => has(x.text)).map(x => [`#/mock/q/${x.id}`, x.text, `Mock question · ${x.round}`]) : []),
    ...(q ? [['#/call', 'Call prep', 'Page'], ['#/stories', 'Stories (STAR editor)', 'Page'], ['#/plan', 'Daily plan', 'Page']].filter(x => has(x[1])) : []),
  ].slice(0, 40);
  sel = 0;
  results.innerHTML = hits.map(([h, t, s], i) => `<a href="${h}" class="${i ? '' : 'sel'}">${esc(t)}<small>${esc(s)}</small></a>`).join('') || '<div style="padding:14px" class="note">No matches</div>';
}
$('#searchBtn').onclick = openSearch;
pop.onclick = e => { if (e.target === pop || e.target.closest('a')) closeSearch(); };
input.oninput = doSearch;
input.onkeydown = e => {
  const as = $$('a', results);
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + as.length) % as.length; as.forEach((a, i) => a.classList.toggle('sel', i === sel)); as[sel]?.scrollIntoView({ block: 'nearest' }); }
  if (e.key === 'Enter' && as[sel]) { location.hash = as[sel].getAttribute('href'); closeSearch(); }
  if (e.key === 'Escape') closeSearch();
};

/* ---------- keyboard ---------- */
document.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openSearch(); return; }
  const modal = $('.modal'); if (modal && e.key === 'Escape') { modal.dispatchEvent(new MouseEvent('click', { bubbles: true })); return; }
  if (modal) return;
  if (!pop.hidden || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) || e.ctrlKey || e.metaKey || e.altKey) return;
  if (document.body.classList.contains('full')) return;
  if (e.key === '/') { e.preventDefault(); openSearch(); return; }
  if (!curL) return;
  const k = e.key.toLowerCase(), li = LESSONS.findIndex(x => x.id === curL.id);
  if (e.key === 'ArrowRight') go(curIdx + 1);
  else if (e.key === 'ArrowLeft') go(curIdx - 1);
  else if (k === 'j' && LESSONS[li + 1]) location.hash = `#/${LESSONS[li + 1].id}/1`;
  else if (k === 'k' && LESSONS[li - 1]) location.hash = `#/${LESSONS[li - 1].id}/1`;
  else if (k === 'm') toggleDone();
  else if (k === 'r') replay();
  else if (e.key === ' ') { e.preventDefault(); togglePause(); }
});

/* ---------- router ---------- */
const TABS = ['drills', 'mock', 'stories', 'board', 'plan', 'test'];
function route() {
  const parts = location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
  const tab = TABS.includes(parts[0]) ? parts[0] : 'learn';
  $$('.tabs a').forEach(a => { a.classList.toggle('on', a.dataset.tab === tab); a.toggleAttribute('aria-current', a.dataset.tab === tab); });
  side.classList.remove('open');
  document.body.classList.toggle('full', tab === 'board');
  if (tab !== 'board') window.__boardCleanup?.();
  window.__pageCleanup?.(); window.__pageCleanup = null;
  const ctx = { renderSide, LESSONS: () => LESSONS, lessonDone: isDone };
  if (tab !== 'learn') { curL = null; scene = null; }
  if (tab === 'board') renderBoard(view, parts[1]);
  else if (tab === 'drills') { renderSide(null); renderDrills(view, parts, ctx); }
  else if (tab === 'plan') { renderSide(null); renderPlan(view, parts, ctx); }
  else if (tab === 'stories') { renderSide(null); renderStories(view, parts, ctx); }
  else if (tab === 'mock') { renderSide(null); renderMock(view, parts, ctx); }
  else if (tab === 'test') { renderSide(null); renderTest(view, parts, ctx); }
  else if (parts[0] === 'call') showCall();
  else if (parts[0] && byId(parts[0])) {
    if (curL && curL.id === parts[0]) { const i = (+parts[1] || 1) - 1; if (i !== curIdx) { curIdx = Math.min(i, curL.steps.length - 1); renderStep(); } }
    else showLesson(parts[0], +parts[1] || 1);
  } else showHome();
  if (tab !== 'board' && !(curL && parts[0] === curL.id && parts[1])) view.scrollTop = 0;
}
window.addEventListener('hashchange', route);
route();
