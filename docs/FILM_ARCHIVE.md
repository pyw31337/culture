# 작품 상세 원장 (film-archive)

Culture Flow 가 작품·포스터의 수직 소유자이고, 렛츠피플은 가져다 씁니다.

## 데이터 흐름
1. 렛츠피플이 `https://pyw31337.github.io/people/data/works/catalog.json`(KOBIS 작품 5천여 편, id `kobis-<movieCd>`)을 공개합니다.
2. `scripts/resolve-work-posters.mjs`(daily-update)가 하루 `MAX_LOOKUPS`(기본 600)건씩 TMDB 에서 작품을 찾아
   `src/data/works-poster-cache.json`(포스터 요약 + 확장 메타)과 `src/data/film-archive/<NN>.json`(상세)에 누적합니다. 상세가 없는 기존 성공분은 상세만 채웁니다.
   - **movie/tv 이중 검색**: 작품 `type` 이 드라마·시리즈·TV·예능이면 `tv` 먼저, 아니면 `movie` 먼저 찾고 miss 면 반대쪽도 폴백합니다.
   - **백필 우선순위**: 요청 목록을 `priority`(높은 순) → `year` 있는 작품 → 영문 슬러그 ID(`the-host-2006`·`memories-of-murder-2003` 등 주요 작품)와 `credits_count`/`people_count` 높은 순 → 1990~2026 장편 영화 → 최근 연도순으로 정렬해 조회합니다(`orderWanted`).
     연도 없는 중복·불완전 KOBIS 레코드는 뒤로 밀리고, 큐 순서는 상세 대기(포스터 확보·상세 없음) → 미발견 재시도 → 미조회입니다. `MAX_LOOKUPS`(기본 600) 한도도 이 순서대로 씁니다.
   - **캐시 스키마 3**: `overview`·`backdrop_path`·`genre_ids`·`tmdb_type`·`release_date`/`first_air_date`·`schema`·`tried_tv` 를 저장합니다.
     예전 `movie` 단일 검색 시절의 miss(`schema: 1`, `tried_tv: false`)는 30일을 기다리지 않고 tv 포함 재시도합니다.
   - **KMDb 폴백(선택)**: 환경변수 `KMDB_API_KEY` 가 있을 때만 `api.koreafilm.or.kr` `search_json2.jsp?collection=kmdb_new2` 를 조회합니다.
     TMDB miss 면 KMDb 로 포스터·줄거리·러닝타임·장르·스틸·`kmdb_id` 를 대체하고, 한국 영화(`original_language: ko`)면 `kmdb_id` 만 보강합니다.
     키가 없으면 네트워크 호출 없이 TMDB 단독으로 동작합니다(CI `daily-update.yml` 은 아직 `KMDB_API_KEY` 를 주입하지 않음).
   - **같은 작품 판정**(`scripts/lib/work-match.mjs`): 제목이 같다는 것만으로는 쓰지 않습니다. 제목이 정확히 같고 연도(±1)가 맞아야 하며, KOBIS 영화 상세의 감독과도 맞아야 합니다.
     감독 이름의 표기 문자가 달라 비교가 안 되면 상영시간·국내 개봉일·출연·원제로 확인합니다. 제목이 일부만 같으면 감독과 상영시간(±3분)이 모두 맞을 때만 씁니다(확장판 등 다른 판본 제외).
     감독을 알 수 없는 동명 후보가 둘 이상이거나 확인할 수 없으면 비워 둡니다. KMDb·위키백과 폴백도 같은 기준입니다. `KOBIS_API_KEY` 가 없으면 감독 대조 없이 제목·연도가 맞는 유일한 후보만 씁니다.
   - `--reverify`: 저장된 TMDB 매칭 전부를 같은 기준으로 다시 대조해, 다른 작품이면 상세 기록까지 지우고 다시 찾거나 비웁니다(`REVERIFY_REPORT=<경로>` 에 목록 저장).
   - 호출 간격 260ms(`TMDB_CALL_MS` 로 조정), 비밀값은 환경변수에서만 읽고 로그·오류에 남기지 않습니다.
   - `--migrate-only`: 캐시만 스키마 2 로 무손실 마이그레이션하고 종료합니다(API 호출 없음).
3. `scripts/build-works-registry.mjs` 가 `public/data/works.json`(포스터 원장)과 `public/data/film-archive/*.json` 을 발행합니다.
4. 렛츠피플 작품 페이지가 `film-archive/<shard>.json` 에서 `id` 로 줄거리·예고편·출연진·스틸·포스터를 읽습니다.
   shard = `parseInt(sha1(id).slice(0,8),16) % 64` (두 자리 0 채움).

## works.json 스키마(`culture-works/2`)
기존 12필드(`id, type, title, year, kobis, tmdb, director, cast, poster, poster_remote, link, source`)는 그대로 두고,
모든 작품에 확장 6필드를 더합니다(없으면 `""` / `null` / `[]`).

| 필드 | 타입 | 출처 |
|---|---|---|
| `synopsis` | string | `movies.json`의 `synopsis`/`description`, 공연 `synopsis`/`description`, `film-archive.overview`, 캐시 `overview` |
| `runtime` | number\|null (분) | `movies.json` `runningTime`("150분"→150), 공연 `runningTime`, `film-archive.runtime`, 캐시 `runtime` |
| `genres` | string[] | `movies.json` `subGenre`(쉼표 분해), 공연 `subGenre`, `film-archive.genres`, 캐시 `genres` |
| `still_images` | string[] (최대 5) | `movies.json` `stillImages`, `film-archive.stills`/`backdrop`, 캐시 `still_images`/`backdrop_path` |
| `tmdb_type` | `"movie"`\|"tv"\|"" | 검색한 TMDB 엔드포인트(캐시·film-archive), `movies.json` 은 `tmdbId` 가 있으면 `movie` |
| `kmdb_id` | string | KMDb `DOCID`(또는 `movieSeq`) — KMDb 폴백 시 |

`works.json` 최상위에는 `with_synopsis`, `with_runtime`, `with_still_images`, `with_kmdb`, `extra_fields` 실측 카운트가 추가됩니다.
`type` 은 캐시에서 `movie` 또는 `tv`(TV 로 찾은 작품)입니다.

## 기록 스키마(`film-archive/NN.json` = `{ "<work id>": record }`)
`id, tmdb, title, original_title, tagline, overview, runtime, release, genres[], poster(w780), poster_large(original), backdrop(w1280), stills[≤8], trailers[{site:'YouTube',key,name,type,lang}], cast[≤14 {name,character,photo}], directors[], writers[], tmdb_type('movie'|'tv'), source('TMDB'|'KMDb'), checked_at`
TV 기록에는 `seasons`, `episodes` 가 더해지고, KMDb 대체 기록에는 `kmdb_id` 가 들어갑니다. 평점·순위는 담지 않습니다(중립).

## 이미지 보관 방안(검토)
| 단계 | 내용 | 용량(5천 편 기준) | 상태 |
|---|---|---|---|
| 1 | TMDB 이미지 CDN 주소만 보관(파일 없음) | 0 | **적용** |
| 2 | 포스터를 WebP(긴 변 ≤1600px, q85)로 내려받아 R2 `film/<sha256>.webp` 에 보관, 기록의 `poster` 를 자체 주소로 교체 | 약 150~250KB × 5천 ≈ 1GB | 권장 — R2 키 필요, RULE #74 |
| 3 | 스틸·출연진 사진도 같은 방식 | 약 4GB | 선택 |
git 에는 이미지를 올리지 않습니다(저장소 비대화). 순서는 파일(R2) → 색인(JSON) 입니다(RULE #79).
TMDB 이용 조건상 화면에 "이 서비스는 TMDB API를 사용하지만 TMDB의 보증을 받지 않습니다" 문구를 둡니다.
