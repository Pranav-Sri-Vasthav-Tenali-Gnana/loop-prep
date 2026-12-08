// Daily plan generator (role-weighted), morning check-in and the "no zero days" streak.
import { $, $$, esc, md, D, store, save, touch, streak, role, today, addDays, daysBetween, toast } from './util.js';
import { isSolved, dueProblems } from './drills.js';

const WEIGHTS = {
  tpm: [['dsa', 'DSA drills', .30], ['sd', 'System design', .20], ['pm', 'Program management', .30], ['story', 'Stories', .20]],
  sde: [['dsa', 'DSA drills', .50], ['sd', 'System design', .30], ['story', 'Stories', .20]],
};
const FREQ_RANK = { '30d': 0, '3m': 1, '6m': 2, undated: 3, theme: 4 };

function queue(ctx) {
  const DD = D(), L = ctx.LESSONS();
  const probs = DD.PROBLEMS.filter(p => !isSolved(p.id)).sort((a, b) => (b.pri - a.pri) || DD.TOPICS.findIndex(t => t[0] === a.topic) - DD.TOPICS.findIndex(t => t[0] === b.topic) || ((FREQ_RANK[a.freq] ?? 9) - (FREQ_RANK[b.freq] ?? 9)));
  const lessonsOf = track => L.filter(l => l.m.track === track && !ctx.lessonDone(l.id));
  const slots = store().stories.slots || [];
  const themes = DD.FACTS.stories.themes.filter(([k]) => !slots.some(s => s?.tags?.includes(k) && s.result));
  return { probs, sd: lessonsOf('sd'), pm: lessonsOf('pm'), code: lessonsOf('code'), themes };
}

export function buildPlan(ctx, from = today()) {
  const s = store().settings, r = role(), mins = Math.round((+s.hours || 2) * 60);
  const end = s.interviewDate && s.interviewDate >= from ? s.interviewDate : addDays(from, 13);
  const n = Math.min(60, daysBetween(from, end) + 1), q = queue(ctx);
  let pi = 0, si = 0, mi = 0, ci = 0, ti = 0;
  const days = [];
  for (let d = 0; d < n; d++) {
    const date = addDays(from, d), left = daysBetween(date, end), items = [];
    if (s.interviewDate && left === 0) { days.push({ date, items: [['rest', 'Interview day', 0, 'Light review of your 3 flagship stories and the call-prep list. No new problems.', '#/call']] }); continue; }
    const finalStretch = s.interviewDate && left <= 2;
    const mock = finalStretch || (d % 6 === 5);
    for (const [k, label, w] of WEIGHTS[r]) {
      let m = Math.round(mins * w / 5) * 5; if (m < 10) continue;
      if (k === 'dsa') {
        const reviews = d === 0 ? dueProblems(date).length : 0;
        if (reviews) { items.push(['review', `Review ${reviews} due problem${reviews > 1 ? 's' : ''}`, Math.min(m, reviews * 15), 'Re-solve from scratch, then rate yourself.', '#/drills/due']); m -= Math.min(m, reviews * 15); }
        if (finalStretch) { items.push(['dsa', 'Timed re-solve of 2 core problems', m, 'Interview timer on. Talk out loud.', '#/drills']); continue; }
        // Early days of a backend plan alternate a coding-round craft lesson in.
        if (r === 'sde' && q.code[ci] && d % 3 === 0) { const l = q.code[ci++]; items.push(['lesson', l.t, 20, 'Coding-round craft lesson', `#/${l.id}/1`]); m -= 20; }
        const k2 = Math.max(1, Math.round(m / 40));
        for (let j = 0; j < k2 && q.probs[pi]; j++, pi++) { const p = q.probs[pi]; items.push(['dsa', p.t, Math.round(m / k2), `${p.diff} · ${D().TOPICS.find(t => t[0] === p.topic)?.[1] || p.topic}`, `#/drills/p/${p.id}`]); }
      } else if (k === 'sd') {
        const l = q.sd[si]; if (l && !finalStretch) { si++; items.push(['sd', l.t, m, 'Then sketch it on the Design Board from memory.', `#/${l.id}/1`]); }
        else items.push(['sd', 'Whiteboard a design from memory', m, 'Pick one you learned; run the 5-question checklist.', '#/board']);
      } else if (k === 'pm') {
        const l = q.pm[mi]; if (l && !finalStretch) { mi++; items.push(['pm', l.t, m, 'Then answer its template question out loud.', `#/${l.id}/1`]); }
        else items.push(['pm', 'Program-management mock answer', m, 'One reported question, timed, scored.', '#/mock']);
      } else if (k === 'story') {
        const t = q.themes[ti % Math.max(1, q.themes.length)]; ti++;
        items.push(['story', t ? `Story: ${t[1]}` : 'Rehearse a story out loud', m, t ? 'Fill the STAR slot with a number in the result.' : 'Record the 60-second version and listen back.', '#/stories']);
      }
    }
    if (mock) items.push(['mock', finalStretch ? 'Full mock round' : 'Weekly mock round', 45, 'Random question, timer, self-score.', '#/mock']);
    days.push({ date, items, left });
  }
  return days;
}

export function renderPlan(view, parts, ctx) {
  const s = store(), set = s.settings, dd = (s.planDone = s.planDone || {}), t = today(), ci = s.checkins[t];
  const days = buildPlan(ctx), showAll = parts[1] === 'all';
  const heat = Array.from({ length: 35 }, (_, i) => addDays(t, i - 34));
  view.innerHTML = `<div class="page">
    <div class="crumb">PLAN</div><h1 style="font-size:30px;margin:4px 0">Daily plan</h1>
    <p class="note">${md(D().FACTS.plan.intro)}</p>
    <div class="plan-top">
      <div class="card pcard"><h3>Settings</h3>
        <label>Interview date <input type="date" class="inp" id="pDate" value="${esc(set.interviewDate)}"></label>
        <label>Hours per day <input type="number" class="inp" id="pHours" min="0.5" max="12" step="0.5" value="${esc(set.hours)}"></label>
        <p class="note">Role: <b>${role() === 'tpm' ? 'TPM' : 'Backend / SDE'}</b> (switch at the top). Mix: ${WEIGHTS[role()].map(([, l, w]) => `${l} ${w * 100}%`).join(' · ')}.</p></div>
      <div class="card pcard"><h3>Streak: ${streak()} day${streak() === 1 ? '' : 's'} 🔥</h3><p class="note">No zero days: any lesson, drill, review, story edit, mock or quiz counts.</p>
        <div class="heat">${heat.map(d => `<i title="${d}: ${s.activity[d] || 0} actions" class="${s.activity[d] ? (s.activity[d] > 5 ? 'h3' : s.activity[d] > 2 ? 'h2' : 'h1') : ''} ${d === t ? 'today' : ''}"></i>`).join('')}</div></div>
      <div class="card pcard ${ci ? '' : 'warn'}"><h3>☀ Morning check-in</h3>${ci ? `<p class="note">Done today. Yesterday: ${esc(ci.yesterday || '–')}. Morning session: <b>${ci.morning ? 'yes' : 'no'}</b>.</p><p class="note">Today: ${esc(ci.plan || '–')}</p><button class="btn mini" id="ciEdit">Edit</button>` : checkinForm()}</div>
    </div>
    <div class="section-title">SCHEDULE ${set.interviewDate ? `TO ${esc(set.interviewDate)}` : '(NEXT 14 DAYS: SET A DATE ABOVE)'}</div>
    ${(showAll ? days : days.slice(0, 7)).map(day => `<div class="card pday ${day.date === t ? 'today' : ''}"><div class="pdh"><b>${day.date === t ? 'Today' : new Date(day.date + 'T12:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}</b><small>${day.left != null && set.interviewDate ? `${day.left} day${day.left === 1 ? '' : 's'} to go` : ''} · ${day.items.reduce((a, x) => a + x[2], 0)} min</small></div>
      <ul>${day.items.map((it, k) => { const key = day.date + ':' + k + ':' + it[1]; return `<li class="pit k-${it[0]}"><label><input type="checkbox" data-k="${esc(key)}" ${dd[key] ? 'checked' : ''} ${day.date === t ? '' : 'disabled'}> <span class="kd">${esc(it[0] === 'pm' ? 'TPM' : it[0] === 'sd' ? 'DESIGN' : it[0].toUpperCase())}</span></label> <a href="${it[4]}">${esc(it[1])}</a> <small>${it[2] ? it[2] + ' min · ' : ''}${esc(it[3])}</small></li>`; }).join('')}</ul></div>`).join('')}
    ${!showAll && days.length > 7 ? `<a class="btn" href="#/plan/all">Show all ${days.length} days</a>` : ''}
  </div>`;
  $('#pDate').onchange = e => { set.interviewDate = e.target.value; save(); renderPlan(view, parts, ctx); };
  $('#pHours').onchange = e => { set.hours = Math.max(.5, Math.min(12, +e.target.value || 2)); save(); renderPlan(view, parts, ctx); };
  $$('[data-k]', view).forEach(c => c.onchange = () => { c.checked ? (dd[c.dataset.k] = 1, touch()) : delete dd[c.dataset.k]; save(); });
  $('#ciEdit')?.addEventListener('click', () => { delete s.checkins[t]; save(); renderPlan(view, parts, ctx); });
  $('#ciForm')?.addEventListener('submit', e => {
    e.preventDefault(); const f = e.target;
    s.checkins[t] = { yesterday: f.y.value.trim(), morning: f.m.value === 'yes', plan: f.p.value.trim() }; save(); touch();
    toast(f.m.value === 'yes' ? 'Logged. Good start.' : 'Logged. Tomorrow: protect the first hour.'); renderPlan(view, parts, ctx);
  });
}
function checkinForm() {
  const yd = store().checkins[addDays(today(), -1)];
  return `<form id="ciForm" class="ciform"><label>What did you study yesterday?<input class="inp" name="y" placeholder="e.g. 2 graph problems, rate limiter lesson" value="${esc(yd?.plan || '')}"></label>
    <fieldset><legend>Did the morning session happen?</legend><label><input type="radio" name="m" value="yes" required> Yes</label> <label><input type="radio" name="m" value="no"> No</label></fieldset>
    <label>Today's one must-do<input class="inp" name="p" placeholder="e.g. finish Course Schedule II + conflict story"></label>
    <button class="btn primary">Check in</button></form>`;
}
