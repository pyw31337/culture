# Workflow handoff

- Canonical handoff: https://github.com/pyw31337/macmini-workflow-handoff
- Read the canonical repository `AGENTS.md` and latest `inventory/workflows.json` before changing automated jobs.
- Any change to `.github/workflows/`, collection cadence, deployment triggers, secrets names, or local scheduler replacements must update this file and the canonical handoff repository in the same change.
- Never commit secret values, `.env` files, tokens, cookies, or machine-specific paths.

The authoritative workflow files remain in this repository under `.github/workflows/`. GitHub-hosted Actions do not depend on the old Mac.

## 로컬 스케줄러(한국 IP 전용 원천)

- 2026-12-31까지 주 호스트: 회사 Mac mini `~/Developer/CultureFlow` — launchd `com.cultureflow.local-scheduler`·`com.cultureflow.update-watch`, 스크립트 `scripts/local-scheduler.sh` → `scripts/run-local-data-update.sh`.
- 2026-12-07~14 예약이 전부 skip(`issue #29`)였던 원인은 체크아웃에 남은 구버전 로컬 편집이었고, 2026-12-14 정리·최신화 뒤 light 실행이 정상 발행하며 이슈가 닫혔습니다.
- 다음 호스트: 집 iMac `~/Developer/CultureFlow` — 체크아웃·`npm ci`·plist 설치(비활성)까지 2026-12-14에 준비. 컷오버에는 `.env.local`(KOPIS_API_KEY·KOBIS_API_KEY·KCISA_API_KEY·TMDB_API_KEY·KAKAO_REST_API_KEY) 입력과 `scripts/install-local-data-update.sh` 실행, 그 뒤 맥미니 라벨 `disable`+`bootout`이 필요합니다.
- 절차·되돌리기: https://github.com/pyw31337/macmini-workflow-handoff/blob/main/docs/CULTURE_LOCAL_SCHEDULER_IMAC_20261214.md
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
