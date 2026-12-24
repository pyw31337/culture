import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { norm } from '../scripts/lib/work-norm.mjs';
import {
  CACHE_SCHEMA,
  KMDB_DAILY_LIMIT,
  WORK_EXTRA_FIELDS,
  cacheFromKmdb,
  cacheFromTmdb,
  cacheFromWikipedia,
  compareWanted,
  createKmdbBudget,
  isFeatureFilm,
  isSlugWorkId,
  isUsableWorkSummary,
  isWorkSummary,
  kmdbArchiveRecord,
  kmdbFields,
  kstDateString,
  migrateCache,
  needsLookup,
  normalizeKmdbUsage,
  orderWanted,
  parseRetryAfterMs,
  parseRuntime,
  pickKmdbResult,
  pickSearchResult,
  splitGenres,
  wantedRank,
  wantsTvFirst,
  wikipediaArchiveRecord,
  wikipediaTitleCandidates,
  workExtras,
} from '../scripts/lib/work-schema.mjs';
import {
  TMDB_MAX_RETRIES,
  archiveRecord,
  fetchWikipediaSummary,
  pickResult,
  searchKmdb,
  shardOf,
  tmdbRequest,
} from '../scripts/resolve-work-posters.mjs';
import { buildWorksPayload } from '../scripts/build-works-registry.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));

// ---------- 정규화 ----------

test('작품 제목 정규화는 공백·문장부호·대소문자·NFKC 를 흡수한다', () => {
  assert.equal(norm(' Avengers: Doomsday '), norm('avengers doomsday'));
  assert.equal(norm('어벤져스: 둠스데이'), '어벤져스둠스데이');
  assert.equal(norm('ＡＢＣ'), norm('abc'));
  assert.equal(norm(''), '');
});

test('러닝타임 표기는 분 단위 정수로, 없으면 null 로 정규화된다', () => {
  assert.equal(parseRuntime('150분'), 150);
  assert.equal(parseRuntime('1시간 30분'), 90);
  assert.equal(parseRuntime('2시간'), 120);
  assert.equal(parseRuntime(94), 94);
  assert.equal(parseRuntime(''), null);
  assert.equal(parseRuntime(undefined), null);
  assert.equal(parseRuntime(0), null);
});

test('장르는 배열·쉼표 문자열 모두 중복 없는 배열이 된다', () => {
  assert.deepEqual(splitGenres('드라마, 액션, 드라마'), ['드라마', '액션']);
  assert.deepEqual(splitGenres(['SF', ' 액션 ', '']), ['SF', '액션']);
  assert.deepEqual(splitGenres(''), []);
});

test('확장 필드 6종은 없는 값도 관례("" / null / [])로 채워진다', () => {
  const ex = workExtras({ synopsis: ' 줄거리 ', runtime: '90분', genres: '드라마, 코미디', still_images: ['https://a/1.jpg', 'not-a-url', 'https://a/2.jpg'] });
  assert.deepEqual(Object.keys(ex), WORK_EXTRA_FIELDS);
  assert.equal(ex.synopsis, '줄거리');
  assert.equal(ex.runtime, 90);
  assert.deepEqual(ex.genres, ['드라마', '코미디']);
  assert.deepEqual(ex.still_images, ['https://a/1.jpg', 'https://a/2.jpg']);
  assert.equal(ex.tmdb_type, '');
  assert.equal(ex.kmdb_id, '');
  const empty = workExtras();
  assert.deepEqual(empty, { synopsis: '', runtime: null, genres: [], still_images: [], tmdb_type: '', kmdb_id: '' });
  assert.equal(workExtras({ tmdb_type: 'tv' }).tmdb_type, 'tv');
  assert.equal(workExtras({ tmdb_type: 'unknown' }).tmdb_type, '');
});

test('still_images 는 최대 5장까지만 남긴다', () => {
  const urls = Array.from({ length: 9 }, (_, i) => `https://image.tmdb.org/t/p/w780/${i}.jpg`);
  assert.equal(workExtras({ still_images: urls }).still_images.length, 5);
});

// ---------- movie/tv 이중 검색 ----------

test('작품 type 이 드라마·시리즈·TV·예능이면 tv 우선, 영화면 movie 우선이다', () => {
  assert.equal(wantsTvFirst({ type: '드라마' }), true);
  assert.equal(wantsTvFirst({ type: 'TV 예능' }), true);
  assert.equal(wantsTvFirst({ type: 'mini-series' }), true);
  assert.equal(wantsTvFirst({ type: '장편' }), false);
  assert.equal(wantsTvFirst({ type: 'movie' }), false);
  assert.equal(wantsTvFirst({ type: 'concert' }), false);
  assert.equal(wantsTvFirst({}), false);
});

test('movie 검색 결과에서 제목 일치·±1년 우선으로 고른다', () => {
  const results = [
    { id: 1, title: '다른 영화', release_date: '2026-01-01', poster_path: '/x.jpg' },
    { id: 2, title: '테스트', release_date: '2019-01-01', poster_path: '/old.jpg' },
    { id: 3, title: '테스트', release_date: '2026-03-01', poster_path: '/ok.jpg' },
  ];
  assert.equal(pickResult(results, '테스트', 2026).id, 3);
  assert.equal(pickResult(results, '테스트', 2020).id, 2); // 2019 개봉작도 ±1년 안이면 같은 작품
  assert.equal(pickResult(results, '테스트', 2023), undefined); // ±1년 밖이면 고르지 않는다
  assert.equal(pickResult([{ id: 9, title: '테스트', poster_path: '' }], '테스트', 2026), undefined);
});

test('tv 검색 결과는 name/original_name/first_air_date 로 매칭한다', () => {
  const results = [
    { id: 10, name: '오징어 게임', first_air_date: '2021-09-17', poster_path: '/s.jpg' },
    { id: 11, name: '오징어 게임', first_air_date: '2024-12-26', poster_path: '/s2.jpg' },
  ];
  assert.equal(pickSearchResult(results, '오징어 게임', 2024, 'tv').id, 11);
  assert.equal(pickSearchResult(results, '오징어 게임', 2021, 'tv').id, 10);
  assert.equal(pickSearchResult([{ id: 1, name: '다른 드라마', first_air_date: '2015-01-01', poster_path: '/d.jpg' }], '오징어 게임', 2021, 'tv'), undefined);
  // movie 검색 응답은 tv 로 매칭하지 않을 만큼 일치하는 name 이 필요하다
  assert.equal(pickSearchResult([{ id: 2, name: '오징어 게임', first_air_date: '2021-09-17', poster_path: '/s.jpg' }], '오징어 게임', 2021, 'tv').id, 2);
});

test('archiveRecord 는 movie/tv 상세를 모두 기록하고 평점·순위는 담지 않는다', () => {
  const movieDetail = {
    id: 100, title: '영화', original_title: 'Movie', tagline: '문구', overview: '줄거리', runtime: 120, release_date: '2026-01-01',
    genres: [{ name: '액션' }], poster_path: '/p.jpg', backdrop_path: '/b.jpg',
    videos: { results: [{ site: 'YouTube', key: 'abc', name: '예고편', type: 'Trailer', iso_639_1: 'ko', official: true }] },
    images: { backdrops: [{ file_path: '/s1.jpg' }, { file_path: '/s2.jpg' }] },
    credits: { crew: [{ job: 'Director', name: '감독' }, { job: 'Writer', name: '작가' }], cast: [{ name: '배우', character: '역', profile_path: '/c.jpg' }] },
    vote_average: 9.9, popularity: 100,
  };
  const m = archiveRecord('kobis-1', movieDetail, '2026-12-24T00:00:00.000Z', 'movie');
  assert.equal(m.tmdb_type, 'movie');
  assert.equal(m.title, '영화');
  assert.equal(m.release, '2026-01-01');
  assert.equal(m.runtime, 120);
  assert.deepEqual(m.genres, ['액션']);
  assert.deepEqual(m.directors, ['감독']);
  assert.deepEqual(m.writers, ['작가']);
  assert.equal(m.stills.length, 2);
  assert.equal(m.trailers[0].key, 'abc');
  assert.equal('vote_average' in m, false);
  assert.equal('popularity' in m, false);

  const tvDetail = {
    id: 200, name: '드라마', original_name: 'Drama', overview: '줄거리', first_air_date: '2025-05-01',
    episode_run_time: [65], number_of_seasons: 2, number_of_episodes: 16, genres: [{ name: '드라마' }], poster_path: '/p2.jpg',
  };
  const t = archiveRecord('kobis-2', tvDetail, '2026-12-24T00:00:00.000Z', 'tv');
  assert.equal(t.tmdb_type, 'tv');
  assert.equal(t.title, '드라마');
  assert.equal(t.release, '2025-05-01');
  assert.equal(t.runtime, 65);
  assert.equal(t.seasons, 2);
  assert.equal(t.episodes, 16);
});

test('cacheFromTmdb 는 overview·backdrop·genre_ids·tmdb_type·날짜를 캐시에 담는다', () => {
  const w = { id: 'kobis-300', title: '캐시 영화', year: 2026 };
  const hit = { id: 55, title: '캐시 영화', poster_path: '/p.jpg', backdrop_path: '/b.jpg', overview: '개요', genre_ids: [18, 53], release_date: '2026-02-02' };
  const e = cacheFromTmdb(w, hit, 'movie', null, '2026-12-24T00:00:00.000Z');
  assert.equal(e.tmdb_type, 'movie');
  assert.equal(e.type, 'movie');
  assert.equal(e.overview, '개요');
  assert.equal(e.backdrop_path, '/b.jpg');
  assert.deepEqual(e.genre_ids, [18, 53]);
  assert.equal(e.release_date, '2026-02-02');
  assert.equal(e.first_air_date, '');
  assert.equal(e.poster, 'https://image.tmdb.org/t/p/w500/p.jpg');
  assert.equal(e.schema, CACHE_SCHEMA);
  assert.equal(e.tried_tv, false); // movie 우선 검색에서 바로 찾음
  assert.equal(e.checked_at, '2026-12-24T00:00:00.000Z');

  const tv = cacheFromTmdb(w, { id: 77, name: '캐시 드라마', poster_path: '/t.jpg', first_air_date: '2025-09-09' }, 'tv', { genres: [{ id: 18 }] }, '2026-12-24T00:00:00.000Z');
  assert.equal(tv.tmdb_type, 'tv');
  assert.equal(tv.type, 'tv');
  assert.equal(tv.first_air_date, '2025-09-09');
  assert.equal(tv.release_date, '');
  assert.deepEqual(tv.genre_ids, [18]);
  assert.equal(tv.tried_tv, true);
});

// ---------- 캐시 무손실 마이그레이션 / 재시도 ----------

test('기존 works-poster-cache.json 1,000여 건이 무손실로 스키마 2 로 마이그레이션된다', () => {
  const raw = read('src/data/works-poster-cache.json');
  const keys = Object.keys(raw.works);
  assert.ok(keys.length > 1000, `cache entries: ${keys.length}`);
  const snapshot = JSON.stringify(raw);
  const migrated = migrateCache(raw);
  assert.equal(JSON.stringify(raw), snapshot, '입력 캐시를 변형하지 않는다');
  assert.equal(migrated.schema, CACHE_SCHEMA);
  assert.deepEqual(Object.keys(migrated.works), keys);
  for (const k of keys) {
    const a = raw.works[k];
    const b = migrated.works[k];
    for (const [f, v] of Object.entries(a)) assert.deepEqual(b[f], v, `${k}.${f}`);
    assert.ok([1, 2].includes(b.schema));
    assert.equal(typeof b.tried_tv, 'boolean');
  }
});

test('옛 miss(schema 1)는 30일을 기다리지 않고 재시도하고, 새 miss 는 30일 뒤에만 재시도한다', () => {
  const now = Date.parse('2026-12-24T00:00:00Z');
  assert.equal(needsLookup(undefined, now), true);
  assert.equal(needsLookup({ poster: 'https://x/p.jpg', schema: 1, tried_tv: false, checked_at: '2026-12-23T00:00:00Z' }, now), false);
  // 2026-12-09 에 movie 만 조회한 옛 miss → 바로 재시도
  assert.equal(needsLookup({ poster: '', checked_at: '2026-12-09T07:05:02Z', schema: 1, tried_tv: false }, now), true);
  // tv 포함 재시도했지만 miss → 30일 안에는 쉰다
  assert.equal(needsLookup({ poster: '', checked_at: '2026-12-23T00:00:00Z', schema: 2, tried_tv: true }, now), false);
  assert.equal(needsLookup({ poster: '', checked_at: '2026-11-01T00:00:00Z', schema: 2, tried_tv: true }, now), true);
});

// ---------- KMDb 폴백 ----------

const KMDB_DOC = {
  DOCID: 'KMD0001', movieId: 'M1', movieSeq: '001', title: '!HS한국 영화!HE', titleEng: 'Korean Film',
  posters: 'https://kmdb/1.jpg|https://kmdb/1_big.jpg',
  stlls: Array.from({ length: 7 }, (_, i) => `https://kmdb/s${i}.jpg`).join('|'),
  plots: { plot: [{ plotText: '<b>줄거리</b>입니다.<br/>두 번째 문단.' }] },
  runtime: '113분', genre: '드라마, 액션', repRlsDate: '20240501',
  directors: { director: [{ directorNm: '김감독' }] }, actors: { actor: [{ actorNm: '이배우' }] },
};

test('KMDb 문서에서 포스터·줄거리·러닝타임·장르·스틸·kmdb_id 를 뽑는다', () => {
  const f = kmdbFields(KMDB_DOC);
  assert.equal(f.kmdb_id, 'KMD0001');
  assert.equal(f.title, '한국 영화');
  assert.equal(f.synopsis, '줄거리입니다.\n두 번째 문단.');
  assert.equal(f.runtime, 113);
  assert.deepEqual(f.genres, ['드라마', '액션']);
  assert.equal(f.poster, 'https://kmdb/1.jpg');
  assert.equal(f.still_images.length, 5);
  assert.equal(f.release_date, '2024-05-01');
  assert.deepEqual(f.directors, ['김감독']);
  assert.deepEqual(f.cast, ['이배우']);
});

test('KMDb 결과는 제목 일치·연도 ±1 우선으로 고른다', () => {
  const list = [
    { title: '!HS다른!HE', repRlsDate: '20240101' },
    { title: '!HS한국 영화!HE', repRlsDate: '20240501', DOCID: 'A' },
    { title: '!HS한국 영화!HE', repRlsDate: '19990101', DOCID: 'B' },
  ];
  assert.equal(pickKmdbResult(list, '한국 영화', 2024).DOCID, 'A');
  assert.equal(pickKmdbResult([{ title: 'zzz', repRlsDate: '19900101' }], '한국 영화', 2024), null);
  // 띄어쓰기만 다르면 같은 제목, 뒤에 다른 말이 붙으면 다른 작품일 수 있으므로 고르지 않는다
  assert.equal(pickKmdbResult([{ title: '한국 영화', repRlsDate: '20240501', DOCID: 'C' }], '한국영화', 2024).DOCID, 'C');
  assert.equal(pickKmdbResult([{ title: '한국 영화 : 극장판', repRlsDate: '20240501', DOCID: 'D' }], '한국영화', 2024), null);
});

test('KMDb 문서는 캐시 항목과 film-archive 기록으로 변환된다', () => {
  const w = { id: 'kobis-500', title: '한국 영화', year: 2024 };
  const e = cacheFromKmdb(w, KMDB_DOC, '2026-12-24T00:00:00.000Z');
  assert.equal(e.source, 'KMDb');
  assert.equal(e.tmdb, '');
  assert.equal(e.tmdb_type, '');
  assert.equal(e.poster, 'https://kmdb/1.jpg');
  assert.equal(e.overview, '줄거리입니다.\n두 번째 문단.');
  assert.equal(e.runtime, 113);
  assert.deepEqual(e.genres, ['드라마', '액션']);
  assert.equal(e.still_images.length, 5);
  assert.equal(e.kmdb_id, 'KMD0001');
  assert.equal(e.schema, CACHE_SCHEMA);
  assert.equal(e.tried_tv, true);

  const r = kmdbArchiveRecord('kobis-500', KMDB_DOC, '2026-12-24T00:00:00.000Z');
  assert.equal(r.id, 'kobis-500');
  assert.equal(r.source, 'KMDb');
  assert.equal(r.overview, '줄거리입니다.\n두 번째 문단.');
  assert.equal(r.runtime, 113);
  assert.equal(r.poster, 'https://kmdb/1_big.jpg');
  assert.equal(r.stills.length, 5);
  assert.equal(r.cast[0].name, '이배우');
  assert.equal(r.kmdb_id, 'KMD0001');
  assert.equal('vote_average' in r, false);
});

test('KMDB_API_KEY 가 없으면 네트워크를 호출하지 않고 null 로 끝난다', async () => {
  let called = 0;
  const fakeFetch = async () => { called++; throw new Error('should not be called'); };
  assert.equal(await searchKmdb('', '한국 영화', 2024, fakeFetch), null);
  assert.equal(await searchKmdb(undefined, '한국 영화', 2024, fakeFetch), null);
  assert.equal(called, 0);
});

test('KMDb 검색은 ServiceKey 를 URL 에 싣되 결과 문서에는 남기지 않는다', async () => {
  const urls = [];
  const fakeFetch = async (url) => {
    urls.push(url);
    return { ok: true, json: async () => ({ Data: [{ Result: [KMDB_DOC] }] }) };
  };
  const doc = await searchKmdb('SECRET-KEY', '한국 영화', 2024, fakeFetch);
  assert.equal(doc.DOCID, 'KMD0001');
  assert.equal(urls.length, 1);
  assert.match(urls[0], /collection=kmdb_new2/);
  assert.match(urls[0], /ServiceKey=SECRET-KEY/);
  assert.match(urls[0], /releaseDts=20240101/);
  assert.equal(JSON.stringify(doc).includes('SECRET-KEY'), false);
});

test('KMDb 연도 필터로 결과가 없으면 연도 없이 한 번 더 찾는다', async () => {
  let n = 0;
  const fakeFetch = async () => {
    n++;
    return { ok: true, json: async () => ({ Data: [{ Result: n === 1 ? [] : [KMDB_DOC] }] }) };
  };
  const doc = await searchKmdb('KEY', '한국 영화', 2024, fakeFetch);
  assert.equal(n, 2);
  assert.equal(doc.DOCID, 'KMD0001');
});

test('TMDB_API_KEY 없이 resolve-work-posters.mjs 를 실행하면 안전하게 건너뛴다', () => {
  const env = { ...process.env };
  delete env.TMDB_API_KEY;
  delete env.KMDB_API_KEY;
  const out = spawnSync(process.execPath, ['scripts/resolve-work-posters.mjs'], { cwd: ROOT, env, encoding: 'utf8' });
  assert.equal(out.status, 0, out.stderr);
  assert.match(out.stdout, /TMDB_API_KEY 없음/);
});

/** resolve-work-posters.mjs 의 main() 을 가짜 fetch 로 끝까지 돌린다(실제 API 호출 없음). */
function runResolveWithMock(scenario, extraEnv = {}, args = []) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'culture-resolve-'));
  fs.mkdirSync(path.join(dir, 'public/data'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'src/data'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'public/data/works.json'), JSON.stringify({ schema: 'culture-works/2', works: [] }));
  if (scenario.cache) fs.writeFileSync(path.join(dir, 'src/data/works-poster-cache.json'), JSON.stringify(scenario.cache));
  const callsFile = path.join(dir, 'calls.txt');
  fs.writeFileSync(callsFile, '');
  const stub = path.join(dir, 'fetch-stub.mjs');
  fs.writeFileSync(stub, `
import fs from 'node:fs';
const scenario = JSON.parse(process.env.MOCK_SCENARIO);
const callsFile = process.env.MOCK_CALLS;
const counters = {};
globalThis.fetch = async (url) => {
  const u = String(url);
  fs.appendFileSync(callsFile, u + '\\n');
  const respond = (body) => ({ ok: true, status: 200, json: async () => body });
  const notFound = () => ({ ok: false, status: 404, headers: { get: () => null }, json: async () => ({}) });
  const next = (key, value) => {
    if (!Array.isArray(value)) return value;
    const i = counters[key] || 0;
    counters[key] = i + 1;
    return value[Math.min(i, value.length - 1)];
  };
  const maybeHttp = (body) => {
    if (body && body.__status) {
      const headers = body.__headers || {};
      return { ok: false, status: body.__status, headers: { get: (k) => headers[String(k).toLowerCase()] ?? null }, json: async () => ({}) };
    }
    return respond(body);
  };
  if (u.startsWith('https://pyw31337.github.io/people/')) return respond(scenario.wanted);
  if (u.includes('kobis.or.kr')) {
    return respond({ movieInfoResult: { movieInfo: (scenario.kobis || {})[new URL(u).searchParams.get('movieCd')] || null } });
  }
  if (u.includes('koreafilm.or.kr')) {
    const plain = decodeURIComponent(u.split('+').join(' '));
    const key = Object.keys(scenario.kmdb || {}).find((t) => plain.includes(t));
    return respond(key ? scenario.kmdb[key] : { Data: [{ Result: [] }] });
  }
  if (u.includes('api.themoviedb.org/3/')) {
    const sp = new URL(u).searchParams;
    const pathname = new URL(u).pathname.replace('/3/', '');
    const q = sp.get('query') || '';
    const y = sp.get('first_air_date_year') || sp.get('year') || '';
    const t = scenario.tmdb || {};
    const k = pathname + '|' + q + '|' + y;
    const found = t[k] ?? t[pathname + '|' + q + '|'] ?? t[pathname + '|' + q] ?? t[pathname];
    const body = next(k, found ?? { results: [] });
    return maybeHttp(body);
  }
  if (u.includes('wikipedia.org/api/rest_v1/page/summary/')) {
    const lang = u.includes('//en.wikipedia.org') ? 'en' : 'ko';
    const title = decodeURIComponent(u.slice(u.indexOf('/page/summary/') + '/page/summary/'.length));
    const body = (scenario.wiki || {})[lang + ':' + title];
    return body ? respond(body) : notFound();
  }
  return notFound();
};
`);
  const env = {
    ...process.env,
    TMDB_API_KEY: 'mock-key',
    KOBIS_API_KEY: '',
    TMDB_CALL_MS: '0',
    WIKI_CALL_MS: '0',
    MOCK_SCENARIO: JSON.stringify(scenario),
    MOCK_CALLS: callsFile,
    ...extraEnv,
  };
  const out = spawnSync(process.execPath, ['--import', pathToFileURL(stub).href, path.join(ROOT, 'scripts/resolve-work-posters.mjs'), ...args], { cwd: dir, env, encoding: 'utf8' });
  const calls = fs.readFileSync(callsFile, 'utf8').split('\n').filter(Boolean);
  const cache = JSON.parse(fs.readFileSync(path.join(dir, 'src/data/works-poster-cache.json'), 'utf8'));
  const archive = {};
  const archDir = path.join(dir, 'src/data/film-archive');
  if (fs.existsSync(archDir)) for (const f of fs.readdirSync(archDir)) Object.assign(archive, JSON.parse(fs.readFileSync(path.join(archDir, f), 'utf8')));
  fs.rmSync(dir, { recursive: true, force: true });
  return { out, calls, cache, archive };
}

test('resolve-work-posters: tv 우선·movie→tv 폴백·옛 miss 재시도·새 miss 는 건너뛴다', () => {
  const recent = '2026-12-23T00:00:00.000Z';
  const scenario = {
    wanted: [
      { id: 'kobis-1', title: 'TV 드라마 제목', year: 2025, type: '드라마' },
      { id: 'kobis-2', title: '영화 제목', year: 2024, type: '장편' },
      { id: 'kobis-3', title: '미발견', year: 2020, type: '장편' },
      { id: 'kobis-4', title: '옛 미스', year: 2019, type: '장편' },
    ],
    cache: { works: {
      [`${norm('미발견')}:2020`]: { id: 'kobis-3', title: '미발견', year: 2020, poster: '', schema: 2, tried_tv: true, checked_at: recent },
      [`${norm('옛 미스')}:2019`]: { id: 'kobis-4', title: '옛 미스', year: 2019, poster: '', checked_at: recent },
    } },
    tmdb: {
      'search/tv|TV 드라마 제목|2025': { results: [{ id: 900, name: 'TV 드라마 제목', first_air_date: '2025-03-01', poster_path: '/tv.jpg', overview: 'TV 개요', backdrop_path: '/b.jpg', genre_ids: [18] }] },
      'tv/900': { id: 900, name: 'TV 드라마 제목', overview: 'TV 개요', first_air_date: '2025-03-01', poster_path: '/tv.jpg', genres: [{ name: '드라마' }], episode_run_time: [60], number_of_seasons: 1, number_of_episodes: 8, credits: { cast: [], crew: [] } },
      'search/movie|영화 제목|2024': { results: [] },
      'search/movie|영화 제목|': { results: [] },
      'search/tv|영화 제목|2024': { results: [{ id: 901, name: '영화 제목', first_air_date: '2024-05-05', poster_path: '/tv2.jpg' }] },
      'tv/901': { id: 901, name: '영화 제목', overview: '폴백 개요', first_air_date: '2024-05-05', poster_path: '/tv2.jpg', genres: [{ name: '코미디' }], episode_run_time: [30], credits: { cast: [], crew: [] } },
      'search/movie|옛 미스|2019': { results: [] },
      'search/movie|옛 미스|': { results: [] },
      'search/tv|옛 미스|2019': { results: [] },
      'search/tv|옛 미스|': { results: [] },
    },
  };
  const { out, calls, cache, archive } = runResolveWithMock(scenario, { KMDB_API_KEY: '' });
  assert.equal(out.status, 0, out.stderr);
  const plain = calls.map((u) => decodeURIComponent(u.replace(/\+/g, ' ')));

  // tv 우선: 드라마는 movie 를 치지 않는다
  assert.equal(plain.some((u) => u.includes('search/movie') && u.includes('TV 드라마 제목')), false);
  // movie→tv 폴백: 영화 제목은 movie miss 뒤 tv 로 찾는다
  assert.ok(plain.some((u) => u.includes('search/tv') && u.includes('영화 제목')));
  // 새 miss 는 30일 안이라 조회하지 않는다
  assert.equal(plain.some((u) => u.includes('미발견')), false);
  // 옛 miss(schema 1)는 바로 재시도한다
  assert.ok(plain.some((u) => u.includes('search/movie') && u.includes('옛 미스')));
  // KMDb 키가 없으면 KMDb 를 호출하지 않는다
  assert.equal(plain.some((u) => u.includes('koreafilm')), false);

  const tv = cache.works[`${norm('TV 드라마 제목')}:2025`];
  assert.equal(tv.tmdb_type, 'tv');
  assert.equal(tv.type, 'tv');
  assert.equal(tv.poster, 'https://image.tmdb.org/t/p/w500/tv.jpg');
  assert.equal(tv.overview, 'TV 개요');
  assert.equal(tv.backdrop_path, '/b.jpg');
  assert.deepEqual(tv.genre_ids, [18]);
  assert.equal(tv.first_air_date, '2025-03-01');
  assert.equal(tv.release_date, '');
  assert.equal(tv.schema, 2);
  assert.equal(tv.tried_tv, true);
  assert.equal(archive['kobis-1'].tmdb_type, 'tv');
  assert.equal(archive['kobis-1'].runtime, 60);
  assert.equal(archive['kobis-1'].episodes, 8);

  const fallback = cache.works[`${norm('영화 제목')}:2024`];
  assert.equal(fallback.tmdb, 901);
  assert.equal(fallback.tmdb_type, 'tv');
  assert.equal(fallback.tried_tv, true);
  assert.equal(archive['kobis-2'].tmdb_type, 'tv');

  const oldMiss = cache.works[`${norm('옛 미스')}:2019`];
  assert.equal(oldMiss.poster, '');
  assert.equal(oldMiss.schema, 2);
  assert.equal(oldMiss.tried_tv, true);
  assert.equal(cache.works[`${norm('미발견')}:2020`].checked_at, recent);
  assert.equal(cache.schema, 2);
  assert.match(out.stdout, /포스터 확보 2건\(movie 0·tv 2\)/);
  assert.match(out.stdout, /미발견 1건/);
});

test('resolve-work-posters: KMDB_API_KEY 가 있으면 TMDB miss 를 KMDb 로 대체한다', () => {
  const doc = {
    DOCID: 'KMD777', movieId: 'M7', movieSeq: '007', title: '!HS한국 미발견!HE', titleEng: '',
    posters: 'https://kmdb/p.jpg', stlls: 'https://kmdb/s1.jpg|https://kmdb/s2.jpg',
    plots: { plot: [{ plotText: 'KMDb 줄거리' }] }, runtime: '101분', genre: '드라마', repRlsDate: '20230303',
    directors: { director: [{ directorNm: '감독' }] }, actors: { actor: [{ actorNm: '배우' }] },
  };
  const scenario = {
    wanted: [{ id: 'kobis-7', title: '한국 미발견', year: 2023, type: '장편' }],
    kmdb: { '한국 미발견': { Data: [{ Result: [doc] }] } },
    tmdb: {},
  };
  const { out, calls, cache, archive } = runResolveWithMock(scenario, { KMDB_API_KEY: 'kmdb-key' });
  assert.equal(out.status, 0, out.stderr);
  assert.ok(calls.some((u) => u.includes('koreafilm.or.kr')));
  const e = cache.works[`${norm('한국 미발견')}:2023`];
  assert.equal(e.source, 'KMDb');
  assert.equal(e.poster, 'https://kmdb/p.jpg');
  assert.equal(e.overview, 'KMDb 줄거리');
  assert.equal(e.runtime, 101);
  assert.deepEqual(e.genres, ['드라마']);
  assert.deepEqual(e.still_images, ['https://kmdb/s1.jpg', 'https://kmdb/s2.jpg']);
  assert.equal(e.kmdb_id, 'KMD777');
  assert.equal(e.tmdb_type, '');
  assert.equal(e.schema, 2);
  assert.equal(archive['kobis-7']?.source, 'KMDb', out.stdout + out.stderr);
  assert.equal(archive['kobis-7'].kmdb_id, 'KMD777');
  assert.match(out.stdout, /KMDb 대체 1건/);
});

const SAME_TITLE = {
  kobis: { 20200474: { movieNm: '기적', prdtYear: '2020', openDt: '20210915', showTm: '116', nations: [{ nationNm: '한국' }], directors: [{ peopleNm: '이장훈', peopleNmEn: 'LEE Janghoon' }], actors: [] } },
  wrong: { id: 762574, title: '기적', original_title: '기적', original_language: 'ko', release_date: '2020-11-26', runtime: 82, poster_path: '/wrong.jpg', credits: { cast: [], crew: [{ job: 'Director', name: '민병훈' }] } },
  right: { id: 800000, title: '기적', original_title: '기적', original_language: 'ko', release_date: '2021-09-15', runtime: 117, poster_path: '/right.jpg', credits: { cast: [], crew: [{ job: 'Director', name: '이장훈' }] } },
};

test('resolve-work-posters: 동명 작품은 KOBIS 감독과 맞는 쪽만 쓰고, 없으면 비워 둔다', () => {
  const { kobis, wrong, right } = SAME_TITLE;
  const wanted = [{ id: 'kobis-20200474', title: '기적', year: 2020, type: '장편' }];
  const env = { KMDB_API_KEY: '', KOBIS_API_KEY: 'kobis-key' };
  const tmdb = { 'search/movie|기적|2020': { results: [wrong] }, 'movie/762574': wrong, 'movie/800000': right };

  const both = runResolveWithMock({ wanted, kobis, tmdb: { ...tmdb, 'search/movie|기적|': { results: [wrong, right] } } }, env);
  assert.equal(both.out.status, 0, both.out.stderr);
  assert.equal(both.cache.works['기적:2020'].tmdb, 800000);
  assert.deepEqual(both.archive['kobis-20200474'].directors, ['이장훈']);

  const only = runResolveWithMock({ wanted, kobis, tmdb: { ...tmdb, 'search/movie|기적|': { results: [wrong] } } }, env);
  assert.equal(only.cache.works['기적:2020'].poster, '');
  assert.equal(only.archive['kobis-20200474'], undefined);
});

test('resolve-work-posters --reverify: 다른 작품의 포스터를 상세 기록까지 비우고 맞는 매칭은 그대로 둔다', () => {
  const { kobis, wrong, right } = SAME_TITLE;
  const wanted = [{ id: 'kobis-20200474', title: '기적', year: 2020, type: '장편' }];
  const entry = (tmdb) => ({ schema: 2, works: { '기적:2020': { id: 'kobis-20200474', title: '기적', year: 2020, type: 'movie', tmdb, tmdb_type: 'movie', poster: 'https://p/x.jpg', source: 'TMDB', schema: 2, tried_tv: true, checked_at: '2026-12-14T00:00:00.000Z' } } });
  const tmdb = { 'movie/762574': wrong, 'movie/800000': right, 'search/movie|기적': { results: [wrong] } };
  const env = { KMDB_API_KEY: '', KOBIS_API_KEY: 'kobis-key' };

  const bad = runResolveWithMock({ wanted, kobis, tmdb, cache: entry(762574) }, env, ['--reverify']);
  assert.equal(bad.out.status, 0, bad.out.stderr);
  assert.equal(bad.cache.works['기적:2020'].poster, '');
  assert.equal(bad.cache.works['기적:2020'].recheck, true);
  assert.equal('kobis-20200474' in bad.archive, false);

  const good = runResolveWithMock({ wanted, kobis, tmdb, cache: entry(800000) }, env, ['--reverify']);
  assert.deepEqual(good.cache.works, entry(800000).works);
});

// ---------- KMDb 일일 트래픽 가드(일 90건) ----------

test('KMDb 일일 예산은 기본 90건이고 같은 날 합산되며 KST 날짜가 바뀌면 리셋된다', () => {
  assert.equal(KMDB_DAILY_LIMIT, 90);
  const cache = {};
  let now = new Date('2026-12-24T05:00:00Z'); // KST 2026-12-24 14:00
  const budget = createKmdbBudget(cache, { now: () => now });
  assert.equal(budget.limit, 90);
  assert.equal(budget.remaining(), 90);
  for (let i = 0; i < 90; i++) {
    assert.equal(budget.canCall(), true);
    budget.consume();
  }
  assert.equal(budget.canCall(), false); // 90건 도달 → 더 이상 호출 불가
  assert.equal(budget.remaining(), 0);
  assert.deepEqual(cache.kmdb_usage, { date: '2026-12-24', count: 90 });

  // 같은 날 다시 실행해도 이어서 합산된다
  const again = createKmdbBudget(cache, { now: () => now });
  assert.equal(again.canCall(), false);
  assert.equal(again.count(), 90);
  assert.equal(again.consume(1), 91);

  // KST 자정(2026-12-24T15:00Z)이 지나면 카운터가 0 으로 초기화된다
  now = new Date('2026-12-24T15:00:00Z');
  assert.equal(again.canCall(), true);
  assert.equal(again.count(), 0);
  assert.deepEqual(cache.kmdb_usage, { date: '2026-12-25', count: 0 });
  assert.equal(again.consume(2), 2);
  assert.deepEqual(cache.kmdb_usage, { date: '2026-12-25', count: 2 });

  assert.equal(kstDateString(new Date('2026-12-24T14:59:59Z')), '2026-12-24');
  assert.equal(kstDateString(new Date('2026-12-24T15:00:00Z')), '2026-12-25');
  assert.deepEqual(normalizeKmdbUsage({ date: '2000-01-01', count: 89 }, '2026-12-24'), { date: '2026-12-24', count: 0 });
  // 환경변수 한도가 0이면 처음부터 호출하지 않는다
  const zero = createKmdbBudget({}, { limit: 0 });
  assert.equal(zero.canCall(), false);
});

test('resolve-work-posters: KMDb 일일 한도(90건)에 도달한 날에는 KMDb 를 한 번도 호출하지 않는다', () => {
  const today = kstDateString(new Date());
  const doc = {
    DOCID: 'KMD900', movieId: 'M9', movieSeq: '009', title: '!HS한도 초과 영화!HE', titleEng: '',
    posters: 'https://kmdb/limit.jpg', stlls: '', plots: { plot: [{ plotText: '줄거리' }] },
    runtime: '100분', genre: '드라마', repRlsDate: '20230401',
    directors: { director: [{ directorNm: '감독' }] }, actors: { actor: [{ actorNm: '배우' }] },
  };
  const scenario = {
    wanted: [{ id: 'kobis-71', title: '한도 초과 영화', year: 2023, type: '장편' }],
    cache: { schema: 2, works: {}, kmdb_usage: { date: today, count: 90 } },
    kmdb: { '한도 초과 영화': { Data: [{ Result: [doc] }] } },
    tmdb: {},
  };
  const r = runResolveWithMock(scenario, { KMDB_API_KEY: 'kmdb-key' });
  assert.equal(r.out.status, 0, r.out.stderr);
  assert.equal(r.calls.some((u) => u.includes('koreafilm.or.kr')), false, '한도 도달 후 추가 KMDb 호출 0회');
  assert.deepEqual(r.cache.kmdb_usage, { date: today, count: 90 });
  // KMDb 대신 위키백과로 폴백하고, 문서가 없으면 miss 로 남는다
  assert.ok(r.calls.some((u) => u.includes('ko.wikipedia.org/api/rest_v1/page/summary/')));
  const e = r.cache.works[`${norm('한도 초과 영화')}:2023`];
  assert.equal(e.poster, '');
  assert.equal(e.source, undefined);
});

test('resolve-work-posters: KMDb 사용량은 작품 사이에서 합산되어 한도를 넘지 않고, 날짜가 바뀌면 리셋된다', () => {
  const today = kstDateString(new Date());
  const docOf = (title, id) => ({
    DOCID: id, movieId: 'M', movieSeq: '001', title: `!HS${title}!HE`, titleEng: '',
    posters: `https://kmdb/${id}.jpg`, stlls: '', plots: { plot: [{ plotText: '줄거리' }] },
    runtime: '100분', genre: '드라마', repRlsDate: '20230301',
    directors: { director: [] }, actors: { actor: [] },
  });

  // 1) 한도 1건 — 첫 작품만 KMDb, 둘째 작품은 KMDb 를 건너뛰고 위키백과 폴백
  const scenario = {
    wanted: [
      { id: 'kobis-92', title: '첫 영화', year: 2023, type: '장편' },
      { id: 'kobis-93', title: '둘째 영화', year: 2023, type: '장편' },
    ],
    kmdb: {
      '첫 영화': { Data: [{ Result: [docOf('첫 영화', 'KMD-A')] }] },
      '둘째 영화': { Data: [{ Result: [docOf('둘째 영화', 'KMD-B')] }] },
    },
    tmdb: {},
  };
  const limited = runResolveWithMock(scenario, { KMDB_API_KEY: 'kmdb-key', KMDB_DAILY_LIMIT: '1' });
  assert.equal(limited.out.status, 0, limited.out.stderr);
  assert.equal(limited.calls.filter((u) => u.includes('koreafilm.or.kr')).length, 1);
  assert.equal(limited.cache.kmdb_usage.count, 1);
  assert.equal(limited.cache.kmdb_usage.date, today);
  assert.equal(limited.cache.works[`${norm('첫 영화')}:2023`].source, 'KMDb');
  assert.equal(limited.cache.works[`${norm('둘째 영화')}:2023`].poster, '');
  assert.match(limited.out.stdout, /KMDb 일일 한도\(1건\) 도달/);

  // 2) 어제 날짜로 90건을 이미 썼더라도 오늘이면 카운터가 0에서 다시 시작한다
  const yesterday = '2000-01-01';
  const rolled = runResolveWithMock({
    wanted: [{ id: 'kobis-94', title: '새 날 영화', year: 2023, type: '장편' }],
    cache: { schema: 2, works: {}, kmdb_usage: { date: yesterday, count: 90 } },
    kmdb: { '새 날 영화': { Data: [{ Result: [docOf('새 날 영화', 'KMD-C')] }] } },
    tmdb: {},
  }, { KMDB_API_KEY: 'kmdb-key' });
  assert.equal(rolled.out.status, 0, rolled.out.stderr);
  const kmdbCalls = rolled.calls.filter((u) => u.includes('koreafilm.or.kr')).length;
  assert.equal(kmdbCalls, 1);
  assert.deepEqual(rolled.cache.kmdb_usage, { date: today, count: kmdbCalls });
  assert.equal(rolled.cache.works[`${norm('새 날 영화')}:2023`].source, 'KMDb');
});

test('resolve-work-posters: 한국 영화 kmdb_id 보강은 기본 비활성이고 KMDB_ENRICH_ID=1 일 때만 한다', () => {
  const detail = {
    id: 501, title: '한국 영화', original_language: 'ko', overview: '개요', release_date: '2024-01-01',
    poster_path: '/p.jpg', runtime: 100, genres: [{ name: '드라마' }], credits: { cast: [], crew: [] },
  };
  const scenario = {
    wanted: [{ id: 'kobis-95', title: '한국 영화', year: 2024, type: '장편' }],
    kmdb: { '한국 영화': { Data: [{ Result: [{
      DOCID: 'KMD501', movieId: 'M5', movieSeq: '501', title: '!HS한국 영화!HE', titleEng: '',
      posters: 'https://kmdb/p.jpg', stlls: '', plots: { plot: [{ plotText: 'KMDb 줄거리' }] },
      runtime: '100분', genre: '드라마', repRlsDate: '20240101', directors: { director: [] }, actors: { actor: [] },
    }] }] } },
    tmdb: {
      'search/movie|한국 영화|2024': { results: [{ id: 501, title: '한국 영화', release_date: '2024-01-01', poster_path: '/p.jpg' }] },
      'movie/501': detail,
    },
  };

  const off = runResolveWithMock(scenario, { KMDB_API_KEY: 'kmdb-key' });
  assert.equal(off.out.status, 0, off.out.stderr);
  assert.equal(off.calls.some((u) => u.includes('koreafilm.or.kr')), false, '기본값에서는 kmdb_id 보강 호출 0회');
  assert.equal(off.cache.works[`${norm('한국 영화')}:2024`].kmdb_id || '', '');
  assert.match(off.out.stdout, /KMDb ID 보강 비활성/);

  const on = runResolveWithMock(scenario, { KMDB_API_KEY: 'kmdb-key', KMDB_ENRICH_ID: '1' });
  assert.equal(on.out.status, 0, on.out.stderr);
  assert.equal(on.calls.filter((u) => u.includes('koreafilm.or.kr')).length, 1);
  assert.equal(on.cache.works[`${norm('한국 영화')}:2024`].kmdb_id, 'KMD501');
  assert.equal(on.cache.kmdb_usage.count, 1);
});

// ---------- TMDB 429 Retry-After ----------

test('parseRetryAfterMs 는 초·HTTP 날짜를 해석하고 잘못된 값은 null 이다', () => {
  assert.equal(parseRetryAfterMs('3'), 3000);
  assert.equal(parseRetryAfterMs('0'), 0);
  assert.equal(parseRetryAfterMs('Wed, 24 Dec 2026 15:00:00 GMT', Date.parse('2026-12-24T14:59:55Z')), 5000);
  assert.equal(parseRetryAfterMs('soon'), null);
  assert.equal(parseRetryAfterMs(null), null);
  assert.equal(parseRetryAfterMs(''), null);
});

test('tmdbRequest 는 429 에서 Retry-After 헤더를 지키고, 없으면 2s→4s 지수 백오프로 최대 2회 재시도한다', async () => {
  assert.equal(TMDB_MAX_RETRIES, 2);

  // 1) Retry-After 헤더(초) 우선
  const waits = [];
  let n = 0;
  const withHeader = async () => {
    n++;
    if (n === 1) return { ok: false, status: 429, headers: { get: (k) => (String(k).toLowerCase() === 'retry-after' ? '3' : null) } };
    return { ok: true, status: 200, json: async () => ({ ok: 1 }) };
  };
  const body = await tmdbRequest('search/movie', { query: 'x' }, { key: 'k', fetchImpl: withHeader, sleepImpl: async (ms) => { waits.push(ms); } });
  assert.deepEqual(body, { ok: 1 });
  assert.equal(n, 2);
  assert.deepEqual(waits, [3000]);

  // 2) 헤더가 없으면 2s → 4s, 3번째 429 는 포기하고 오류
  const backoff = [];
  let m = 0;
  const always429 = async () => { m++; return { ok: false, status: 429, headers: { get: () => null } }; };
  await assert.rejects(
    () => tmdbRequest('search/movie', { query: 'x' }, { key: 'k', fetchImpl: always429, sleepImpl: async (ms) => { backoff.push(ms); } }),
    /TMDB 429/,
  );
  assert.equal(m, 3); // 최초 1회 + 재시도 2회
  assert.deepEqual(backoff, [2000, 4000]);
});

test('resolve-work-posters: TMDB 429 를 Retry-After 대기 후 재시도해 작품을 찾는다', () => {
  const detail = {
    id: 77, title: '재시도 영화', overview: '재시도 개요', release_date: '2024-06-01', poster_path: '/r.jpg',
    runtime: 110, genres: [{ name: '드라마' }], credits: { cast: [], crew: [] },
  };
  const scenario = {
    wanted: [{ id: 'kobis-96', title: '재시도 영화', year: 2024, type: '장편' }],
    tmdb: {
      'search/movie|재시도 영화|2024': [
        { __status: 429, __headers: { 'retry-after': '0' } },
        { results: [{ id: 77, title: '재시도 영화', release_date: '2024-06-01', poster_path: '/r.jpg' }] },
      ],
      'movie/77': detail,
    },
  };
  const r = runResolveWithMock(scenario, { KMDB_API_KEY: '' });
  assert.equal(r.out.status, 0, r.out.stderr);
  const searchCalls = r.calls.map((u) => decodeURIComponent(u.replace(/\+/g, ' '))).filter((u) => u.includes('search/movie?') && u.includes('재시도 영화'));
  assert.equal(searchCalls.length, 2, '429 후 한 번 재시도');
  assert.match(r.out.stdout, /TMDB 429 — 0ms 후 재시도 \(1\/2\)/);
  const e = r.cache.works[`${norm('재시도 영화')}:2024`];
  assert.equal(e.source, 'TMDB');
  assert.equal(e.poster, 'https://image.tmdb.org/t/p/w500/r.jpg');
  assert.equal(e.overview, '재시도 개요');
});

// ---------- 위키백과 3차 폴백 ----------

const WIKI_FILM = {
  type: 'standard',
  title: '위키 영화',
  description: '2021년 대한민국 영화',
  extract: '《위키 영화》는 2021년 개봉한 대한민국의 영화이다. 감독은 누구이다.',
  thumbnail: { source: 'https://upload.wikimedia.org/wikipedia/commons/thumb/film.jpg' },
  content_urls: { desktop: { page: 'https://ko.wikipedia.org/wiki/위키_영화' } },
};

test('위키백과 요약은 작품 문서만 통과시키고 무관·인물·동음이의 문서는 거부한다', () => {
  assert.equal(isWorkSummary(WIKI_FILM), true);
  assert.equal(isWorkSummary({ description: '2020년 대한민국 드라마', extract: '방영된 드라마' }), true);
  assert.equal(isWorkSummary({ description: '장미과에 속하는 과일', extract: '무관 제목은 장미과에 속하는 과일이다.' }), false);
  assert.equal(isWorkSummary({ description: '대한민국의 배우', extract: '배우이다.' }), false);
  assert.equal(isWorkSummary({ description: '대한민국의 영화 감독', extract: '감독이다.' }), false);
  assert.equal(isWorkSummary({ type: 'disambiguation', description: '동음이의 문서', extract: '' }), false);
  assert.equal(isWorkSummary(null), false);

  // extract 와 썸네일이 모두 있어야 저장한다
  assert.equal(isUsableWorkSummary(WIKI_FILM), true);
  assert.equal(isUsableWorkSummary({ ...WIKI_FILM, thumbnail: undefined }), false);
  assert.equal(isUsableWorkSummary({ ...WIKI_FILM, extract: '  ' }), false);

  // 제목 후보: `<제목> (영화)` 우선, tv 우선 작품은 `(드라마)` 부터
  assert.deepEqual(wikipediaTitleCandidates('한국 영화').slice(0, 3).map((c) => c.title), ['한국 영화 (영화)', '한국 영화 (드라마)', '한국 영화']);
  assert.deepEqual(wikipediaTitleCandidates('한국 드라마', { tvFirst: true }).slice(0, 3).map((c) => c.title), ['한국 드라마 (드라마)', '한국 드라마 (영화)', '한국 드라마']);
  assert.ok(wikipediaTitleCandidates('한국 영화').slice(3).every((c) => c.lang === 'en'));
  assert.deepEqual(wikipediaTitleCandidates(''), []);
});

test('위키백과 요약 문서는 캐시 항목과 film-archive 기록으로 변환된다(extract·thumbnail·출처 URL)', () => {
  const w = { id: 'kobis-97', title: '위키 영화', year: 2021 };
  const e = cacheFromWikipedia(w, WIKI_FILM, { lang: 'ko', now: '2026-12-24T00:00:00.000Z' });
  assert.equal(e.source, 'Wikipedia');
  assert.equal(e.poster, WIKI_FILM.thumbnail.source);
  assert.equal(e.overview, WIKI_FILM.extract);
  assert.equal(e.source_url, 'https://ko.wikipedia.org/wiki/위키_영화');
  assert.equal(e.wiki_lang, 'ko');
  assert.equal(e.tmdb, '');
  assert.equal(e.schema, CACHE_SCHEMA);
  assert.equal(e.tried_tv, true);
  assert.equal(e.type, 'movie');

  const drama = cacheFromWikipedia(w, { ...WIKI_FILM, description: '2021년 대한민국 드라마' }, { lang: 'ko' });
  assert.equal(drama.type, 'tv');

  const r = wikipediaArchiveRecord('kobis-97', WIKI_FILM, { lang: 'ko', now: '2026-12-24T00:00:00.000Z' });
  assert.equal(r.source, 'Wikipedia');
  assert.equal(r.overview, WIKI_FILM.extract);
  assert.equal(r.poster, WIKI_FILM.thumbnail.source);
  assert.equal(r.source_url, 'https://ko.wikipedia.org/wiki/위키_영화');
  assert.equal('vote_average' in r, false);
});

test('위키백과 요약 호출은 명시적 User-Agent 를 보내고 404 는 null 로 끝난다', async () => {
  let seen;
  const fakeFetch = async (url, opts) => { seen = { url, opts }; return { ok: false, status: 404 }; };
  assert.equal(await fetchWikipediaSummary('ko', '없는 영화', fakeFetch), null);
  assert.equal(seen.url, 'https://ko.wikipedia.org/api/rest_v1/page/summary/%EC%97%86%EB%8A%94%20%EC%98%81%ED%99%94');
  assert.match(seen.opts.headers['User-Agent'], /CultureFlow-WorkResolver/);
  const en = await fetchWikipediaSummary('en', 'Some Film', fakeFetch);
  assert.equal(en, null);
  assert.match(seen.url, /^https:\/\/en\.wikipedia\.org\/api\/rest_v1\/page\/summary\/Some%20Film$/);
});

test('resolve-work-posters: KMDb 까지 miss 면 위키백과 폴백 — (영화) 우선, 무관 문서 거부, extract·thumbnail·출처 URL 저장', () => {
  const unrelated = {
    type: 'standard', title: '무관 제목', description: '장미과에 속하는 과일',
    extract: '무관 제목은 장미과에 속하는 과일이다.',
    thumbnail: { source: 'https://upload.wikimedia.org/fruit.jpg' },
    content_urls: { desktop: { page: 'https://ko.wikipedia.org/wiki/무관_제목' } },
  };
  const noThumb = {
    type: 'standard', title: '썸네일 없음', description: '2021년 대한민국 영화',
    extract: '《썸네일 없음》은 2021년 영화이다.',
    content_urls: { desktop: { page: 'https://ko.wikipedia.org/wiki/썸네일_없음' } },
  };
  const scenario = {
    wanted: [
      { id: 'kobis-81', title: '위키 영화', year: 2021, type: '장편' },
      { id: 'kobis-82', title: '무관 제목', year: 2021, type: '장편' },
      { id: 'kobis-83', title: '썸네일 없음', year: 2021, type: '장편' },
    ],
    kmdb: {},
    tmdb: {},
    wiki: {
      'ko:위키 영화 (영화)': WIKI_FILM,
      'ko:무관 제목 (영화)': unrelated,
      'ko:무관 제목 (드라마)': unrelated,
      'ko:썸네일 없음 (영화)': noThumb,
    },
  };
  const r = runResolveWithMock(scenario, { KMDB_API_KEY: 'kmdb-key' });
  assert.equal(r.out.status, 0, r.out.stderr);
  const plain = r.calls.map((u) => decodeURIComponent(u));
  const wikiCalls = plain.filter((u) => u.includes('wikipedia.org/api/rest_v1/page/summary/'));

  // TMDB miss → KMDb 도 시도했지만 miss → 위키백과
  assert.ok(plain.some((u) => u.includes('koreafilm.or.kr')));
  // `<제목> (영화)` 를 먼저 시도하고, 찾으면 `(드라마)`·원제목·영어판은 부르지 않는다
  assert.ok(wikiCalls.some((u) => u.includes('/summary/위키 영화 (영화)')));
  assert.equal(wikiCalls.some((u) => u.includes('/summary/위키 영화 (드라마)')), false);
  assert.equal(wikiCalls.some((u) => u.includes('/summary/위키 영화') && !u.includes('위키 영화 (')), false);
  assert.equal(wikiCalls.some((u) => u.includes('en.wikipedia.org') && u.includes('위키 영화')), false);

  const film = r.cache.works[`${norm('위키 영화')}:2021`];
  assert.equal(film.source, 'Wikipedia');
  assert.equal(film.overview, WIKI_FILM.extract);
  assert.equal(film.poster, WIKI_FILM.thumbnail.source);
  assert.equal(film.source_url, 'https://ko.wikipedia.org/wiki/위키_영화');
  assert.equal(film.wiki_lang, 'ko');
  assert.equal(film.schema, CACHE_SCHEMA);
  assert.equal(r.archive['kobis-81'].source, 'Wikipedia');
  assert.equal(r.archive['kobis-81'].poster, WIKI_FILM.thumbnail.source);
  assert.equal(r.archive['kobis-81'].overview, WIKI_FILM.extract);
  assert.equal(r.archive['kobis-81'].source_url, 'https://ko.wikipedia.org/wiki/위키_영화');

  // 무관 문서·썸네일 없는 문서는 저장하지 않고 miss 로 남긴다
  const bad = r.cache.works[`${norm('무관 제목')}:2021`];
  assert.equal(bad.poster, '');
  assert.equal(bad.source, undefined);
  assert.equal(r.archive['kobis-82'], undefined);
  const noimg = r.cache.works[`${norm('썸네일 없음')}:2021`];
  assert.equal(noimg.poster, '');
  assert.equal(noimg.source, undefined);
  assert.equal(r.archive['kobis-83'], undefined);
  assert.match(r.out.stdout, /위키백과 대체 1건/);
  assert.match(r.out.stdout, /미발견 2건/);
});

// ---------- 백필 우선순위 정렬 ----------

test('orderWanted: year 있는 작품이 연도 없는 중복·불완전 KOBIS 레코드보다 먼저다', () => {
  const list = [
    { id: 'kobis-19828159', title: '괴물', type: '영화' },
    { id: 'kobis-20234114', title: '괴물', year: 2023, type: '영화' },
    { id: 'kobis-20000024', title: '플란다스의 개', year: 2000, type: '장편' },
  ];
  const ordered = orderWanted(list).map((w) => w.id);
  assert.deepEqual(ordered, ['kobis-20234114', 'kobis-20000024', 'kobis-19828159']);
  assert.equal(list[0].id, 'kobis-19828159'); // 입력 배열은 그대로 둔다
  assert.equal(list.length, 3);
});

test('orderWanted: priority 숫자 필드는 연도·슬러그보다 먼저 작용한다(높은 순)', () => {
  const list = [
    { id: 'the-host-2006', title: '괴물', year: 2006, type: '영화' },
    { id: 'kobis-20240001', title: '새 영화', year: 2024, type: '장편' },
    { id: 'kobis-19950002', title: '주요 고전', year: 1995, type: '장편', priority: 900 },
    { id: 'kobis-20190003', title: '덜 주요', year: 2019, type: '장편', priority: 100 },
  ];
  const ordered = orderWanted(list).map((w) => w.id);
  assert.deepEqual(ordered, ['kobis-19950002', 'kobis-20190003', 'the-host-2006', 'kobis-20240001']);
  // 숫자가 아닌 priority 는 무시한다
  assert.equal(wantedRank({ id: 'kobis-1', year: 2020, priority: 'high' }).priority, 0);
  assert.equal(compareWanted({ id: 'a', year: 2020, priority: 5 }, { id: 'b', year: 2020 }), -5);
});

test('orderWanted: credits_count/people_count 가 높은 작품이 먼저다', () => {
  const list = [
    { id: 'kobis-20200001', title: '적은 인물', year: 2020, type: '장편', credits_count: 3 },
    { id: 'kobis-20150004', title: '정보 없음', year: 2015, type: '장편' },
    { id: 'kobis-20100002', title: '많은 인물', year: 2010, type: '장편', credits_count: 120 },
    { id: 'kobis-20050003', title: '사람 수', year: 2005, type: '장편', people_count: 250 },
  ];
  const ordered = orderWanted(list).map((w) => w.id);
  assert.deepEqual(ordered, ['kobis-20050003', 'kobis-20100002', 'kobis-20200001', 'kobis-20150004']);
});

test('orderWanted: 영문 슬러그 ID(the-host-2006·memories-of-murder-2003)가 연도 없는 kobis-* 중복보다 앞선다', () => {
  const list = [
    { id: 'kobis-19828159', title: '괴물', type: '영화' },
    { id: 'kobis-20234114', title: '괴물', type: '영화' },
    { id: 'kobis-20001591', title: '플란다스의 개', type: '영화' },
    { id: 'kobis-20000024', title: '플란다스의 개', year: 2000, type: '장편' },
    { id: 'memories-of-murder-2003', title: '살인의 추억', year: 2003, type: '영화' },
    { id: 'parasite-2019', title: '기생충', year: 2019, type: '영화' },
    { id: 'the-host-2006', title: '괴물', year: 2006, type: '영화' },
  ];
  const ordered = orderWanted(list).map((w) => w.id);
  // 슬러그 작품끼리는 최근 연도 순
  assert.deepEqual(ordered.slice(0, 4), ['parasite-2019', 'the-host-2006', 'memories-of-murder-2003', 'kobis-20000024']);
  assert.ok(ordered.indexOf('the-host-2006') < ordered.indexOf('kobis-19828159'));
  assert.ok(ordered.indexOf('memories-of-murder-2003') < ordered.indexOf('kobis-20234114'));
  // 연도 없는 kobis-* 레코드는 맨 뒤
  assert.deepEqual(ordered.slice(-3), ['kobis-19828159', 'kobis-20234114', 'kobis-20001591']);
  assert.equal(isSlugWorkId('the-host-2006'), true);
  assert.equal(isSlugWorkId('memories-of-murder-2003'), true);
  assert.equal(isSlugWorkId('kobis-20000024'), false);
  assert.equal(isSlugWorkId('kmdb-12345'), false);
  assert.equal(isSlugWorkId(''), false);
});

test('orderWanted: 1990~2026 장편 영화가 먼저, 그다음 최근 연도순이고 단편·범위 밖 연도는 뒤로 간다', () => {
  const list = [
    { id: 'kobis-20240001', title: '단편', year: 2024, type: '단편' },
    { id: 'kobis-20270002', title: '개봉 예정', year: 2027, type: '장편' },
    { id: 'kobis-19900003', title: '90년대', year: 1990, type: '장편' },
    { id: 'kobis-20230004', title: '최근', year: 2023, type: '영화' },
    { id: 'kobis-20050005', title: '중간', year: 2005, type: '장편' },
    { id: 'kobis-19850006', title: '옛날', year: 1985, type: '장편' },
  ];
  const ordered = orderWanted(list).map((w) => w.id);
  assert.deepEqual(ordered, ['kobis-20230004', 'kobis-20050005', 'kobis-19900003', 'kobis-20270002', 'kobis-20240001', 'kobis-19850006']);
  assert.equal(isFeatureFilm({ type: '장편' }), true);
  assert.equal(isFeatureFilm({ type: '영화' }), true);
  assert.equal(isFeatureFilm({ type: '단편' }), false);
  assert.equal(isFeatureFilm({ type: '옴니버스' }), false);
});

test('orderWanted: miss 재시도 건은 신규 미조회 건 뒤로 미루고 각 그룹은 우선순위를 따른다', () => {
  const list = [
    { id: 'kobis-20000024', title: '플란다스의 개', year: 2000, type: '장편' },
    { id: 'memories-of-murder-2003', title: '살인의 추억', year: 2003, type: '영화' },
    { id: 'the-host-2006', title: '괴물', year: 2006, type: '영화' },
    { id: 'kobis-20190009', title: '옛 미스', year: 2019, type: '장편' },
  ];
  const retryIds = new Set(['memories-of-murder-2003', 'kobis-20190009']);
  const ordered = orderWanted(list, { isRetry: (w) => retryIds.has(w.id) }).map((w) => w.id);
  assert.deepEqual(ordered, ['the-host-2006', 'kobis-20000024', 'memories-of-murder-2003', 'kobis-20190009']);
});

test('resolve-work-posters: 우선순위 높은 작품부터 조회하고 miss 재시도 건은 뒤로 미룬다', () => {
  const recent = '2026-12-23T00:00:00.000Z';
  const scenario = {
    wanted: [
      { id: 'kobis-19828159', title: '괴물', type: '영화' },
      { id: 'kobis-20190009', title: '옛 미스', year: 2019, type: '장편' },
      { id: 'the-host-2006', title: '괴물', year: 2006, type: '영화' },
      { id: 'kobis-20001591', title: '플란다스의 개', type: '영화' },
    ],
    cache: { works: {
      [`${norm('옛 미스')}:2019`]: { id: 'kobis-20190009', title: '옛 미스', year: 2019, poster: '', checked_at: recent },
    } },
    tmdb: {},
  };

  // 1건만 조회하면 슬러그 ID + 연도가 있는 the-host-2006(2006) 부터 시작한다
  const first = runResolveWithMock(scenario, { MAX_LOOKUPS: '1', KMDB_API_KEY: '' });
  assert.equal(first.out.status, 0, first.out.stderr);
  const tmdbCalls = (r) => r.calls.map((u) => decodeURIComponent(u.replace(/\+/g, ' '))).filter((u) => u.includes('api.themoviedb.org'));
  const firstCalls = tmdbCalls(first);
  assert.ok(firstCalls.length >= 1);
  assert.ok(firstCalls[0].includes('/search/movie') && firstCalls[0].includes('괴물') && firstCalls[0].includes('year=2006'), firstCalls[0]);
  assert.equal(firstCalls.some((u) => u.includes('옛 미스')), false, 'miss 재시도 건은 신규 우선순위 작품 뒤로 밀린다');
  assert.equal(firstCalls.some((u) => u.includes('플란다스의 개')), false);
  assert.match(first.out.stdout, /우선순위 정렬/);

  // 2건을 조회해도 신규 미조회 건( the-host-2006 → 연도 없는 kobis-* )을 먼저 쓰고 miss 재시도 건에는 닿지 않는다
  const second = runResolveWithMock(scenario, { MAX_LOOKUPS: '2', KMDB_API_KEY: '' });
  const secondCalls = tmdbCalls(second);
  assert.equal(secondCalls.some((u) => u.includes('옛 미스')), false);
  assert.ok(secondCalls.some((u) => u.includes('/search/movie') && u.includes('괴물') && u.includes('year=2006')));
  assert.equal(second.out.status, 0, second.out.stderr);
});

// ---------- works.json 확장 스키마 ----------

const BASE_FIELDS = ['id', 'type', 'title', 'year', 'kobis', 'tmdb', 'director', 'cast', 'poster', 'poster_remote', 'link', 'source'];

test('실데이터 works.json 은 기존 필드를 100% 유지하고 확장 6필드를 모든 작품에 채운다', () => {
  const payload = buildWorksPayload({ root: ROOT, now: new Date('2026-12-24T00:00:00Z') });
  assert.equal(payload.schema, 'culture-works/2');
  assert.ok(payload.count > 2000, `count: ${payload.count}`);
  assert.equal(payload.works.length, payload.count);
  for (const w of payload.works) {
    for (const f of BASE_FIELDS) assert.ok(f in w, `base field ${f} missing in ${w.id}`);
    for (const f of WORK_EXTRA_FIELDS) assert.ok(f in w, `extra field ${f} missing in ${w.id}`);
    assert.equal(typeof w.synopsis, 'string');
    assert.ok(w.runtime === null || (Number.isInteger(w.runtime) && w.runtime > 0), `runtime ${w.runtime} for ${w.id}`);
    assert.ok(Array.isArray(w.genres));
    assert.ok(Array.isArray(w.still_images) && w.still_images.length <= 5);
    assert.ok(['', 'movie', 'tv'].includes(w.tmdb_type));
    assert.equal(typeof w.kmdb_id, 'string');
  }
  assert.equal(payload.with_synopsis, payload.works.filter((w) => w.synopsis).length);
  assert.equal(payload.with_still_images, payload.works.filter((w) => w.still_images.length > 0).length);
});

test('movies.json 78편의 synopsis·runningTime·subGenre·stillImages·tmdbId·kobisCode 가 works.json 으로 흐른다', () => {
  const movies = read('public/data/movies.json');
  const payload = buildWorksPayload({ root: ROOT, now: new Date('2026-12-24T00:00:00Z') });
  const byId = new Map(payload.works.map((w) => [w.id, w]));
  let checked = 0;
  for (const m of movies) {
    const w = byId.get(m.id);
    if (!w) continue;
    checked++;
    assert.equal(w.kobis, m.kobisCode || '');
    assert.equal(w.tmdb, m.tmdbId || '');
    if (m.synopsis || m.description) assert.equal(w.synopsis, m.synopsis || m.description, `synopsis for ${m.title}`);
    if (m.runningTime) assert.equal(w.runtime, parseRuntime(m.runningTime), `runtime for ${m.title}`);
    if (m.subGenre) assert.deepEqual(w.genres, splitGenres(m.subGenre), `genres for ${m.title}`);
    if (m.stillImages && m.stillImages.length) assert.deepEqual(w.still_images, m.stillImages.slice(0, 5), `stills for ${m.title}`);
    assert.equal(w.tmdb_type, m.tmdbId ? 'movie' : '');
  }
  assert.ok(checked >= 78, `movies in works.json: ${checked} (movies.json ${movies.length})`);
  const withSyn = [...byId.values()].filter((w) => w.source === 'Culture Flow·KOBIS·TMDB' && w.synopsis).length;
  assert.equal(withSyn, movies.filter((m) => m.synopsis || m.description).length);
});

test('buildWorksPayload 는 영화·TV·KMDb 캐시와 film-archive 상세를 확장 필드로 병합한다', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'culture-works-'));
  try {
    fs.mkdirSync(path.join(dir, 'public/data'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'src/data/film-archive'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'public/data/movies.json'), JSON.stringify([{
      id: 'movie_fixture', title: '픽스처 영화', kobisCode: '20260001', tmdbId: 123, productionYear: '2026',
      director: '감독', cast: [{ name: '배우' }], runningTime: '128분', subGenre: '드라마, 액션',
      synopsis: '영화 줄거리', description: '설명', stillImages: ['https://img/1.jpg', 'https://img/2.jpg'],
      poster: 'https://img/poster.jpg', link: 'https://link', source: 'movie',
    }]));
    fs.writeFileSync(path.join(dir, 'public/data/performances.json'), JSON.stringify([{
      id: 'perf_1', title: '픽스처 공연', genre: 'musical', productionYear: '2026', cast: ['가수'],
      synopsis: '공연 줄거리', runningTime: '1시간 40분', subGenre: '뮤지컬', posterUrl: 'https://img/perf.jpg', link: 'https://link2', source: 'kopis',
    }]));
    fs.writeFileSync(path.join(dir, 'src/data/works-poster-cache.json'), JSON.stringify({ schema: 2, works: {
      '픽스처드라마:2025': {
        id: 'kobis-20250002', title: '픽스처 드라마', year: 2025, type: 'tv', tmdb: 456, tmdb_type: 'tv',
        poster: 'https://image.tmdb.org/t/p/w500/p.jpg', overview: '캐시 개요', backdrop_path: '/b.jpg', genre_ids: [18],
        first_air_date: '2025-01-01', source: 'TMDB', schema: 2, tried_tv: true, checked_at: '2026-12-24T00:00:00.000Z',
      },
      '픽스처kmdb:2023': {
        id: 'kobis-20230003', title: '픽스처 kmdb', year: 2023, type: 'movie', tmdb: '', tmdb_type: '',
        poster: 'https://kmdb/p.jpg', overview: 'KMDb 줄거리', runtime: 113, genres: ['드라마', '액션'],
        still_images: ['https://kmdb/s1.jpg'], kmdb_id: 'KMD9', source: 'KMDb', schema: 2, tried_tv: true, checked_at: '2026-12-24T00:00:00.000Z',
      },
    } }));
    const shard = shardOf('kobis-20250002');
    fs.writeFileSync(path.join(dir, `src/data/film-archive/${String(shard).padStart(2, '0')}.json`), JSON.stringify({
      'kobis-20250002': {
        id: 'kobis-20250002', tmdb: 456, title: '픽스처 드라마', overview: '상세 개요', runtime: 60, release: '2025-01-01',
        genres: ['드라마'], stills: ['https://image.tmdb.org/t/p/w780/s1.jpg', 'https://image.tmdb.org/t/p/w780/s2.jpg'],
        backdrop: 'https://image.tmdb.org/t/p/w1280/b.jpg', tmdb_type: 'tv', poster: 'https://image.tmdb.org/t/p/w780/p.jpg',
      },
    }));

    const payload = buildWorksPayload({ root: dir, now: new Date('2026-12-24T00:00:00Z') });
    const byId = new Map(payload.works.map((w) => [w.id, w]));

    const movie = byId.get('movie_fixture');
    assert.equal(movie.synopsis, '영화 줄거리');
    assert.equal(movie.runtime, 128);
    assert.deepEqual(movie.genres, ['드라마', '액션']);
    assert.deepEqual(movie.still_images, ['https://img/1.jpg', 'https://img/2.jpg']);
    assert.equal(movie.tmdb_type, 'movie');
    assert.equal(movie.kmdb_id, '');
    assert.equal(movie.kobis, '20260001');
    assert.equal(movie.tmdb, 123);
    assert.equal(movie.poster, 'https://img/poster.jpg');

    const perf = byId.get('perf_1');
    assert.equal(perf.synopsis, '공연 줄거리');
    assert.equal(perf.runtime, 100);
    assert.deepEqual(perf.genres, ['뮤지컬']);
    assert.equal(perf.tmdb_type, '');

    const tv = byId.get('kobis-20250002');
    assert.equal(tv.type, 'tv');
    assert.equal(tv.tmdb_type, 'tv');
    assert.equal(tv.synopsis, '캐시 개요');
    assert.equal(tv.runtime, 60);
    assert.deepEqual(tv.genres, ['드라마']);
    assert.deepEqual(tv.still_images, ['https://image.tmdb.org/t/p/w780/s1.jpg', 'https://image.tmdb.org/t/p/w780/s2.jpg', 'https://image.tmdb.org/t/p/w780/b.jpg']);
    assert.equal(tv.poster, 'https://image.tmdb.org/t/p/w500/p.jpg');

    const kmdb = byId.get('kobis-20230003');
    assert.equal(kmdb.synopsis, 'KMDb 줄거리');
    assert.equal(kmdb.runtime, 113);
    assert.deepEqual(kmdb.genres, ['드라마', '액션']);
    assert.deepEqual(kmdb.still_images, ['https://kmdb/s1.jpg']);
    assert.equal(kmdb.tmdb_type, '');
    assert.equal(kmdb.kmdb_id, 'KMD9');
    assert.equal(payload.with_kmdb, 1);
    assert.equal(payload.with_still_images, 3);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
