// Mock runner: pick a round, get a random question, timer, notes, self-score, history and trend.
import { $, $$, esc, md, D, store, save, touch, toast, fmtTime, today } from './util.js';

let pick = null, h = null, left = 0, run = false;
const SCORES = [['structure', 'Structure'], ['depth', 'Depth'], ['comm', 'Communication']];

export function renderMock(view, parts) {
  const DD = D(), R = DD.ROUNDS, s = store();
  if (parts[1] === 'q' && parts[2]) { const q = DD.QUESTIONS.find(x => x.id === parts[2]); if (q) pick = { round: q.round, q }; }
  if (!pick) { const r = localStorage.getItem('loop:mockround') || (store().settings.role === 'tpm' ? 'tpm' : 'coding'); pick = { round: r, q: null }; }
  const rd = R.find(r => r[0] === pick.round) || R[0];
  window.__pageCleanup = () => { clearInterval(h); h = null; run = false; };
  view.innerHTML = `<div class="page wide"><div class="crumb">MOCK · PRACTICE ONE ROUND</div><h1 style="font-size:30px;margin:4px 0">Mock round</h1>
    <p class="note">${md(DD.FACTS.mock.intro)}</p>
    <div class="seg wrap" role="group" aria-label="Round type">${R.map(([k, t]) => `<button data-r="${k}" class="${k === rd[0] ? 'on' : ''}">${esc(t)}</button>`).join('')}</div>
    <div class="mock-grid"><div>
      <div class="card mq">${pick.q ? `<div class="crumb">${esc(rd[1].toUpperCase())} · ${esc(pick.q.source)}</div><h2>${esc(pick.q.text)}</h2>${pick.q.hint ? `<p class="note">${md(pick.q.hint)}</p>` : ''}` : `<h2>${esc(rd[1])}</h2><p class="note">${md(rd[3])}</p>`}
        <div class="step-nav"><button class="btn primary" id="mNew">${pick.q ? '↻ Another question' : 'Give me a question'}</button>
          <span class="mtimer mono" id="mT">${fmtTime(rd[2] * 60)}</span><button class="btn" id="mGo" ${pick.q ? '' : 'disabled'}>Start ${rd[2]}-min timer</button></div></div>
      ${pick.q ? `<div class="card mq"><label class="fld"><span>Your notes / answer outline</span><textarea class="inp" id="mNotes" rows="10" placeholder="Write the outline you would say: structure first, then specifics, then the number."></textarea></label>
        <div class="scores3">${SCORES.map(([k, t]) => `<div><small>${t}</small><div class="seg" role="group" aria-label="${t} score">${[1, 2, 3, 4, 5].map(n => `<button data-s="${k}" data-v="${n}">${n}</button>`).join('')}</div></div>`).join('')}</div>
        <div class="step-nav"><a class="btn" id="mClaude" target="_blank" rel="noopener">Ask Claude to critique ↗</a><button class="btn primary" id="mSave">Save attempt</button></div>
        <p class="note">${md(DD.FACTS.mock.rubric)}</p></div>` : ''}
    </div><div>
      <div class="card mq"><h3>Trend</h3>${chart(s.mocks)}</div>
      <div class="card mq"><h3>History</h3>${s.mocks.length ? `<table class="rtable"><tr><th>Date</th><th>Round</th><th>Question</th><th>S/D/C</th></tr>${s.mocks.slice().reverse().slice(0, 25).map(m => `<tr><td>${esc(m.date)}</td><td>${esc((R.find(r => r[0] === m.round) || [, m.round])[1])}</td><td>${esc(m.text)}</td><td class="mono">${m.scores.structure}/${m.scores.depth}/${m.scores.comm}</td></tr>`).join('')}</table>` : '<p class="note">No attempts yet.</p>'}</div>
    </div></div></div>`;
  $$('[data-r]', view).forEach(b => b.onclick = () => { localStorage.setItem('loop:mockround', b.dataset.r); pick = { round: b.dataset.r, q: null }; stop(); renderMock(view, ['mock']); });
  $('#mNew').onclick = () => {
    const pool = DD.QUESTIONS.filter(q => q.round === rd[0] && q.id !== pick.q?.id);
    pick = { round: rd[0], q: pool[Math.floor(Math.random() * pool.length)] || pick.q }; stop();
    history.replaceState(null, '', '#/mock'); renderMock(view, ['mock']);
  };
  left = rd[2] * 60;
  $('#mGo').onclick = e => {
    if (run) { stop(); e.target.textContent = 'Resume'; return; }
    run = true; e.target.textContent = 'Pause';
    h = setInterval(() => { left--; const t = $('#mT'); if (!t) return stop(); t.textContent = left >= 0 ? fmtTime(left) : '+' + fmtTime(-left); t.classList.toggle('over', left < 0); }, 1000);
  };
  if (!pick.q) return;
  const sc = {};
  $$('[data-s]', view).forEach(b => b.onclick = () => { sc[b.dataset.s] = +b.dataset.v; $$(`[data-s="${b.dataset.s}"]`, view).forEach(x => x.classList.toggle('on', x === b)); });
  const cl = $('#mClaude');
  const upd = () => { cl.href = 'https://claude.ai/new?q=' + encodeURIComponent(DD.FACTS.mock.claude.replace('{round}', rd[1]).replace('{q}', pick.q.text).replace('{a}', $('#mNotes').value || '(paste your answer here)')); };
  $('#mNotes').oninput = upd; upd();
  $('#mSave').onclick = () => {
    if (SCORES.some(([k]) => !sc[k])) return toast('Score all three (1 to 5) first.');
    s.mocks.push({ date: today(), round: rd[0], qid: pick.q.id, text: pick.q.text, scores: { ...sc }, secs: rd[2] * 60 - left, notes: $('#mNotes').value });
    save(); touch(); stop(); toast('Attempt saved.'); renderMock(view, ['mock']);
  };
}
function stop() { clearInterval(h); h = null; run = false; }

// Average self-score per attempt (1 to 5), one series: no legend; each point has a hover title; the table is the text view.
function chart(ms) {
  if (ms.length < 2) return '<p class="note">Save two or more attempts to see your trend.</p>';
  const pts = ms.slice(-30).map(m => [m, (m.scores.structure + m.scores.depth + m.scores.comm) / 3]);
  const W = 420, H = 160, px = 30, py = 14, X = i => px + (W - px - 10) * (pts.length === 1 ? .5 : i / (pts.length - 1)), Y = v => H - py - (H - 2 * py) * (v - 1) / 4;
  return `<svg class="trend" viewBox="0 0 ${W} ${H}" role="img" aria-label="Average self-score over your last ${pts.length} attempts">
    ${[1, 2, 3, 4, 5].map(v => `<line x1="${px}" x2="${W - 10}" y1="${Y(v)}" y2="${Y(v)}" class="tg"/><text x="${px - 8}" y="${Y(v) + 4}" class="tl">${v}</text>`).join('')}
    <polyline points="${pts.map(([, v], i) => `${X(i)},${Y(v)}`).join(' ')}" class="tline"/>
    ${pts.map(([m, v], i) => `<g class="tpt"><circle cx="${X(i)}" cy="${Y(v)}" r="10" class="hit"/><circle cx="${X(i)}" cy="${Y(v)}" r="4.5" class="dot"/><title>${esc(m.date)} · ${esc(m.round)} · avg ${v.toFixed(1)} (S${m.scores.structure} D${m.scores.depth} C${m.scores.comm})</title></g>`).join('')}
  </svg><p class="note">Average of structure, depth and communication per attempt. Hover a point for details.</p>`;
}
