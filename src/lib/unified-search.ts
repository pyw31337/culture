/**
 * Unified search engine shared by the main page search box and the map search box.
 *
 * One query searches everything Culture Flow has:
 *  - 콘텐츠: performances, exhibitions, movies, sports, classes … (title, venue, cast, genre)
 *  - 지역:   venues in our data, cinemas, 시/도·시/군/구·읍/면/동 regions, plus Kakao Places
 *            (stations, landmarks, any place) merged in asynchronously by the hook.
 *
 * The index (public/data/search-index.json) is generated at build time by
 * scripts/build-search-index.mjs and fetched lazily on first focus.
 */
import { GENRES } from './constants';
import { getChoseong } from './hangul';
import { getKstDateKey } from './event-dates';

export type ContentEntry = {
    kind: 'content';
    id: string;
    title: string;
    venue: string;
    genre: string;
    genreLabel: string;
    start: string; // YYYYMMDD or ''
    end: string;
    image: string;
    cast: string[];
    lat: number;
    lng: number;
    region: string;
    dateText: string; address?: string; nAddress?: string; bAddress?: Boundary;
    // precomputed
    nTitle: string;
    cTitle: string;
    nVenue: string;
    nCast: string[];
    nGenre: string;
    tokens: string[];
    bTitle: Boundary;
    bVenue: Boundary;
};

/** Pre-split text for word-start matching: separators collapsed to \u0000. */
type Boundary = { collapsed: string; compact: string; starts: Set<number> };

function toBoundary(value: string): Boundary {
    const collapsed = String(value || '').normalize('NFC').toLowerCase().replace(/[^0-9a-z가-힣ㄱ-ㅎ]+/gi, '\u0000');
    const starts = new Set<number>();
    let pos = 0;
    let compact = '';
    for (const part of collapsed.split('\u0000')) {
        if (!part) continue;
        starts.add(pos);
        pos += part.length;
        compact += part;
    }
    return { collapsed, compact, starts };
}

export type LocationKind = 'venue' | 'cinema' | 'region' | 'place';

export type LocationEntry = {
    kind: 'location';
    locationKind: LocationKind;
    name: string;
    address: string;
    lat: number;
    lng: number;
    count: number;
    category?: string;
    placeId?: string;
    nName: string;
    cName: string;
    nAddress: string;
    bName: Boundary;
};

export type SearchIndex = {
    contents: ContentEntry[];
    locations: LocationEntry[];
    generatedAt?: string;
};

export type ContentHit = { entry: ContentEntry; score: number; matchedOn: 'title' | 'venue' | 'cast' | 'genre'; sameTitleCount: number };
export type LocationHit = { entry: LocationEntry; score: number };

export type UnifiedSearchResults = {
    query: string;
    contents: ContentHit[];
    locations: LocationHit[];
    totalContents: number;
    totalLocations: number;
};

export const EMPTY_RESULTS: UnifiedSearchResults = { query: '', contents: [], locations: [], totalContents: 0, totalLocations: 0 };

const GENRE_LABELS: Record<string, string> = Object.fromEntries(GENRES.map((g) => [g.id, g.label]));

// ------------------------------------------------------------------ normalization

const STRIP_RE = /[\s\u00a0\-_·•.,:;!?'"\u2018\u2019\u201c\u201d()[\]{}<>〈〉《》「」『』【】/\\|~～+&@#*]+/g;

/** Lowercase, NFC, strip spaces and punctuation: "  BTS 콘서트 (서울) " -> "bts콘서트서울". */
export function normalizeText(value: unknown): string {
    return String(value ?? '').normalize('NFC').toLowerCase().replace(STRIP_RE, '');
}

/** Split into searchable tokens (keeps Hangul/latin/digit runs). */
function tokenize(value: string): string[] {
    return String(value || '')
        .normalize('NFC')
        .toLowerCase()
        .split(/[^0-9a-z가-힣ㄱ-ㅎ]+/i)
        .filter((t) => t.length > 0);
}

const JAMO_RE = /[ㄱ-ㅎ]/;
export function isChoseongQuery(query: string) {
    return JAMO_RE.test(query);
}

/** Damerau-free Levenshtein with an early exit once distance > max. */
function withinEditDistance(a: string, b: string, max: number): boolean {
    if (Math.abs(a.length - b.length) > max) return false;
    if (a === b) return true;
    const prev = new Array(b.length + 1);
    for (let j = 0; j <= b.length; j++) prev[j] = j;
    for (let i = 1; i <= a.length; i++) {
        let rowMin = i;
        let diag = prev[0];
        prev[0] = i;
        for (let j = 1; j <= b.length; j++) {
            const tmp = prev[j];
            prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
            diag = tmp;
            if (prev[j] < rowMin) rowMin = prev[j];
        }
        if (rowMin > max) return false;
    }
    return prev[b.length] <= max;
}

/**
 * True when needle occurs in haystack at a "word start": index 0, or the preceding
 * original character is not Hangul. Mirrors includesSearchTerm's rule that rejects
 * mid-word Hangul hits ("업싸이클" for "싸이") while accepting "가족뮤지컬 콧구멍" for "콧구멍".
 */
function boundaryIncludes(input: string | Boundary, needle: string): boolean {
    if (!needle) return false;
    const b = typeof input === 'string' ? toBoundary(input) : input;
    const { collapsed, compact } = b;
    if (!HANGUL_RE.test(needle)) return compact.includes(needle);
    // Map compact indices back to collapsed to look at preceding characters.
    let idx = collapsed.indexOf(needle);
    while (idx >= 0) {
        const prev = idx > 0 ? collapsed[idx - 1] : '';
        if (!prev || prev === '\u0000' || !/[가-힣]/.test(prev)) return true;
        idx = collapsed.indexOf(needle, idx + 1);
    }
    // Multi-token query typed without spaces ("레미제라블서울") – allow compact match from a token start.
    let at = compact.indexOf(needle);
    while (at >= 0) {
        if (b.starts.has(at)) return true;
        at = compact.indexOf(needle, at + 1);
    }
    return false;
}
const HANGUL_RE = /[가-힣]/;

// ------------------------------------------------------------------ index loading

type RawIndex = {
    v: number;
    generatedAt?: string;
    c: Array<[string, string, string, string, string, string, string, string, number, number, string, string, string?]>;
    l: Array<[string, string, number, number, number, string]>;
};

const KIND_MAP: Record<string, LocationKind> = { v: 'venue', c: 'cinema', r: 'region' };

export function buildLocationEntry(input: {
    name: string; address?: string; lat: number; lng: number; count?: number; locationKind: LocationKind; category?: string; placeId?: string;
}): LocationEntry {
    const name = input.name || '';
    return {
        kind: 'location',
        locationKind: input.locationKind,
        name,
        address: input.address || '',
        lat: input.lat,
        lng: input.lng,
        count: input.count || 0,
        category: input.category,
        placeId: input.placeId,
        nName: normalizeText(name),
        cName: getChoseong(normalizeText(name)),
        nAddress: normalizeText(input.address || ''),
        bName: toBoundary(name),
    };
}

export function hydrateSearchIndex(raw: RawIndex): SearchIndex {
    const contents: ContentEntry[] = (raw.c || []).map((row) => {
        const [id, title, venue, genre, start, end, image, cast, lat, lng, region, dateText, address] = row;
        const castList = cast ? cast.split('|') : [];
        const nTitle = normalizeText(title);
        return {
            kind: 'content',
            id, title, venue, genre,
            genreLabel: GENRE_LABELS[genre] || '',
            start, end, image,
            cast: castList,
            lat, lng, region,
            dateText: dateText || '',
            nTitle,
            cTitle: getChoseong(nTitle),
            nVenue: normalizeText(venue),
            nCast: castList.map(normalizeText),
            nGenre: normalizeText(GENRE_LABELS[genre] || ''),
            tokens: tokenize(title),
            bTitle: toBoundary(title),
            bVenue: toBoundary(venue), address: address || '', nAddress: normalizeText(address || ''), bAddress: toBoundary(address || ''),
        };
    });
    const locations = (raw.l || []).map(([name, address, lat, lng, count, kind]) =>
        buildLocationEntry({ name, address, lat, lng, count, locationKind: KIND_MAP[kind] || 'venue' }),
    );
    return { contents, locations, generatedAt: raw.generatedAt };
}

let indexPromise: Promise<SearchIndex> | null = null;
let indexCache: SearchIndex | null = null;

export function getLoadedSearchIndex() {
    return indexCache;
}

export function loadSearchIndex(): Promise<SearchIndex> {
    if (indexCache) return Promise.resolve(indexCache);
    if (indexPromise) return indexPromise;
    const basePath = process.env.NEXT_PUBLIC_BASE_PATH || '';
    indexPromise = fetch(basePath + '/data/search-index.json')
        .then((res) => (res.ok ? (res.json() as Promise<RawIndex>) : Promise.reject(new Error('search index ' + res.status))))
        .then((raw) => {
            indexCache = hydrateSearchIndex(raw);
            return indexCache;
        })
        .catch((error) => {
            indexPromise = null;
            throw error;
        });
    return indexPromise;
}

// ------------------------------------------------------------------ scoring

function todayCompact(today?: string) {
    return (today || getKstDateKey()).replace(/-/g, '');
}

function scoreText(nText: string, cText: string, rawLower: string | Boundary, q: string, qCho: string, choseong: boolean): number {
    if (!nText) return 0;
    if (choseong) {
        if (cText === qCho) return 900;
        if (cText.startsWith(qCho)) return 780;
        if (cText.includes(qCho)) return 600;
        return 0;
    }
    if (nText === q) return 1000;
    if (nText.startsWith(q)) return 850;
    if (boundaryIncludes(rawLower, q)) return 700;
    return 0;
}

function typoMatch(tokens: string[], q: string): boolean {
    if (q.length < 3) return false;
    const max = q.length >= 6 ? 2 : 1;
    for (const t of tokens) {
        if (t.length < 2) continue;
        if (withinEditDistance(t, q, max)) return true;
        if (t.length > q.length && withinEditDistance(t.slice(0, q.length), q, max)) return true;
    }
    return false;
}

export type SearchOptions = {
    today?: string; // YYYY-MM-DD
    contentLimit?: number;
    locationLimit?: number;
    genres?: string[] | null; // restrict content genres (map category filter)
    extraLocations?: LocationEntry[]; // e.g. Kakao Places
};

export function searchUnified(index: SearchIndex | null, rawQuery: string, options: SearchOptions = {}): UnifiedSearchResults {
    const query = rawQuery.trim();
    const q = normalizeText(query);
    if (!index || !q) return { ...EMPTY_RESULTS, query };
    const choseong = isChoseongQuery(q);
    const qCho = choseong ? getChoseong(q) : '';
    const today = todayCompact(options.today);
    const genreFilter = options.genres && options.genres.length > 0 ? new Set(options.genres) : null;
    const contentLimit = options.contentLimit ?? 40;
    const locationLimit = options.locationLimit ?? 20;

    // ---- contents
    const byTitle = new Map<string, ContentHit>();
    for (const entry of index.contents) {
        if (entry.end && entry.end < today && entry.genre !== 'movie') continue;
        if (genreFilter && !genreFilter.has(entry.genre)) continue;

        let score = scoreText(entry.nTitle, entry.cTitle, entry.bTitle, q, qCho, choseong);
        let matchedOn: ContentHit['matchedOn'] = 'title';
        if (score === 0 && !choseong) {
            if (entry.nVenue === q) score = 520;
            else if (entry.nVenue.startsWith(q) || boundaryIncludes(entry.bVenue, q)) score = 450;
            if (score) matchedOn = 'venue';
            else if (q.length >= 2 && entry.bAddress && boundaryIncludes(entry.bAddress, q)) { score = 440; matchedOn = 'venue'; } else if (q.length >= 2 && entry.nCast.some((c) => c === q || c.startsWith(q))) {
                score = 420;
                matchedOn = 'cast';
            } else if (entry.nGenre && entry.nGenre.startsWith(q)) {
                score = 250;
                matchedOn = 'genre';
            }
        }
        if (score === 0) continue;
        addContentHit(entry, score, matchedOn);
    }
    // Light typo tolerance: only when exact matching found (almost) nothing.
    if (!choseong && byTitle.size < 5 && q.length >= 3) {
        for (const entry of index.contents) {
            if (byTitle.has(entry.nTitle)) continue;
            if (entry.end && entry.end < today && entry.genre !== 'movie') continue;
            if (genreFilter && !genreFilter.has(entry.genre)) continue;
            if (typoMatch(entry.tokens, q)) addContentHit(entry, 200, 'title');
        }
    }
    function addContentHit(entry: ContentEntry, baseScore: number, matchedOn: ContentHit['matchedOn']) {
        let score = baseScore;

        // Prefer what's on now, then what's soon.
        const ongoing = (!entry.start || entry.start <= today) && (!entry.end || entry.end >= today);
        if (ongoing) score += 30;
        else if (entry.start && entry.start > today) {
            const days = Number(entry.start) - Number(today); // rough, YYYYMMDD delta
            if (days <= 100) score += 20; // within ~1 month
        }

        const key = entry.nTitle;
        const existing = byTitle.get(key);
        if (!existing) {
            byTitle.set(key, { entry, score, matchedOn, sameTitleCount: 1 });
        } else {
            existing.sameTitleCount += 1;
            if (score > existing.score || (score === existing.score && (entry.start || '9') < (existing.entry.start || '9'))) {
                existing.entry = entry;
                existing.score = score;
                existing.matchedOn = matchedOn;
            }
        }
    }

    const contentHits = Array.from(byTitle.values()).sort((a, b) =>
        b.score - a.score
        || (a.entry.start || '99999999').localeCompare(b.entry.start || '99999999')
        || a.entry.title.length - b.entry.title.length,
    );

    // ---- locations
    const locHits: LocationHit[] = [];
    const seen = new Set<string>();
    const pushLocation = (entry: LocationEntry, base: number) => {
        let score = scoreText(entry.nName, entry.cName, entry.bName, q, qCho, choseong);
        if (entry.locationKind === 'region' && !choseong) {
            // "종로" → 서울 종로구, "해운대" → 부산 해운대구: the last token is what people type.
            const last = entry.name.split(' ').pop() || '';
            const nLast = normalizeText(last);
            if (nLast === q || nLast.replace(/(특별시|광역시|시|군|구|읍|면|동)$/, '') === q) score = Math.max(score, 960);
            else if (nLast.startsWith(q)) score = Math.max(score, 880);
        }
        if (!score && !choseong && q.length >= 2 && entry.nAddress.includes(q)) score = 380;
        if (!score && entry.locationKind === 'place') score = 360; // Kakao already matched it
        if (!score) return;
        // Same name within ~1km is the same place for the user (venue/region/Kakao duplicates).
        const dedupeKey = entry.nName + '@' + entry.lat.toFixed(2) + ',' + entry.lng.toFixed(2);
        if (seen.has(dedupeKey)) return;
        seen.add(dedupeKey);
        let bonus = base;
        if (entry.locationKind === 'region') bonus += 40 - Math.min(30, entry.name.split(' ').length * 10);
        if (entry.count > 0) bonus += Math.min(40, Math.log2(entry.count + 1) * 8);
        locHits.push({ entry, score: score + bonus });
    };
    for (const entry of index.locations) pushLocation(entry, entry.locationKind === 'cinema' ? -20 : 0);
    for (const entry of options.extraLocations || []) {
        // Skip Kakao places that duplicate one of our venues (same name, ~150m).
        const dup = locHits.some((hit) => hit.entry.nName === entry.nName
            && Math.abs(hit.entry.lat - entry.lat) < 0.0015 && Math.abs(hit.entry.lng - entry.lng) < 0.0015);
        if (!dup) pushLocation(entry, -60);
    }
    locHits.sort((a, b) => b.score - a.score || b.entry.count - a.entry.count || a.entry.name.length - b.entry.name.length);

    return {
        query,
        contents: contentHits.slice(0, contentLimit),
        locations: locHits.slice(0, locationLimit),
        totalContents: contentHits.length,
        totalLocations: locHits.length,
    };
}

// ------------------------------------------------------------------ highlight

/** Returns [start, end) ranges in the ORIGINAL text that match the query (spaces/punct ignored). */
export function getHighlightRanges(text: string, rawQuery: string): Array<[number, number]> {
    const q = normalizeText(rawQuery);
    if (!q || !text) return [];
    const choseong = isChoseongQuery(q);
    const target = choseong ? getChoseong(q) : q;
    // Build compact string + index map.
    const map: number[] = [];
    let compact = '';
    const lower = text.normalize('NFC').toLowerCase();
    for (let i = 0; i < lower.length; i++) {
        const ch = lower[i];
        if (STRIP_SINGLE.test(ch)) continue;
        compact += choseong ? getChoseong(ch) : ch;
        map.push(i);
    }
    const idx = compact.indexOf(target);
    if (idx < 0) return [];
    return [[map[idx], map[idx + target.length - 1] + 1]];
}
const STRIP_SINGLE = /[\s\u00a0\-_·•.,:;!?'"\u2018\u2019\u201c\u201d()[\]{}<>〈〉《》「」『』【】/\\|~～+&@#*]/;

// ------------------------------------------------------------------ recent searches

const RECENT_KEY = 'cf_unified_recent_v1';

export function getRecentSearches(): string[] {
    if (typeof window === 'undefined') return [];
    try {
        const parsed = JSON.parse(window.localStorage.getItem(RECENT_KEY) || '[]');
        return Array.isArray(parsed) ? parsed.filter((v) => typeof v === 'string').slice(0, 10) : [];
    } catch {
        return [];
    }
}

export function addRecentSearch(term: string): string[] {
    const value = term.trim();
    if (!value || typeof window === 'undefined') return getRecentSearches();
    const next = [value, ...getRecentSearches().filter((v) => v !== value)].slice(0, 10);
    try { window.localStorage.setItem(RECENT_KEY, JSON.stringify(next)); } catch { /* quota */ }
    return next;
}

export function removeRecentSearch(term: string): string[] {
    const next = getRecentSearches().filter((v) => v !== term);
    try { window.localStorage.setItem(RECENT_KEY, JSON.stringify(next)); } catch { /* quota */ }
    return next;
}

export function clearRecentSearches(): string[] {
    try { window.localStorage.removeItem(RECENT_KEY); } catch { /* ignore */ }
    return [];
}

export const SEARCH_SUGGESTIONS = ['뮤지컬', '전시', '서울 종로구', '예술의전당', '강남역', '클래스', '야구', '홍대'];

export function formatContentDate(entry: Pick<ContentEntry, 'start' | 'end' | 'dateText'>): string {
    const fmt = (v: string) => (v ? v.slice(2, 4) + '.' + v.slice(4, 6) + '.' + v.slice(6, 8) : '');
    if (entry.start && entry.end && entry.start !== entry.end) return fmt(entry.start) + ' ~ ' + fmt(entry.end);
    if (entry.start) return fmt(entry.start);
    return entry.dateText;
}
