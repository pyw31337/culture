# 작품 상세 원장 (film-archive)

Culture Flow 가 작품·포스터의 수직 소유자이고, 렛츠피플은 가져다 씁니다.

## 데이터 흐름
1. 렛츠피플이 `https://pyw31337.github.io/people/data/works/catalog.json`(KOBIS 작품 5천여 편, id `kobis-<movieCd>`)을 공개합니다.
2. `scripts/resolve-work-posters.mjs`(daily-update)가 하루 `MAX_LOOKUPS`(기본 600)건씩 TMDB 에서 작품을 찾아
   `src/data/works-poster-cache.json`(포스터 요약)과 `src/data/film-archive/<NN>.json`(상세)에 누적합니다. 상세가 없는 기존 성공분은 상세만 채웁니다.
3. `scripts/build-works-registry.mjs` 가 `public/data/works.json`(포스터 원장)과 `public/data/film-archive/*.json` 을 발행합니다.
4. 렛츠피플 작품 페이지가 `film-archive/<shard>.json` 에서 `id` 로 줄거리·예고편·출연진·스틸·포스터를 읽습니다.
   shard = `parseInt(sha1(id).slice(0,8),16) % 64` (두 자리 0 채움).

## 기록 스키마(`film-archive/NN.json` = `{ "<work id>": record }`)
`id, tmdb, title, original_title, tagline, overview, runtime, release, genres[], poster(w780), poster_large(original), backdrop(w1280), stills[≤8], trailers[{site:'YouTube',key,name,type,lang}], cast[≤14 {name,character,photo}], directors[], writers[], source:'TMDB', checked_at`
평점·순위는 담지 않습니다(중립).

## 이미지 보관 방안(검토)
| 단계 | 내용 | 용량(5천 편 기준) | 상태 |
|---|---|---|---|
| 1 | TMDB 이미지 CDN 주소만 보관(파일 없음) | 0 | **적용** |
| 2 | 포스터를 WebP(긴 변 ≤1600px, q85)로 내려받아 R2 `film/<sha256>.webp` 에 보관, 기록의 `poster` 를 자체 주소로 교체 | 약 150~250KB × 5천 ≈ 1GB | 권장 — R2 키 필요, RULE #74 |
| 3 | 스틸·출연진 사진도 같은 방식 | 약 4GB | 선택 |
git 에는 이미지를 올리지 않습니다(저장소 비대화). 순서는 파일(R2) → 색인(JSON) 입니다(RULE #79).
TMDB 이용 조건상 화면에 "이 서비스는 TMDB API를 사용하지만 TMDB의 보증을 받지 않습니다" 문구를 둡니다.
