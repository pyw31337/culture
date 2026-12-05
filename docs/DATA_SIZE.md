# 데이터 용량 현황과 정책 제안

측정(2026-12-05, 새 main 기준): `public/data` 209MB, `src/data` 43MB, `public/images` 16MB, 로컬 `.git` 약 4GB(복제본 기준, 히스토리 초기화 전 객체 포함 가능).

| 경로 | 크기 | 비고 |
| --- | --- | --- |
| `public/data/category-pages`, `categories`, `pages` | 39 / 39 / 36MB | 같은 목록을 쪼갠 사본. 생성물 |
| `public/data/performances.json` | 36MB | 전체 목록. 생성물 |
| `public/data/calendar` | 16MB | 월별 |
| `public/data/map-venues.json` | 13MB | 지도용 |
| `src/data/kopis-performances.json` | 11MB | 원천 수집 데이터 |

## 제안 (정책 결정이 필요해 코드는 바꾸지 않았습니다)
1. **생성물(`public/data`)은 커밋하지 않고 CI에서 `generate-data`로 만들기.** 가장 큰 효과(약 200MB)지만, 지금은 배포가 커밋된 사전 생성 데이터를 전제로 합니다(`deploy.yml`의 prebuilt-data). 워크플로 변경이라 `WORKFLOW_HANDOFF.md` 절차가 필요합니다.
2. 커밋을 유지한다면 **`category-pages`/`categories`/`pages` 중 중복되는 사본 통합**.
3. 수집 원천(`src/data/*.json`)은 14일 TTL(히스토리 초기화 때 적용)을 유지하고, 월별 `calendar`는 지난 달을 보관하지 않기.
4. 큰 JSON은 `git gc --aggressive`와 주기적 히스토리 정리 대신, 위 1번처럼 저장소 밖으로 빼는 쪽이 근본 해결입니다.
