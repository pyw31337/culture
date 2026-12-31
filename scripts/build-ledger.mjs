#!/usr/bin/env node
// 렛츠 전 서비스 원장 연계 규격: https://github.com/pyw31337/all/blob/main/docs/ledger-link-contract.md
//
// 컬처플로우가 소유 원장으로서 발행하는 것
//   public/ledger/index.json                         lets.ledger_index.v1
//   public/ledger/name-shards/item/{00..ff}.json     공연·전시·행사 제목 → id
// 컬처플로우가 소비 서비스로서 발행하는 것
//   public/data/missing-queue.json                   lets.missing_queue.v1 (렛츠피플·렛츠아트 미해결 참조)
// 화면 표시용 사전 계산
//   public/data/ledger-links.json                    공연별 렛츠아트 작가·렛츠뮤직 작곡가·렛츠메트로 인근 역
//
// 매칭 규칙은 lets/scripts/data_ledger/ledger.py 의 cross_links 실측 규칙을 따르되,
// 거짓 링크를 막기 위해 이름 경계를 확인하고 소유 원장의 이름 샤드로 ID를 다시 확인한다.
//
//   node scripts/build-ledger.mjs [--offline-dir <dir>]
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const ROOT = process.cwd();
const PAGES = 'https://pyw31337.github.io';
const argIdx = process.argv.indexOf('--offline-dir');
const OFFLINE = argIdx >= 0 ? process.argv[argIdx + 1] : null;

const PERF_FILE = path.join(ROOT, 'public', 'data', 'performances.json');
const BUILD_INFO = path.join(ROOT, 'public', 'data', 'build-info.json');
const LEDGER_DIR = path.join(ROOT, 'public', 'ledger');
const LINKS_FILE = path.join(ROOT, 'public', 'data', 'ledger-links.json');
const QUEUE_FILE = path.join(ROOT, 'public', 'data', 'missing-queue.json');

const norm = (v) => String(v ?? '').normalize('NFKC').toLowerCase().trim().replace(/\s+/g, ' ');
const shardOf = (v) => {
  let h = 0;
  for (const ch of norm(v)) h = (h * 31 + ch.codePointAt(0)) % 256;
  return h.toString(16).padStart(2, '0');
};
const queueId = (service, kind, name) =>
  crypto.createHash('sha1').update(service + '|' + kind + '|' + norm(name), 'utf8').digest('hex').slice(0, 12);
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, ''));
const writeJson = (f, v, pretty = false) => {
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const next = JSON.stringify(v, null, pretty ? 2 : 0) + '\n';
  if (fs.existsSync(f) && fs.readFileSync(f, 'utf8') === next) return false;
  fs.writeFileSync(f, next);
  return true;
};

async function load(rel, url) {
  if (OFFLINE) return readJson(path.join(OFFLINE, rel));
  let lastErr;
  for (let i = 0; i < 3; i += 1) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(60000) });
      if (!res.ok) throw new Error('HTTP ' + res.status + ' ' + url);
      return await res.json();
    } catch (e) {
      lastErr = e;
      await new Promise((r) => setTimeout(r, 800 * (i + 1)));
    }
  }
  throw lastErr;
}
async function loadShards(relDir, urlDir) {
  const out = {};
  const ids = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, '0'));
  let cursor = 0;
  const worker = async () => {
    while (cursor < ids.length) {
      const hh = ids[cursor++];
      out[hh] = await load(path.join(relDir, hh + '.json'), urlDir + '/' + hh + '.json');
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  return out;
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const HANGUL = /[가-힣]/;
const PARTICLES = new Set(['의', '이', '가', '은', '는', '을', '를', '와', '과', '에', '도', '만', '로']);

function findNames(names, text, minlen) {
  const list = [...new Set(names.filter((n) => n && n.length >= minlen))].sort((a, b) => b.length - a.length || cmp(a, b));
  if (!list.length || !text) return [];
  const re = new RegExp(list.map(escapeRe).join('|'), 'g');
  const out = [];
  for (const m of text.matchAll(re)) out.push({ name: m[0], start: m.index, end: m.index + m[0].length });
  return out;
}
function isStandalone(text, hit) {
  const before = hit.start > 0 ? text[hit.start - 1] : ' ';
  if (HANGUL.test(before)) return false;
  const after = hit.end < text.length ? text[hit.end] : ' ';
  if (!HANGUL.test(after)) return true;
  const after2 = hit.end + 1 < text.length ? text[hit.end + 1] : ' ';
  // '에게', '에서', '에는' 처럼 '에'로 시작하는 조사
  if (after === '에' && ['게', '서', '는'].includes(after2)) {
    const after3 = hit.end + 2 < text.length ? text[hit.end + 2] : ' ';
    return !HANGUL.test(after3);
  }
  if (PARTICLES.has(after)) return !HANGUL.test(after2);
  return false;
}

// Python round(v, 3) 처럼 십진 표현 기준으로 반올림하고, 정확히 절반이면 짝수로 보낸다.
function pyRound3(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return n;
  const text = Math.abs(n).toFixed(20);
  const [ip, fp = ''] = text.split('.');
  const keep = fp.slice(0, 3).padEnd(3, '0');
  const rest = fp.slice(3);
  let scaled = Number(ip) * 1000 + Number(keep);
  const first = Number(rest[0] ?? '0');
  const tailNonZero = /[1-9]/.test(rest.slice(1));
  if (first > 5 || (first === 5 && tailNonZero) || (first === 5 && !tailNonZero && scaled % 2 === 1)) scaled += 1;
  return (n < 0 ? -1 : 1) * scaled / 1000;
}

function haversineM(a, b, c, d) {
  const R = 6371008.8;
  const p1 = (a * Math.PI) / 180, p2 = (c * Math.PI) / 180;
  const dp = p2 - p1, dl = ((d - b) * Math.PI) / 180;
  const h = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

const ROLE_PREFIX = /^(?:감독|연출|작가|각본|원작|제작|기획|출연|배우|아티스트|작곡|작사|음악|안무|지휘|연주)\s*[:：]\s*/u;
const ROLE_SUFFIX = /\s*\((?:감독|연출|작가|각본|원작|제작|기획|출연|배우|아티스트|작곡|작사|음악|안무|지휘|연주)\)\s*$/u;
const cleanPersonName = (v) => String(v ?? '').replace(/\s+/g, ' ').trim().replace(ROLE_PREFIX, '').replace(ROLE_SUFFIX, '')
  .replace(/\s*(?:등|외\s*\d*명?)$/u, '').trim();

const kstIso = (d = new Date()) => new Date(d.getTime() + 9 * 3600 * 1000).toISOString().replace(/\.\d{3}Z$/, '+09:00');
const kstDate = (d = new Date()) => kstIso(d).slice(0, 10);

async function main() {
  const performances = readJson(PERF_FILE);
  const buildInfo = fs.existsSync(BUILD_INFO) ? readJson(BUILD_INFO) : {};
  const today = kstDate();

  // 1. 소유 원장: culture_item 이름 샤드
  const shards = Array.from({ length: 256 }, () => new Map());
  let indexedKeys = 0;
  for (const p of performances) {
    const key = norm(p.title);
    if (!key || !p.id) continue;
    const bucket = shards[parseInt(shardOf(key), 16)];
    if (!bucket.has(key)) bucket.set(key, []);
    const rows = bucket.get(key);
    if (rows.some((r) => r.id === p.id)) continue;
    const row = { id: p.id, label: String(p.title) };
    const hint = [p.venue, p.date].map((v) => String(v ?? '').trim()).filter(Boolean).join(' · ');
    if (hint) row.hint = hint;
    rows.push(row);
  }
  fs.mkdirSync(path.join(LEDGER_DIR, 'name-shards', 'item'), { recursive: true });
  shards.forEach((bucket, i) => {
    const hh = i.toString(16).padStart(2, '0');
    const obj = {};
    for (const key of [...bucket.keys()].sort(cmp)) {
      obj[key] = bucket.get(key).sort((a, b) => cmp(a.id, b.id));
      indexedKeys += 1;
    }
    writeJson(path.join(LEDGER_DIR, 'name-shards', 'item', hh + '.json'), obj);
  });
  const indexFile = path.join(LEDGER_DIR, 'index.json');
  const prevIndex = fs.existsSync(indexFile) ? readJson(indexFile) : null;
  const index = {
    schema: 'lets.ledger_index.v1',
    owner: 'culture',
    updated_at: '',
    hash_rule: 'NFKC -> lowercase -> collapse whitespace; h = (h * 31 + codePoint) % 256; 2-digit lowercase hex',
    source: { path: 'data/performances.json', generated_at: buildInfo.generatedAt ?? null, item_count: performances.length },
    kinds: {
      culture_item: {
        count: performances.length,
        indexed_keys: indexedKeys,
        buckets: 256,
        shard_template: 'ledger/name-shards/item/{shard}.json',
        id_pattern: '^[A-Za-z0-9가-힣_~][A-Za-z0-9가-힣_~.:*-]*$',
        landing_template: 'culture/#p={id}',
        fallback_url: 'culture/',
      },
    },
  };
  const stripTime = (o) => JSON.stringify({ ...o, updated_at: '' });
  index.updated_at = prevIndex && stripTime(prevIndex) === stripTime(index) ? prevIndex.updated_at : kstIso();
  writeJson(indexFile, index, true);

  // 2. 외부 원장 읽기
  const [artFacets, artShards, music, peopleShards, metroGeo] = await Promise.all([
    load('art-facets.json', PAGES + '/art/data/v2/facets.json'),
    loadShards('art-artist', PAGES + '/art/ledger/name-shards/artist'),
    load('music-curation.json', PAGES + '/music/data/curation.json'),
    loadShards('people-exact', PAGES + '/people/data/search/exact'),
    load('metro-geo.json', PAGES + '/metro/ledger/geo/metro_station.json'),
  ]);

  const items = {};
  const put = (id, key, value) => {
    if (!items[id]) items[id] = {};
    items[id][key] = value;
  };
  const gaps = new Map();
  const addGap = (g) => {
    const id = queueId('culture', g.entity_kind, g.name);
    const prev = gaps.get(id);
    if (prev) { prev.count += g.count; return; }
    gaps.set(id, { id, ...g });
  };
  const contextUrl = (id) => PAGES + '/culture/#p=' + encodeURIComponent(id);

  // 3. 전시 작가 → 렛츠아트
  const artLife = new Map();
  for (const a of artFacets.artists ?? []) {
    if (a?.name && a.life && !/[A-Za-z]/.test(a.name)) artLife.set(a.name, a);
  }
  const exhibitions = performances.filter((x) => x.genre === 'exhibition' || x.genre === 'museum');
  const artStats = { target: exhibitions.length, ledgerHits: 0, linkedItems: 0, linkedNames: 0, ambiguousNames: 0, unresolvedNames: 0 };
  for (const x of exhibitions) {
    const text = (x.title ?? '') + ' ' + (x.description ?? '');
    const found = findNames([...artLife.keys()], text, 3);
    if (!found.length) continue;
    artStats.ledgerHits += 1;
    const seen = new Set();
    const links = [];
    for (const hit of found) {
      const key = norm(hit.name);
      if (seen.has(key)) continue;
      seen.add(key);
      const cands = (artShards[shardOf(key)] ?? {})[key] ?? [];
      const ids = [...new Set(cands.map((c) => c.id))];
      const qids = [...new Set(cands.map((c) => c.qid || c.people_id).filter(Boolean))];
      const samePerson = ids.length > 1 && qids.length === 1 && cands.every((c) => c.qid || c.people_id);
      if (ids.length === 1 || samePerson) {
        const countOf = (id) => ((artFacets.artists ?? []).find((f) => f.id === id) ?? {}).count ?? 0;
        const pick = ids.length === 1 ? cands[0] : [...cands].sort((a, b) => countOf(b.id) - countOf(a.id) || cmp(a.id, b.id))[0];
        const link = { name: pick.label || hit.name, id: pick.id, url: PAGES + '/art/collection.html?type=artist&id=' + encodeURIComponent(pick.id) };
        if (ids.length > 1) link.sameQidIds = [...ids].sort(cmp);
        links.push(link);
        artStats.linkedNames += 1;
      } else {
        artStats[ids.length ? 'ambiguousNames' : 'unresolvedNames'] += 1;
        addGap({
          name: hit.name, entity_kind: 'art_artist', owner: 'art', source_service: 'culture',
          context_url: contextUrl(x.id), context_snippet: String(x.title ?? '').slice(0, 120), count: 1,
          status: ids.length ? 'ambiguous' : 'open', reason: ids.length ? 'ambiguous' : 'not_found',
          ...(ids.length ? { candidates: cands.map((c) => ({ id: c.id, name: c.label ?? hit.name, ...(c.hint ? { description: c.hint } : {}) })) } : {}),
        });
      }
    }
    if (links.length) { put(x.id, 'artists', links); artStats.linkedItems += 1; }
  }

  // 4. 클래식 작곡가 → 렛츠뮤직
  const bySurname = new Map();
  for (const [tid, t] of Object.entries(music.tracks ?? {})) {
    const parts = String(t.composerKo ?? '').split(/\s+/).filter(Boolean);
    if (!parts.length) continue;
    const s = parts[parts.length - 1];
    if (!bySurname.has(s)) bySurname.set(s, { composers: new Set(), tracks: [] });
    bySurname.get(s).composers.add(t.composerKo);
    bySurname.get(s).tracks.push({ id: tid, title: t.titleKo ?? '' });
  }
  const marker = /클래식|협주곡|소나타|교향곡|피아노|리사이틀|오케스트라|필하모닉|실내악|독주회|첼로|바이올린|오페라/;
  const classics = performances.filter((x) => x.genre === 'classic_tradition' || x.genre === 'concert');
  const musicStats = { target: classics.length, markerPassed: 0, ledgerHits: 0, linkedItems: 0, rejectedBoundaryOnly: 0, droppedNames: {} };
  for (const x of classics) {
    const text = (x.title ?? '') + ' ' + (x.description ?? '');
    if (!marker.test(text)) continue;
    musicStats.markerPassed += 1;
    const found = findNames([...bySurname.keys()], text, 2);
    if (!found.length) continue;
    musicStats.ledgerHits += 1;
    const ok = new Map();
    for (const hit of found) {
      if (isStandalone(text, hit)) ok.set(hit.name, true);
      else if (!ok.has(hit.name)) ok.set(hit.name, false);
    }
    const links = [];
    for (const [surname, good] of ok) {
      if (!good) { musicStats.droppedNames[surname] = (musicStats.droppedNames[surname] ?? 0) + 1; continue; }
      const entry = bySurname.get(surname);
      const composers = [...entry.composers];
      if (composers.length !== 1) continue;
      const composer = composers[0];
      const tracks = [...entry.tracks].sort((a, b) => cmp(a.id, b.id));
      const link = { name: surname, composer, trackCount: tracks.length };
      if (tracks.length === 1) {
        link.url = PAGES + '/music/player.html?id=' + encodeURIComponent(tracks[0].id);
        link.trackTitle = tracks[0].title;
        link.trackId = tracks[0].id;
      } else {
        link.url = PAGES + '/music/explore.html?q=' + encodeURIComponent(composer);
        link.search = true;
      }
      links.push(link);
    }
    if (links.length) {
      links.sort((a, b) => text.indexOf(a.name) - text.indexOf(b.name));
      put(x.id, 'composers', links);
      musicStats.linkedItems += 1;
    } else {
      musicStats.rejectedBoundaryOnly += 1;
    }
  }

  // 5. 출연진 → 렛츠피플: 정확 일치 규칙으로 미해결 이름만 큐에 기록
  const peopleStats = { castNames: 0, single: 0, homonym: 0, unmatched: 0 };
  const castNames = new Map();
  for (const x of performances) {
    if (!Array.isArray(x.cast)) continue;
    for (const c of x.cast) {
      const raw = typeof c === 'string' ? c : c?.name;
      if (typeof raw !== 'string') continue;
      const name = cleanPersonName(raw);
      const key = norm(name);
      if (!key) continue;
      if (!castNames.has(key)) castNames.set(key, { name, items: [], count: 0 });
      const e = castNames.get(key);
      e.count += 1;
      if (!e.items.some((i) => i.id === x.id)) e.items.push({ id: x.id, title: x.title });
    }
  }
  for (const [key, e] of castNames) {
    peopleStats.castNames += 1;
    const rows = (peopleShards[shardOf(key)] ?? {})[key] ?? [];
    const ids = new Map();
    for (const row of rows) {
      if (!Array.isArray(row) || typeof row[0] !== 'string' || !row[0]) continue;
      const aliases = Array.isArray(row[3]) ? row[3] : [];
      if (norm(row[1]) === key || aliases.some((a) => norm(a) === key)) ids.set(row[0], row);
    }
    if (ids.size === 1) { peopleStats.single += 1; continue; }
    const ambiguous = ids.size > 1;
    peopleStats[ambiguous ? 'homonym' : 'unmatched'] += 1;
    addGap({
      name: e.name, entity_kind: 'person', owner: 'people', source_service: 'culture',
      context_url: contextUrl(e.items[0].id),
      context_snippet: ('출연: ' + e.name + ' / ' + String(e.items[0].title ?? '')).slice(0, 160),
      count: e.count,
      status: ambiguous ? 'ambiguous' : 'open', reason: ambiguous ? 'ambiguous' : 'not_found',
      ...(ambiguous ? { candidates: [...ids.values()].map((r) => ({ id: r[0], name: String(r[1] ?? e.name), ...(r[4] ? { description: String(r[4]) } : {}) })) } : {}),
    });
  }

  // 6. 공연장 → 렛츠메트로 800m
  const stations = (metroGeo.items ?? []).filter((s) => typeof s.lat === 'number' && typeof s.lng === 'number');
  const venues = new Map();
  for (const x of performances) {
    if (x.lat && ['seoul', 'gyeonggi', 'incheon'].includes(x.region) && !(pyRound3(x.lat) === 37.567 && pyRound3(x.lng) === 126.978)) {
      const k = x.venueCanonicalId || x.venue;
      if (!venues.has(k)) venues.set(k, []);
      venues.get(k).push(x);
    }
  }
  const metroStats = { target: venues.size, linkedVenues: 0, linkedItems: 0 };
  const venueStations = {};
  for (const [k, list] of venues) {
    const { lat, lng } = list[0];
    const near = stations
      .map((s) => ({ s, m: haversineM(lat, lng, s.lat, s.lng) }))
      .filter((r) => r.m <= 800)
      .sort((a, b) => a.m - b.m || cmp(a.s.id, b.s.id))
      .slice(0, 3)
      .map(({ s, m }) => ({ id: s.id, name: s.label, meters: Math.round(m), lines: (s.lines ?? []).map((l) => String(l).replace(/^0+(\d+호선)$/, '$1')), url: PAGES + '/metro/?station=' + encodeURIComponent(s.id) }));
    if (!near.length) continue;
    metroStats.linkedVenues += 1;
    metroStats.linkedItems += list.length;
    venueStations[k] = near;
    // 화면 데이터에서 venueCanonicalId 가 빠져 있어도 찾을 수 있게 공연 id 로도 저장한다.
    for (const item of list) put(item.id, 'stations', near);
  }

  // 7. 화면용 파일
  writeJson(LINKS_FILE, {
    schema: 'culture.ledger_links.v1',
    generatedAt: buildInfo.generatedAt ?? null,
    sources: {
      art: PAGES + '/art/ledger/name-shards/artist/{shard}.json',
      music: PAGES + '/music/data/curation.json',
      metro: PAGES + '/metro/ledger/geo/metro_station.json',
    },
    stats: { art: artStats, music: musicStats, metro: metroStats, people: peopleStats },
    items: Object.fromEntries(Object.keys(items).sort(cmp).map((k) => [k, items[k]])),
  });

  // 8. 미해결 큐
  const prevQueue = fs.existsSync(QUEUE_FILE) ? readJson(QUEUE_FILE) : null;
  const prevById = new Map((prevQueue?.items ?? []).map((i) => [i.id, i]));
  const queueItems = [...gaps.values()].map((g) => {
    const prev = prevById.get(g.id);
    return {
      id: g.id,
      name: g.name,
      entity_kind: g.entity_kind,
      owner: g.owner,
      source_service: 'culture',
      context_url: g.context_url,
      context_snippet: g.context_snippet,
      count: g.count,
      status: g.status,
      reason: g.reason,
      ...(g.candidates ? { candidates: g.candidates } : {}),
      first_seen: prev?.first_seen ?? today,
      last_seen: today,
      ext: {},
    };
  }).sort((a, b) => b.count - a.count || cmp(a.id, b.id));
  const queueDoc = {
    schema: 'lets.missing_queue.v1',
    service: 'culture',
    updated_at: prevQueue?.updated_at ?? kstIso(),
    rule: '정확 1건 상세, 동명 검색, 모호 평문; 미해결 이름은 이 큐에 쌓는다',
    items: queueItems,
  };
  if (!prevQueue || JSON.stringify({ ...prevQueue, updated_at: '' }) !== JSON.stringify({ ...queueDoc, updated_at: '' })) queueDoc.updated_at = kstIso();
  writeJson(QUEUE_FILE, queueDoc, true);

  console.log(JSON.stringify({ index: { count: performances.length, indexedKeys }, art: artStats, music: musicStats, metro: metroStats, people: peopleStats, queue: queueItems.length }, null, 2));
}

main().catch((e) => { console.error('[ledger] ' + (e?.stack || e)); process.exit(1); });
