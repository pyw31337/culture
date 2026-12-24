#!/usr/bin/env node
/**
 * 요청 작품 수집기 — 렛츠피플(작품 원장)이 공개한 작품 목록 중 Culture Flow 원장에 없는 작품을 TMDB 에서 찾아
 *  ① src/data/works-poster-cache.json  (포스터 원장용 한 줄 요약 + 확장 메타)
 *  ② src/data/film-archive/<NN>.json   (줄거리·예고편·출연진·스틸 등 작품 상세 — 렛츠피플 작품 페이지가 읽음)
 * 에 누적합니다. 작품·포스터의 소유자는 Culture Flow 이고 렛츠피플은 가져다 씁니다.
 *
 * - 이중 검색: 작품 type 이 드라마/시리즈/TV/예능이면 `tv` 먼저, 아니면 `movie` 먼저 찾고 miss 면 반대쪽도 폴백합니다.
 * - 캐시 스키마 2: overview(한국어 시놉시스)·backdrop_path·genre_ids·tmdb_type·release_date/first_air_date 를 함께 저장합니다.
 *   예전 movie 단일 검색 시절의 miss(schema 1)는 30일을 기다리지 않고 tv 포함 재시도합니다.
 * - KMDb 폴백: KMDB_API_KEY 가 있을 때만. TMDB miss 가 난 작품을 KMDb 에서 포스터·줄거리·러닝타임·장르·스틸·kmdb_id 로 대체합니다.
 *   키가 없으면 TMDB 단독으로 안전하게 동작합니다.
 *   · 일일 트래픽 가드: KMDB_DAILY_LIMIT(기본 90건, KMDb 제공 100건 대비 10건 버퍼). KST 날짜별 사용량을
 *     cache.kmdb_usage = { date: 'YYYY-MM-DD', count: N } 에 누적해 같은 날 여러 번 실행해도 합산 한도를 넘기지 않습니다.
 *   · 한국 영화(original_language === 'ko')의 단순 kmdb_id 보강은 기본 비활성화이고 KMDB_ENRICH_ID=1 일 때만 합니다.
 * - 위키백과 폴백(3차): TMDB·KMDb 모두 miss 거나 KMDb 일일 한도에 닿으면 ko.wikipedia.org REST 요약(필요 시 en)으로
 *   포스터(thumbnail.source)·요약(extract)·출처 URL(content_urls.desktop.page)을 저장합니다(source: 'Wikipedia').
 *   `<제목> (영화)`/`<제목> (드라마)` 제목을 먼저 시도하고, 작품과 무관한 문서·동음이의·인물 문서는 저장하지 않습니다. 호출 간격 200ms.
 * - TMDB 429: Retry-After 헤더(또는 2s→4s 지수 백오프)를 지켜 최대 2회 재시도합니다.
 * - 체크포인트: 캐시에 있는 작품(성공·miss 모두)은 다시 조회하지 않습니다(miss 는 30일 뒤 재시도). 상세가 아직 없는 기존 성공분은 상세만 채웁니다.
 * - 백필 우선순위: 요청 목록을 `priority` 높은 순 → `year` 있는 작품 → 영문 슬러그 ID(국내·주요 작품)·`credits_count`/`people_count` 높은 순 →
 *   1990~2026 장편 영화 → 최근 연도 순으로 정렬해 조회합니다. 연도 없는 중복·불완전 KOBIS 레코드는 뒤로 밀리고,
 *   큐 순서는 상세 대기 → 미발견 재시도 → 미조회입니다.
 * - Rate limit: 호출 사이 260ms, 1회 실행당 MAX_LOOKUPS(기본 600)건.
 * - 같은 작품 판정(lib/work-match.mjs): 제목(영문 제목 포함)이 정확히 같고 연도 차이가 ±2년 이내이거나 IMDb·위키데이터 ID가 같으며, KOBIS 감독과 맞는 후보만 씁니다.
 *   비슷한 제목·동명 작품·다른 판본은 쓰지 않고, 확인할 수 없으면 비워 둡니다. KMDb·위키백과 폴백도 같은 기준입니다.
 * - `--reverify`: 이미 저장된 TMDB 매칭 전부를 같은 기준으로 다시 대조해 다른 작품을 비웁니다(KOBIS_API_KEY 필요).
 * - 키는 환경변수 TMDB_API_KEY · KMDB_API_KEY · KOBIS_API_KEY 에서만 읽습니다. 사진·포스터는 이미지 CDN 주소만 적고 파일은 내려받지 않습니다.
 *   (자체 WebP 보관은 docs/FILM_ARCHIVE.md 의 2단계)
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { norm } from './lib/work-norm.mjs';
import {
  CACHE_SCHEMA,
  KMDB_DAILY_LIMIT,
  MAX_STILLS,
  TMDB_IMG,
  WIKIPEDIA_USER_AGENT,
  cacheFromKmdb,
  cacheFromTmdb,
  cacheFromWikipedia,
  createKmdbBudget,
  isUsableWorkSummary,
  kmdbArchiveRecord,
  kmdbFields,
  migrateCache,
  needsLookup,
  normalizeImages,
  orderWanted,
  parseRetryAfterMs,
  pickKmdbResult,
  pickResult,
  tmdbDetailPath,
  tmdbSearchParams,
  wantsTvFirst,
  wikipediaArchiveRecord,
  wikipediaTitleCandidates,
} from './lib/work-schema.mjs';
import { judgeMatch, judgeWikipedia, searchCandidates, tmdbCandidate, workIdentity } from './lib/work-match.mjs';

const ROOT = process.cwd();
const KEY = process.env.TMDB_API_KEY;
const KMDB_KEY = process.env.KMDB_API_KEY;
const KOBIS_KEY = process.env.KOBIS_API_KEY;
// 한국 영화 단순 kmdb_id 보강은 일일 트래픽이 아까워 기본 비활성 — KMDB_ENRICH_ID=1 일 때만 한다.
const KMDB_ENRICH_ID = process.env.KMDB_ENRICH_ID === '1';
const KMDB_LIMIT = (() => {
  const raw = process.env.KMDB_DAILY_LIMIT;
  if (raw == null || raw === '') return KMDB_DAILY_LIMIT;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : KMDB_DAILY_LIMIT;
})();
const WANTED_URL = process.env.WORKS_WANTED_URL || 'https://pyw31337.github.io/people/data/works/catalog.json';
const MAX = Number(process.env.MAX_LOOKUPS || 600);
const STEP_MS = Number(process.env.TMDB_CALL_MS || 260);
const WIKI_STEP_MS = Number(process.env.WIKI_CALL_MS ?? 200);
export const TMDB_MAX_RETRIES = 2;
export const TMDB_BACKOFF_MS = [2000, 4000, 8000];
export const TMDB_RETRY_AFTER_CAP_MS = 30000;
const CACHE = path.join(ROOT, 'src/data/works-poster-cache.json');
const ARCHIVE_DIR = path.join(ROOT, 'src/data/film-archive');
const SHARDS = 64;
const IMG = TMDB_IMG;
const DETAIL_PARAMS = {
  append_to_response: 'videos,credits,images',
  include_image_language: 'ko,en,null',
  include_video_language: 'ko,en,null',
};
/** 대조에 쓰는 국내 개봉일은 movie 에만 있다. */
const detailParams = (mt) => (mt === 'tv' ? DETAIL_PARAMS : { ...DETAIL_PARAMS, append_to_response: `${DETAIL_PARAMS.append_to_response},release_dates` });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export { pickResult };

export const shardOf = (id) => parseInt(crypto.createHash('sha1').update(String(id)).digest('hex').slice(0, 8), 16) % SHARDS;
const shardFile = (n) => path.join(ARCHIVE_DIR, String(n).padStart(2, '0') + '.json');

/** TMDB 상세 응답 → 작품 상세 기록. 평점·순위는 담지 않는다(중립). movie/tv 공용. */
export function archiveRecord(id, d, now = new Date().toISOString(), mediaType = 'movie') {
  const isTv = mediaType === 'tv';
  const trailers = (d.videos?.results || []).filter((v) => v.site === 'YouTube' && /Trailer|Teaser/.test(v.type))
    .sort((a, b) => (b.iso_639_1 === 'ko') - (a.iso_639_1 === 'ko') || (b.official === true) - (a.official === true))
    .slice(0, 2).map((v) => ({ site: 'YouTube', key: v.key, name: v.name, type: v.type, lang: v.iso_639_1 || '' }));
  const crew = [...(d.credits?.crew || []), ...(isTv ? [].concat(...(d.aggregate_credits?.crew || []).map((c) => (c.jobs || []).map((j) => ({ ...c, job: j.job })))) : [])];
  const pick = (job) => [...new Set(crew.filter((c) => c.job === job).map((c) => c.name))].slice(0, 3);
  const runtime = d.runtime || (Array.isArray(d.episode_run_time) ? d.episode_run_time[0] : 0) || 0;
  const record = {
    id, tmdb: d.id, title: d.title ?? d.name ?? '', original_title: d.original_title ?? d.original_name ?? '',
    tagline: d.tagline || '', overview: d.overview || '',
    runtime, release: d.release_date || d.first_air_date || '', genres: (d.genres || []).map((g) => g.name),
    poster: d.poster_path ? `${IMG}w780${d.poster_path}` : '', poster_large: d.poster_path ? `${IMG}original${d.poster_path}` : '',
    backdrop: d.backdrop_path ? `${IMG}w1280${d.backdrop_path}` : '',
    stills: (d.images?.backdrops || []).slice(0, 8).map((b) => `${IMG}w780${b.file_path}`),
    trailers,
    cast: (d.credits?.cast || []).slice(0, 14).map((c) => ({ name: c.name, character: c.character || '', photo: c.profile_path ? `${IMG}w185${c.profile_path}` : '' })),
    directors: pick('Director'), writers: [...new Set([...pick('Screenplay'), ...pick('Writer')])].slice(0, 3),
    tmdb_type: isTv ? 'tv' : 'movie',
    source: 'TMDB', checked_at: now,
  };
  if (isTv) { record.seasons = d.number_of_seasons || 0; record.episodes = d.number_of_episodes || 0; }
  return record;
}

/**
 * KMDb(koreafilm.or.kr) 검색 — 키가 없으면 네트워크를 호출하지 않고 null.
 * ServiceKey 는 로그·오류 메시지에 남기지 않는다.
 */
export async function searchKmdb(key, title, year, fetchImpl = fetch, { beforeRequest, identity = workIdentity({ title, year }) } = {}) {
  if (!key) return null;
  const url = (withYear) => {
    const q = new URLSearchParams({ collection: 'kmdb_new2', ServiceKey: key, title, listCount: '5', detail: 'Y' });
    if (withYear && year) { q.set('releaseDts', `${year}0101`); q.set('releaseDte', `${year}1231`); }
    return `https://api.koreafilm.or.kr/openapi-data2/wisenut/search_api/search_json2.jsp?${q}`;
  };
  const rows = async (withYear) => {
    // 실제 요청 한 건 한 건을 호출 예산에 계상한다(연도 필터 실패 후 연도 없이 다시 찾는 요청도 포함).
    if (beforeRequest) beforeRequest();
    const r = await fetchImpl(url(withYear));
    if (!r.ok) throw new Error(`KMDb ${r.status}`);
    const j = await r.json();
    return (j?.Data || []).flatMap((d) => d?.Result || []);
  };
  const hit = pickKmdbResult(await rows(true), title, year, identity);
  if (hit) return hit;
  if (!year) return null;
  return pickKmdbResult(await rows(false), title, year, identity);
}

/**
 * TMDB 요청 — 429 응답이면 Retry-After 헤더(또는 2s→4s 지수 백오프)를 지켜 최대 2회 재시도한다.
 * 헤더가 너무 길면 TMDB_RETRY_AFTER_CAP_MS 로 제한한다.
 */
export async function tmdbRequest(pathname, params, {
  key = KEY, fetchImpl = fetch, sleepImpl = sleep, maxRetries = TMDB_MAX_RETRIES,
} = {}) {
  const q = new URLSearchParams({ api_key: key, language: 'ko-KR', ...params });
  const url = `https://api.themoviedb.org/3/${pathname}?${q}`;
  for (let attempt = 0; ; attempt++) {
    const r = await fetchImpl(url);
    if (r.status === 429 && attempt < maxRetries) {
      const raw = r.headers?.get?.('retry-after') ?? r.headers?.['retry-after'];
      const parsed = parseRetryAfterMs(raw);
      const wait = parsed == null
        ? (TMDB_BACKOFF_MS[attempt] ?? TMDB_BACKOFF_MS[TMDB_BACKOFF_MS.length - 1])
        : Math.min(parsed, TMDB_RETRY_AFTER_CAP_MS);
      console.log(`TMDB 429 — ${wait}ms 후 재시도 (${attempt + 1}/${maxRetries})`);
      await sleepImpl(wait);
      continue;
    }
    if (!r.ok) throw new Error(`TMDB ${r.status}`);
    return r.json();
  }
}

const tmdbThrottled = async (pathname, params) => {
  try { return await tmdb(pathname, params); } finally { await sleep(STEP_MS); }
};
const kmdbThrottled = async (title, year, identity) => {
  try { return await searchKmdb(KMDB_KEY, title, year, fetch, { beforeRequest: kmdbBeforeRequest, identity }); } finally { await sleep(STEP_MS); }
};

async function tmdb(pathname, params) {
  return tmdbRequest(pathname, params);
}

/**
 * KOBIS 영화 상세(감독·원제·개봉일·상영시간·출연) — 동명 작품을 가르는 기준. 키가 없거나 kobis-* 작품이 아니면 null.
 * 응답 오류는 throw 한다: 확인하지 못한 채 제목만으로 채택하지 않고 다음 실행에서 다시 본다.
 */
export async function fetchKobisInfo(id, { key = KOBIS_KEY, fetchImpl = fetch } = {}) {
  const code = String(id ?? '').match(/^kobis-(\w+)$/)?.[1];
  if (!key || !code) return null;
  const q = new URLSearchParams({ key, movieCd: code });
  const r = await fetchImpl(`https://www.kobis.or.kr/kobisopenapi/webservice/rest/movie/searchMovieInfo.json?${q}`);
  if (!r.ok) throw new Error(`KOBIS ${r.status}`);
  const j = await r.json();
  if (j?.faultInfo) throw new Error(`KOBIS 오류 ${j.faultInfo.errorCode || ''}`);
  return j?.movieInfoResult?.movieInfo || null;
}

/** TMDB movie ↔ tv 이중 검색 — 후보마다 상세를 받아 같은 작품으로 확인된 것만 돌려준다. 확신이 없으면 null. */
async function findTmdb(w, identity) {
  const year = Number(w.year) || null;
  const mediaTypes = wantsTvFirst(w) ? ['tv', 'movie'] : ['movie', 'tv'];
  // 카탈로그 IMDb ID가 있으면 제목 검색보다 먼저 정확히 찾는다.
  if (identity.imdbId) {
    const found = await tmdbThrottled(`find/${encodeURIComponent(identity.imdbId)}`, { external_source: 'imdb_id', language: 'ko-KR' });
    for (const mt of mediaTypes) {
      for (const hit of found?.[`${mt}_results`] || []) {
        const detail = await tmdbThrottled(tmdbDetailPath(mt, hit.id), detailParams(mt));
        const verdict = judgeMatch(identity, tmdbCandidate({ ...hit, ...detail }));
        if (verdict.confirmed || verdict.ok) return { hit, detail, mediaType: mt };
      }
    }
  }
  // 국문 제목과 카탈로그 영문 제목을 모두 검색한다(영문 제목이 잘려 전달되던 문제).
  const queries = [...new Set([identity.title, identity.titleEn].flat().map((t) => String(t || '').trim()).filter(Boolean))];
  for (const mt of mediaTypes) {
    const seen = new Set();
    const plausible = [];
    for (const query of queries) {
      for (const y of year ? [year, null] : [null]) {
        const j = await tmdbThrottled(`search/${mt}`, tmdbSearchParams(query, y, mt));
        for (const hit of searchCandidates(j.results, identity)) {
          if (seen.has(hit.id)) continue;
          seen.add(hit.id);
          const detail = await tmdbThrottled(tmdbDetailPath(mt, hit.id), detailParams(mt));
          const verdict = judgeMatch(identity, tmdbCandidate({ ...hit, ...detail }));
          if (verdict.confirmed) return { hit, detail, mediaType: mt };
          if (verdict.ok) plausible.push({ hit, detail, mediaType: mt });
        }
        if (plausible.length) break;
      }
      if (plausible.length) break;
    }
    if (plausible.length === 1) return plausible[0];
    if (plausible.length > 1) return null;
  }
  return null;
}

/** 위키백과 REST 요약 한 건 — 404 는 null, 그 밖의 오류는 throw. */
export async function fetchWikipediaSummary(lang, title, fetchImpl = fetch) {
  const host = lang === 'en' ? 'en.wikipedia.org' : 'ko.wikipedia.org';
  const url = `https://${host}/api/rest_v1/page/summary/${encodeURIComponent(title)}`;
  const r = await fetchImpl(url, { headers: { 'User-Agent': WIKIPEDIA_USER_AGENT, accept: 'application/json' } });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`Wikipedia ${r.status}`);
  return r.json();
}

const wikiThrottled = async (cand) => {
  try { return await fetchWikipediaSummary(cand.lang, cand.title); } finally { await sleep(WIKI_STEP_MS); }
};

class KmdbBudgetExceeded extends Error {}
let kmdbBeforeRequest = null;

/** 3차 폴백: 위키백과 요약에서 작품 문서(extract + thumbnail)를 찾는다. */
async function wikipediaFallback(w, title, identity) {
  for (const cand of wikipediaTitleCandidates(title, { tvFirst: wantsTvFirst(w) })) {
    let summary = null;
    try { summary = await wikiThrottled(cand); } catch (e) { console.log(`위키백과 조회 실패 ${cand.lang}:${cand.title}: ${e.message}`); continue; }
    if (!summary) continue;
    if (!isUsableWorkSummary(summary)) continue;
    if (!judgeWikipedia(identity, summary).ok) continue;
    return { summary, lang: cand.lang };
  }
  return null;
}

function missEntry(w, title, year) {
  return {
    id: w.id, title, year, poster: '', tmdb_type: '',
    overview: '', backdrop_path: '', genre_ids: [], release_date: '', first_air_date: '',
    schema: CACHE_SCHEMA, tried_tv: true, checked_at: new Date().toISOString(),
  };
}

/** 기존 성공분(포스터만 있는 캐시)을 film-archive 기록으로 스키마 2 메타까지 승격(API 호출 없음) */
function promoteFromRecord(w, prior, rec, mediaType) {
  const mt = mediaType === 'tv' ? 'tv' : 'movie';
  const prefix = `${IMG}w1280`;
  const backdropPath = (rec.backdrop || '').startsWith(prefix)
    ? rec.backdrop.slice(prefix.length)
    : (prior.backdrop_path || '');
  const date = rec.release || '';
  return {
    ...prior,
    id: prior.id || w.id,
    title: prior.title || w.title || w.title_ko,
    year: prior.year ?? (Number(w.year) || null),
    type: prior.type || (mt === 'tv' ? 'tv' : 'movie'),
    tmdb_type: mt,
    overview: prior.overview || rec.overview || '',
    backdrop_path: backdropPath,
    genre_ids: prior.genre_ids || [],
    release_date: mt === 'movie' ? (prior.release_date || date) : (prior.release_date || ''),
    first_air_date: mt === 'tv' ? (prior.first_air_date || date) : (prior.first_air_date || ''),
    runtime: prior.runtime ?? (rec.runtime || null),
    genres: prior.genres?.length ? prior.genres : (rec.genres || []),
    still_images: normalizeImages(prior.still_images?.length ? prior.still_images : (rec.stills || []).slice(0, MAX_STILLS)),
    kmdb_id: prior.kmdb_id || rec.kmdb_id || '',
    schema: CACHE_SCHEMA,
    tried_tv: prior.tried_tv === true || mt === 'tv',
  };
}

/**
 * 캐시 키 — 기본은 `제목:연도`. 제목과 연도가 같은 다른 작품(id 가 다름)이 이미 쓰고 있으면 id 를 붙여 나눈다.
 * 같은 키를 나눠 쓰면 먼저 찾은 작품의 포스터가 동명 작품에 그대로 붙는다.
 */
export function cacheKey(works, w) {
  const base = `${norm(w.title || w.title_ko)}:${Number(w.year) || ''}`;
  const owner = works[base]?.id;
  return owner && owner !== w.id ? `${base}:${w.id}` : base;
}

/**
 * --reverify: 포스터가 있는 기존 TMDB 매칭을 모두 KOBIS 감독·원제·연도로 다시 대조한다.
 * 다른 작품이면 상세 기록을 지우고 다시 찾으며, 확인되는 작품이 없으면 비운다. 결과 목록은 REVERIFY_REPORT 경로에 적는다.
 */
async function reverify(cache, wantedById, load) {
  if (!KOBIS_KEY) throw new Error('--reverify 에는 KOBIS_API_KEY 가 필요합니다(감독 대조)');
  const todo = Object.entries(cache.works).filter(([, v]) => v?.poster && v.tmdb);
  const rows = [];
  let next = 0, failed = 0;
  const worker = async () => {
    while (next < todo.length) {
      const [key, entry] = todo[next++];
      try {
        const w = { type: '', ...wantedById.get(entry.id), id: entry.id, title: entry.title, year: entry.year };
        const info = await fetchKobisInfo(entry.id);
        const identity = workIdentity(w, info);
        const mt = entry.tmdb_type === 'tv' ? 'tv' : 'movie';
        const cand = tmdbCandidate(await tmdbThrottled(tmdbDetailPath(mt, entry.tmdb), detailParams(mt)));
        const verdict = judgeMatch(identity, cand);
        if (verdict.ok) continue;
        const found = await findTmdb(w, identity);
        const shard = load(shardOf(entry.id));
        delete shard[entry.id];
        if (found) {
          shard[entry.id] = archiveRecord(entry.id, found.detail, undefined, found.mediaType);
          cache.works[key] = cacheFromTmdb(w, found.hit, found.mediaType, found.detail);
        } else {
          cache.works[key] = { ...missEntry(w, entry.title, entry.year), recheck: true };
        }
        rows.push({
          id: entry.id, title: entry.title, year: entry.year, director: info?.directors?.[0]?.peopleNm || '', runtime: identity.runtime,
          wrong: { tmdb: entry.tmdb, title: cand.title, original_title: cand.originalTitle, date: cand.date, director: cand.directors[0] || '', runtime: cand.runtime },
          reason: verdict.reason, now: found ? { tmdb: found.hit.id, title: found.detail.title ?? found.detail.name, date: found.detail.release_date ?? found.detail.first_air_date } : null,
        });
      } catch (e) { failed++; console.log(`대조 실패 ${entry.title}: ${e.message}`); }
    }
  };
  await Promise.all(Array.from({ length: 8 }, worker));
  rows.sort((a, b) => a.id.localeCompare(b.id));
  if (process.env.REVERIFY_REPORT) fs.writeFileSync(process.env.REVERIFY_REPORT, JSON.stringify(rows, null, 1));
  console.log(`재대조 ${todo.length}건 · 다른 작품 ${rows.length}건(바로잡음 ${rows.filter((r) => r.now).length} · 비움 ${rows.filter((r) => !r.now).length}) · 대조 실패 ${failed}건`);
}

async function main() {
  const migrateOnly = process.argv.includes('--migrate-only');
  const rawCache = (() => { try { return JSON.parse(fs.readFileSync(CACHE, 'utf8')); } catch { return { works: {} }; } })();
  const cache = migrateCache(rawCache);
  if (migrateOnly) {
    fs.writeFileSync(CACHE, JSON.stringify(cache, null, 1));
    console.log(`works-poster-cache: ${Object.keys(cache.works).length}건을 스키마 ${CACHE_SCHEMA} 로 무손실 마이그레이션`);
    return;
  }
  if (!KEY) { console.log('TMDB_API_KEY 없음 — 요청 작품 수집을 건너뜁니다'); return; }

  // KMDb 일일 트래픽 예산 — cache.kmdb_usage 에 KST 날짜별로 누적한다.
  const kmdbBudget = createKmdbBudget(cache, { limit: KMDB_LIMIT });
  kmdbBeforeRequest = () => {
    if (!kmdbBudget.canCall()) throw new KmdbBudgetExceeded('KMDb 일일 한도 도달');
    kmdbBudget.consume(1);
  };

  const registry = (() => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'public/data/works.json'), 'utf8')).works; } catch { return []; } })();
  const have = new Set(registry.filter((w) => w.poster && w.source !== 'TMDB').map((w) => `${norm(w.title)}:${w.year || ''}`));
  fs.mkdirSync(ARCHIVE_DIR, { recursive: true });
  const shards = new Map();
  const load = (n) => { if (!shards.has(n)) { try { shards.set(n, JSON.parse(fs.readFileSync(shardFile(n), 'utf8'))); } catch { shards.set(n, {}); } } return shards.get(n); };

  let wanted = [];
  try {
    const res = await fetch(WANTED_URL);
    if (!res.ok) throw new Error(res.status);
    wanted = await res.json();
  } catch (e) { console.log(`요청 작품 목록을 가져오지 못했습니다(${e.message}) — 종료`); return; }

  const save = () => {
    for (const [n, rows] of shards) fs.writeFileSync(shardFile(n), JSON.stringify(rows));
    fs.writeFileSync(CACHE, JSON.stringify(cache, null, 1));
  };
  if (process.argv.includes('--reverify')) {
    await reverify(cache, new Map(wanted.map((w) => [w.id, w])), load);
    save();
    return;
  }
  if (!KOBIS_KEY) console.log('KOBIS_API_KEY 없음 — 감독 대조 없이 제목·연도가 정확히 맞는 유일한 후보만 씁니다');

  // 백필 우선순위: priority → 연도 있음 → 슬러그 ID·인원수 → 1990~2026 장편 → 최근 연도.
  // 큐 순서: 상세 대기(포스터·TMDB 확보, 상세 없음) → 미발견 재시도 → 미조회.
  wanted = orderWanted(wanted, {
    isDetailWaiting: (w) => {
      const prior = cache.works[cacheKey(cache.works, w)];
      return Boolean(prior?.tmdb && w.id && !load(shardOf(w.id))[w.id]);
    },
    isRetry: (w) => {
      const prior = cache.works[cacheKey(cache.works, w)];
      return Boolean(prior && !prior.poster && !prior.tmdb);
    },
  });

  console.log(`TMDB 수집 시작 · 요청 ${wanted.length}건(우선순위 정렬) · 최대 ${MAX}건 · 호출 간격 ${STEP_MS}ms · KMDb ${KMDB_KEY ? `활성(오늘 ${kmdbBudget.count()}/${KMDB_LIMIT}건 사용)` : '비활성(TMDB 단독)'}${KMDB_KEY && !KMDB_ENRICH_ID ? ' · KMDb ID 보강 비활성(기본)' : ''} · 위키백과 폴백 ${WIKI_STEP_MS}ms`);
  let looked = 0, found = 0, movieFound = 0, tvFound = 0, miss = 0, filled = 0, kmdbFound = 0, kmdbHits = 0, wikiFound = 0, kmdbLimitLogged = false;
  const logKmdbLimitOnce = () => {
    if (kmdbLimitLogged) return;
    kmdbLimitLogged = true;
    console.log(`KMDb 일일 한도(${KMDB_LIMIT}건) 도달 — 남은 작품은 KMDb 를 건너뛰고 위키백과로 폴백합니다`);
  };

  for (const w of wanted) {
    if (looked >= MAX) break;
    const title = w.title || w.title_ko; const year = Number(w.year) || null;
    if (!title || !w.id) continue;
    const key = cacheKey(cache.works, w);
    const prior = cache.works[key];
    const rec = load(shardOf(w.id))[w.id];
    if (have.has(`${norm(title)}:${year || ''}`)) continue;

    try {
      if (prior?.tmdb) {
        const mt = prior.tmdb_type === 'tv' ? 'tv' : 'movie';
        if (!rec) {                               // 포스터는 있는데 상세가 없는 기존 성공분: 상세만 채운다
          looked++;
          const detail = await tmdbThrottled(tmdbDetailPath(mt, prior.tmdb), detailParams(mt));
          load(shardOf(w.id))[w.id] = archiveRecord(w.id, detail, undefined, mt);
          cache.works[key] = cacheFromTmdb(w, { id: prior.tmdb }, mt, detail, prior.checked_at || new Date().toISOString(), { prior, triedTv: prior.tried_tv === true });
          filled++;
        } else if (Number(prior.schema) < CACHE_SCHEMA || !prior.tmdb_type) {
          cache.works[key] = promoteFromRecord(w, prior, rec, mt);   // 로컬 메타 승격(호출 없음)
        }
        continue;
      }
      if (!needsLookup(prior, Date.now())) continue;
      looked++;

      // 동명 작품을 가르는 기준(감독·원제·개봉일)을 먼저 확보하고, 확인된 후보만 쓴다.
      const identity = workIdentity(w, await fetchKobisInfo(w.id));
      const match = await findTmdb(w, identity);

      if (match) {
        const { hit, detail, mediaType } = match;
        found++;
        if (mediaType === 'tv') tvFound++; else movieFound++;
        const record = archiveRecord(w.id, detail, undefined, mediaType);
        const entry = cacheFromTmdb(w, hit, mediaType, detail, new Date().toISOString(), { prior });
        // 한국 영화 단순 kmdb_id 보강 — 일일 트래픽을 아끼려 기본 비활성, KMDB_ENRICH_ID=1 일 때만.
        if (KMDB_KEY && KMDB_ENRICH_ID && kmdbBudget.canCall() && detail?.original_language === 'ko') {
          try {
            const doc = await kmdbThrottled(title, year, identity);
            if (doc) {
              const f = kmdbFields(doc);
              entry.kmdb_id = f.kmdb_id; entry.kmdb_movie_seq = f.movie_seq;
              if (!record.overview) record.overview = f.synopsis;
              if (!record.runtime) record.runtime = f.runtime || 0;
              if (!record.stills?.length) record.stills = f.still_images;
              kmdbHits++;
            }
          } catch (e) {
            if (e instanceof KmdbBudgetExceeded) logKmdbLimitOnce();
            else console.log(`KMDb 보강 실패 ${title}: ${e.message}`);
          }
        }
        load(shardOf(w.id))[w.id] = record;
        cache.works[key] = entry;
      } else {
        // TMDB miss → KMDb 폴백(키가 있고 일일 예산이 남았을 때만)
        let doc = null;
        if (KMDB_KEY) {
          if (kmdbBudget.canCall()) {
            try { doc = await kmdbThrottled(title, year, identity); } catch (e) {
              if (e instanceof KmdbBudgetExceeded) logKmdbLimitOnce();
              else console.log(`KMDb 조회 실패 ${title}: ${e.message}`);
            }
          } else {
            logKmdbLimitOnce();
          }
        }
        if (doc) {
          kmdbFound++;
          cache.works[key] = cacheFromKmdb(w, doc);
          const shard = load(shardOf(w.id));
          if (!shard[w.id]) shard[w.id] = kmdbArchiveRecord(w.id, doc);
        } else {
          // TMDB·KMDb 모두 miss(또는 KMDb 한도 도달) → 위키백과 3차 폴백
          const wiki = await wikipediaFallback(w, title, identity);
          if (wiki) {
            wikiFound++;
            cache.works[key] = cacheFromWikipedia(w, wiki.summary, { lang: wiki.lang });
            const shard = load(shardOf(w.id));
            if (!shard[w.id]) shard[w.id] = wikipediaArchiveRecord(w.id, wiki.summary, { lang: wiki.lang });
          } else {
            miss++;
            cache.works[key] = missEntry(w, title, year);
          }
        }
      }
    } catch (e) { console.log(`조회 실패 ${title}: ${e.message}`); }
  }
  save();
  console.log(`요청 ${wanted.length}건 중 조회 ${looked}건 · 포스터 확보 ${found}건(movie ${movieFound}·tv ${tvFound}) · KMDb 대체 ${kmdbFound}건 · KMDb ID 보강 ${kmdbHits}건 · 위키백과 대체 ${wikiFound}건 · 상세 보충 ${filled}건 · 미발견 ${miss}건 · KMDb 오늘 ${kmdbBudget.count()}/${KMDB_LIMIT}건`);
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
