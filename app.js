// 경제 브리핑 앱. 모든 데이터 글자는 textContent로만 넣는다(HTML 해석 금지).
'use strict';

const app = document.getElementById('app');
const pageTitle = document.getElementById('pageTitle');
let INDEX = null;   // data/index.json
let TERMS = null;   // data/terms.json
const CIRCLED = ['①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧', '⑨', '⑩'];
const DOW = '일월화수목금토';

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
// 앱이 직접 그리는 아이콘(데이터 아님)
function icon(name) {
  const paths = {
    search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
    mark: '<path d="M6 4h12v17l-6-4-6 4z"/>',
    chevron: '<path d="M6 9l6 6 6-6"/>',
    bulb: '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.5 10.9c.6.4 1 1.1 1 1.8V16h5v-.3c0-.7.4-1.4 1-1.8A6 6 0 0 0 12 3z"/>',
    down: '<path d="M12 5v14M6 13l6 6 6-6"/>',
    cap: '<path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11v5c0 1.5 2.7 3 6 3s6-1.5 6-3v-5"/>'
  };
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); s.setAttribute('class', 'ic ic-' + name);
  s.innerHTML = paths[name];
  return s;
}
const has = v => v != null && v !== '' && !(Array.isArray(v) && v.length === 0);
const isHttps = u => typeof u === 'string' && /^https:\/\//i.test(u);
const typeName = t => (t === 'weekly' ? '주간 리뷰' : '아침 브리핑');
const label = ci => CIRCLED[ci] || (ci + 1) + '.';

async function getJSON(path) {
  const res = await fetch(path, { cache: 'no-store' });
  if (!res.ok) throw new Error(path + ' ' + res.status);
  return res.json();
}
function prettyDate(d) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(d || ''));
  if (!m) return d || '';
  const dt = new Date(+m[1], +m[2] - 1, +m[3]);
  return (+m[2]) + '월 ' + (+m[3]) + '일 (' + DOW[dt.getDay()] + ')';
}
// 글 속 영문 약어(RWA, BIS, FOMC 등)만 굵게. 나머지는 그대로 글자로.
function richText(text) {
  const out = []; const s = String(text || ''); const re = /\b[A-Z][A-Z0-9]{1,7}\b/g;
  let last = 0, m;
  while ((m = re.exec(s))) { if (m.index > last) out.push(s.slice(last, m.index)); out.push(el('b', { text: m[0] })); last = re.lastIndex; }
  if (last < s.length) out.push(s.slice(last));
  return out;
}

// ---------- 폰 안에만 저장하는 기록 ----------
function store(key, fallback) { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } }
function save(key, v) { localStorage.setItem(key, JSON.stringify(v)); }
const readSet = () => new Set(store('briefing-read', []));
const isRead = id => readSet().has(id);
function setRead(id, on) { const s = readSet(); on ? s.add(id) : s.delete(id); save('briefing-read', [...s]); }
const markSet = () => new Set(store('briefing-marked-terms', []));
function toggleMark(term) { const s = markSet(); s.has(term) ? s.delete(term) : s.add(term); save('briefing-marked-terms', [...s]); return s.has(term); }
const quizLog = () => store('briefing-quiz', {});
function saveQuiz(id, total, right) { const q = quizLog(); q[id] = { total, right }; save('briefing-quiz', q); }

// ---------- 데이터 ----------
async function loadIndex() {
  if (!INDEX) { const list = await getJSON('data/index.json'); INDEX = (Array.isArray(list) ? list : []).filter(x => x && x.id); }
  return INDEX;
}
async function loadTerms() {
  if (!TERMS) { const t = await getJSON('data/terms.json'); TERMS = Array.isArray(t) ? t : []; }
  return TERMS;
}

// ---------- 라우팅 ----------
let scrollHandler = null;
function setTab(name) { document.querySelectorAll('.tabbar a').forEach(a => a.classList.toggle('on', a.dataset.tab === name)); }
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
    app.replaceChildren(el('p', { class: 'empty', text: '불러오지 못했어. 인터넷 연결을 확인하고 다시 열어 줘. (' + e.message + ')' }));
  }
}
window.addEventListener('hashchange', route);

// ---------- 브리핑 한 편 ----------
function changeDir(ch) {
  const t = String(ch || '').trim();
  if (!/[1-9]/.test(t)) return 'flat';   // +0.0bp 같은 보합
  return /^[+▲]/.test(t) ? 'up' : /^[-−▼]/.test(t) ? 'down' : 'flat';
}
function sectionHead(title, sub) {
  return el('div', { class: 'sec-head' }, el('h2', { text: title }), sub ? el('span', { class: 'sec-sub', text: sub }) : null);
}
function sourceLine(src) {
  if (!src || !(has(src.name) || has(src.url))) return null;
  const text = '출처 ' + ([src.name, src.date].filter(Boolean).join(' · ') || src.url);
  return el('div', { class: 'src' }, isHttps(src.url) ? el('a', { href: src.url, target: '_blank', rel: 'noopener noreferrer', text: text + ' ↗' }) : text);
}
// ---------- 뉴스 카드 ----------
const UNIT = '(?:%p|%|bp|조\\s?원|억\\s?달러|억\\s?원|만\\s?원|조|억|원|달러|배|명|p)';
const NUM_RE = new RegExp('[+\\-−]?\\d[\\d,]*(?:\\.\\d+)?(?:조\\s?\\d[\\d,]*(?:억|만))?\\s?' + UNIT + '?', 'g');
// 괄호 밖의 ", " 와 ". " 에서만 문장을 자른다
function splitClauses(text) {
  const s = String(text || '').replace(/\s*->\s*/g, ' → '); const out = []; let depth = 0, cur = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '(') depth++; else if (c === ')') depth = Math.max(0, depth - 1);
    if (depth === 0 && (c === ',' || c === '.') && /\s|$/.test(s[i + 1] || '') && !/\d/.test(s[i + 1] || '')) { if (cur.trim()) out.push(cur.trim()); cur = ''; continue; }
    if (c === '\n' && depth === 0) { if (cur.trim()) out.push(cur.trim()); cur = ''; continue; }
    cur += c;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
// 문장에서 대표 숫자 하나를 골라 [값, 설명]으로. 단위가 붙었거나 쉼표·소수점이 있는 숫자만 대표로 본다.
function pickFigure(clause) {
  NUM_RE.lastIndex = 0; let m;
  while ((m = NUM_RE.exec(clause))) {
    const v = m[0].trim(); const before = clause[m.index - 1] || ''; const after = clause[m.index + m[0].length] || '';
    if (before === '/' || after === '/' || /^\d+$/.test(v.replace(/^[+\-−]/, '')) && !/[,.]/.test(v)) {
      if (!new RegExp(UNIT + '$').test(v) || before === '/' || after === '/') continue;
    }
    const tail = clause.slice(m.index + m[0].length).replace(/^(으로|은|는|이|가|을|를|로|와|과|에|의)(?=\s|$)/, '');
    const rest = (clause.slice(0, m.index) + tail).replace(/\s{2,}/g, ' ').replace(/\(\s*,\s*/g, '(').replace(/^\s*[,·]\s*|\s+$/g, '').trim();
    return { value: v, label: rest };
  }
  return null;
}
function figuresOf(n) {
  if (Array.isArray(n.figures) && n.figures.length) return n.figures.filter(f => f && has(f.value)).map(f => ({ value: String(f.value), label: String(f.label || '') }));
  return splitClauses(n.numbers).map(c => pickFigure(c) || { value: '', label: c });
}
// 숫자와 영문 약어를 굵게
function emphasize(text) {
  const s = String(text || '').replace(/\s*->\s*/g, ' → '); const out = [];
  const re = new RegExp('\\b[A-Z][A-Z0-9]{1,7}\\b|' + NUM_RE.source, 'g'); let last = 0, m;
  while ((m = re.exec(s))) {
    const t = m[0]; const plain = /^[+\-−]?\d+$/.test(t.trim());
    if (plain) continue;
    if (m.index > last) out.push(s.slice(last, m.index)); out.push(el('b', { text: t })); last = m.index + t.length;
  }
  if (last < s.length) out.push(s.slice(last));
  return out;
}
const CERT = { '투운사': '투자자산운용사', '신분사': '신용분석사', '신용분석사': '신용분석사', '투자자산운용사': '투자자산운용사' };
function examBlock(text) {
  const alts = String(text).split(/\s+\/\s+/).map(x => x.trim()).filter(Boolean);
  const path = alts[0].split('>').map(x => x.trim()).filter(Boolean);
  const cert = CERT[path[0]] ? path.shift() : null;
  const crumbs = [];
  path.forEach((p, k) => { if (k) crumbs.push(el('span', { class: 'crumb-sep', text: '›' })); crumbs.push(el('span', { class: 'crumb', text: p })); });
  return el('div', { class: 'exam' },
    cert ? el('span', { class: 'cert' }, icon('cap'), CERT[cert]) : null,
    el('div', { class: 'crumbs' }, crumbs),
    alts.length > 1 ? el('div', { class: 'alt-tags' }, alts.slice(1).map(t => el('span', { class: 'alt-tag', text: t }))) : null);
}
function subLabel(text) { return el('div', { class: 'sub-label', text }); }
function newsCard(n) {
  const src = n.source || {};
  const srcText = [src.name, src.date && src.date.replace(/-/g, '. ')].filter(Boolean).join(' · ');
  const meta = el('div', { class: 'news-meta' },
    has(n.area) ? el('span', { class: 'tag', text: n.area }) : null,
    srcText ? (isHttps(src.url) ? el('a', { class: 'news-src', href: src.url, target: '_blank', rel: 'noopener noreferrer', text: srcText }) : el('span', { class: 'news-src', text: srcText })) : null);
  // 핵심 요약: 화살표로 이어진 문장은 원인 → 결과 단계로
  const steps = String(n.sowhat || '').replace(/\s*->\s*/g, ' → ').split(/\s*→\s*/).filter(Boolean);
  const keyBox = has(n.sowhat) ? el('div', { class: 'keybox' },
    el('div', { class: 'keybox-title' }, icon('bulb'), '핵심 요약'),
    steps.length > 1
      ? el('div', { class: 'chain' }, steps.flatMap((t, k) => [k ? el('div', { class: 'chain-arrow' }, icon('down')) : null, el('div', { class: 'chain-step pre', text: t })]))
      : el('div', { class: 'pre', text: n.sowhat })) : null;

  const figs = has(n.numbers) || has(n.figures) ? figuresOf(n) : [];
  const flowSteps = String(n.flow || '').replace(/\s*->\s*/g, ' → ').split(/\s*→\s*/).filter(Boolean);
  return el('details', { class: 'news' },
    el('summary', null,
      el('div', { class: 'news-main' }, meta, has(n.title) ? el('div', { class: 'news-title pre', text: n.title }) : null),
      icon('chevron')),
    keyBox,
    el('div', { class: 'news-body' },
      has(n.what) ? el('div', { class: 'block' }, subLabel('무슨 일'), el('p', { class: 'what pre' }, emphasize(n.what))) : null,
      figs.length ? el('div', { class: 'block' }, subLabel('주요 수치'),
        el('div', { class: 'figs' }, figs.map(f => f.value
          ? el('div', { class: 'fig' }, el('div', { class: 'fig-value', text: f.value }), f.label ? el('div', { class: 'fig-label pre', text: f.label }) : null)
          : el('div', { class: 'fig plain pre', text: f.label })))) : null,
      flowSteps.length ? el('div', { class: 'block' }, subLabel('흐름'),
        el('ol', { class: 'timeline' }, flowSteps.map(t => el('li', { class: 'pre', text: t })))) : null,
      has(n.exam) ? el('div', { class: 'block' }, subLabel('시험 연계'), examBlock(n.exam)) : null));
}

function markButton(term) {
  const b = el('button', { class: 'mark', 'aria-label': '복습할 용어로 표시' }, icon('mark'));
  const paint = on => { b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); };
  paint(markSet().has(term));
  b.addEventListener('click', e => { e.stopPropagation(); paint(toggleMark(term)); });
  return b;
}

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

  // 탭 5개: 요약 / 지표 / 뉴스 / 딥다이브 / 퀴즈. 각 탭은 섹션 여러 개를 묶을 수 있다.
  const groups = { '요약': [], '지표': [], '뉴스': [], '딥다이브': [], '퀴즈': [] };

  // 머리
  const hero = el('header', { class: 'hero' },
    el('div', { class: 'hero-date' },
      el('span', { text: prettyDate(b.date || item.date) }),
      el('span', { class: 'badge' + (weekly ? ' weekly' : ''), text: typeName(type) }),
      isRead(item.id) ? el('span', { class: 'read-pill', text: '읽음' }) : null),
    el('h1', { class: 'hero-title pre', text: b.title || item.title || '' }));

  // 요약: 오늘의 3줄
  if (has(b.top3)) groups['요약'].push(el('section', { class: 'top3' },
    el('div', { class: 'top3-label', text: weekly ? '이번 주 3줄' : '오늘의 3줄' }),
    el('ol', null, b.top3.map((t, k) => el('li', null, el('span', { class: 'num', text: String(k + 1) }), el('span', { class: 'pre', text: t }))))));

  // 지표: 타일
  const m = b.markets;
  if (m && has(m.rows)) {
    const anyPress = m.rows.some(r => r && r.press === true);
    const tiles = el('div', { class: 'tiles' }, m.rows.map(r => {
      const dir = changeDir(r.change);
      const num = String(r.change || '').replace(/^[+\-−▲▼]\s*/, '');
      return el('div', { class: 'tile' },
        el('div', { class: 'tile-top' },
          el('span', { class: 'tile-name', text: r.name || '' }),
          has(r.change) ? el('span', { class: 'chg ' + dir, text: (dir === 'up' ? '▲ ' : dir === 'down' ? '▼ ' : '– ') + num }) : null),
        el('div', { class: 'tile-value' }, r.value || '', r.press === true ? el('sup', { text: '*' }) : null),
        has(r.note) ? el('div', { class: 'tile-note pre', text: r.note }) : null);
    }));
    const foot = [m.asOf && ('기준: ' + m.asOf), m.source && ('출처: ' + m.source), anyPress && '*는 언론 기준'].filter(Boolean);
    groups['지표'].push(el('section', null, sectionHead(weekly ? '이번 주 지표' : '시장 지표'), tiles,
      foot.length ? el('details', { class: 'foot' }, el('summary', null, '기준 시점·출처', icon('chevron')), foot.map(t => el('p', { class: 'pre', text: t }))) : null));
  }

  // 뉴스: 카드를 누르면 무슨 일·주요 수치·흐름·시험 연계가 펼쳐진다
  if (has(b.news)) groups['뉴스'].push(el('section', null, sectionHead(weekly ? '이번 주 핵심' : '뉴스'),
    el('div', { class: 'card flush' }, b.news.map(newsCard))));
  // 단신은 뉴스 탭에 묶음
  if (has(b.briefs)) groups['뉴스'].push(el('section', null, sectionHead('단신'),
    el('div', { class: 'card flush' }, b.briefs.map(x => el('div', { class: 'brief' },
      has(x.title) ? el('div', { class: 'brief-title pre', text: x.title }) : null,
      has(x.line) ? el('div', { class: 'brief-line pre', text: x.line }) : null,
      sourceLine(x.source))))));

  // 딥다이브 등 sections
  if (has(b.sections)) b.sections.forEach(s => {
    const t = String(s.title || '');
    const [head, ...rest] = t.split(':');
    const sub = rest.join(':').trim();
    groups['딥다이브'].push(el('section', null,
      sectionHead(sub ? head.trim() : t, sub),
      el('div', { class: 'card deep' },
        has(s.lead) ? el('p', { class: 'lead pre', text: s.lead }) : null,
        has(s.formula) ? el('div', { class: 'formula', text: s.formula }) : null,
        s.table && (has(s.table.head) || has(s.table.rows)) ? el('div', { class: 'tablewrap' }, el('table', null,
          has(s.table.head) ? el('thead', null, el('tr', null, s.table.head.map(h => el('th', { text: h })))) : null,
          el('tbody', null, (s.table.rows || []).map(r => el('tr', null, (r || []).map(c => el('td', { class: 'pre', text: c }))))))) : null,
        has(s.text) ? el('p', { class: 'pre', text: s.text }) : null,
        has(s.bullets) ? el('ul', { class: 'points' }, s.bullets.map(x => el('li', { class: 'pre', text: x }))) : null)));
  });

  // 퀴즈 탭: 복습 → 퀴즈 → 용어 정리
  if (has(b.review)) groups['퀴즈'].push(el('section', null, el('details', { class: 'card review' },
    el('summary', null, el('span', { text: '복습: 지난 퀴즈 정답' }), icon('chevron')),
    el('ul', { class: 'points' }, b.review.map(t => el('li', { class: 'pre', text: t }))))));
  if (has(b.quiz)) groups['퀴즈'].push(el('section', null, sectionHead('퀴즈'), renderQuizStepper(b.quiz, item.id)));
  if (has(b.terms)) groups['퀴즈'].push(el('section', null, sectionHead('용어 정리', '책갈피를 누르면 용어집에 모여'),
    el('div', { class: 'card flush' }, b.terms.map(t => el('div', { class: 'term-row' },
      el('div', { class: 'term-head' }, el('div', { class: 'term-name', text: t.term || '' }), has(t.term) ? markButton(String(t.term).trim()) : null),
      el('div', { class: 'term-def pre' }, richText(t.def)))))));

  // 섹션 탭(밑줄형)
  const tabs = Object.entries(groups).filter(([, nodes]) => nodes.length);
  const tabBtns = tabs.map(([name, nodes]) => el('button', { class: 'stab', onclick: () => nodes[0].scrollIntoView({ behavior: 'smooth', block: 'start' }) }, name));
  const secTabs = el('nav', { class: 'sectabs', 'aria-label': '섹션 바로가기' }, tabBtns);

  // 다 읽음 + 이전/다음
  const readBtn = el('button', { class: 'readbtn' });
  const paint = () => {
    const r = isRead(item.id);
    readBtn.textContent = r ? '읽음 표시됨 · 누르면 취소' : '다 읽음 표시';
    readBtn.className = 'readbtn' + (r ? ' done' : ' primary');
  };
  readBtn.addEventListener('click', () => { setRead(item.id, !isRead(item.id)); paint(); });
  paint();
  const pager = el('div', { class: 'pager' },
    older ? el('a', { href: '#/b/' + encodeURIComponent(older.id) }, '‹ ' + prettyDate(older.date)) : el('span'),
    newer ? el('a', { href: '#/b/' + encodeURIComponent(newer.id) }, prettyDate(newer.date) + ' ›') : el('span'));

  app.replaceChildren(hero, secTabs, ...tabs.flatMap(([, nodes]) => nodes), readBtn, pager);

  // 스크롤 위치에 따라 현재 탭 밑줄
  let ticking = false;
  scrollHandler = () => {
    if (ticking) return; ticking = true;
    requestAnimationFrame(() => {
      ticking = false;
      let cur = 0;
      tabs.forEach(([, nodes], k) => { if (nodes[0].getBoundingClientRect().top < 120) cur = k; });
      tabBtns.forEach((c, k) => c.classList.toggle('on', k === cur));
    });
  };
  window.addEventListener('scroll', scrollHandler, { passive: true });
  scrollHandler();
}

// ---------- 퀴즈: 한 문제씩 ----------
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

function renderQuizStepper(quiz, briefId) {
  const box = el('div', { class: 'card quiz' });
  let order = quiz.map((_, k) => k);   // 이번 회차에 풀 문제 번호
  let pos = 0;
  let firstTry = {};                   // 문제 번호 → 한 번에 맞혔는지
  let fullRound = true;

  const start = (ids, full) => { order = ids; pos = 0; firstTry = {}; fullRound = full; draw(); keepInView(); };
  // 다음 문제로 넘어가면 카드 머리가 화면 안에 오도록
  const keepInView = () => { if (box.getBoundingClientRect().top < 56) box.scrollIntoView({ behavior: 'smooth', block: 'start' }); };

  function draw() {
    if (pos >= order.length) return drawSummary();
    const qi = order[pos]; const q = quiz[qi]; const ans = answerIndex(q);
    let wrongOnce = false, done = false;

    const dots = el('div', { class: 'qdots' }, order.map((_, k) => el('span', { class: k < pos ? 'past' : k === pos ? 'now' : '' })));
    const head = el('div', { class: 'qhead' }, el('span', { class: 'qcount', text: (pos + 1) + ' / ' + order.length }), dots);
    const qtext = el('div', { class: 'qtext pre', text: q.q || '' });
    const feedback = el('div', { 'aria-live': 'polite' });
    const actions = el('div', { class: 'qactions' });

    // 힌트: 가벼운 글자 토글
    let hintBox = null;
    const hintLink = has(q.hint) ? el('button', { class: 'textlink', 'aria-expanded': 'false' }, '힌트 보기', icon('chevron')) : null;
    const openHint = () => {
      if (!hintLink || hintBox) return;
      hintBox = el('div', { class: 'hint pre', text: q.hint });
      hintLink.after(hintBox); hintLink.setAttribute('aria-expanded', 'true'); hintLink.classList.add('open');
    };
    if (hintLink) hintLink.addEventListener('click', () => {
      if (hintBox) { hintBox.remove(); hintBox = null; hintLink.setAttribute('aria-expanded', 'false'); hintLink.classList.remove('open'); }
      else openHint();
    });

    const nextBtn = el('button', { class: 'primary next', onclick: () => { pos++; draw(); keepInView(); } }, pos + 1 < order.length ? '다음 문제' : '결과 보기');
    let choiceBtns = [];
    const finish = (gotIt) => {
      done = true;
      if (!(qi in firstTry)) firstTry[qi] = gotIt && !wrongOnce;
      choiceBtns.forEach((c, k) => { c.disabled = true; if (k === ans) c.classList.add('right'); });
      const headText = gotIt ? '맞았어! 정답 ' + label(ans) : '정답 ' + (ans >= 0 ? label(ans) + ' ' + q.choices[ans] : (q.answer || ''));
      feedback.replaceChildren(el('div', { class: 'explain' + (gotIt ? ' ok' : '') },
        el('div', { class: 'explain-head', text: headText }),
        has(q.explain) ? el('div', { class: 'pre', text: q.explain }) : null));
      actions.replaceChildren(nextBtn);
    };
    const revealLink = el('button', { class: 'textlink', onclick: () => finish(false) }, '정답 보기');

    if (has(q.choices) && ans >= 0) {
      choiceBtns = q.choices.map((c, ci) => el('button', { class: 'choice', onclick: () => {
        if (done) return;
        if (ci === ans) return finish(true);
        wrongOnce = true; firstTry[qi] = false;
        choiceBtns[ci].classList.add('wrong'); choiceBtns[ci].disabled = true;
        feedback.replaceChildren(el('div', { class: 'explain ng', text: label(ci) + '은(는) 아니야. 힌트 보고 다시 골라 봐.' }));
        openHint();
        if (!revealLink.isConnected) actions.append(revealLink);
      } }, el('span', { class: 'cnum', text: label(ci) }), el('span', { class: 'pre', text: c })));
    } else if (has(q.choices)) {
      // 정답 번호를 못 읽은 문제: 보기만 보여 주고 정답 보기로 확인
      choiceBtns = q.choices.map((c, ci) => el('div', { class: 'choice static' }, el('span', { class: 'cnum', text: label(ci) }), el('span', { class: 'pre', text: c })));
      actions.append(revealLink);
    } else actions.append(revealLink);

    box.replaceChildren(head, qtext, el('div', { class: 'choicelist' }, choiceBtns), hintLink, feedback, actions);
  }

  function drawSummary() {
    const right = order.filter(k => firstTry[k]).length;
    const wrong = order.filter(k => !firstTry[k]);
    if (fullRound) saveQuiz(briefId, quiz.length, right);
    const short = s => { s = String(s || ''); return s.length > 60 ? s.slice(0, 60) + '…' : s; };
    box.replaceChildren(
      el('div', { class: 'score' },
        el('div', { class: 'score-num' }, el('b', { text: String(right) }), ' / ' + order.length),
        el('div', { class: 'score-text', text: wrong.length ? '한 번에 맞힌 문제 ' + right + '개. 틀린 문제를 다시 풀어 봐.' : '전부 한 번에 맞혔어.' })),
      wrong.length ? el('ul', { class: 'points' }, wrong.map(k => el('li', { class: 'pre', text: 'Q' + (k + 1) + '. ' + short(quiz[k].q) }))) : null,
      el('div', { class: 'qactions' },
        wrong.length ? el('button', { class: 'primary', onclick: () => start(wrong, false) }, '틀린 문제만 다시') : null,
        el('button', { class: 'textlink', onclick: () => start(quiz.map((_, k) => k), true) }, '처음부터 다시')));
  }

  draw();
  return box;
}

// ---------- 지난 브리핑 ----------
async function showList() {
  pageTitle.textContent = '지난 브리핑';
  const list = await loadIndex();
  if (!list.length) { app.replaceChildren(el('p', { class: 'empty', text: '아직 브리핑이 없어.' })); return; }
  let filter = 'all';
  const input = el('input', { class: 'search', type: 'search', placeholder: '제목으로 검색', 'aria-label': '브리핑 검색' });
  const filters = [['all', '전체'], ['unread', '안 읽음'], ['weekly', '주간 리뷰']];
  const fbtns = filters.map(([k, name]) => el('button', { class: 'seg' + (k === filter ? ' on' : ''), onclick: () => { filter = k; fbtns.forEach((b, j) => b.classList.toggle('on', filters[j][0] === k)); draw(); } }, name));
  const body = el('div');

  const draw = () => {
    const read = readSet(); const quiz = quizLog(); const q = input.value.trim().toLowerCase();
    const hit = list.filter(x =>
      (filter !== 'unread' || !read.has(x.id)) && (filter !== 'weekly' || x.type === 'weekly') &&
      (!q || String(x.title || '').toLowerCase().includes(q)));
    const groups = new Map();
    for (const x of hit) {
      const d = String(x.date || '');
      const key = /^\d{4}-\d{2}/.test(d) ? d.slice(0, 4) + '년 ' + Number(d.slice(5, 7)) + '월' : '날짜 없음';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(x);
    }
    const out = [el('p', { class: 'list-summary', text: hit.length + '편' + (filter === 'all' && !q ? ' · 안 읽음 ' + list.filter(x => !read.has(x.id)).length + '편' : '') })];
    for (const [month, items] of groups) {
      out.push(el('h2', { class: 'month', text: month }));
      out.push(el('div', { class: 'card flush' }, items.map(x => {
        const r = read.has(x.id); const qz = quiz[x.id];
        const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(x.date || ''));
        return el('a', { class: 'row' + (r ? ' read' : ''), href: '#/b/' + encodeURIComponent(x.id) },
          el('div', { class: 'row-date' },
            el('div', { class: 'row-day', text: m ? String(+m[3]) : '' }),
            el('div', { class: 'row-dow', text: m ? DOW[new Date(+m[1], +m[2] - 1, +m[3]).getDay()] : '' })),
          el('div', { class: 'row-body' },
            el('div', { class: 'row-meta' },
              el('span', { class: 'badge small' + (x.type === 'weekly' ? ' weekly' : ''), text: typeName(x.type) }),
              el('span', { class: 'qbadge' + (qz ? ' done' : ''), text: qz ? '퀴즈 ' + qz.right + '/' + qz.total : '퀴즈 전' })),
            el('div', { class: 'row-title', text: x.title || x.id })),
          r ? null : el('span', { class: 'dot', 'aria-label': '안 읽음' }));
      })));
    }
    if (!hit.length) out.push(el('p', { class: 'empty', text: '해당하는 브리핑이 없어.' }));
    body.replaceChildren(...out);
  };
  input.addEventListener('input', draw);
  draw();
  app.replaceChildren(el('div', { class: 'searchbar' }, el('label', { class: 'searchwrap' }, icon('search'), input), el('div', { class: 'segs' }, fbtns)), body);
}

// ---------- 용어집 ----------
async function showTerms() {
  pageTitle.textContent = '용어집';
  const [raw, list] = await Promise.all([loadTerms(), loadIndex()]);
  const byDate = new Map();
  for (const x of list) if (x.date && (!byDate.has(x.date) || x.type !== 'weekly')) byDate.set(x.date, x.id);
  const map = new Map();
  for (const t of raw) {
    if (!t || !has(t.term)) continue;
    const key = String(t.term).trim(); const d = String(t.date || ''); const cur = map.get(key);
    if (!cur) map.set(key, { term: key, def: t.def || '', last: d, first: d });
    else {
      if (d >= cur.last) { cur.last = d; cur.def = t.def || cur.def; }
      if (d && (!cur.first || d < cur.first)) cur.first = d;
    }
  }
  const all = [...map.values()];
  let filter = 'all', sort = 'abc', hide = false;

  const input = el('input', { class: 'search', type: 'search', placeholder: '용어나 뜻으로 검색', 'aria-label': '용어 검색' });
  const segBtn = (group, items, getCur, setCur) => {
    const btns = items.map(([k, name]) => el('button', { class: 'seg', onclick: () => { setCur(k); btns.forEach((b, j) => b.classList.toggle('on', items[j][0] === k)); draw(); } }, name));
    btns.forEach((b, j) => b.classList.toggle('on', items[j][0] === getCur()));
    return el('div', { class: 'segs', role: 'group', 'aria-label': group }, btns);
  };
  const hideToggle = el('button', { class: 'switch', role: 'switch', 'aria-checked': 'false' }, el('span', { class: 'knob' }), '뜻 가리기');
  hideToggle.addEventListener('click', () => { hide = !hide; hideToggle.setAttribute('aria-checked', String(hide)); hideToggle.classList.toggle('on', hide); draw(); });
  const count = el('p', { class: 'list-summary' });
  const box = el('div', { class: 'card flush' });

  function draw() {
    const marks = markSet(); const q = input.value.trim().toLowerCase();
    const hit = all.filter(t => (filter !== 'marked' || marks.has(t.term)) && (!q || t.term.toLowerCase().includes(q) || t.def.toLowerCase().includes(q)));
    hit.sort(sort === 'abc' ? (a, b) => a.term.localeCompare(b.term, 'ko') : (a, b) => (b.last || '').localeCompare(a.last || '') || a.term.localeCompare(b.term, 'ko'));
    count.textContent = hit.length + '개' + (hide ? ' · 용어를 누르면 뜻이 보여' : '');
    box.replaceChildren(...hit.map(t => {
      const def = el('div', { class: 'term-def pre' + (hide ? ' hidden' : '') }, richText(t.def));
      const firstId = byDate.get(t.first);
      const row = el('div', { class: 'term-row' + (hide ? ' tappable' : '') },
        el('div', { class: 'term-head' }, el('div', { class: 'term-name', text: t.term }), markButton(t.term)),
        def,
        t.first ? el('div', { class: 'term-date' }, '처음 나온 날 ',
          firstId ? el('a', { href: '#/b/' + encodeURIComponent(firstId), text: prettyDate(t.first) }) : prettyDate(t.first)) : null);
      if (hide) row.addEventListener('click', e => { if (!e.target.closest('a, button')) def.classList.toggle('hidden'); });
      return row;
    }));
    box.hidden = !hit.length;
    if (!hit.length) count.textContent = filter === 'marked' ? '책갈피한 용어가 없어. 브리핑 용어 정리에서 책갈피를 눌러 봐.' : '찾는 용어가 없어.';
  }
  input.addEventListener('input', draw);
  app.replaceChildren(
    el('div', { class: 'searchbar' },
      el('label', { class: 'searchwrap' }, icon('search'), input),
      el('div', { class: 'toolrow' },
        segBtn('보기', [['all', '전체'], ['marked', '책갈피']], () => filter, v => { filter = v; }),
        segBtn('정렬', [['abc', '가나다'], ['new', '최신']], () => sort, v => { sort = v; }),
        hideToggle)),
    count, box);
  draw();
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
