/**
 * 공연 상세에서 보여 줄 다른 렛츠 서비스 원장 연결.
 * `scripts/build-ledger.mjs` 가 미리 계산해 `public/data/ledger-links.json` 에 저장한다.
 * - artists: 전시·박물관 제목/소개에 나온 렛츠아트 작가
 * - composers: 클래식 공연 제목/소개에 나온 렛츠뮤직 큐레이션 작곡가
 * - stations: 수도권 공연장에서 800m 안의 렛츠메트로 역(가까운 순, 최대 3곳)
 * 출연진 → 렛츠피플 연결은 기존 `src/lib/letspeople.ts` 가 맡는다.
 */
export interface LedgerArtistLink {
    name: string;
    id: string;
    url: string;
}

export interface LedgerComposerLink {
    name: string;
    composer: string;
    trackCount: number;
    url: string;
    trackTitle?: string;
    trackId?: string;
    /** 곡이 여럿이라 렛츠뮤직 둘러보기 검색으로 보내는 경우 */
    search?: boolean;
}

export interface LedgerStationLink {
    id: string;
    name: string;
    meters: number;
    lines: string[];
    url: string;
}

export interface LedgerLinksFile {
    schema?: string;
    items?: Record<string, { artists?: LedgerArtistLink[]; composers?: LedgerComposerLink[]; stations?: LedgerStationLink[] }>;
}

export interface LedgerLinksForItem {
    artists: LedgerArtistLink[];
    composers: LedgerComposerLink[];
    stations: LedgerStationLink[];
}

const EMPTY: LedgerLinksForItem = { artists: [], composers: [], stations: [] };

let cache: Promise<LedgerLinksFile | null> | null = null;

const loadLedgerLinks = (fetchFn: typeof fetch = fetch): Promise<LedgerLinksFile | null> => {
    if (!cache) {
        const basePath = process.env.NEXT_PUBLIC_BASE_PATH || '';
        cache = fetchFn(`${basePath}/data/ledger-links.json`)
            .then((res) => (res.ok ? (res.json() as Promise<LedgerLinksFile>) : null))
            .catch(() => {
                cache = null;
                return null;
            });
    }
    return cache;
};

export const pickLedgerLinks = (
    file: LedgerLinksFile | null | undefined,
    item: { id: string; venueCanonicalId?: string; venue?: string },
): LedgerLinksForItem => {
    if (!file) return EMPTY;
    const entry = file.items?.[item.id];
    return {
        artists: entry?.artists ?? [],
        composers: entry?.composers ?? [],
        stations: entry?.stations ?? [],
    };
};

export const resolveLedgerLinks = async (
    item: { id: string; venueCanonicalId?: string; venue?: string },
    fetchFn: typeof fetch = fetch,
): Promise<LedgerLinksForItem> => pickLedgerLinks(await loadLedgerLinks(fetchFn), item);

export const formatStationDistance = (meters: number): string =>
    meters < 1000 ? `${Math.round(meters)}m` : `${(meters / 1000).toFixed(1)}km`;

export const __resetLedgerLinksCacheForTests = () => {
    cache = null;
};
