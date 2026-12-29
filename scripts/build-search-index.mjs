#!/usr/bin/env node
/**
 * Builds two lightweight, client-facing indexes from the published data files:
 *
 *  - public/data/search-index.json : unified search (contents + locations) used by
 *    the main page search box and the map search box. Loaded lazily on first focus.
 *  - public/data/map-index.json    : compact, pre-deduplicated venue groups for the
 *    map view. Replaces loading map-items.json + map-venues.json (~22MB decoded) on
 *    the map's first paint.
 *
 * Both files are derived data: safe to regenerate at any time (build:site runs it).
 */
import fs from 'node:fs';
import path from 'node:path';

const dataDir = path.join(process.cwd(), 'public', 'data');

function readJson(file, fallback) {
    try {
        return JSON.parse(fs.readFileSync(path.join(dataDir, file), 'utf8'));
    } catch {
        return fallback;
    }
}

function kstDateKey(now = new Date()) {
    return new Date(now.getTime() + 9 * 3600 * 1000).toISOString().slice(0, 10);
}

const DATE_PATTERN = /(20\d{2})\s*[.\-/년]\s*(\d{1,2})\s*[.\-/월]\s*(\d{1,2})/g;
function toKey(y, m, d) {
    const mm = Number(m);
    const dd = Number(d);
    if (mm < 1 || mm > 12 || dd < 1 || dd > 31) return null;
    return y + '-' + String(mm).padStart(2, '0') + '-' + String(dd).padStart(2, '0');
}
// Mirrors src/lib/event-dates.ts parseEventDateRange.
function parseRange(value) {
    const text = String(value || '');
    const keys = [];
    for (const m of text.matchAll(DATE_PATTERN)) {
        const k = toKey(m[1], m[2], m[3]);
        if (k) keys.push(k);
    }
    if (keys.length === 0) {
        const c = text.trim().match(/^(20\d{2})(\d{2})(\d{2})$/);
        if (c) {
            const k = toKey(c[1], c[2], c[3]);
            if (k) keys.push(k);
        }
    }
    if (keys.length === 0) return { start: null, end: null };
    const tilde = text.search(/[~～]/);
    if (tilde >= 0) {
        const tail = [...text.slice(tilde + 1).matchAll(DATE_PATTERN)].map((m) => toKey(m[1], m[2], m[3])).filter(Boolean);
        return { start: keys[0], end: tail.length > 0 ? tail[tail.length - 1] : null };
    }
    return { start: keys[0], end: keys[keys.length - 1] };
}

const UNDATED = new Set(['movie', 'ott']);
const today = kstDateKey();
function isEnded(perf) {
    if (UNDATED.has(perf.genre)) return false;
    const { end } = parseRange(perf.date || perf.dateRaw);
    return Boolean(end && end < today);
}

const num = (v) => {
    const n = typeof v === 'number' ? v : parseFloat(v);
    return Number.isFinite(n) && n !== 0 ? n : null;
};
const round5 = (n) => (n == null ? 0 : Math.round(n * 1e5) / 1e5);
const normName = (v) => String(v || '').normalize('NFC').toLowerCase().replace(/[\s\-_·.,()[\]{}'"]+/g, '');

function distanceKm(lat1, lng1, lat2, lng2) {
    const R = 6371;
    const dLat = ((lat2 - lat1) * Math.PI) / 180;
    const dLng = ((lng2 - lng1) * Math.PI) / 180;
    const a = Math.sin(dLat / 2) ** 2 + Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function castText(cast) {
    if (!Array.isArray(cast)) return '';
    return cast
        .map((c) => (typeof c === 'string' ? c : c && typeof c === 'object' ? c.name : ''))
        .filter(Boolean)
        .slice(0, 8)
        .join('|');
}

const SIDO_ALIASES = [
    ['서울', /^서울/], ['부산', /^부산/], ['대구', /^대구/], ['인천', /^인천/], ['광주', /^광주(광역시)?$/],
    ['대전', /^대전/], ['울산', /^울산/], ['세종', /^세종/], ['경기', /^경기/], ['강원', /^강원/],
    ['충북', /^(충북|충청북도)/], ['충남', /^(충남|충청남도)/], ['전북', /^(전북|전라북도)/], ['전남', /^(전남|전라남도)/],
    ['경북', /^(경북|경상북도)/], ['경남', /^(경남|경상남도)/], ['제주', /^제주/],
];
function sidoOf(token) {
    for (const [label, re] of SIDO_ALIASES) if (re.test(token)) return label;
    return null;
}

// Venue strings that are really just an area ("서울 중구", "부산") are covered by region entries.
function isRegionLikeName(name) {
    const tokens = String(name).trim().split(/\s+/);
    if (tokens.length > 3) return false;
    return tokens.every((t, i) => (i === 0 && sidoOf(t)) || /(특별시|광역시|특별자치시|특별자치도|도|시|군|구|읍|면|동)$/.test(t));
}

// ---------------------------------------------------------------- search index
const performances = readJson('performances.json', []);
const cinemas = readJson('cinemas.json', []);

const contents = [];
const venueMap = new Map();
const regionMap = new Map();

function addRegion(name, lat, lng, active) {
    let r = regionMap.get(name);
    if (!r) {
        r = { name, latSum: 0, lngSum: 0, n: 0, count: 0 };
        regionMap.set(name, r);
    }
    if (lat != null && lng != null) {
        r.latSum += lat;
        r.lngSum += lng;
        r.n += 1;
    }
    if (active) r.count += 1;
}

for (const perf of Array.isArray(performances) ? performances : []) {
    if (!perf || !perf.id || !perf.title) continue;
    if (isEnded(perf)) continue;
    const { start, end } = parseRange(perf.date);
    const lat = num(perf.lat);
    const lng = num(perf.lng);
    const image = perf.image || perf.poster || perf.posterUrl || perf.backupPoster || '';
    contents.push([
        String(perf.id),
        String(perf.title),
        String(perf.venue || ''),
        String(perf.genre || ''),
        start ? start.replace(/-/g, '') : '',
        end ? end.replace(/-/g, '') : '',
        typeof image === 'string' && image.length < 400 ? image : '',
        castText(perf.cast),
        round5(lat),
        round5(lng),
        String(perf.region || ''),
        String(perf.date || '').slice(0, 40), String(perf.address || ''),
    ]);

    const venueName = String(perf.venue || '').trim();
    if (venueName && lat != null && lng != null && !/투어패스|온라인|전국/.test(venueName) && !isRegionLikeName(venueName)) {
        // Same venue name within ~1km collapses into one location entry.
        const key = normName(venueName) + '@' + lat.toFixed(2) + ',' + lng.toFixed(2);
        let v = venueMap.get(key);
        if (!v) {
            v = { name: venueName, address: String(perf.address || ''), lat, lng, count: 0 };
            venueMap.set(key, v);
        }
        v.count += 1;
        if (!v.address && perf.address) v.address = String(perf.address);
    }

    const tokens = String(perf.address || '').trim().split(/\s+/);
    const sido = tokens[0] ? sidoOf(tokens[0]) : null;
    if (sido) {
        addRegion(sido, lat, lng, true);
        const t1 = tokens[1] || '';
        if (/(시|군|구)$/.test(t1) && t1.length >= 2) {
            addRegion(sido + ' ' + t1, lat, lng, true);
            const t2 = tokens[2] || '';
            if (/시$/.test(t1) && /구$/.test(t2)) addRegion(sido + ' ' + t1 + ' ' + t2, lat, lng, true);
            if (/(동|읍|면|가)$/.test(t2) && !/\d/.test(t2)) addRegion(sido + ' ' + t1 + ' ' + t2, lat, lng, true);
        }
    }
}

// Upcoming / ongoing first, then soonest start.
contents.sort((a, b) => (a[4] || '99999999').localeCompare(b[4] || '99999999'));

const locations = [];
for (const v of venueMap.values()) {
    locations.push([v.name, v.address, round5(v.lat), round5(v.lng), v.count, 'v']);
}
for (const c of Array.isArray(cinemas) ? cinemas : []) {
    const lat = num(c.lat);
    const lng = num(c.lng);
    if (!c.name || lat == null || lng == null) continue;
    locations.push([String(c.name), String(c.address || ''), round5(lat), round5(lng), 0, 'c']);
}
for (const r of regionMap.values()) {
    if (r.n === 0) continue;
    locations.push([r.name, r.name, round5(r.latSum / r.n), round5(r.lngSum / r.n), r.count, 'r']);
}

const searchIndex = { v: 1, generatedAt: new Date().toISOString(), today, c: contents, l: locations };
fs.writeFileSync(path.join(dataDir, 'search-index.json'), JSON.stringify(searchIndex));

// ---------------------------------------------------------------- map index
// Only what the map cards/popup read (see MapView + getExternalContentLink).
const MAP_PERF_FIELDS = [
    'id', 'title', 'date', 'genre', 'image', 'backupPoster', 'link', 'price', 'openRun',
    'venue', 'venueKey', 'address', 'region', 'lat', 'lng', 'district', 'bracketRegion',
    'homeTeam', 'awayTeam', 'homeTeamLogo', 'awayTeamLogo', 'source', 'website',
];
const mapVenues = readJson('map-venues.json', null);
let mapGroupsOut = 0;
let mapPerfsOut = 0;
if (Array.isArray(mapVenues)) {
    // O(n) duplicate merge: same normalized venue name within 50m (cinemas excluded).
    const buckets = new Map();
    const kept = [];
    for (const group of mapVenues) {
        const lat = num(group.lat);
        const lng = num(group.lng);
        if (lat == null || lng == null) continue;
        const perfs = (Array.isArray(group.performances) ? group.performances : []).filter((p) => p && !isEnded(p));
        const entry = { ...group, lat, lng, performances: perfs };
        if (group.type !== 'cinema') {
            const nameKey = normName(group.venueName);
            const list = buckets.get(nameKey) || [];
            const dup = list.find((c) => distanceKm(c.lat, c.lng, lat, lng) <= 0.05);
            if (dup) {
                const seen = new Set(dup.performances.map((p) => p.id));
                for (const p of perfs) if (!seen.has(p.id)) dup.performances.push(p);
                continue;
            }
            list.push(entry);
            buckets.set(nameKey, list);
        }
        kept.push(entry);
    }

    const groups = [];
    for (const g of kept) {
        if (g.type !== 'cinema' && g.performances.length === 0) continue;
        const perfs = g.performances.map((p) => {
            const out = {};
            for (const key of MAP_PERF_FIELDS) if (p[key] !== undefined) out[key] = p[key];
            if (p.poster && p.poster !== p.image) out.poster = p.poster;
            if (p.posterUrl && p.posterUrl !== p.image && p.posterUrl !== p.poster) out.posterUrl = p.posterUrl;
            if (out.venue === g.venueName) delete out.venue;
            if (out.venueKey === g.venueKey) delete out.venueKey;
            if (out.address === g.address) delete out.address;
            if (out.region === g.region) delete out.region;
            if (num(out.lat) === g.lat) delete out.lat;
            if (num(out.lng) === g.lng) delete out.lng;
            for (const key of Object.keys(out)) {
                if (out[key] === '' || out[key] == null) delete out[key];
            }
            return out;
        });
        mapPerfsOut += perfs.length;
        const compact = { k: g.groupKey, n: g.venueName, lat: g.lat, lng: g.lng, f: g.firstAppearanceIndex ?? 0, p: perfs };
        if (g.venueKey && g.venueKey !== g.venueName) compact.vk = g.venueKey;
        if (g.address) compact.a = g.address;
        if (g.region) compact.r = g.region;
        if (g.type && g.type !== 'performance') compact.t = g.type;
        groups.push(compact);
    }
    mapGroupsOut = groups.length;
    fs.writeFileSync(
        path.join(dataDir, 'map-index.json'),
        JSON.stringify({ v: 1, generatedAt: new Date().toISOString(), today, g: groups }),
    );
}

// ---------------------------------------------------------------- page index
// /#p=<id> 깊은 링크가 목록에 없는 항목도 그 항목이 든 페이지만 불러 열 수 있게
// id(와 aliasIds) → 1-based 페이지 번호 표를 만든다 (PerformanceList → src/lib/deep-link-lookup.ts).
const pageManifest = readJson('pages/manifest.json', null);
let pageIndexIds = 0;
if (pageManifest && Array.isArray(pageManifest.pages)) {
    const ids = {};
    pageManifest.pages.forEach((pagePath, index) => {
        let pageItems = [];
        try {
            pageItems = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'public', String(pagePath).replace(/^\/+/, '')), 'utf8'));
        } catch {
            pageItems = [];
        }
        for (const item of Array.isArray(pageItems) ? pageItems : []) {
            if (!item || typeof item.id !== 'string' || !item.id) continue;
            ids[item.id.normalize('NFC')] = index + 1;
            if (Array.isArray(item.aliasIds)) {
                for (const alias of item.aliasIds) {
                    if (typeof alias === 'string' && alias) ids[alias.normalize('NFC')] = index + 1;
                }
            }
        }
    });
    pageIndexIds = Object.keys(ids).length;
    fs.writeFileSync(
        path.join(dataDir, 'performance-page-index.json'),
        JSON.stringify({ v: 1, generatedAt: new Date().toISOString(), pages: pageManifest.pages, ids }),
    );
}

const size = (f) => {
    try {
        return Math.round(fs.statSync(path.join(dataDir, f)).size / 1024) + 'KB';
    } catch {
        return 'missing';
    }
};
console.log(
    '[search-index] contents=' + contents.length + ' locations=' + locations.length + ' (' + size('search-index.json') + ')' +
    ' | [map-index] groups=' + mapGroupsOut + ' perfs=' + mapPerfsOut + ' (' + size('map-index.json') + ')' +
    ' | [page-index] ids=' + pageIndexIds + ' (' + size('performance-page-index.json') + ')',
);
