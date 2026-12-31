# Workflow handoff

- Canonical handoff: https://github.com/pyw31337/macmini-workflow-handoff
- Read the canonical repository `AGENTS.md` and latest `inventory/workflows.json` before changing automated jobs.
- Any change to `.github/workflows/`, collection cadence, deployment triggers, secrets names, or local scheduler replacements must update this file and the canonical handoff repository in the same change.
- Never commit secret values, `.env` files, tokens, cookies, or machine-specific paths.

The authoritative workflow files remain in this repository under `.github/workflows/`. GitHub-hosted Actions do not depend on the old Mac.

## 로컬 스케줄러(한국 IP 전용 원천)

- **현재 주 호스트(단독):** 집 iMac `~/Developer/CultureFlow` — launchd `com.cultureflow.local-scheduler`·`com.cultureflow.update-watch`, 스크립트 `scripts/local-scheduler.sh` → `scripts/run-local-data-update.sh`.
- **퇴역 호스트:** 회사 Mac mini는 **2026-12-30 반납(퇴역)** 완료.
- **2026-12-31 아이맥 이관·복구 내역:**
  - 2026-12-29 19:37 로컬 전체 갱신 직후 남은 이미지 변경 7건(`public/images/small/*.webp` 5건 수정, 12-09 종료 공연의 `remote-cache` 포스터 2건 삭제) 때문에 `prepare_worktree()` 가드가 12-29 21:47부터 예약 실행을 스킵하고 있었음(`issue #129`).
  - 변경 7건 전부를 아이맥 `~/Developer/culture-local-changes-20261231/`(패치 + 수정 파일 원본)에 백업한 뒤 워킹트리를 복원하고 `origin/main`(`afda47c`)으로 fast-forward 동기화(`dirty files: 0`).
  - `.env.local` 필수 키 5종(`KOPIS_API_KEY`, `KOBIS_API_KEY`, `KCISA_API_KEY`, `TMDB_API_KEY`, `KAKAO_REST_API_KEY`) 및 `PUPPETEER_EXECUTABLE_PATH`·`SKIP_PLAYWRIGHT_INSTALL` 설정 존재 확인(값 미출력), `scripts/local-scheduler.sh --dry-run` 통과(`gh logged in`, `env keys all present`, `dirty files: 0`, 네트워크 4곳 200).
  - `scripts/install-local-data-update.sh`로 `com.cultureflow.local-scheduler`·`com.cultureflow.update-watch` 최신 plist 등록 및 활성화 완료.
  - **예약 시각(KST):** 평일 `18:37`(light), `21:47`(full), `01:17`(light), `05:17`(light) / 주말 `01:17`, `05:17`, `09:13`, `13:07`(full), `17:19`, `21:47`(light). 평일 `08:00–18:00` 및 `02:40–04:45`(GitHub 03:00 폴백 충돌 방지) 구간은 자동 스킵.
  - **되돌리기(롤백):** 아이맥에서 `com.cultureflow.local-scheduler`·`com.cultureflow.update-watch`를 `launchctl bootout` + `disable` 하면 로컬 수집만 중지되며, GitHub Actions `daily-update.yml`(매일 03:00 KST 폴백)은 독립적으로 계속 동작.
- 절차·상세 기록: https://github.com/pyw31337/macmini-workflow-handoff/blob/main/docs/CULTURE_LOCAL_SCHEDULER_IMAC_20261214.md
- 아이맥에서는 Playwright CDN 다운로드가 진행되지 않아(`chromium-1200`이 428KB 껍데기) `.env.local`에 `PUPPETEER_EXECUTABLE_PATH=/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`와 `SKIP_PLAYWRIGHT_INSTALL=1`을 둔다. 2026-12-14 이 조합으로 interpark·yes24-exclusive 수집 성공을 확인했습니다.
- 수집 계약 검증(shadow): `scripts/collection-contract.json`(등록 소스 32개, allow_empty 차등, date 필수 아님)과 `scripts/validate-collection-contract.mjs`가 daily-update와 로컬 수집에서 판정만 기록한다(`public/data/collection-contract-status.json`). 차단하지 않으며, 실패 사이클에도 상태 파일이 갱신되도록 always() 단계와 로컬 복원 전 기록으로 배선돼 있다. enforce 전환은 별도 결정이 필요하다.

## 생성 데이터 CI 전환 검증 (수동, 읽기 전용)

- `.github/workflows/verify-generated-data.yml`: `workflow_dispatch` 전용. 스케줄·push 트리거, 배포, 커밋/푸시, 시크릿 사용 없음(권한 `contents: read`).
- `public/data`를 지우고 `npm run generate-data`로 다시 만든 뒤(2026-12-22부터 `media-ledger` 릴리스 다운로드 + `cache:posters`를 새 다운로드 0건으로 적용) 커밋본과 비교(요약은 Step Summary), `validate:content`·`validate:locations`와 `build:site:ci`가 재생성본으로 통과하는지 확인합니다.
- 목적은 `docs/DATA_SIZE.md`의 "생성물을 저장소에서 빼기" 전환 전 검증입니다. `deploy.yml`·`daily-update.yml`은 바꾸지 않았습니다. 되돌리기: 이 파일 삭제.
- 2026-12-22 변경: 첫 실행(#2)에서 재생성본이 포스터 필드(`poster`·`posterUrl`·`posterStatus`·`image`)를 잃어 107개 파일이 달랐던 것을 확인해, 포스터 단계를 추가하고 폴더별 차이 요약을 넣었습니다. 읽기 전용(릴리스 다운로드만, `contents: read`)이며 시크릿·푸시 없음은 그대로입니다.
- 2026-12-22 추가: 두 번째 실행(#3)에서도 109개가 달랐으나 `posterCheckedAt`(실행 시각)이 5,600여 곳에서 매번 달라지는 것이 큰 원인이라, `scripts/compare-generated-data.mjs`로 타임스탬프를 무시한 비교를 Step Summary에 추가했습니다. 권한·트리거는 그대로입니다.
- 2026-12-22 추가: `media-ledger` 복원을 `generate-data` 앞으로 옮겼습니다(맥미니에서는 포스터 캐시가 디스크에 있는 상태로 generate-data가 돕니다). 권한·트리거는 그대로입니다.
- 2026-12-22 추가: 원장을 먼저 복원하니 포스터 차이가 대부분 사라지고 `works.json`만 남아, 포스터 캐시 뒤에 `build-works-registry`를 한 번 더 돌리는 단계를 넣고 `dataCollectedAt`을 비교에서 제외했습니다. 권한·트리거는 그대로입니다.
- 인벤토리(`macmini-workflow-handoff`) 동기화 필요.

## 2026-12-22 저장소 이력 정리 (최신 데이터만 유지)

- `main`의 이력을 다시 썼습니다. `public/data`·`src/data`·`public/images`의 과거 버전을 모든 커밋에서 제거하고, 최신 파일은 마지막 커밋 하나(`data: 최신 데이터만 유지하도록 이력 정리`)로 남겼습니다. 코드 이력은 그대로입니다(커밋 SHA만 바뀜). 작업 트리는 이전 `main` 끝과 바이트 단위로 같습니다(트리 해시 동일).
- 효과: 새로 받는 저장소 크기 약 495MB → 약 38MB.
- **맥미니·아이맥의 기존 체크아웃은 이전 이력을 가리킵니다.** 다음 수집 전에 한 번만 아래를 실행하세요(`.env.local`·`node_modules` 등 추적되지 않는 파일은 그대로 남습니다). 로컬에 커밋되지 않은 변경이 있으면 먼저 백업하세요.
  ```
  cd ~/Developer/CultureFlow
  git fetch origin
  git checkout main
  git reset --hard origin/main
  ```
- 오래된 브랜치는 예전 이력을 그대로 갖고 있어 저장소를 계속 무겁게 합니다. 쓰지 않는 브랜치는 GitHub에서 삭제하세요.
- 앞으로도 매일 데이터를 커밋하면 용량이 다시 늘어납니다. 필요할 때 같은 방식(데이터 경로만 이력에서 제거)으로 정리할 수 있습니다.

## 2026-12-24 작품 원장 확장(워크플로 변경 없음)

- `scripts/resolve-work-posters.mjs` 가 TMDB `search/movie`·`search/tv` 이중 검색과 캐시 스키마 2(overview·backdrop_path·genre_ids·tmdb_type·개봉일)를 쓰도록 바뀌었습니다. 선택 환경변수 `KMDB_API_KEY` 가 있으면 KMDb 폴백을 타고, 없으면 TMDB 단독으로 동작합니다.
- `daily-update.yml` 의 `run_step "Resolve Requested Work Posters" npm run works:posters` 와 `run_step "Rebuild Works Registry" node scripts/build-works-registry.mjs` 가 그대로 새 스크립트를 호출합니다(워크플로 파일 수정 없음).
- `KMDB_API_KEY` 를 GitHub Actions 에서 쓰려면 저장소 시크릿 추가 + `daily-update.yml` 의 해당 스텝 `env` 에 `KMDB_API_KEY: ${{ secrets.KMDB_API_KEY }}` 한 줄을 넣는 별도 변경이 필요합니다(아직 미적용).
- 인벤토리(`macmini-workflow-handoff`) 동기화 필요.

## 2026-12-24 요청 작품 포스터에 감독 대조 추가

- `daily-update.yml` 의 데이터 생성 스텝 `env` 에 `KOBIS_API_KEY: ${{ secrets.KOBIS_API_KEY }}` 한 줄을 추가했습니다(같은 워크플로의 앞 스텝에서 이미 쓰던 시크릿, 새 시크릿 없음). 트리거·스케줄·커밋/푸시 동작은 그대로입니다.
- `scripts/resolve-work-posters.mjs` 가 조회하는 작품마다 KOBIS 영화 상세를 1건 불러(하루 최대 `MAX_LOOKUPS` 600건) 감독·원제·개봉일을 대조합니다. 키가 없으면 제목·연도가 정확히 맞는 유일한 후보만 씁니다.
- 되돌리기: 위 한 줄을 지우면 됩니다.
- 인벤토리(`macmini-workflow-handoff`) 동기화 필요.

## 2026-12-28 수집 멈춤 복구(스크래퍼 자체 예산·엔드포인트, 워크플로 변경 없음)

- `.github/workflows/daily-update.yml` 은 건드리지 않았습니다. 아래 변경은 모두 `scripts/` 안에서 이뤄졌습니다.
- **원인**: 2026-12-25~27 로컬 스케줄러(맥미니)가 돌지 않아 GitHub fallback만 실행됐고, `museum` 이 자체 스크롤(~179s) 뒤 상세 예산(180s)을 세느라 240s optional 타임아웃(`exit=143`)에 걸려 체크포인트 복원으로 진행분을 버렸습니다. 그 240s 로 인해 step 시작 시각 기준 optional 예산(`SCRAPER_OPTIONAL_BUDGET_SECONDS=1200`, critical 시간 포함)이 초과되어 뒤의 `culture-portal`·`tourism`·`mommom*` 등 모든 optional 스크래퍼가 스킵됐습니다.
- **스크래퍼 자체 예산**(`scripts/utils/scraper-budget.ts`): 스크래퍼가 프로세스 시작 시각 기준 예산을 스스로 지켜, 외부 `timeout` 전에 새 작업을 멈추고 부분 결과를 저장하고 `exit 0` 으로 끝납니다. 기본값은 GitHub Actions(`GITHUB_ACTIONS=true`)에서만 적용하고(optional 210s·critical 480s 타임아웃 아래), 로컬 스케줄러에서는 예전처럼 자체 제한 없이 돕니다(`<NAME>_RUN_BUDGET_MS` 환경변수로 양쪽 모두 지정 가능).
  - `scrape-museum.ts`: CI 전체 210s(`MUSEUM_RUN_BUDGET_MS`), 스크롤은 상세용 100s(`MUSEUM_DETAIL_RESERVE_MS`)를 남기고 중단, 스크롤 대기를 2s 고정 수면→250ms 폴링, 상세는 마감을 넘길 작업은 시작하지 않고 20건마다 중간 저장, 항목에 `dataCollectedAt` 기록.
  - `scrape-festival.ts`: CI 전체 210s(`FESTIVAL_RUN_BUDGET_MS`), 더보기 대기 3s 고정→카드 수 폴링, 목록/상세 마감 시 기존 항목 유지 + 부분 목록에서는 포스터 정리 생략, `dataCollectedAt` 기록.
  - `scrape-culture-portal.ts`: CI 전체 210s(`CULTURE_PORTAL_RUN_BUDGET_MS`), API 페이지/상세 마감, 부분 스캔 시 기존 활성 항목 이월(0건이면 파일 유지), `dataCollectedAt` 기록.
  - `scrape-visitkorea-expanded.ts`(tourism): CI 전체 400s(`TOURISM_RUN_BUDGET_MS`), 페이지 루프 마감 시 수집분 저장(기존 항목은 main()이 보존).
  - `scrape-movies.ts`: 목록 확인·상세 수집 항목에 `dataCollectedAt` 기록(신선도 감시가 CI 실행에서도 item 근거를 봅니다).
- **Interpark/NOL 엔드포인트**: 사라진 `tickets.interpark.com/contents/api/ranking`(404) 호출 제거, 같은 랭킹을 NOL 페이지(`/ticket/display/ranking/{slug}`)로 수집. NOL에 없는 `genre/leisure`(404) 슬러그를 `exhibition` 으로 교정. 429 로 인한 null 상세 캐시 고정 방지. NOL 목록에서 요약 API로 실제로 받아온 상품에 `dataCollectedAt` 기록.
- **`scripts/scraper-plan.json` github 계획**: `museum`·`culture-portal`·`tourism` 을 `critical` 로 올려 optional 예산과 무관하게 실행되며(`timeout 480s`), `museum` 은 예산 안에 드는 optional 묶음(`mochaclass`) 뒤에 둬서 다른 소스를 밀어내지 않습니다. `local`·`local-light` 계획은 그대로입니다.
- **남은 워크플로 제안**(코드로 해결 불가, 별도 `workflows` 권한 필요): optional 예산을 critical 시간까지 합산한 step 시작 시각이 아니라 "optional 스크래퍼가 실제로 쓴 시간" 기준으로 세고(예: `SCRAPER_OPTIONAL_BUDGET_SECONDS` 상향 또는 선택 블록 시작 시각 기준), `report-source-freshness.mjs --log` 에 CI 실행 로그(`[local-update] >>> name` / `<<< name exit=N`)를 넘기는 것. 자세한 YAML 은 PR 본문 참고.
- 인벤토리(`macmini-workflow-handoff`) 동기화 필요.
