// Test yourself: multiple-choice quiz per area with instant explanations, plus a flashcard mode.
import { $, $$, esc, md, D, store, save, touch, rng } from './util.js';

export function renderTest(view, parts) {
  const DD = D(), A = DD.AREAS, s = store();
  const area = A.find(a => a[0] === parts[1]);
  if (!area) {
    view.innerHTML = `<div class="page"><div class="crumb">TEST YOURSELF</div><h1 style="font-size:30px;margin:4px 0">Test yourself</h1><p class="note">${md(DD.FACTS.test.intro)}</p>
      <div class="grid">${A.map(([id, t, d]) => { const qs = DD.QUIZ.filter(q => q.area === id), ok = qs.filter(q => s.quiz[q.id] === 1).length, tried = qs.filter(q => q.id in s.quiz).length;
        return `<div class="card mcard"><div class="hd"><span class="num">${qs.length} QUESTIONS</span><span class="badge">${ok}/${qs.length} right</span></div><h3>${esc(t)}</h3><p>${esc(d)}</p>
          <div class="bar"><i style="width:${ok / qs.length * 100}%"></i></div><p class="note">${tried} attempted</p><div class="cta"><a class="btn primary" href="#/test/${id}">Quiz →</a><a class="btn" href="#/test/${id}/cards">Flashcards</a></div></div>`; }).join('')}</div></div>`;
    return;
  }
  const qs = DD.QUIZ.filter(q => q.area === area[0]);
  if (parts[2] === 'cards') return cards(view, area, qs);
  const r = rng(area[0]);
  view.innerHTML = `<div class="page"><div class="crumb"><a href="#/test">TEST YOURSELF</a> / ${esc(area[1].toUpperCase())}</div><h1 style="font-size:28px;margin:4px 0">${esc(area[1])}</h1>
    <div class="cta" style="margin:8px 0 14px"><a class="btn" href="#/test/${area[0]}/cards">Flashcard mode</a><button class="btn" id="qReset">Reset answers</button><span class="note" id="qScore"></span></div>
    <div class="tq-list">${qs.map((q, i) => { const order = q.opts.map((_, k) => k).sort(() => r() - .5);
      return `<div class="card tq" data-q="${q.id}"><div class="tq-top"><span class="tq-kind k-m">Q${i + 1}</span>${q.tag ? `<small>${esc(q.tag)}</small>` : ''}</div><p class="tq-q">${md(q.q)}</p>
        <div class="tq-opts">${order.map(k => `<button data-o="${k}">${md(q.opts[k])}</button>`).join('')}</div><div class="tq-why" hidden>${md(q.why)}</div></div>`; }).join('')}</div></div>`;
  const show = (card, picked) => {
    const q = qs.find(x => x.id === card.dataset.q);
    $$('button', card).forEach(b => { b.disabled = true; const k = +b.dataset.o; b.classList.toggle('right', k === q.ans); b.classList.toggle('wrong', k === picked && k !== q.ans); });
    $('.tq-why', card).hidden = false;
  };
  const score = () => { const ok = qs.filter(q => s.quiz[q.id] === 1).length, t = qs.filter(q => q.id in s.quiz).length; $('#qScore').textContent = `${ok} right of ${t} answered (${qs.length} total)`; };
  $$('.tq', view).forEach(card => { const q = qs.find(x => x.id === card.dataset.q); if (q.id in s.quiz) show(card, s.quiz['p:' + q.id]); });
  view.querySelector('.tq-list').onclick = e => {
    const b = e.target.closest('button[data-o]'); if (!b || b.disabled) return;
    const card = b.closest('.tq'), q = qs.find(x => x.id === card.dataset.q), k = +b.dataset.o;
    s.quiz[q.id] = k === q.ans ? 1 : 0; s.quiz['p:' + q.id] = k; save(); touch(); show(card, k); score();
  };
  $('#qReset').onclick = () => { qs.forEach(q => { delete s.quiz[q.id]; delete s.quiz['p:' + q.id]; }); save(); renderTest(view, parts); };
  score();
}

function cards(view, area, qs) {
  const s = store(), deck = qs.slice().sort((a, b) => (s.cards[a.id] || 0) - (s.cards[b.id] || 0));
  let i = 0, flipped = false;
  const draw = () => {
    const q = deck[i];
    view.innerHTML = `<div class="page" style="max-width:760px"><div class="crumb"><a href="#/test">TEST YOURSELF</a> / <a href="#/test/${area[0]}">${esc(area[1].toUpperCase())}</a> / FLASHCARDS</div>
      <p class="note">Card ${i + 1} of ${deck.length}. Cards you mark "Again" come first next time. Space or click to flip.</p>
      <button class="card fcard ${flipped ? 'back' : ''}" id="fc" aria-live="polite">${flipped ? `<small>ANSWER</small><h2>${md(q.opts[q.ans])}</h2><p>${md(q.why)}</p>` : `<small>QUESTION</small><h2>${md(q.q)}</h2><p class="note">Say your answer out loud, then flip.</p>`}</button>
      <div class="step-nav"><button class="btn" id="fPrev" ${i ? '' : 'disabled'}>← Prev</button><button class="btn" id="fAgain" ${flipped ? '' : 'disabled'}>Again</button><button class="btn primary" id="fGood" ${flipped ? '' : 'disabled'}>Got it →</button></div></div>`;
    $('#fc').onclick = () => { flipped = !flipped; draw(); };
    $('#fPrev').onclick = () => { i--; flipped = false; draw(); };
    const mark = v => { s.cards[q.id] = v; save(); touch(); if (i < deck.length - 1) { i++; flipped = false; draw(); } else view.innerHTML = `<div class="page"><h2>Deck done.</h2><p class="note">${deck.filter(x => s.cards[x.id] === 0).length} marked "Again".</p><a class="btn primary" href="#/test/${area[0]}">Take the quiz →</a> <a class="btn" href="#/test">All areas</a></div>`; };
    $('#fAgain').onclick = () => mark(0);
    $('#fGood').onclick = () => mark(1);
  };
  const key = e => { if (!view.querySelector('#fc')) return document.removeEventListener('keydown', key); if (e.key === ' ' && document.activeElement?.id !== 'fc') { e.preventDefault(); flipped = !flipped; draw(); } };
  document.addEventListener('keydown', key);
  window.__pageCleanup = () => document.removeEventListener('keydown', key);
  draw();
}
