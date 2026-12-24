#!/usr/bin/env node
/**
 * 작품 원장(works registry) 발행 — Culture Flow 가 작품·포스터의 수직 소유자입니다.
 *
 * 입력 : public/data/movies.json, public/data/performances.json,
 *        src/data/works-poster-cache.json (resolve-work-posters.mjs 가 채우는 요청 작품 포스터·메타),
 *        src/data/film-archive/<NN>.json (작품 상세 샤드 — 줄거리·스틸·장르 등)
 * 출력 : public/data/works.json  — 렛츠피플·뉴스보드가 소비하는 공개 계약
 *        public/data/film-archive/*.json, posters.json — 작품 상세·포스터 색인
 *
 * 스키마 culture-works/2: 기존 필드(id,type,title,year,kobis,tmdb,director,cast,poster,poster_remote,link,source)를
 * 그대로 유지하고 확장 6필드(synopsis, runtime, genres, still_images, tmdb_type, kmdb_id)를 더합니다.
 * 실측 수치만 기록합니다(RULE #75). 외부 의존성 없음(node 22).
 */
import fs from 'node:fs';
import path from 'node:path';
import { norm } from './lib/work-norm.mjs';
import { WORK_EXTRA_FIELDS, normalizeImages, parseRuntime, splitGenres, workExtras } from './lib/work-schema.mjs';

const ROOT = process.cwd();
const SITE = process.env.CULTURE_SITE_URL || 'https://pyw31337.github.io/culture';
const read = (root, p, fb) => { try { return JSON.parse(fs.readFileSync(path.join(root, p), 'utf8')); } catch { return fb; } };
const list = (d) => (Array.isArray(d) ? d : d?.items || d?.performances || []);

const names = (arr) => (arr || []).map((c) => (typeof c === 'string' ? c : c?.name)).filter(Boolean);
const absUrl = (u, site) => {
  if (!u) return '';
  if (/^https?:\/\//.test(u)) return u;
  if (u.startsWith('/')) return site + u;
  return '';
};
const yearOf = (x) => Number(String(x.productionYear || x.year || '').slice(0, 4)) || Number(String(x.dateRaw || x.date || '').slice(0, 4)) || null;

function posterOf(x, site) {
  const local = absUrl(x.image && x.image.startsWith('/images/posters') ? x.image : '', site);
  const remote = [x.posterUrl, x.backupPoster, x.poster, x.image].map((u) => absUrl(u, site)).find((u) => u && !/placehold\.co|fallback/i.test(u)) || '';
  return { poster: local || remote, poster_remote: remote !== local ? remote : '' };
}

/** src/data/film-archive/*.json 전체를 id → 기록 하나로 합쳐 읽는다. */
export function loadFilmArchive(root = ROOT) {
  const dir = path.join(root, 'src/data/film-archive');
  const byId = {};
  if (!fs.existsSync(dir)) return byId;
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.json'))) {
    try { Object.assign(byId, JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))); } catch { /* 깨진 샤드는 건너뛴다 */ }
  }
  return byId;
}

export function buildWorksPayload({ root = ROOT, site = SITE, now = new Date() } = {}) {
  const movies = list(read(root, 'public/data/movies.json', []));
  const performances = list(read(root, 'public/data/performances.json', []));
  const cache = read(root, 'src/data/works-poster-cache.json', { works: {} }).works || {};
  const archive = loadFilmArchive(root);

  const works = new Map();
  const put = (w) => {
    const key = `${w.type}:${norm(w.title)}:${w.year || ''}`;
    if (!works.has(key)) works.set(key, w);
  };

  for (const m of movies) {
    const p = posterOf(m, site);
    const year = yearOf(m);
    const rec = m.kobisCode ? archive[`kobis-${m.kobisCode}`] : null;
    const cat = cache[`${norm(m.title)}:${year || ''}`] || null;
    const genres = splitGenres(m.subGenre);
    put({
      id: m.id, type: 'movie', title: m.title, year, kobis: m.kobisCode || '', tmdb: m.tmdbId || '',
      director: m.director || '', cast: names(m.cast), ...p, link: m.link || '', source: 'Culture Flow·KOBIS·TMDB',
      ...workExtras({
        synopsis: m.synopsis || m.description || rec?.overview || cat?.overview || '',
        runtime: parseRuntime(m.runningTime) ?? rec?.runtime ?? cat?.runtime ?? null,
        genres: genres.length ? genres : splitGenres(rec?.genres?.length ? rec.genres : cat?.genres),
        still_images: normalizeImages([...(m.stillImages || []), ...(rec?.stills || []), rec?.backdrop, cat?.backdrop_path ? `https://image.tmdb.org/t/p/w780${cat.backdrop_path}` : '']),
        tmdb_type: m.tmdbId ? 'movie' : (rec?.tmdb_type || cat?.tmdb_type || ''),
        kmdb_id: rec?.kmdb_id || cat?.kmdb_id || '',
      }),
    });
  }
  for (const x of performances) {
    const cast = names(x.cast);
    if (!x.title || !cast.length) continue; // 출연진이 있는 공연·전시만 작품 원장에 올립니다
    const p = posterOf(x, site);
    put({
      id: x.id, type: x.genre || 'performance', title: x.title, year: yearOf(x), kobis: '', tmdb: '',
      director: x.director || '', cast, ...p, link: x.link || '', source: x.source || 'Culture Flow',
      ...workExtras({
        synopsis: x.synopsis || x.description || '',
        runtime: parseRuntime(x.runningTime),
        genres: splitGenres(x.subGenre),
        still_images: normalizeImages(x.stillImages || x.stills || []),
        tmdb_type: '',
        kmdb_id: '',
      }),
    });
  }

  // 요청 작품(렛츠피플 작품 원장) 포스터·메타 캐시 + film-archive 상세 병합
  for (const [key, c] of Object.entries(cache)) {
    if (!c?.poster) continue;
    const rec = c.id ? archive[c.id] : null;
    const tmdbType = c.tmdb_type === 'tv' || c.tmdb_type === 'movie'
      ? c.tmdb_type
      : (rec?.tmdb_type || (c.tmdb ? 'movie' : ''));
    const genres = splitGenres(c.genres);
    const stills = [
      ...(Array.isArray(c.still_images) ? c.still_images : []),
      ...(rec?.stills || []),
      c.backdrop_path ? `https://image.tmdb.org/t/p/w780${c.backdrop_path}` : '',
      rec?.backdrop || '',
    ];
    put({
      id: c.id || `req_${key}`, type: c.type || 'movie', title: c.title, year: c.year || null, kobis: c.kobis || '', tmdb: c.tmdb || '',
      director: c.director || '', cast: c.cast || [], poster: c.poster, poster_remote: '', link: c.link || '', source: c.source || 'TMDB',
      ...workExtras({
        synopsis: c.overview || rec?.overview || '',
        runtime: c.runtime ?? rec?.runtime ?? null,
        genres: genres.length ? genres : splitGenres(rec?.genres),
        still_images: normalizeImages(stills),
        tmdb_type: tmdbType,
        kmdb_id: c.kmdb_id || rec?.kmdb_id || '',
      }),
    });
  }

  const out = [...works.values()].sort((a, b) => (b.year || 0) - (a.year || 0) || a.title.localeCompare(b.title, 'ko'));
  const count = (fn) => out.filter(fn).length;
  const withPoster = count((w) => w.poster);
  return {
    schema: 'culture-works/2',
    owner: 'culture-flow',
    generated_at: now.toISOString(),
    site,
    count: out.length,
    with_poster: withPoster,
    poster_coverage: out.length ? Number((withPoster / out.length).toFixed(4)) : 0,
    with_synopsis: count((w) => Boolean(w.synopsis)),
    with_runtime: count((w) => w.runtime != null),
    with_still_images: count((w) => w.still_images.length > 0),
    with_kmdb: count((w) => Boolean(w.kmdb_id)),
    extra_fields: WORK_EXTRA_FIELDS,
    works: out,
  };
}

/** src/data/film-archive → public/data/film-archive 복사 + posters.json 색인 발행 */
export function emitFilmArchive(root = ROOT) {
  const archSrc = path.join(root, 'src/data/film-archive');
  if (!fs.existsSync(archSrc)) return null;
  const dest = path.join(root, 'public/data/film-archive');
  fs.mkdirSync(dest, { recursive: true });
  let n = 0;
  const files = fs.readdirSync(archSrc).filter((x) => x.endsWith('.json'));
  for (const f of files) { fs.copyFileSync(path.join(archSrc, f), path.join(dest, f)); n++; }
  // 포스터 색인(id → TMDB 경로): 인물 페이지 등이 상세 샤드를 모두 받지 않고 포스터만 붙이도록
  const posters = {};
  for (const f of files) {
    for (const [id, r] of Object.entries(JSON.parse(fs.readFileSync(path.join(archSrc, f), 'utf8')))) {
      if (r.poster) posters[id] = r.poster.replace('https://image.tmdb.org/t/p/w780', '');
    }
  }
  fs.writeFileSync(path.join(dest, 'posters.json'), JSON.stringify({ schema: 'film-posters/1', base: 'https://image.tmdb.org/t/p/', sizes: { thumb: 'w342', large: 'w780', original: 'original' }, count: Object.keys(posters).length, p: posters }));
  return { files: n, posters: Object.keys(posters).length };
}

function main() {
  const payload = buildWorksPayload();
  fs.mkdirSync(path.join(ROOT, 'public/data'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'public/data/works.json'), JSON.stringify(payload));
  const arch = emitFilmArchive();
  if (arch) console.log(`film-archive: ${arch.files}개 파일 · 포스터 색인 ${arch.posters}건 발행`);
  console.log(`works.json: ${payload.count}건 (포스터 ${payload.with_poster}건, ${(payload.poster_coverage * 100).toFixed(1)}% · 줄거리 ${payload.with_synopsis} · 러닝타임 ${payload.with_runtime} · 스틸 ${payload.with_still_images} · KMDb ${payload.with_kmdb})`);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
