export const LETSPEOPLE_BASE_URL = 'https://pyw31337.github.io/people';

/** 렛츠피플 검색 인덱스 행: [id, name, category, aliases, ...] (people/js/people-search.js 의 ROW) */
export type LetsPeopleExactRow = unknown[];
export type LetsPeopleExactTable = Record<string, LetsPeopleExactRow[]>;

/**
 * `scripts/build-people-links.mjs` 가 만들어 `public/data/people-links.json` 에 저장하는 사전 계산 색인.
 * - single: 정확히 한 명만 일치하는 이름(정규화 키) → 렛츠피플 인물 id
 * - fallback: 동명이인·미일치로 검색 링크로 보내는 이름(정규화 키)
 * 여기에 없는 이름(새로 수집된 출연진)만 브라우저에서 exact shard 를 직접 조회한다.
 */
export interface LetsPeopleLinkIndex {
    schema?: string;
    generatedAt?: string;
    single?: Record<string, string>;
    fallback?: string[];
}

/** 렛츠피플 people-common.js 의 normalize 와 동일하게 맞춘다. */
export const normalizePersonName = (value: unknown): string =>
    String(value ?? '').normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();

const ROLE_PREFIX = /^(?:감독|연출|작가|각본|원작|제작|기획|출연|배우|아티스트|작곡|작사|음악|안무|지휘|연주)\s*[:：]\s*/u;
const ROLE_SUFFIX = /\s*\((?:감독|연출|작가|각본|원작|제작|기획|출연|배우|아티스트|작곡|작사|음악|안무|지휘|연주)\)\s*$/u;

/** 표시 이름에서 역할 표기·꼬리말을 떼어 조회용 이름만 남긴다. */
export const cleanPersonName = (value: unknown): string =>
    String(value ?? '')
        .replace(/\s+/g, ' ')
        .trim()
        .replace(ROLE_PREFIX, '')
        .replace(ROLE_SUFFIX, '')
        .replace(/\s*(?:등|외\s*\d*명?)$/u, '')
        .trim();

/** 감독처럼 한 칸에 여러 명이 적힌 값을 이름 단위로 나눈다. */
export const splitPersonNames = (value: unknown): string[] => {
    const seen = new Set<string>();
    return String(value ?? '')
        .split(/[,·ㆍ/&+]|\s+및\s+/u)
        .map(cleanPersonName)
        .filter((name) => {
            const key = normalizePersonName(name);
            if (!key || seen.has(key)) return false;
            seen.add(key);
            return true;
        });
};

export const letsPeoplePersonUrl = (id: string): string =>
    `${LETSPEOPLE_BASE_URL}/person.html?id=${encodeURIComponent(id)}`;

export const letsPeopleSearchUrl = (name: string): string =>
    `${LETSPEOPLE_BASE_URL}/people.html?q=${encodeURIComponent(cleanPersonName(name))}`;

/** 렛츠피플 정확 일치 인덱스 버킷(data/search/exact/<bucket>.json) 계산식과 동일하다. */
export const letsPeopleExactBucket = (name: string): string =>
    Array.from(normalizePersonName(cleanPersonName(name)))
        .reduce((number, char) => (number * 31 + (char.codePointAt(0) ?? 0)) % 256, 0)
        .toString(16)
        .padStart(2, '0');

/**
 * 인물 ID가 없을 때의 연결 규칙.
 * - 이름(또는 별칭)이 정확히 일치하는 인물이 1명이면 인물 상세(`person.html?id=…`)
 * - 동명이인(2명 이상)이면 렛츠피플 검색(`people.html?q=…`) — 한 명을 임의로 고르지 않는다
 * - 일치하는 인물이 없거나 조회에 실패해도 검색 링크로 보낸다 (깨진 링크 없음)
 */
export type LetsPeopleMatch =
    | { kind: 'single'; id: string }
    | { kind: 'homonym'; ids: string[] }
    | { kind: 'unmatched' };

/** exact shard 행에서 정확 일치하는 인물을 고른다 (동명이인은 하나로 합치지 않는다). */
export const resolveLetsPeopleMatch = (
    name: string,
    rows: LetsPeopleExactRow[] | undefined,
): LetsPeopleMatch => {
    const query = normalizePersonName(cleanPersonName(name));
    if (!query) return { kind: 'unmatched' };

    const ids = new Set<string>();
    for (const row of rows ?? []) {
        if (!Array.isArray(row) || typeof row[0] !== 'string' || !row[0]) continue;
        const aliases = Array.isArray(row[3]) ? row[3] : [];
        const exact =
            normalizePersonName(row[1]) === query ||
            aliases.some((alias) => normalizePersonName(alias) === query);
        if (exact) ids.add(row[0]);
    }

    if (ids.size === 1) return { kind: 'single', id: [...ids][0] };
    if (ids.size > 1) return { kind: 'homonym', ids: [...ids].sort() };
    return { kind: 'unmatched' };
};

export const resolveLetsPeopleUrl = (
    name: string,
    rows: LetsPeopleExactRow[] | undefined,
): string | null => {
    const query = normalizePersonName(cleanPersonName(name));
    if (!query) return null;

    const match = resolveLetsPeopleMatch(name, rows);
    if (match.kind === 'single') return letsPeoplePersonUrl(match.id);
    return letsPeopleSearchUrl(name);
};

/** 사전 계산 색인만으로 이름을 연결한다. single 에 있으면 인물 상세, 아니면 검색 링크. */
export const resolveLetsPeopleUrlFromIndex = (
    name: string,
    index: LetsPeopleLinkIndex | null | undefined,
): string | null => {
    const key = normalizePersonName(cleanPersonName(name));
    if (!key) return null;
    const singleId = index?.single?.[key];
    if (typeof singleId === 'string' && singleId) return letsPeoplePersonUrl(singleId);
    return letsPeopleSearchUrl(name);
};

const getBasePath = () => process.env.NEXT_PUBLIC_BASE_PATH || '';

const bucketCache = new Map<string, Promise<LetsPeopleExactTable>>();
let linkIndexCache: Promise<{ index: LetsPeopleLinkIndex | null; fallbackKeys: Set<string> }> | null = null;

const loadExactBucket = (bucket: string, fetchFn: typeof fetch): Promise<LetsPeopleExactTable> => {
    let pending = bucketCache.get(bucket);
    if (!pending) {
        pending = fetchFn(`${LETSPEOPLE_BASE_URL}/data/search/exact/${bucket}.json`)
            .then(async (response) => (response.ok ? ((await response.json()) as LetsPeopleExactTable) : {}))
            .catch(() => ({}));
        bucketCache.set(bucket, pending);
    }
    return pending;
};

const loadPrecomputedLinkIndex = (fetchFn: typeof fetch) => {
    if (!linkIndexCache) {
        linkIndexCache = fetchFn(`${getBasePath()}/data/people-links.json`)
            .then(async (response) => {
                if (!response.ok) return { index: null, fallbackKeys: new Set<string>() };
                const index = (await response.json()) as LetsPeopleLinkIndex;
                return {
                    index,
                    fallbackKeys: new Set(Array.isArray(index?.fallback) ? index.fallback : []),
                };
            })
            .catch(() => ({ index: null, fallbackKeys: new Set<string>() }));
    }
    return linkIndexCache;
};

/**
 * 이름 목록을 한 번에 조회한다.
 * 1) `public/data/people-links.json` 사전 계산 색인에서 single/fallback 을 먼저 해결하고
 * 2) 색인에 없는 이름만 렛츠피플 exact shard 를 조회한다(같은 버킷은 한 번만).
 * 실패해도 검색 링크로 연결되므로 반환 맵의 값은 항상 URL(또는 빈 이름이면 null)이다.
 * 반환 맵의 키는 normalizePersonName(cleanPersonName(name)) 이다.
 */
export const resolveLetsPeopleLinks = async (
    names: string[],
    fetchFn: typeof fetch = fetch,
): Promise<Map<string, string | null>> => {
    const unique = [...new Map(names.map((name) => [normalizePersonName(cleanPersonName(name)), name])).entries()]
        .filter(([key]) => key);

    const { index, fallbackKeys } = await loadPrecomputedLinkIndex(fetchFn);
    const results = new Map<string, string | null>();
    const unresolved: Array<[string, string]> = [];

    for (const [key, name] of unique) {
        const singleId = index?.single?.[key];
        if (typeof singleId === 'string' && singleId) {
            results.set(key, letsPeoplePersonUrl(singleId));
            continue;
        }
        if (fallbackKeys.has(key)) {
            results.set(key, letsPeopleSearchUrl(name));
            continue;
        }
        unresolved.push([key, name]);
    }

    if (unresolved.length > 0) {
        const buckets = [...new Set(unresolved.map(([, name]) => letsPeopleExactBucket(name)))];
        const tables = new Map(
            await Promise.all(buckets.map(async (bucket) => [bucket, await loadExactBucket(bucket, fetchFn)] as const)),
        );
        for (const [key, name] of unresolved) {
            results.set(key, resolveLetsPeopleUrl(name, tables.get(letsPeopleExactBucket(name))?.[key]));
        }
    }

    return results;
};

/** 테스트에서 모듈 캐시를 비울 때 사용한다. */
export const __resetLetsPeopleCacheForTests = () => {
    bucketCache.clear();
    linkIndexCache = null;
};
