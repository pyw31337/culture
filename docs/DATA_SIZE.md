# 데이터 용량 현황과 정책 제안

측정(2026-12-17, main 기준): `public/data` 185MB(추적 파일 146개), `src/data` 40MB, `public/images` 15MB.

| 경로 | 크기 | 비고 |
| --- | --- | --- |
| `public/data/category-pages` | 34MB | 장르별 페이지 조각. 생성물 |
| `public/data/categories` | 34MB | 장르별 목록. 생성물 |
| `public/data/performances.json` | 31MB | 전체 목록. 생성물 |
| `public/data/pages` | 31MB | 홈 피드 페이지. 생성물 |
| `public/data/calendar` | 14MB | 월별 |

## 확인한 사실
- `npm run generate-data`를 clean 상태에서 돌리면 추적 중인 `public/data` 파일이 전부 다시 만들어집니다(12-05 측정: 120개 갱신, 2개는 생성기가 정리하며 삭제). 즉 이 폴더는 `src/data`로부터 재현 가능한 생성물입니다.

## 제안 (배포 흐름이 바뀌므로 결정과 단계적 검증이 필요)
1. **생성물을 커밋하지 않고 CI에서 만들기.** 효과가 가장 큽니다(약 185MB). 다만 `deploy.yml`의 `prebuilt-data` 입력, `daily-update`의 호출 방식, 포스터 미디어 복원 단계가 커밋된 데이터를 전제로 합니다. 순서:
   1. `workflow_dispatch` 전용 검증 워크플로에서 `generate-data` → `build:site:ci` → 산출물 검증(`out/data/*` 존재)까지만 수행.
   2. 결과가 현재 배포 산출물과 같은지 비교.
   3. 같으면 `deploy.yml` 전환, `public/data`를 `.gitignore`로. `WORKFLOW_HANDOFF.md`와 인벤토리 동기화 필요.
2. 커밋을 유지한다면 `categories`·`category-pages`·`pages` 사이 중복 통합(클라이언트 로더 변경 필요).
3. 수집 원천(`src/data/*.json`)은 TTL 보존을 유지.
