// 경제 브리핑 앱. 모든 데이터 글자는 textContent로만 넣는다(HTML 해석 금지).
'use strict';

const app = document.getElementById('app');
const pageTitle = document.getElementById('pageTitle');
let INDEX = null;   // data/index.json
let TERMS = null;   // data/terms.json
const CIRCLED = ['①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧', '⑨', '⑩'];

// ---------- 작은 도구 ----------
function el(tag, attrs, ...kids) {
  const n = document.createElement(tag);
  if (attrs) for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) n.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return n;
}
const has = v => v != null && v !== '' && !(Array.isArray(v) && v.length === 0);
const isHttps = u => typeof u === 'string' && /^https:\/\//i.test(u);
const typeName = t => (t === 'weekly' ? '주간 리뷰' : '아침 브리핑');

async function getJSON(path) {
  const res = await fetch(path, { cache: 'no-store' });
  if (!res.ok) throw new Error(path + ' ' + res.status);
  return res.json();
}

// ---------- 읽음 표시 (폰 안에만 저장) ----------
const READ_KEY = 'briefing-read';
function readSet() { try { return new Set(JSON.parse(localStorage.getItem(READ_KEY) || '[]')); } catch { return new Set(); } }
function isRead(id) { return readSet().has(id); }
function setRead(id, on) {
  const s = readSet(); on ? s.add(id) : s.delete(id);
  localStorage.setItem(READ_KEY, JSON.stringify([...s]));
}

// ---------- 데이터 ----------
async function loadIndex() {
  if (!INDEX) {
    const list = await getJSON('data/index.json');
    INDEX = (Array.isArray(list) ? list : []).filter(x => x && x.id);
  }
  return INDEX;
}
async function loadTerms() {
  if (!TERMS) { const t = await getJSON('data/terms.json'); TERMS = Array.isArray(t) ? t : []; }
  return TERMS;
}

// ---------- 라우팅 ----------
function setTab(name) {
  document.querySelectorAll('.tabbar a').forEach(a => a.classList.toggle('on', a.dataset.tab === name));
}
async function route() {
  const h = location.hash || '#/today';
  window.scrollTo(0, 0);
  try {
    if (h.startsWith('#/b/')) { setTab('today'); await showBriefing(decodeURIComponent(h.slice(4))); }
    else if (h === '#/list') { setTab('list'); await showList(); }
    else if (h === '#/terms') { setTab('terms'); await showTerms(); }
    else { setTab('today'); await showBriefing(null); }
  } catch (e) {
    app.replaceChildren(el('p', { class: 'muted', text: '불러오지 못했어. 인터넷 연결을 확인하고 다시 열어 줘. (' + e.message + ')' }));
  }
}
window.addEventListener('hashchange', route);

// ---------- 브리핑 한 편 ----------
async function showBriefing(id) {
  const list = await loadIndex();
  if (!list.length) { app.replaceChildren(el('p', { class: 'muted', text: '아직 브리핑이 없어.' })); return; }
  let i = id ? list.findIndex(x => x.id === id) : 0;
  if (i < 0) i = 0;
  const item = list[i];
  pageTitle.textContent = i === 0 ? '오늘' : '브리핑';
  app.replaceChildren(el('p', { class: 'muted', text: '불러오는 중...' }));

  const b = await getJSON('data/briefings/' + encodeURIComponent(item.id) + '.json');
  const weekly = (b.type || item.type) === 'weekly';

  // 이전(더 옛날) = 다음 인덱스, 다음(더 최근) = 이전 인덱스
  const older = list[i + 1], newer = list[i - 1];
  const go = x => () => { location.hash = '#/b/' + encodeURIComponent(x.id); };
  const makeNav = () => el('div', { class: 'navrow' },
    el('button', { disabled: !older, onclick: older && go(older) }, '< 이전 날'),
    el('button', { disabled: !newer, onclick: newer && go(newer) }, '다음 날 >'));

  const out = [makeNav()];

  // 1. 날짜 · 종류 · 제목
  out.push(el('div', { class: 'meta' }, b.date || item.date || '', el('span', { class: 'badge', text: typeName(b.type || item.type) })));
  out.push(el('h2', { class: 'title pre', style: 'border:0;padding:0', text: b.title || item.title || '' }));

  // 2. 오늘의 3줄
  if (has(b.top3)) out.push(el('section', { class: 'top3' },
    el('h3', { text: weekly ? '이번 주 3줄' : '오늘의 3줄' }),
    el('ol', null, b.top3.map(t => el('li', { class: 'pre', text: t })))));

  // 3. 복습
  if (has(b.review)) out.push(el('section', { class: 'review' },
    el('h3', { text: '복습: 지난 퀴즈 정답' }),
    el('ul', null, b.review.map(t => el('li', { class: 'pre', text: t })))));

  // 4. 시장 지표
  const m = b.markets;
  if (m && has(m.rows)) {
    const anyPress = m.rows.some(r => r && r.press === true);
    const sec = el('section', null, el('h2', { text: '시장 지표' }));
    if (has(m.asOf) || has(m.source)) sec.append(el('p', { class: 'muted small', text: [m.asOf, m.source && ('출처: ' + m.source)].filter(Boolean).join(' · ') }));
    const tbody = el('tbody', null, m.rows.map(r => {
      const ch = String(r.change || '');
      const dir = /^[+▲]/.test(ch.trim()) ? 'up' : /^[-−▼]/.test(ch.trim()) ? 'down' : '';
      return el('tr', null,
        el('td', { text: r.name || '' }),
        el('td', { class: 'num' }, (r.value || '') + (r.press === true ? '*' : ''),
          ch ? el('div', { class: 'small ' + dir, text: ch }) : null),
        el('td', { class: 'pre', text: r.note || '' }));
    }));
    sec.append(el('div', { class: 'tablewrap' }, el('table', null,
      el('thead', null, el('tr', null, el('th', { text: '지표' }), el('th', { text: '수치(등락)' }), el('th', { text: '한 줄' }))), tbody)));
    if (anyPress) sec.append(el('p', { class: 'muted small', text: '*는 언론 기준' }));
    out.push(sec);
  }

  // 5. 뉴스 카드
  if (has(b.news)) {
    const sec = el('section', null, el('h2', { text: weekly ? '이번 주 핵심' : '뉴스' }));
    const F = [['what', '무슨 일'], ['numbers', '숫자'], ['sowhat', '그래서'], ['flow', '흐름'], ['exam', '시험 연결']];
    for (const n of b.news) {
      const card = el('article', { class: 'card' });
      if (has(n.area)) card.append(el('div', { class: 'area', text: '[' + n.area + ']' }));
      if (has(n.title)) card.append(el('h3', { class: 'pre', text: n.title }));
      for (const [k, label] of F) if (has(n[k])) card.append(el('div', { class: 'field' + (k === 'exam' ? ' exam' : '') }, el('b', { text: label }), el('span', { class: 'pre', text: n[k] })));
      const s = sourceLine(n.source); if (s) card.append(s);
      sec.append(card);
    }
    out.push(sec);
  }

  // 6. 단신
  if (has(b.briefs)) out.push(el('section', null, el('h2', { text: '단신' }),
    el('ul', { class: 'briefs' }, b.briefs.map(x => el('li', null,
      has(x.title) ? el('b', { text: x.title }) : null,
      has(x.line) ? el('div', { class: 'pre', text: x.line }) : null,
      sourceLine(x.source))))));

  // 7. sections
  if (has(b.sections)) for (const s of b.sections) {
    const sec = el('section', null);
    if (has(s.title)) sec.append(el('h2', { text: s.title }));
    if (has(s.lead)) sec.append(el('p', { class: 'lead pre', text: s.lead }));
    if (has(s.text)) sec.append(el('p', { class: 'pre', text: s.text }));
    if (has(s.formula)) sec.append(el('div', { class: 'formula', text: s.formula }));
    if (s.table && (has(s.table.head) || has(s.table.rows))) sec.append(el('div', { class: 'tablewrap' }, el('table', null,
      has(s.table.head) ? el('thead', null, el('tr', null, s.table.head.map(h => el('th', { text: h })))) : null,
      el('tbody', null, (s.table.rows || []).map(r => el('tr', null, (r || []).map(c => el('td', { class: 'pre', text: c }))))))));
    if (has(s.bullets)) sec.append(el('ul', null, s.bullets.map(t => el('li', { class: 'pre', text: t }))));
    out.push(sec);
  }

  // 8. 퀴즈
  if (has(b.quiz)) out.push(el('section', { class: 'quiz' }, el('h2', { text: '퀴즈' }),
    b.quiz.map((q, qi) => renderQuiz(q, qi))));

  // 9. 용어 정리
  if (has(b.terms)) out.push(el('section', null, el('h2', { text: '용어 정리' }),
    el('div', { class: 'tablewrap' }, el('table', null,
      el('thead', null, el('tr', null, el('th', { text: '용어' }), el('th', { text: '뜻' }))),
      el('tbody', null, b.terms.map(t => el('tr', null, el('td', null, el('b', { text: t.term || '' })), el('td', { class: 'pre', text: t.def || '' }))))))));

  // 10. 다 읽음 표시
  const readBtn = el('button', { class: 'readbtn' });
  const paint = () => {
    const r = isRead(item.id);
    readBtn.textContent = r ? '읽음 표시됨 (누르면 취소)' : '다 읽음 표시';
    readBtn.className = 'readbtn' + (r ? '' : ' primary');
  };
  readBtn.addEventListener('click', () => { setRead(item.id, !isRead(item.id)); paint(); });
  paint();
  out.push(readBtn);
  out.push(makeNav());

  app.replaceChildren(...out);
}

// ---------- 퀴즈 ----------
// answer에서 정답 보기 번호를 찾는다. "②", "② 내린다", "2", "2번", 보기 글자 그대로 모두 허용.
function answerIndex(q) {
  const n = has(q.choices) ? q.choices.length : 0;
  const a = String(q.answer || '').trim();
  if (!n || !a) return -1;
  let i = CIRCLED.indexOf(a[0]);
  if (i < 0) { const m = a.match(/^(\d+)\s*(번|\.|\)|$|\s)/); if (m) i = Number(m[1]) - 1; }
  if (i < 0) i = q.choices.findIndex(c => String(c).trim() === a);
  if (i < 0) { const hits = q.choices.map((c, k) => [String(c).trim(), k]).filter(([c]) => c && a.includes(c)); if (hits.length === 1) i = hits[0][1]; }
  return i >= 0 && i < n ? i : -1;
}

function renderQuiz(q, qi) {
  const card = el('div', { class: 'card' }, el('div', { class: 'pre' }, el('b', { text: 'Q' + (qi + 1) + '. ' }), q.q || ''));
  const ans = answerIndex(q);
  const label = ci => CIRCLED[ci] || (ci + 1) + '.';
  const status = el('div', { 'aria-live': 'polite' });
  const btns = el('div', { class: 'btns' });
  let hintShown = false, done = false;

  const showHint = () => {
    if (hintShown || !has(q.hint)) return;
    hintShown = true;
    if (hintBtn) hintBtn.remove();
    btns.before(el('div', { class: 'reveal pre' }, el('b', { text: '힌트: ' }), q.hint));
    if (!ansBtn.isConnected) btns.append(ansBtn);
  };
  const finish = (box) => {
    done = true;
    btns.remove();
    choiceBtns.forEach((c, k) => { c.disabled = true; if (k === ans) c.classList.add('right'); });
    status.replaceChildren(box);
  };
  const explainBox = (head, cls) => el('div', { class: 'reveal ' + cls },
    el('div', { class: 'answer pre', text: head }),
    has(q.explain) ? el('div', { class: 'pre', text: q.explain }) : null);

  const ansBtn = el('button', { class: 'primary', onclick: () => {
    if (ans >= 0) finish(explainBox('정답: ' + label(ans) + ' ' + q.choices[ans], ''));
    else { done = true; btns.remove(); status.replaceChildren(explainBox('정답: ' + (q.answer || ''), '')); }
  } }, '정답 보기');
  const hintBtn = has(q.hint) ? el('button', { onclick: showHint }, '힌트 보기') : null;

  let choiceBtns = [];
  if (has(q.choices) && ans >= 0) {
    // 직접 골라 푸는 방식
    choiceBtns = q.choices.map((c, ci) => el('button', { class: 'choice pre', onclick: () => {
      if (done) return;
      if (ci === ans) {
        finish(explainBox('맞았어! 정답 ' + label(ans), 'ok'));
      } else {
        choiceBtns[ci].classList.add('wrong'); choiceBtns[ci].disabled = true;
        const left = choiceBtns.filter(x => !x.disabled).length;
        status.replaceChildren(el('div', { class: 'reveal ng' },
          el('b', { text: label(ci) + '은(는) 아니야. ' }),
          left > 1 ? '다시 골라 봐.' : '남은 보기를 골라 봐.'));
        showHint();
        if (!ansBtn.isConnected) btns.append(ansBtn);
      }
    } }, label(ci) + ' ' + c));
    card.append(el('div', { class: 'choicelist' }, choiceBtns), status);
    if (hintBtn) btns.append(hintBtn);
  } else {
    // 정답 번호를 못 읽으면 예전 방식: 힌트 → 정답 보기
    if (has(q.choices)) card.append(el('ol', { class: 'choices' }, q.choices.map((c, ci) => el('li', { class: 'pre', text: label(ci) + ' ' + c }))));
    card.append(status);
    if (hintBtn) btns.append(hintBtn); else btns.append(ansBtn);
  }
  card.append(btns);
  return card;
}

function sourceLine(src) {
  if (!src || !(has(src.name) || has(src.url))) return null;
  const label = [src.name, src.date].filter(Boolean).join(', ') || src.url;
  const p = el('div', { class: 'src' }, '출처: ');
  if (isHttps(src.url)) p.append(el('a', { href: src.url, target: '_blank', rel: 'noopener noreferrer', text: label }));
  else p.append(label);
  return p;
}

// ---------- 지난 브리핑 ----------
async function showList() {
  pageTitle.textContent = '지난 브리핑';
  const list = await loadIndex();
  if (!list.length) { app.replaceChildren(el('p', { class: 'muted', text: '아직 브리핑이 없어.' })); return; }
  const read = readSet();
  const groups = new Map();
  for (const x of list) {
    const d = String(x.date || '');
    const key = /^\d{4}-\d{2}/.test(d) ? d.slice(0, 4) + '년 ' + Number(d.slice(5, 7)) + '월' : '날짜 없음';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(x);
  }
  const out = [];
  for (const [month, items] of groups) {
    out.push(el('h2', { class: 'month', text: month }));
    out.push(el('ul', { class: 'list' }, items.map(x => el('li', null,
      el('a', { href: '#/b/' + encodeURIComponent(x.id) },
        el('span', { class: 'dot' + (read.has(x.id) ? '' : ' unread'), 'aria-label': read.has(x.id) ? '읽음' : '안 읽음' }),
        el('span', null,
          el('div', { class: 'when', text: (x.date || '') + ' · ' + typeName(x.type) }),
          el('div', { text: x.title || x.id })))))));
  }
  app.replaceChildren(...out);
}

// ---------- 용어집 ----------
async function showTerms() {
  pageTitle.textContent = '용어집';
  const raw = await loadTerms();
  const map = new Map();
  for (const t of raw) {
    if (!t || !has(t.term)) continue;
    const key = String(t.term).trim();
    const d = String(t.date || '');
    const cur = map.get(key);
    if (!cur) map.set(key, { term: key, def: t.def || '', last: d, first: d });
    else {
      if (d >= cur.last) { cur.last = d; cur.def = t.def || cur.def; }
      if (d && (!cur.first || d < cur.first)) cur.first = d;
    }
  }
  const all = [...map.values()].sort((a, b) => a.term.localeCompare(b.term, 'ko'));
  const box = el('div');
  const input = el('input', { class: 'search', type: 'search', placeholder: '용어 검색', 'aria-label': '용어 검색' });
  const count = el('p', { class: 'muted small' });
  const draw = () => {
    const q = input.value.trim().toLowerCase();
    const hit = q ? all.filter(t => t.term.toLowerCase().includes(q) || t.def.toLowerCase().includes(q)) : all;
    count.textContent = hit.length + '개';
    box.replaceChildren(...hit.map(t => el('div', { class: 'term' },
      el('div', { class: 'name', text: t.term }),
      el('div', { class: 'pre', text: t.def }),
      t.first ? el('div', { class: 'muted small', text: '처음 나온 날 ' + t.first + (t.last && t.last !== t.first ? ' · 최근 ' + t.last : '') }) : null)));
    if (!hit.length) box.append(el('p', { class: 'muted', text: '찾는 용어가 없어.' }));
  };
  input.addEventListener('input', draw);
  draw();
  app.replaceChildren(input, count, box);
}

// ---------- 시작 ----------
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => r.update()).catch(() => {});
  // 새 버전이 설치되면 한 번 새로고침해서 바로 반영
  let reloaded = false;
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController && !reloaded) { reloaded = true; location.reload(); }
  });
}
route();
