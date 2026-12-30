# 컬처 원장 백필 — 출연진 렛츠피플 링크 · 장소 정규화 · 일정 상태 분리 (2026-12-30)

선행: `deliverables/ledger-backfill-feedback-loop-20261230.md` §3-4 "컬처 상세 전량 + 출연진·날짜" 중 **P1 3항목**을 코드로 닫는다.
(상세 페이지 전량·KOPIS 날짜 수집은 별도 런. 이 문서는 cast 링크 / `장소 확인 필요` / 날짜 상태 분리만 다룬다.)

모든 수치는 2026-12-30 08:xx KST · `origin/main`(`5e612ee`) 스냅샷(**7,535건**, `public/data/performances.json` 생성 12-29 19:37 KST)과
같은 원천(`src/data`)으로 새 코드에서 재생성한 출력(7,470건 — 날짜가 지난 65건은 빌드 시 자동 제외)을 각각 실측했다.

---

## 1. 출연진 → 렛츠피플 인물 링크

### 1-1. 무엇이 바뀌었나

- 기존(#122)은 상세 화면에서 브라우저가 렛츠피플 exact shard 를 **이름마다** 조회했고, 일치하는 인물이 없으면 **링크를 만들지 않았다**(`null`).
- 이번 변경:
  1. **사전 계산 색인** `public/data/people-links.json` (스크립트 `scripts/build-people-links.ts`, `npm run link:people`)을 추가했다.
     렛츠피플의 정확 일치 샤드(`/people/data/search/exact/<00..ff>.json`, 라이브 2026-12-30)만으로 cast·director·crew 이름을 대조해
     - 정확히 한 명만 일치 → `single[{정규화 이름}] = 인물 id` → `https://pyw31337.github.io/people/person.html?id=<id>`
     - 동명이인(2명 이상) · 미일치 → `fallback` 목록 → `https://pyw31337.github.io/people/people.html?q=<이름>`
  2. `resolveLetsPeopleUrl()` 은 **동명이인·미일치 모두 검색 링크**를 돌려준다(빈 이름만 `null`). 동명이인을 한 명으로 합치는 경로는 없다 —
     `resolveLetsPeopleMatch()` 가 id 집합 크기가 1일 때만 `single` 을 반환한다.
  3. `resolveLetsPeopleLinks()` 는 색인을 먼저 읽고, **색인에 없는 새 이름만** 렛츠피플 exact shard 를 직접 조회한다(조회 실패해도 검색 링크).
  4. 상세 화면 칩의 title/aria-label 이 인물 상세는 `… 렛츠피플 인물`, 검색은 `… 렛츠피플 검색` 으로 구분된다.

### 1-2. 실측 커버리지 (스냅샷 7,535건 기준)

| 구분 | 이름 수 | 비고 |
|---|---|---|
| cast 보유 콘텐츠 | **1,259건** (cast 이름 3,851개 고유) | KOPIS 1,177 + movie 82 |
| cast 이름 → 단일 일치 `person.html` | **893명** | 698건이 최소 1명의 인물 상세 링크를 가진다 |
| cast 이름 → 동명이인 `people.html?q=` | **860명** | 임의 선택 없음 |
| cast 이름 → 미일치 `people.html?q=` | **2,098명** | 검색 링크 |
| cast 콘텐츠 링크 | 698건 인물 상세 포함 / 561건 검색 링크만 | 0건 무링크 |
| cast+director+crew 전체 이름 | 4,622명 | single **1,041** · fallback **3,581** (동명이인 1,006 / 미일치 2,575) |
| director | 80명 | single 14 / 동명이인 9 / 미일치 57 |
| crew | 909명 | single 167 / 동명이인 250 / 미일치 492 |

- 색인 조회 버킷 253/256, 누락 0. `public/data/people-links-report.json` 에 같은 통계가 남는다.
- 실사이트 링크 확인: `person.html?id=wd-Q19483499` · `person.html?id=p-1d55ebf88f6d` · `people.html?q=강균성` 모두 HTTP 200.
- **오탐 가드**: exact shard 행의 이름/별칭(정규화 NFKC·소문자·공백정리)이 정확히 같고, id 가 1개일 때만 인물 상세로 보낸다.

---

## 2. `'장소 확인 필요'` 감사 · 정규화 수정

### 2-1. 전/후

| | 스냅샷(7,535) | 재생성(7,470, 새 코드) |
|---|---|---|
| `venue === '장소 확인 필요'` | **424** | **382** |
| 내역 | mochaclass 361 · movie 38 · myrealtrip-kids 23 · interpark 1 · mommom 1 | mochaclass 359 · myrealtrip-kids 23 |
| 영화 venue 가 등급/플레이스홀더 | 85건 전부(등급 미정 26 · 전체 관람가 16 · 청소년 관람불가 5 · 장소 확인 필요 38) | **85건 전부 빈 값**(`''`, 등급은 `ageRating` 에만) |
| `'경기 ·'` 처럼 `·` 로 끊긴 지역 라벨 | 171건 | **0건** (시·군·구까지: `경기 수원시`, `충북 청주시` …) |

### 2-2. 원인별 감사 결과

1. **진짜 장소가 있는데 지워진 것 — 11건 복구** (같은 원천·같은 재생성으로 대조, ID 변경 0)
   - 인터파크 `신세계본점 더 헤리티지 4F 뮤지엄/ THE HERITAGE 4F`: `/` 가 있으면 무조건 generic 처리하던 규칙 → 한/영 병기면 앞 이름만 쓰도록 `normalizeVenueCandidate` 추가 → **`신세계본점 더 헤리티지 4F 뮤지엄`** (기존 `장소 확인 필요`)
   - 맘맘 `The New Children's Museum`: 주소가 `서울특별시` 뿐이라 venue 까지 함께 지워짐 → venue 가 유효하면 주소만 비우도록 수정 → **복구**
   - 마이리얼트립 키즈 `전쟁기념관` ×3 (기존 `서울 용산구`)
   - 인터파크 `양주 어드벤처시티`, `파밀리에 승마장 승마체험`, `부산요트투어 요트와` — 대괄호 지역 태그(`［양주］`, `［경기 이천］` …) 제거 후 실제 장소명 (기존 지역 라벨)
   - 서울문화포털 `중랑아트센터` (기존 `서울 중랑구`)
   - 카페24 모카클래스 중 `컬러몬스터`, `의정부실내체육관` (기존 `장소 확인 필요`)
2. **영화 venue 가 상영등급을 담던 버그 — 85건 정리**
   - `scripts/scrape-movies.ts` 가 `venue: rating` 으로 저장, `data-transformer.ts` 도 그대로 통과 → 목록 카드에서 `'장소 확인 필요'`/`'등급 미정'` 이 장소처럼 노출.
   - 수정: 스크래퍼는 `venue: ''` · `ageRating: rating`, 트랜스포머는 `movie` 면 등급/제목을 venue 로 쓰지 않음, 생성기 `normalizeVenueIdentity` 는 movie 의 venue 를 항상 비운다. `src/data/movies.json`·`public/data/movies.json` 의 기존 85건도 `venue: ""` 로 정리.
   - 목록 카드의 등급 표시는 `perf.grade || perf.ageRating || …` 로 바꿔 venue 에 의존하지 않는다.
3. **지역 라벨이 `·` 에서 끊기던 것 — 171건 교정**
   - `getAddressAreaLabel` 이 `경기도 · 수원시 · 팔달구` 의 두 번째 토큰 `·` 를 그대로 써서 `경기 ·` 가 되던 문제 → `·` 토큰 제거 → `경기 수원시`.
4. **원천에 장소가 아예 없는 것 — 382건 (거짓 장소를 만들지 않는다)**
   - mochaclass **359건**: 원천 `venue` 가 플랫폼명 `모카클래스`(344건) 또는 강사명·수업 메모(`뽀시락`, `안나도예공감`, `하루 30분`, `Online Live Class` … 15건)이고 `address` 도 실제 주소가 아니다(도로명·번호를 갖춘 주소 0건).
   - myrealtrip-kids **23건**: 원천 `venue` 가 `위치 정보는 상품 상세 페이지를 참고해주세요.`(15건) 같은 안내문.
   - → 이 382건만 `'장소 확인 필요'` 로 남긴다.

---

## 3. 일정 상태 분리 — 상시/연중무휴 vs 진짜 미상

### 3-1. 규칙 (`src/lib/event-dates.ts`)

| `dateStatus` | 판정 | 라벨(목록 / 상세) |
|---|---|---|
| `scheduled` | `date`/`dateRaw` 에서 날짜 범위 해석 | 원문 날짜(기존 표기 그대로) |
| `always_open` | `상시` · `상시운영` · `연중무휴` | `상시 운영` / `연중무휴` |
| `open_run` | `OPEN RUN` · `오픈런` | `오픈런` |
| `by_reservation` | `예약 확정 후 조율` · `시간표` · `날짜별` · `옵션 선택` 등 | `예약 후 안내` / `예약 후 일정 안내` |
| `unknown` | 그 밖의 날짜 없는 값(빈 값, `09:00`, `운영시간 : …`, `상세페이지 참고`) | `일정 미정` |

- 생성기가 모든 항목에 `dateStatus` 를 박는다(`buildMapPayloadItem`·`buildCalendarPayloadItem` 포함).
- UI 는 `p.dateStatus` 가 없으면(구 데이터) 같은 분류기를 즉석 호출한다 → 배포 즉시 기존 스냅샷에서도 동작.
- 목록 카드의 `perf.date ? … : '상시'` 하드코딩을 제거 → 날짜 없는 항목이 모두 '상시'로 보이던 것을 `일정 미정`/`예약 후 안내`/`상시 운영`으로 구분.
- 상세의 `일정` 행도 `unknown` 이면 원문 안내문 대신 `일정 미정`, `always_open` 은 `상시 운영`/`연중무휴`.
- D-day 폴백(`dday.ts`)도 같은 분류기를 사용.

### 3-2. 실측 (스냅샷 7,535건 → 새 코드 재생성 7,470건)

| 상태 | 스냅샷 | 재생성 |
|---|---|---|
| `scheduled` (날짜 확정) | **3,764** (49.9%) | 3,698 (49.5%) |
| `always_open` (상시/연중무휴) | **2,184** (29.0%) | 2,184 (29.2%) |
| `open_run` (오픈런) | **1,356** (18.0%) | 1,357 (18.2%) |
| `by_reservation` (예약 후 안내) | **49** (0.7%) | 49 (0.7%) |
| `unknown` (진짜 일정 미상) | **182** (2.4%) | 182 (2.4%) |
| 날짜 문자열에서 날짜를 못 뽑던 합계 | 3,771 (50.0%) | 3,772 (50.5%) |

즉 "날짜 파싱 불가 3,771건"의 대부분(3,540건)은 **상시/연중무휴**, 1,356건은 **오픈런**이라는 뜻이 있는 값이고,
**진짜 미상은 182건(2.4%)** 뿐이다. 미상 182건은 museum 116 · activity 43 · exhibition 13 · movie 6 · musical 3 · classic_tradition 1.

### 3-3. 지표

- `public/data/date-status-report.json` — `counts` · `summary`(비율) · `byGenre` · `bySource` · `unknownSamples`
- `build-info.json` 에 `dateStatusSummary` 추가(`src/lib/build-info.ts`, `performance-data.ts` 정규화 포함)
- `npm run validate:display` 출력에 일정 상태 5종 카운트 추가
- `scripts/utils/date-status.ts` — `buildDateStatusReport()`

---

## 4. 변경 파일

- 출연진: `src/lib/letspeople.ts`, `src/components/ContentDetailView.tsx`, `scripts/build-people-links.ts`, `public/data/people-links.json`, `public/data/people-links-report.json`, `tests/letspeople.test.ts`
- 장소: `src/lib/venue-normalization.ts`(생성기 내부 함수 분리 + 신규 규칙), `scripts/generate-performance-json.ts`, `src/lib/data-transformer.ts`, `scripts/scrape-movies.ts`, `src/data/movies.json`, `public/data/movies.json`, `tests/venue-normalization.test.ts`
- 날짜: `src/lib/event-dates.ts`, `src/types.ts`, `src/lib/data-safety.ts`, `src/lib/dday.ts`, `src/components/performance/PerformanceListItem.tsx`, `scripts/utils/date-status.ts`, `scripts/validate-display-integrity.ts`, `tests/date-status.test.ts`
- `package.json` — `"link:people": "npx tsx scripts/build-people-links.ts"`

## 5. 재현

```bash
npm run link:people                 # 렛츠피플 라이브 exact shard → people-links.json
          -- --people-exact-dir <people/_site/data/search/exact>   # 로컬 샤드로 오프라인 실행
node --import tsx --test tests/letspeople.test.ts tests/date-status.test.ts tests/venue-normalization.test.ts
npm run generate-data               # daily-update 와 동일: date-status-report.json 포함 재생성
node scripts/validate-display-integrity.ts  # 일정 상태 카운트 확인 (npm run validate:display)
```

> 이 PR 은 코드·색인·원천(`src/data/movies.json`) 변경만 담는다. `public/data/performances.json`·파생 페이지는
> 수집 파이프라인의 `generate-data` 가 포스터 캐시와 함께 재생성하므로 손대지 않았다(로컬 재생성은 포스터 캐시가 없어
> 이미지가 비어 버림). 위 "재생성" 수치는 같은 원천으로 새 코드를 실행해 측정한 값이다.
