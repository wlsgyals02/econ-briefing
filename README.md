# 경제 브리핑 앱

매일 아침 예약 작업이 `data/` 폴더에 브리핑 JSON을 커밋하면, GitHub Pages로 배포된 앱(PWA)이 폰에서 보여 준다.

## 파일

| 파일 | 하는 일 |
|---|---|
| index.html | 화면 뼈대 |
| app.js | 동작(목록 불러오기, 화면 그리기, 퀴즈, 읽음 표시) |
| style.css | 디자인(다크 모드 포함) |
| manifest.json | 홈 화면 설치 정보 |
| sw.js | 오프라인 캐시. 앱 파일을 고치면 맨 위 `VERSION`을 올리면 좋다(안 올려도 네트워크 우선이라 반영됨) |
| icons/ | 앱 아이콘. 원본 그림은 icons/logo-original.png |
| data/ | 브리핑 데이터 (예약 작업이 씀) |

## 새 브리핑 추가 방법 (예약 작업이 하는 일)

1. `data/briefings/{id}.json` 파일 추가 (id 예: `2026-12-09-daily`, `2026-12-12-weekly`)
2. `data/index.json` 맨 앞에 `{"id", "date", "type", "title"}` 한 줄 추가 (최신이 맨 앞)
3. 그날 용어를 `data/terms.json`에 `{"term", "def", "date"}`로 추가
4. 커밋·푸시 → 1~2분 뒤 앱에 반영

## 데이터 형식

- `index.json`: `[{"id": "2026-12-09-daily", "date": "2026-12-09", "type": "daily", "title": "..."}]`
- `terms.json`: `[{"term": "듀레이션", "def": "...", "date": "2026-12-09"}]` (같은 용어는 최신 뜻 하나만 표시, 처음 나온 날도 표시)
- 브리핑 파일 필드: `date, type(daily|weekly), title, top3[], review[], markets{asOf, source, rows[{name, value, change, note, press}]}, news[{area, title, what, numbers, sowhat, flow, exam, source{name, url, date}}], briefs[{title, line, source}], sections[{title, lead, text, formula, table{head[], rows[[]]}, bullets[]}], quiz[{q, choices[], hint, answer, explain}], terms[{term, def}]`
- 모든 필드는 빠져도 된다(그 칸이 숨겨짐). 글자 속 `\n`은 줄바꿈으로 보인다.
- `change`가 `+`로 시작하면 빨강(상승), `-`로 시작하면 파랑(하락). `press: true`면 수치 옆에 `*`(언론 기준).
- 링크는 `https://`로 시작할 때만 링크가 된다.
- 뉴스의 `numbers`는 앱이 문장을 잘라 '주요 수치' 카드로 보여 준다. 더 정확하게 하려면 뉴스에 `"figures": [{"value": "+1%p", "label": "보통주자본비율 요구치"}]`를 함께 쓰면 그걸 우선 쓴다(선택).
- `sowhat`·`flow` 안의 `→`는 단계 표시로 바뀐다. `exam`은 `투운사 > 과목 > 단원 / 다른 단원` 형식이면 배지와 경로로 보인다.

## 예시 데이터 지우기

실제 브리핑이 쌓이면 `data/briefings/sample.json`을 지우고 `index.json`·`terms.json`에서 예시 항목을 빼면 된다.

## 폰 안에만 저장되는 기록

읽음 표시, 퀴즈 점수, 책갈피한 용어는 서버 없이 그 폰의 브라우저 저장소(localStorage)에만 남는다. 앱을 지우거나 브라우저 데이터를 지우면 함께 사라진다.
