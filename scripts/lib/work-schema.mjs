/**
 * 작품 원장(works.json)·포스터 캐시 공용 스키마 도우미.
 *
 * - 확장 필드 6종(synopsis, runtime, genres, still_images, tmdb_type, kmdb_id)을 기존 필드와
 *   호환되는 형태로 정규화합니다(없는 값은 "", null, []).
 * - works-poster-cache.json 스키마 2(movie/tv 이중 검색) 로의 무손실 마이그레이션과
 *   재조회 판정을 담당합니다.
 * - 요청 작품(catalog.json)의 백필 우선순위 정렬(orderWanted)을 담당합니다.
 * 외부 의존성 없음(node 22). 비밀값은 다루지 않습니다.
 */
import { judgeMatch, titleMatch, workIdentity } from './work-match.mjs';

export const CACHE_SCHEMA = 3;
export const MAX_STILLS = 5;
export const RETRY_MS = 30 * 864e5;
export const WORK_EXTRA_FIELDS = ['synopsis', 'runtime', 'genres', 'still_images', 'tmdb_type', 'kmdb_id'];
export const TMDB_IMG = 'https://image.tmdb.org/t/p/';

/** "150분" · "1시간 30분" · 94 · "94" → 분(정수) | null */
export function parseRuntime(v) {
  if (typeof v === 'number') return Number.isFinite(v) && v > 0 ? Math.round(v) : null;
  const s = String(v ?? '').trim();
  if (!s) return null;
  const hm = s.match(/(\d+)\s*시간(?:\s*(\d+)\s*분)?/);
  if (hm) {
    const n = Number(hm[1]) * 60 + Number(hm[2] || 0);
    return n > 0 ? n : null;
  }
  const mm = s.match(/(\d+)\s*분/);
  if (mm) return Number(mm[1]) || null;
  const only = s.match(/^(\d+)$/);
  if (only) return Number(only[1]) || null;
  return null;
}

/** 장르 배열/쉼표 문자열 → 중복 없는 문자열 배열 */
export function splitGenres(v) {
  const arr = Array.isArray(v) ? v : String(v ?? '').split(/[,·/|]+/);
  return [...new Set(arr.map((s) => String(s ?? '').trim()).filter(Boolean))];
}

/** 이미지 URL(배열/문자열) → http(s) 중복 제거(같은 파일의 다른 해상도는 하나로), 최대 max장 */
export function normalizeImages(v, max = MAX_STILLS) {
  const arr = Array.isArray(v) ? v : v ? [v] : [];
  const seen = new Set();
  const out = [];
  for (const raw of arr) {
    const url = String(raw ?? '').trim();
    if (!/^https?:\/\//.test(url)) continue;
    const key = url.replace(/\/t\/p\/(?:w\d+|original)\//, '/t/p/');
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(url);
    if (out.length >= max) break;
  }
  return out;
}

/** 확장 필드 6종만 뽑아 기본값과 함께 정규화한다. 기존 필드는 건드리지 않는다. */
export function workExtras(src = {}) {
  return {
    synopsis: String(src.synopsis ?? '').trim(),
    runtime: parseRuntime(src.runtime),
    genres: splitGenres(src.genres),
    still_images: normalizeImages(src.still_images),
    tmdb_type: src.tmdb_type === 'tv' ? 'tv' : src.tmdb_type === 'movie' ? 'movie' : '',
    kmdb_id: String(src.kmdb_id ?? '').trim(),
  };
}

/** 작품 type 이 드라마/시리즈/TV/예능이면 tv 를 먼저 찾는다. */
export function wantsTvFirst(w = {}) {
  const hint = [w.type, w.media_type, w.kind, w.category].filter(Boolean).join(' ');
  return /(드라마|시리즈|시트콤|예능|티비|\btv\b|series|sitcom|variety|drama)/i.test(hint);
}

/**
 * 검색 결과에서 제목이 정확히 같고 연도 차이가 ±1 이내인 항목만 고른다(movie/tv 공용).
 * 제목이 비슷할 뿐이거나, 연도를 모르거나, 같은 조건의 후보가 둘 이상이면 고르지 않는다(undefined).
 * 감독까지의 확인은 상세 응답을 받은 뒤 work-match.mjs 의 judgeMatch 가 한다.
 */
export function pickSearchResult(results, title, year, mediaType = 'movie', identity = {}) {
  const nameOf = (x) => (mediaType === 'tv' ? x.name ?? x.title : x.title ?? x.name) ?? '';
  const origOf = (x) => (mediaType === 'tv' ? x.original_name ?? x.original_title : x.original_title ?? x.original_name) ?? '';
  const gapOf = (x) => Math.abs(Number(String(x.release_date || x.first_air_date || '').slice(0, 4) || NaN) - Number(year));
  const imdbId = String(identity.imdb_id || identity.imdbId || '').trim();
  const wikidataId = String(identity.wikidata_id || identity.wikidataId || '').trim();
  const byId = (results || []).find((x) => (imdbId && x.imdb_id === imdbId) || (wikidataId && x.wikidata_id === wikidataId));
  if (byId) return byId;
  if (!Number(year)) return undefined;
  // 연도만 가까운 다른 제목은 채택하지 않는다(오매칭 폴백 없음). 영문 제목까지 정확히 같으면 연도 ±2, 포스터가 없어도 채택한다.
  const enTitle = identity.title_en || identity.titleEn; const wanted = { title, titleEn: [enTitle].flat().filter(Boolean), originalTitle: identity.original_title || identity.originalTitle };
  const same = (results || []).filter((x) => gapOf(x) <= 2 && (titleMatch(wanted, { title: nameOf(x), originalTitle: origOf(x) }) === 'exact' || [enTitle].flat().some((t) => t && titleMatch({ title: t }, { title: nameOf(x), originalTitle: origOf(x) }) === 'exact')));
  same.sort((a, b) => Number(Boolean(b.poster_path)) - Number(Boolean(a.poster_path)) || gapOf(a) - gapOf(b));
  if (!same.length) return undefined;
  const [top, next] = same;
  if (next && Boolean(next.poster_path) === Boolean(top.poster_path) && gapOf(next) === gapOf(top) && next.id !== top.id) return undefined;
  return top;
}

/** 기존 호출 호환용(movie 기준) */
export const pickResult = (results, title, year, identity = {}) => pickSearchResult(results, title, year, 'movie', identity);

/**
 * 캐시를 스키마 2 로 무손실 마이그레이션한다.
 * 기존 기록의 모든 필드·값은 그대로 두고, 비어 있던 schema/tried_tv 만 채운다.
 * schema 1(= 예전 movie 단일 검색 시절)은 miss 재시도 대상으로 남는다(needsLookup).
 */
export function migrateCache(cache) {
  const src = cache && typeof cache === 'object' ? cache : {};
  const works = src.works && typeof src.works === 'object' ? src.works : {};
  const out = { ...src, schema: CACHE_SCHEMA, works: {} };
  for (const [key, value] of Object.entries(works)) {
    if (!value || typeof value !== 'object') { out.works[key] = value; continue; }
    out.works[key] = {
      ...value,
      schema: Number(value.schema) || 1,
      tried_tv: value.tried_tv === true,
    };
  }
  return out;
}

/**
 * 이 캐시 항목을 지금 조회해야 하는지.
 * - 성공(포스터 있음)은 다시 조회하지 않는다(상세 보충은 별도).
 * - 옛 miss(schema<2 이거나 tv 미시도)는 30일을 기다리지 않고 재시도한다.
 * - 새 miss 는 30일 뒤 재시도한다.
 */
export function needsLookup(prior, now = Date.now()) {
  if (!prior) return true;
  if (prior.poster) return false;
  if (prior.recheck) return true; // 잘못된 매칭을 비운 항목: 다음 실행에서 KMDb·위키백과까지 다시 찾는다
  if (Number(prior.schema || 0) < CACHE_SCHEMA || prior.tried_tv !== true) return true;
  return now - Date.parse(prior.checked_at || 0) >= RETRY_MS;
}

/** 포스터는 있지만 상세 기록(film-archive)이 없는 기존 성공분인지 */
export function needsDetail(prior, hasRecord) {
  return Boolean(prior?.tmdb && !hasRecord);
}

export function tmdbDetailPath(mediaType, id) {
  return `${mediaType === 'tv' ? 'tv' : 'movie'}/${id}`;
}

export function tmdbSearchParams(title, year, mediaType) {
  const p = { query: title };
  if (year) {
    if (mediaType === 'tv') p.first_air_date_year = String(year);
    else p.year = String(year);
  }
  return p;
}

/** TMDB 검색 결과 + 상세 응답 → 캐시 한 줄 요약(확장 메타 포함) */
export function cacheFromTmdb(w, hit, mediaType, detail = null, now = new Date().toISOString(), extra = {}) {
  const mt = mediaType === 'tv' ? 'tv' : 'movie';
  const posterPath = hit?.poster_path || detail?.poster_path || '';
  const backdropPath = hit?.backdrop_path || detail?.backdrop_path || '';
  const date = mt === 'tv'
    ? (hit?.first_air_date || detail?.first_air_date || '')
    : (hit?.release_date || detail?.release_date || '');
  const genreIds = Array.isArray(hit?.genre_ids)
    ? hit.genre_ids
    : (detail?.genres || []).map((g) => g.id).filter((n) => typeof n === 'number');
  const base = extra.prior || {};
  return {
    ...base,
    id: w.id,
    title: w.title || w.title_ko,
    year: Number(w.year) || null,
    type: mt === 'tv' ? 'tv' : 'movie',
    tmdb: hit?.id ?? detail?.id ?? base.tmdb ?? '',
    tmdb_type: mt,
    poster: posterPath ? `${TMDB_IMG}w500${posterPath}` : (base.poster || ''),
    source: 'TMDB',
    overview: hit?.overview || detail?.overview || base.overview || '',
    backdrop_path: backdropPath || base.backdrop_path || '',
    genre_ids: genreIds.length ? genreIds : (base.genre_ids || []),
    release_date: mt === 'movie' ? date : (base.release_date || ''),
    first_air_date: mt === 'tv' ? date : (base.first_air_date || ''),
    schema: CACHE_SCHEMA,
    tried_tv: mt === 'tv' || extra.triedTv === true,
    checked_at: now,
  };
}

/** KMDb 제목의 검색 하이라이트 마크업(!HS…!HE) 제거 */
export function cleanKmdbTitle(t) {
  return String(t ?? '').replace(/!HS|!HE/g, '').replace(/\s+/g, ' ').trim();
}

function kmdbDate(doc) {
  const raw = String(doc?.repRlsDate || doc?.releaseDate || '').replace(/[^0-9]/g, '');
  if (raw.length === 8) return `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)}`;
  return '';
}

/** KMDb search_json2 문서 → 확장 필드 */
export function kmdbFields(doc = {}) {
  const plots = doc?.plots?.plot ?? doc?.plot ?? [];
  const plotArr = Array.isArray(plots) ? plots : [plots];
  const synopsis = plotArr
    .map((p) => (typeof p === 'string' ? p : p?.plotText || ''))
    .map((s) => String(s || '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').trim())
    .filter(Boolean)
    .join('\n\n');
  const list = (s) => String(s || '').split('|').map((u) => u.trim()).filter((u) => /^https?:\/\//.test(u));
  const posters = list(doc?.posters);
  const stills = list(doc?.stlls).slice(0, MAX_STILLS);
  const directors = [doc?.directors?.director].flat().map((d) => d?.directorNm).filter(Boolean);
  const actors = [doc?.actors?.actor].flat().map((a) => a?.actorNm).filter(Boolean).slice(0, 10);
  return {
    kmdb_id: String(doc?.DOCID || doc?.movieSeq || '').trim(),
    movie_id: String(doc?.movieId || '').trim(),
    movie_seq: String(doc?.movieSeq || '').trim(),
    title: cleanKmdbTitle(doc?.title),
    original_title: cleanKmdbTitle(doc?.titleEng || ''),
    synopsis,
    runtime: parseRuntime(doc?.runtime),
    genres: splitGenres(doc?.genre),
    poster: posters[0] || '',
    poster_large: posters[posters.length - 1] || posters[0] || '',
    still_images: stills,
    release_date: kmdbDate(doc),
    directors,
    cast: actors,
  };
}

/** KMDb 문서 → 대조용 후보 */
function kmdbCandidate(doc) {
  const f = kmdbFields(doc);
  const date = f.release_date || String(doc?.repRlsDate || doc?.releaseDate || doc?.prodYear || '');
  return {
    title: f.title, originalTitle: f.original_title, date, koreanDates: [date], runtime: f.runtime || 0,
    language: /대한민국|한국/.test(doc?.nation || '') ? 'ko' : '', directors: f.directors, cast: f.cast,
  };
}

/** KMDb 검색 결과에서 제목·연도(알면 감독)가 맞는 문서 고르기 — 비슷한 제목이나 구분되지 않는 동명 작품은 고르지 않는다. */
export function pickKmdbResult(list, title, year, identity = workIdentity({ title, year })) {
  const judged = (list || []).filter((d) => d && (d.title || d.titleEng))
    .map((d) => ({ d, j: judgeMatch(identity, kmdbCandidate(d)) })).filter((x) => x.j.ok);
  const confirmed = judged.find((x) => x.j.confirmed);
  return (confirmed || (judged.length === 1 ? judged[0] : null))?.d || null;
}

/** KMDb 문서 → works-poster-cache 항목(TMDB 미발견 폴백) */
export function cacheFromKmdb(w, doc, now = new Date().toISOString()) {
  const f = kmdbFields(doc);
  return {
    id: w.id,
    title: w.title || w.title_ko,
    year: Number(w.year) || null,
    type: 'movie',
    tmdb: '',
    tmdb_type: '',
    poster: f.poster,
    source: 'KMDb',
    overview: f.synopsis,
    runtime: f.runtime,
    genres: f.genres,
    still_images: f.still_images,
    release_date: f.release_date,
    first_air_date: '',
    kmdb_id: f.kmdb_id,
    schema: CACHE_SCHEMA,
    tried_tv: true,
    checked_at: now,
  };
}

/** KMDb 문서 → film-archive 기록(TMDB 기록과 같은 모양, 평점·순위 없음) */
export function kmdbArchiveRecord(id, doc, now = new Date().toISOString()) {
  const f = kmdbFields(doc);
  return {
    id,
    tmdb: 0,
    title: f.title,
    original_title: f.original_title,
    tagline: '',
    overview: f.synopsis,
    runtime: f.runtime || 0,
    release: f.release_date,
    genres: f.genres,
    poster: f.poster_large || f.poster,
    poster_large: f.poster_large || f.poster,
    backdrop: f.still_images[0] || '',
    stills: f.still_images,
    trailers: [],
    cast: f.cast.map((name) => ({ name, character: '', photo: '' })),
    directors: f.directors,
    writers: [],
    kmdb_id: f.kmdb_id,
    tmdb_type: 'movie',
    source: 'KMDb',
    checked_at: now,
  };
}

// ---------- KMDb 일일 트래픽 예산 ----------

/** KMDb 제공 트래픽 기본 한도 — 일 100건 중 10건을 남기는 안전 버퍼. */
export const KMDB_DAILY_LIMIT = 90;

/** KST(UTC+9, 서머타임 없음) 기준 YYYY-MM-DD */
export function kstDateString(now = new Date()) {
  const t = now instanceof Date ? now.getTime() : Number(now);
  return new Date(t + 9 * 3600 * 1000).toISOString().slice(0, 10);
}

/** 저장된 kmdb_usage 를 오늘 날짜 기준으로 정리한다(날짜가 바뀌면 카운터 0). */
export function normalizeKmdbUsage(usage, today = kstDateString()) {
  if (usage && usage.date === today) {
    const n = Math.floor(Number(usage.count));
    return { date: today, count: Number.isFinite(n) && n > 0 ? n : 0 };
  }
  return { date: today, count: 0 };
}

/**
 * 캐시 최상위 객체(cache.kmdb_usage)에 일일 KMDb 호출 횟수를 누적하는 예산 관리자.
 * 같은 날 여러 번 실행해도 cache.kmdb_usage.count 를 이어서 합산하므로 하루 한도를 넘기지 않는다.
 * 날짜(KST)가 바뀌면 카운터가 0 으로 리셋된다.
 */
export function createKmdbBudget(cache, { limit = KMDB_DAILY_LIMIT, now = () => new Date() } = {}) {
  const lim = Number.isFinite(Number(limit)) && Number(limit) >= 0 ? Math.floor(Number(limit)) : KMDB_DAILY_LIMIT;
  const today = () => kstDateString(typeof now === 'function' ? now() : now);
  const current = () => {
    const u = normalizeKmdbUsage(cache.kmdb_usage, today());
    if (!cache.kmdb_usage || cache.kmdb_usage.date !== u.date || cache.kmdb_usage.count !== u.count) cache.kmdb_usage = u;
    return cache.kmdb_usage;
  };
  return {
    limit: lim,
    date: () => current().date,
    count: () => current().count,
    remaining: () => Math.max(0, lim - current().count),
    canCall: () => current().count < lim,
    consume(n = 1) {
      const u = current();
      u.count += n;
      return u.count;
    },
  };
}

// ---------- TMDB 429 Retry-After ----------

/** Retry-After 헤더(초 또는 HTTP 날짜) → 대기 밀리초. 해석할 수 없으면 null. */
export function parseRetryAfterMs(value, nowMs = Date.now()) {
  if (value == null) return null;
  const s = String(value).trim();
  if (!s) return null;
  if (/^\d+(?:\.\d+)?$/.test(s)) return Math.max(0, Math.round(Number(s) * 1000));
  const t = Date.parse(s);
  if (!Number.isFinite(t)) return null;
  return Math.max(0, t - nowMs);
}

// ---------- 위키백과 3차 폴백 ----------

/** 위키미디어 REST API 정책상 명시가 필요한 User-Agent. */
export const WIKIPEDIA_USER_AGENT = 'CultureFlow-WorkResolver/1.0 (https://pyw31337.github.io/culture)';

const WIKI_WORK_RE = /(영화(?!관)|드라마|시리즈|감독|개봉|방영|방송|애니메이션|텔레비전|\bfilm\b|\bmovie\b|\bdrama\b|\bseries\b|\btelevision\b|\bdirected by\b|\breleased\b|\baired\b)/i;
const WIKI_PERSON_RE = /(배우|가수|정치인|코미디언|방송인|아나운서|성우|모델|기업인|교수|의사|변호사|판사|검사|군인|운동선수|축구 선수|야구 선수)(이다|입니다)?$/;
const WIKI_DIRECTOR_PERSON_RE = /(영화|드라마|연극|애니메이션)\s*감독(이다|입니다)?$/;
const WIKI_EN_PERSON_RE = /\b(actor|actress|singer|politician|footballer|player|director|writer|author|comedian|model)\b$/i;

/** 위키백과 요약이 작품(영화·드라마·시리즈) 문서인지 — 동음이의·인물·무관 문서는 거부한다. */
export function isWorkSummary(summary) {
  if (!summary || typeof summary !== 'object') return false;
  if (summary.type === 'disambiguation') return false;
  const desc = String(summary.description ?? '').trim();
  const extract = String(summary.extract ?? '').trim();
  if (/동음이의|disambiguation/i.test(desc) || /동음이의 문서|may refer to/i.test(extract)) return false;
  if (WIKI_PERSON_RE.test(desc) || WIKI_DIRECTOR_PERSON_RE.test(desc) || WIKI_EN_PERSON_RE.test(desc)) return false;
  return WIKI_WORK_RE.test(desc) || WIKI_WORK_RE.test(extract.slice(0, 200));
}

/** 요약이 저장할 가치가 있는지 — 작품 문서이고 extract 와 썸네일이 모두 있어야 한다. */
export function isUsableWorkSummary(summary) {
  return isWorkSummary(summary)
    && Boolean(String(summary.extract ?? '').trim())
    && Boolean(summary.thumbnail?.source);
}

/** 위키백과에서 찾아볼 제목 후보 — `<제목> (영화)`/`(드라마)` 우선, 그다음 원제목, 필요 시 en.wikipedia.org. */
export function wikipediaTitleCandidates(title, { tvFirst = false } = {}) {
  const t = String(title ?? '').trim();
  if (!t) return [];
  const ko = tvFirst ? [`${t} (드라마)`, `${t} (영화)`, t] : [`${t} (영화)`, `${t} (드라마)`, t];
  const en = tvFirst ? [`${t} (TV series)`, `${t} (film)`, t] : [`${t} (film)`, `${t} (TV series)`, t];
  return [
    ...ko.map((name) => ({ lang: 'ko', title: name })),
    ...en.map((name) => ({ lang: 'en', title: name })),
  ];
}

/** 위키백과 요약 문서 → works-poster-cache 항목(3차 폴백) */
export function cacheFromWikipedia(w, summary, { lang = 'ko', now = new Date().toISOString() } = {}) {
  const desc = String(summary?.description ?? '');
  const isTv = /(드라마|시리즈|TV|television|series)/i.test(desc) && !/(영화|film|movie)/i.test(desc);
  return {
    id: w.id,
    title: w.title || w.title_ko,
    year: Number(w.year) || null,
    type: isTv ? 'tv' : 'movie',
    tmdb: '',
    tmdb_type: '',
    poster: summary?.thumbnail?.source || '',
    source: 'Wikipedia',
    overview: String(summary?.extract ?? '').trim(),
    runtime: null,
    genres: [],
    still_images: [],
    release_date: '',
    first_air_date: '',
    wiki_title: summary?.title || w.title || w.title_ko || '',
    wiki_lang: lang,
    source_url: summary?.content_urls?.desktop?.page || '',
    schema: CACHE_SCHEMA,
    tried_tv: true,
    checked_at: now,
  };
}

/** 위키백과 요약 문서 → film-archive 기록(TMDB·KMDb 기록과 같은 모양, 평점·순위 없음) */
export function wikipediaArchiveRecord(id, summary, { lang = 'ko', now = new Date().toISOString() } = {}) {
  const poster = summary?.thumbnail?.source || '';
  return {
    id,
    tmdb: 0,
    title: summary?.title || '',
    original_title: summary?.titles?.canonical || '',
    tagline: '',
    overview: String(summary?.extract ?? '').trim(),
    runtime: 0,
    release: '',
    genres: [],
    poster,
    poster_large: poster,
    backdrop: '',
    stills: [],
    trailers: [],
    cast: [],
    directors: [],
    writers: [],
    tmdb_type: '',
    source: 'Wikipedia',
    source_url: summary?.content_urls?.desktop?.page || '',
    wiki_title: summary?.title || '',
    wiki_lang: lang,
    checked_at: now,
  };
}

// ---------- 요청 작품 백필 우선순위 ----------

export const PRIORITY_YEAR_MIN = 1990;
export const PRIORITY_YEAR_MAX = 2026;
const NON_FEATURE_TYPE = /(단편|옴니버스|기타|광고|뮤직비디오|실험)/;

function countOf(v) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** 렛츠피플이 발급한 영문 슬러그 ID(예: the-host-2006, parasite-2019)인지 — KOBIS·KMDb 번호 ID 보다 우선한다. */
export function isSlugWorkId(id) {
  const s = String(id ?? '').trim();
  return Boolean(s) && !/^(kobis|kmdb)[-_]/i.test(s);
}

/** type 이 단편·옴니버스·기타가 아닌 장편 영화인지(type 이 없으면 장편으로 본다). */
export function isFeatureFilm(w = {}) {
  const t = String(w.type ?? '').trim();
  return !t || !NON_FEATURE_TYPE.test(t);
}

/** 백필 우선순위 키 — 앞의 값이 클수록 먼저 조회한다. */
export function wantedRank(w = {}) {
  const year = Number(w.year) || 0;
  const rawPriority = w.priority;
  const priority = rawPriority == null || rawPriority === '' ? NaN : Number(rawPriority);
  return {
    priority: Number.isFinite(priority) ? priority : 0,
    hasYear: year > 0 ? 1 : 0,
    slug: isSlugWorkId(w.id) ? 1 : 0,
    people: Math.max(countOf(w.credits_count), countOf(w.people_count)),
    feature: year >= PRIORITY_YEAR_MIN && year <= PRIORITY_YEAR_MAX && isFeatureFilm(w) ? 1 : 0,
    year,
  };
}

/**
 * 요청 작품 비교자(a 가 먼저면 음수).
 *  1) w.priority 높은 순(렛츠피플 제공 시)
 *  2) year 있는 작품 먼저(연도 없는 중복·불완전 KOBIS 레코드 후순위)
 *  3) 영문 슬러그 ID(국내·주요 작품) 먼저, 그다음 credits_count/people_count 높은 순
 *  4) 1990~2026 장편 영화 먼저, 그다음 최근 연도 내림차순
 */
export function compareWanted(a, b) {
  const ra = wantedRank(a);
  const rb = wantedRank(b);
  return (rb.priority - ra.priority)
    || (rb.hasYear - ra.hasYear)
    || (rb.slug - ra.slug)
    || (rb.people - ra.people)
    || (rb.feature - ra.feature)
    || (rb.year - ra.year);
}

/**
 * 요청 작품 목록을 백필 우선순위로 정렬한 새 배열을 돌려준다(입력 배열은 바꾸지 않는다).
 * isRetry(w) 가 참인 항목(이미 miss 기록이 있는 재시도 건)은 신규 미조회 건 뒤로 미루고,
 * 각 그룹 안에서는 같은 우선순위를 따른다 — 회차 조회 한도를 신규 우선순위 작품부터 쓴다.
 */
export function orderWanted(wanted = [], { isRetry = () => false } = {}) {
  return (Array.isArray(wanted) ? wanted : [])
    .map((w, i) => ({ w, i, retry: isRetry(w) ? 1 : 0 }))
    .sort((a, b) => (a.retry - b.retry) || compareWanted(a.w, b.w) || (a.i - b.i))
    .map((x) => x.w);
}
