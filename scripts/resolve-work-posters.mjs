#!/usr/bin/env node
/**
 * 요청 작품 수집기 — 렛츠피플(작품 원장)이 공개한 작품 목록 중 Culture Flow 원장에 없는 작품을 TMDB 에서 찾아
 *  ① src/data/works-poster-cache.json  (포스터 원장용 한 줄 요약)
 *  ② src/data/film-archive/<NN>.json   (줄거리·예고편·출연진·스틸 등 작품 상세 — 렛츠피플 작품 페이지가 읽음)
 * 에 누적합니다. 작품·포스터의 소유자는 Culture Flow 이고 렛츠피플은 가져다 씁니다.
 *
 * - 체크포인트: 캐시에 있는 작품(성공·miss 모두)은 다시 조회하지 않습니다(miss 는 30일 뒤 재시도). 상세가 아직 없는 기존 성공분은 상세만 채웁니다.
 * - Rate limit: 호출 사이 120ms, 1회 실행당 MAX_LOOKUPS(기본 600)건.
 * - 연도 허용: 같은 제목이면 개봉연도 차이 ±1년까지 같은 작품으로 봅니다(KOBIS 제작연도와 TMDB 개봉연도가 다른 경우).
 * - 키는 환경변수 TMDB_API_KEY 에서만 읽습니다. 사진·포스터는 TMDB 이미지 CDN 주소(원본 w780/original 경로)만 적고 파일은 내려받지 않습니다.
 *   (자체 WebP 보관은 docs/FILM_ARCHIVE.md 의 2단계)
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { norm } from './lib/work-norm.mjs';

const ROOT = process.cwd();
const KEY = process.env.TMDB_API_KEY;
const WANTED_URL = process.env.WORKS_WANTED_URL || 'https://pyw31337.github.io/people/data/works/catalog.json';
const MAX = Number(process.env.MAX_LOOKUPS || 600);
const CACHE = path.join(ROOT, 'src/data/works-poster-cache.json');
const ARCHIVE_DIR = path.join(ROOT, 'src/data/film-archive');
const SHARDS = 64;
const IMG = 'https://image.tmdb.org/t/p/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const RETRY_MS = 30 * 864e5;

export const shardOf = (id) => parseInt(crypto.createHash('sha1').update(String(id)).digest('hex').slice(0, 8), 16) % SHARDS;
const shardFile = (n) => path.join(ARCHIVE_DIR, String(n).padStart(2, '0') + '.json');

/** TMDB 상세 응답 → 작품 상세 기록. 평점·순위는 담지 않는다(중립). */
export function archiveRecord(id, d, now = new Date().toISOString()) {
  const trailers = (d.videos?.results || []).filter((v) => v.site === 'YouTube' && /Trailer|Teaser/.test(v.type))
    .sort((a, b) => (b.iso_639_1 === 'ko') - (a.iso_639_1 === 'ko') || (b.official === true) - (a.official === true))
    .slice(0, 2).map((v) => ({ site: 'YouTube', key: v.key, name: v.name, type: v.type, lang: v.iso_639_1 || '' }));
  const crew = d.credits?.crew || [];
  const pick = (job) => crew.filter((c) => c.job === job).slice(0, 3).map((c) => c.name);
  return {
    id, tmdb: d.id, title: d.title, original_title: d.original_title, tagline: d.tagline || '', overview: d.overview || '',
    runtime: d.runtime || 0, release: d.release_date || '', genres: (d.genres || []).map((g) => g.name),
    poster: d.poster_path ? `${IMG}w780${d.poster_path}` : '', poster_large: d.poster_path ? `${IMG}original${d.poster_path}` : '',
    backdrop: d.backdrop_path ? `${IMG}w1280${d.backdrop_path}` : '',
    stills: (d.images?.backdrops || []).slice(0, 8).map((b) => `${IMG}w780${b.file_path}`),
    trailers,
    cast: (d.credits?.cast || []).slice(0, 14).map((c) => ({ name: c.name, character: c.character || '', photo: c.profile_path ? `${IMG}w185${c.profile_path}` : '' })),
    directors: pick('Director'), writers: [...new Set([...pick('Screenplay'), ...pick('Writer')])].slice(0, 3),
    source: 'TMDB', checked_at: now,
  };
}

/** 제목이 같고 연도 차이가 ±1 이내인 결과를 우선, 없으면 연도 없이 제목이 같은 첫 결과. */
export function pickResult(results, title, year) {
  const withPoster = (results || []).filter((x) => x.poster_path);
  const same = withPoster.filter((x) => norm(x.title) === norm(title) || norm(x.original_title) === norm(title));
  const near = (x) => !year || !x.release_date || Math.abs(Number(x.release_date.slice(0, 4)) - year) <= 1;
  return same.find(near) || withPoster.find((x) => near(x) && (!year || x.release_date));
}

async function tmdb(pathname, params) {
  const q = new URLSearchParams({ api_key: KEY, language: 'ko-KR', ...params });
  const r = await fetch(`https://api.themoviedb.org/3/${pathname}?${q}`);
  if (!r.ok) throw new Error(`TMDB ${r.status}`);
  return r.json();
}

async function main() {
  if (!KEY) { console.log('TMDB_API_KEY 없음 — 요청 작품 수집을 건너뜁니다'); return; }
  const cache = (() => { try { return JSON.parse(fs.readFileSync(CACHE, 'utf8')); } catch { return { works: {} }; } })();
  cache.works ||= {};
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

  let looked = 0, found = 0, miss = 0, filled = 0;
  for (const w of wanted) {
    if (looked >= MAX) break;
    const title = w.title || w.title_ko; const year = Number(w.year) || null;
    if (!title || !w.id) continue;
    const key = `${norm(title)}:${year || ''}`;
    const prior = cache.works[key];
    const rec = load(shardOf(w.id))[w.id];
    if (have.has(key)) continue;
    try {
      if (prior?.tmdb && !rec) {          // 포스터는 있는데 상세가 없는 기존 성공분: 상세만 채운다
        looked++;
        load(shardOf(w.id))[w.id] = archiveRecord(w.id, await tmdb(`movie/${prior.tmdb}`, { append_to_response: 'videos,credits,images', include_image_language: 'ko,en,null', include_video_language: 'ko,en,null' }));
        filled++; await sleep(120); continue;
      }
      if (prior && (prior.poster || Date.now() - Date.parse(prior.checked_at || 0) < RETRY_MS)) continue;
      looked++;
      const params = { query: title }; if (year) params.year = String(year);
      let j = await tmdb('search/movie', params);
      let hit = pickResult(j.results, title, year);
      if (!hit && year) { delete params.year; j = await tmdb('search/movie', params); hit = pickResult(j.results, title, year); await sleep(120); }
      if (hit) {
        found++;
        const detail = await tmdb(`movie/${hit.id}`, { append_to_response: 'videos,credits,images', include_image_language: 'ko,en,null', include_video_language: 'ko,en,null' });
        load(shardOf(w.id))[w.id] = archiveRecord(w.id, detail);
        cache.works[key] = { id: w.id, title, year, type: 'movie', tmdb: hit.id, poster: `${IMG}w500${hit.poster_path}`, source: 'TMDB', checked_at: new Date().toISOString() };
      } else {
        miss++;
        cache.works[key] = { id: w.id, title, year, poster: '', checked_at: new Date().toISOString() };
      }
    } catch (e) { console.log(`조회 실패 ${title}: ${e.message}`); }
    await sleep(120);
  }
  for (const [n, rows] of shards) fs.writeFileSync(shardFile(n), JSON.stringify(rows));
  fs.writeFileSync(CACHE, JSON.stringify(cache, null, 1));
  console.log(`요청 ${wanted.length}건 중 조회 ${looked}건 · 포스터 확보 ${found}건 · 상세 보충 ${filled}건 · 미발견 ${miss}건`);
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
