export const LETSPEOPLE_BASE_URL = 'https://pyw31337.github.io/people';

/** 렛츠피플 검색 인덱스 행: [id, name, category, aliases, ...] (people/js/people-search.js 의 ROW) */
export type LetsPeopleExactRow = unknown[];
export type LetsPeopleExactTable = Record<string, LetsPeopleExactRow[]>;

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
 * 이름(또는 별칭)이 정확히 일치하는 인물이 1명이면 상세, 동명이인이면 검색, 없으면 무링크(null).
 */
export const resolveLetsPeopleUrl = (
    name: string,
    rows: LetsPeopleExactRow[] | undefined,
): string | null => {
    const query = normalizePersonName(cleanPersonName(name));
    if (!query || !rows?.length) return null;

    const ids = new Set<string>();
    for (const row of rows) {
        if (!Array.isArray(row) || typeof row[0] !== 'string' || !row[0]) continue;
        const aliases = Array.isArray(row[3]) ? row[3] : [];
        const exact =
            normalizePersonName(row[1]) === query ||
            aliases.some((alias) => normalizePersonName(alias) === query);
        if (exact) ids.add(row[0]);
    }

    if (ids.size === 1) return letsPeoplePersonUrl([...ids][0]);
    if (ids.size > 1) return letsPeopleSearchUrl(name);
    return null;
};

const bucketCache = new Map<string, Promise<LetsPeopleExactTable>>();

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

/**
 * 이름 목록을 한 번에 조회한다. 같은 버킷은 한 번만 받고, 실패하면 무링크로 둔다.
 * 반환 맵의 키는 normalizePersonName(cleanPersonName(name)) 이다.
 */
export const resolveLetsPeopleLinks = async (
    names: string[],
    fetchFn: typeof fetch = fetch,
): Promise<Map<string, string | null>> => {
    const unique = [...new Map(names.map((name) => [normalizePersonName(cleanPersonName(name)), name])).entries()]
        .filter(([key]) => key);
    const buckets = [...new Set(unique.map(([, name]) => letsPeopleExactBucket(name)))];
    const tables = new Map(
        await Promise.all(buckets.map(async (bucket) => [bucket, await loadExactBucket(bucket, fetchFn)] as const)),
    );
    return new Map(
        unique.map(([key, name]) => [
            key,
            resolveLetsPeopleUrl(name, tables.get(letsPeopleExactBucket(name))?.[key]),
        ]),
    );
};
