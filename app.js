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
  if (scrollHandler) { window.removeEventListener('scroll', scrollHandler); scrollHandler = null; }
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
const DOW = '일월화수목금토';
function prettyDate(d) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(d || ''));
  if (!m) return d || '';
  const dt = new Date(+m[1], +m[2] - 1, +m[3]);
  return (+m[2]) + '월 ' + (+m[3]) + '일 (' + DOW[dt.getDay()] + ')';
}
function changeDir(ch) {
  const t = String(ch || '').trim();
  if (!/[1-9]/.test(t)) return 'flat';   // +0.0bp 같은 보합
  return /^[+▲]/.test(t) ? 'up' : /^[-−▼]/.test(t) ? 'down' : 'flat';
}
function sectionHead(title, sub) {
  return el('div', { class: 'sec-head' }, el('h2', { text: title }), sub ? el('span', { class: 'sec-sub', text: sub }) : null);
}

let scrollHandler = null;
async function showBriefing(id) {
  const list = await loadIndex();
  if (!list.length) { app.replaceChildren(el('p', { class: 'empty', text: '아직 브리핑이 없어.' })); return; }
  let i = id ? list.findIndex(x => x.id === id) : 0;
  if (i < 0) i = 0;
  const item = list[i];
  pageTitle.textContent = i === 0 ? '오늘' : '브리핑';
  app.replaceChildren(el('p', { class: 'empty', text: '불러오는 중...' }));

  const b = await getJSON('data/briefings/' + encodeURIComponent(item.id) + '.json');
  const type = b.type || item.type;
  const weekly = type === 'weekly';
  const older = list[i + 1], newer = list[i - 1];
  const go = x => () => { location.hash = '#/b/' + encodeURIComponent(x.id); };

  const parts = [];   // [chip 이름, 노드]

  // 1. 머리: 날짜 · 종류 · 제목
  const hero = el('header', { class: 'hero' },
    el('div', { class: 'hero-nav' },
      el('button', { class: 'icon-btn', 'aria-label': '이전 브리핑', disabled: !older, onclick: older && go(older) }, '‹'),
      el('div', { class: 'hero-date' },
        el('span', { text: prettyDate(b.date || item.date) }),
        el('span', { class: 'badge' + (weekly ? ' weekly' : ''), text: typeName(type) })),
      el('button', { class: 'icon-btn', 'aria-label': '다음 브리핑', disabled: !newer, onclick: newer && go(newer) }, '›')),
    el('h1', { class: 'hero-title pre', text: b.title || item.title || '' }),
    isRead(item.id) ? el('div', { class: 'read-pill', text: '읽음' }) : null);

  // 2. 오늘의 3줄
  if (has(b.top3)) parts.push(['3줄', el('section', { class: 'card top3' },
    el('div', { class: 'top3-label', text: weekly ? '이번 주 3줄' : '오늘의 3줄' }),
    el('ol', null, b.top3.map((t, k) => el('li', null, el('span', { class: 'num', text: String(k + 1) }), el('span', { class: 'pre', text: t })))))]);

  // 3. 복습 (접어 둠)
  if (has(b.review)) parts.push(['복습', el('details', { class: 'card fold review' },
    el('summary', null, el('span', { class: 'fold-title', text: '복습: 지난 퀴즈 정답' }), el('span', { class: 'chev' })),
    el('ul', { class: 'plain' }, b.review.map(t => el('li', { class: 'pre', text: t }))))]);

  // 4. 시장 지표: 타일
  const m = b.markets;
  if (m && has(m.rows)) {
    const anyPress = m.rows.some(r => r && r.press === true);
    const tiles = el('div', { class: 'tiles' }, m.rows.map(r => {
      const dir = changeDir(r.change);
      return el('div', { class: 'tile' },
        el('div', { class: 'tile-name', text: r.name || '' }),
        el('div', { class: 'tile-value' }, r.value || '', r.press === true ? el('sup', { text: '*' }) : null),
        has(r.change) ? el('div', { class: 'chg ' + dir, text: (dir === 'up' ? '▲ ' : dir === 'down' ? '▼ ' : '') + String(r.change).replace(/^[+\-−▲▼]\s*/, '') }) : null,
        has(r.note) ? el('div', { class: 'tile-note pre', text: r.note }) : null);
    }));
    const foot = [m.asOf && ('기준: ' + m.asOf), m.source && ('출처: ' + m.source), anyPress && '*는 언론 기준'].filter(Boolean);
    parts.push(['지표', el('section', null, sectionHead('시장 지표', has(m.asOf) ? m.asOf : ''), tiles,
      foot.length ? el('details', { class: 'foot' }, el('summary', { text: '기준·출처 보기' }), foot.map(t => el('p', { class: 'pre', text: t }))) : null)]);
  }

  // 5. 뉴스: 접는 카드 (제목 + 그래서 한 줄만 먼저)
  if (has(b.news)) {
    const F = [['what', '무슨 일'], ['numbers', '숫자'], ['flow', '흐름']];
    parts.push(['뉴스', el('section', null, sectionHead(weekly ? '이번 주 핵심' : '뉴스', b.news.length + '개'),
      b.news.map(n => el('details', { class: 'card fold news' },
        el('summary', null,
          el('div', { class: 'news-main' },
            has(n.area) ? el('span', { class: 'tag', text: n.area }) : null,
            has(n.title) ? el('div', { class: 'news-title pre', text: n.title }) : null,
            has(n.sowhat) ? el('div', { class: 'sowhat pre' }, el('b', { text: '그래서 ' }), n.sowhat) : null),
          el('span', { class: 'chev' })),
        el('div', { class: 'fold-body' },
          F.filter(([k]) => has(n[k])).map(([k, label]) => el('div', { class: 'field' }, el('div', { class: 'field-label', text: label }), el('div', { class: 'pre', text: n[k] }))),
          has(n.exam) ? el('div', { class: 'exam' }, el('span', { class: 'exam-label', text: '시험 연결' }), el('span', { class: 'pre', text: n.exam })) : null,
          sourceLine(n.source)))))]);
  }

  // 6. 단신
  if (has(b.briefs)) parts.push(['단신', el('section', null, sectionHead('단신'),
    el('div', { class: 'card briefs' }, b.briefs.map(x => el('div', { class: 'brief' },
      has(x.title) ? el('div', { class: 'brief-title pre', text: x.title }) : null,
      has(x.line) ? el('div', { class: 'brief-line pre', text: x.line }) : null,
      sourceLine(x.source)))))]);

  // 7. sections (딥다이브, 면접 질문, 일정 등)
  if (has(b.sections)) b.sections.forEach(s => {
    const name = String(s.title || '더 보기').split(':')[0].trim().slice(0, 8);
    const sub = String(s.title || '').includes(':') ? String(s.title).split(':').slice(1).join(':').trim() : '';
    parts.push([name, el('section', null,
      sectionHead(sub ? name : (s.title || ''), sub),
      el('div', { class: 'card deep' },
        has(s.lead) ? el('p', { class: 'lead pre', text: s.lead }) : null,
        has(s.formula) ? el('div', { class: 'formula', text: s.formula }) : null,
        s.table && (has(s.table.head) || has(s.table.rows)) ? el('div', { class: 'tablewrap' }, el('table', null,
          has(s.table.head) ? el('thead', null, el('tr', null, s.table.head.map(h => el('th', { text: h })))) : null,
          el('tbody', null, (s.table.rows || []).map(r => el('tr', null, (r || []).map(c => el('td', { class: 'pre', text: c }))))))) : null,
        has(s.text) ? el('p', { class: 'pre', text: s.text }) : null,
        has(s.bullets) ? el('ul', { class: 'points' }, s.bullets.map(t => el('li', { class: 'pre', text: t }))) : null))]);
  });

  // 8. 퀴즈
  if (has(b.quiz)) parts.push(['퀴즈', el('section', { class: 'quiz' }, sectionHead('퀴즈', b.quiz.length + '문제'),
    b.quiz.map((q, qi) => renderQuiz(q, qi)))]);

  // 9. 용어 정리
  if (has(b.terms)) parts.push(['용어', el('section', null, sectionHead('용어 정리'),
    el('div', { class: 'card terms' }, b.terms.map(t => el('div', { class: 'term-row' },
      el('div', { class: 'term-name', text: t.term || '' }), el('div', { class: 'pre', text: t.def || '' })))))]);

  // 섹션 바로가기 줄 + 읽기 진행 막대
  const bar = el('div', { class: 'progress' });
  const chips = parts.map(([name, node], k) => {
    node.id = 'sec-' + k;
    return el('button', { class: 'chip', onclick: () => node.scrollIntoView({ behavior: 'smooth', block: 'start' }) }, name);
  });
  const chipbar = el('nav', { class: 'chipbar', 'aria-label': '섹션 바로가기' }, el('div', { class: 'chips' }, chips), bar);

  // 10. 다 읽음 + 이전/다음
  const readBtn = el('button', { class: 'readbtn' });
  const paint = () => {
    const r = isRead(item.id);
    readBtn.textContent = r ? '읽음 표시됨 · 누르면 취소' : '다 읽음 표시';
    readBtn.className = 'readbtn' + (r ? ' done' : ' primary');
  };
  readBtn.addEventListener('click', () => { setRead(item.id, !isRead(item.id)); paint(); });
  paint();
  const bottomNav = el('div', { class: 'navrow' },
    el('button', { disabled: !older, onclick: older && go(older) }, '‹ 이전 브리핑'),
    el('button', { disabled: !newer, onclick: newer && go(newer) }, '다음 브리핑 ›'));

  app.replaceChildren(hero, chipbar, ...parts.map(p => p[1]), readBtn, bottomNav);

  // 스크롤에 따라 진행 막대와 현재 섹션 칩 표시
  if (scrollHandler) window.removeEventListener('scroll', scrollHandler);
  let ticking = false;
  scrollHandler = () => {
    if (ticking) return; ticking = true;
    requestAnimationFrame(() => {
      ticking = false;
      const max = document.documentElement.scrollHeight - innerHeight;
      bar.style.transform = 'scaleX(' + (max > 0 ? Math.min(1, scrollY / max) : 0) + ')';
      let cur = 0;
      parts.forEach(([, node], k) => { if (node.getBoundingClientRect().top < 140) cur = k; });
      chips.forEach((c, k) => {
        const on = k === cur;
        if (on !== c.classList.contains('on')) { c.classList.toggle('on', on); if (on) { const box = c.parentNode; box.scrollTo({ left: c.offsetLeft - (box.clientWidth - c.offsetWidth) / 2, behavior: 'smooth' }); } }
      });
    });
  };
  window.addEventListener('scroll', scrollHandler, { passive: true });
  scrollHandler();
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
  const label = [src.name, src.date].filter(Boolean).join(' · ') || src.url;
  const p = el('div', { class: 'src' });
  if (isHttps(src.url)) p.append(el('a', { href: src.url, target: '_blank', rel: 'noopener noreferrer', text: '출처 ' + label + ' ↗' }));
  else p.append('출처 ' + label);
  return p;
}

// ---------- 지난 브리핑 ----------
async function showList() {
  pageTitle.textContent = '지난 브리핑';
  const list = await loadIndex();
  if (!list.length) { app.replaceChildren(el('p', { class: 'empty', text: '아직 브리핑이 없어.' })); return; }
  const read = readSet();
  const unread = list.filter(x => !read.has(x.id)).length;
  const groups = new Map();
  for (const x of list) {
    const d = String(x.date || '');
    const key = /^\d{4}-\d{2}/.test(d) ? d.slice(0, 4) + '년 ' + Number(d.slice(5, 7)) + '월' : '날짜 없음';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(x);
  }
  const out = [el('p', { class: 'list-summary', text: '전체 ' + list.length + '편 · 안 읽음 ' + unread + '편' })];
  for (const [month, items] of groups) {
    out.push(el('h2', { class: 'month', text: month }));
    out.push(el('div', { class: 'card list' }, items.map(x => {
      const r = read.has(x.id);
      const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(String(x.date || ''));
      return el('a', { class: 'row' + (r ? ' read' : ''), href: '#/b/' + encodeURIComponent(x.id) },
        el('div', { class: 'row-date' },
          el('div', { class: 'row-day', text: m ? String(+m[2]) : '' }),
          el('div', { class: 'row-dow', text: m ? DOW[new Date(+String(x.date).slice(0, 4), +m[1] - 1, +m[2]).getDay()] : '' })),
        el('div', { class: 'row-body' },
          el('span', { class: 'badge small' + (x.type === 'weekly' ? ' weekly' : ''), text: typeName(x.type) }),
          el('div', { class: 'row-title', text: x.title || x.id })),
        el('span', { class: 'dot' + (r ? '' : ' unread'), 'aria-label': r ? '읽음' : '안 읽음' }));
    })));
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
  const box = el('div', { class: 'card terms' });
  const input = el('input', { class: 'search', type: 'search', placeholder: '용어나 뜻으로 검색', 'aria-label': '용어 검색' });
  const count = el('p', { class: 'list-summary' });
  const draw = () => {
    const q = input.value.trim().toLowerCase();
    const hit = q ? all.filter(t => t.term.toLowerCase().includes(q) || t.def.toLowerCase().includes(q)) : all;
    count.textContent = (q ? '검색 결과 ' : '전체 ') + hit.length + '개';
    box.replaceChildren(...hit.map(t => el('div', { class: 'term-row' },
      el('div', { class: 'term-name', text: t.term }),
      el('div', { class: 'pre', text: t.def }),
      t.first ? el('div', { class: 'term-date', text: '처음 나온 날 ' + t.first + (t.last && t.last !== t.first ? ' · 최근 ' + t.last : '') }) : null)));
    box.hidden = !hit.length;
  };
  input.addEventListener('input', draw);
  draw();
  app.replaceChildren(el('div', { class: 'searchbar' }, input), count, box);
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
