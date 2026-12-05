#!/usr/bin/env node
/**
 * 요청 작품 포스터 수집기 — 렛츠피플(작품 원장)이 공개한 작품 목록 중
 * Culture Flow 원장에 포스터가 없는 작품을 TMDB 에서 찾아 src/data/works-poster-cache.json 에 누적합니다.
 *
 * - 체크포인트: 캐시에 이미 있는 작품(성공·miss 모두)은 다시 조회하지 않습니다(miss 는 30일 뒤 재시도).
 * - Rate limit: 호출 사이 260ms, 1회 실행당 MAX_LOOKUPS(기본 200)건.
 * - 키는 환경변수 TMDB_API_KEY 에서만 읽습니다.
 */
import fs from 'node:fs';
import path from 'node:path';
import { norm } from './lib/work-norm.mjs';

const ROOT = process.cwd();
const KEY = process.env.TMDB_API_KEY;
const WANTED_URL = process.env.WORKS_WANTED_URL || 'https://pyw31337.github.io/people/data/works/catalog.json';
const MAX = Number(process.env.MAX_LOOKUPS || 200);
const CACHE = path.join(ROOT, 'src/data/works-poster-cache.json');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const RETRY_MS = 30 * 864e5;

if (!KEY) { console.log('TMDB_API_KEY 없음 — 요청 작품 포스터 수집을 건너뜁니다'); process.exit(0); }

const cache = (() => { try { return JSON.parse(fs.readFileSync(CACHE, 'utf8')); } catch { return { works: {} }; } })();
cache.works ||= {};
const registry = (() => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'public/data/works.json'), 'utf8')).works; } catch { return []; } })();
const have = new Set(registry.filter((w) => w.poster).map((w) => `${norm(w.title)}:${w.year || ''}`));

let wanted = [];
try {
  const res = await fetch(WANTED_URL);
  if (!res.ok) throw new Error(res.status);
  wanted = await res.json();
} catch (e) { console.log(`요청 작품 목록을 가져오지 못했습니다(${e.message}) — 종료`); process.exit(0); }

let looked = 0, found = 0, miss = 0;
for (const w of wanted) {
  if (looked >= MAX) break;
  const title = w.title || w.title_ko; const year = Number(w.year) || null;
  if (!title) continue;
  const key = `${norm(title)}:${year || ''}`;
  const prior = cache.works[key];
  if (have.has(key) || (prior && (prior.poster || Date.now() - Date.parse(prior.checked_at || 0) < RETRY_MS))) continue;
  looked++;
  try {
    const q = new URLSearchParams({ api_key: KEY, query: title, language: 'ko-KR' });
    if (year) q.set('year', String(year));
    const r = await fetch(`https://api.themoviedb.org/3/search/movie?${q}`);
    const j = r.ok ? await r.json() : { results: [] };
    const hit = (j.results || []).find((x) => x.poster_path && norm(x.title) === norm(title)) || (j.results || []).find((x) => x.poster_path);
    if (hit) {
      found++;
      cache.works[key] = { id: w.id, title, year, type: 'movie', tmdb: hit.id, poster: `https://image.tmdb.org/t/p/w500${hit.poster_path}`, source: 'TMDB', checked_at: new Date().toISOString() };
    } else {
      miss++;
      cache.works[key] = { id: w.id, title, year, poster: '', checked_at: new Date().toISOString() };
    }
  } catch (e) { console.log(`조회 실패 ${title}: ${e.message}`); }
  await sleep(260);
}
fs.writeFileSync(CACHE, JSON.stringify(cache, null, 1));
console.log(`요청 ${wanted.length}건 중 조회 ${looked}건 · 포스터 확보 ${found}건 · 미발견 ${miss}건`);
