#!/usr/bin/env node
/**
 * 작품 원장(works registry) 발행 — Culture Flow 가 작품·포스터의 수직 소유자입니다.
 *
 * 입력 : public/data/movies.json, public/data/performances.json,
 *        src/data/works-poster-cache.json (resolve-work-posters.mjs 가 채우는 요청 작품 포스터)
 * 출력 : public/data/works.json  — 렛츠피플·뉴스보드가 소비하는 공개 계약
 *
 * 실측 수치만 기록합니다(RULE #75). 외부 의존성 없음(node 22).
 */
import fs from 'node:fs';
import path from 'node:path';
import { norm } from './lib/work-norm.mjs';

const ROOT = process.cwd();
const SITE = process.env.CULTURE_SITE_URL || 'https://pyw31337.github.io/culture';
const read = (p, fb) => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8')); } catch { return fb; } };
const list = (d) => (Array.isArray(d) ? d : d?.items || d?.performances || []);

const names = (arr) => (arr || []).map((c) => (typeof c === 'string' ? c : c?.name)).filter(Boolean);
const absUrl = (u) => {
  if (!u) return '';
  if (/^https?:\/\//.test(u)) return u;
  if (u.startsWith('/')) return SITE + u;
  return '';
};
const yearOf = (x) => Number(String(x.productionYear || x.year || '').slice(0, 4)) || Number(String(x.dateRaw || x.date || '').slice(0, 4)) || null;

function posterOf(x) {
  const local = absUrl(x.image && x.image.startsWith('/images/posters') ? x.image : '');
  const remote = [x.posterUrl, x.backupPoster, x.poster, x.image].map(absUrl).find((u) => u && !/placehold\.co|fallback/i.test(u)) || '';
  return { poster: local || remote, poster_remote: remote !== local ? remote : '' };
}

const works = new Map();
const put = (w) => {
  const key = `${w.type}:${norm(w.title)}:${w.year || ''}`;
  if (!works.has(key)) works.set(key, w);
};

for (const m of list(read('public/data/movies.json', []))) {
  const p = posterOf(m);
  put({ id: m.id, type: 'movie', title: m.title, year: yearOf(m), kobis: m.kobisCode || '', tmdb: m.tmdbId || '',
    director: m.director || '', cast: names(m.cast), ...p, link: m.link || '', source: 'Culture Flow·KOBIS·TMDB' });
}
for (const x of list(read('public/data/performances.json', []))) {
  const cast = names(x.cast);
  if (!x.title || !cast.length) continue; // 출연진이 있는 공연·전시만 작품 원장에 올립니다
  const p = posterOf(x);
  put({ id: x.id, type: x.genre || 'performance', title: x.title, year: yearOf(x), kobis: '', tmdb: '',
    director: x.director || '', cast, ...p, link: x.link || '', source: x.source || 'Culture Flow' });
}

// 요청 작품(렛츠피플 작품 원장) 포스터 캐시
const cache = read('src/data/works-poster-cache.json', { works: {} }).works || {};
for (const [key, c] of Object.entries(cache)) {
  if (!c?.poster) continue;
  put({ id: c.id || `req_${key}`, type: c.type || 'movie', title: c.title, year: c.year || null, kobis: c.kobis || '', tmdb: c.tmdb || '',
    director: c.director || '', cast: c.cast || [], poster: c.poster, poster_remote: '', link: c.link || '', source: c.source || 'TMDB' });
}

const out = [...works.values()].sort((a, b) => (b.year || 0) - (a.year || 0) || a.title.localeCompare(b.title, 'ko'));
const withPoster = out.filter((w) => w.poster).length;
const payload = {
  schema: 'culture-works/1',
  owner: 'culture-flow',
  generated_at: new Date().toISOString(),
  site: SITE,
  count: out.length,
  with_poster: withPoster,
  poster_coverage: out.length ? Number((withPoster / out.length).toFixed(4)) : 0,
  works: out,
};
// 작품 상세(줄거리·예고편·출연진): src/data/film-archive → public/data/film-archive (렛츠피플 작품 페이지가 읽음)
const archSrc = path.join(ROOT, 'src/data/film-archive');
if (fs.existsSync(archSrc)) {
  const dest = path.join(ROOT, 'public/data/film-archive');
  fs.mkdirSync(dest, { recursive: true });
  let n = 0;
  for (const f of fs.readdirSync(archSrc).filter((x) => x.endsWith('.json'))) { fs.copyFileSync(path.join(archSrc, f), path.join(dest, f)); n++; }
  // 포스터 색인(id → TMDB 경로): 인물 페이지 등이 상세 샤드를 모두 받지 않고 포스터만 붙이도록
  const posters = {};
  for (const f of fs.readdirSync(archSrc).filter((x) => x.endsWith('.json'))) {
    for (const [id, r] of Object.entries(JSON.parse(fs.readFileSync(path.join(archSrc, f), 'utf8')))) {
      if (r.poster) posters[id] = r.poster.replace('https://image.tmdb.org/t/p/w780', '');
    }
  }
  fs.writeFileSync(path.join(dest, 'posters.json'), JSON.stringify({ schema: 'film-posters/1', base: 'https://image.tmdb.org/t/p/', sizes: { thumb: 'w342', large: 'w780', original: 'original' }, count: Object.keys(posters).length, p: posters }));
  console.log(`film-archive: ${n}개 파일 · 포스터 색인 ${Object.keys(posters).length}건 발행`);
}
fs.mkdirSync(path.join(ROOT, 'public/data'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'public/data/works.json'), JSON.stringify(payload));
console.log(`works.json: ${out.length}건 (포스터 ${withPoster}건, ${(payload.poster_coverage * 100).toFixed(1)}%)`);
