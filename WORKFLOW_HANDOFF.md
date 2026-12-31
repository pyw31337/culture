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
- 인벤토리(`macmini-workflow-handoff`)와 함께 동기화 유지.
