import type { Performance } from '@/types';
import { safePerformanceList } from '@/lib/data-safety';

/**
 * /#p=<id> 깊은 링크로 들어온 항목이 지금까지 불러온 목록에 없을 때(정적 상세 페이지가 없는
 * 공연의 /p/<id>/ 404 → /#p=<id> 리다이렉트, 공유 링크) 전체 페이지(수십 MB)를 받지 않고
 * 그 항목이 든 페이지만 찾아 여는 조회기.
 *
 * - public/data/performance-page-index.json: scripts/build-search-index.mjs 가
 *   public/data/pages/manifest.json 과 각 페이지에서 만드는 id(및 aliasIds) → 1-based 페이지 번호 표.
 * - 인덱스가 없는 빌드(스크립트 없이 next build만 돌린 경우)면 manifest.json 의 페이지를 차례로 훑는다.
 */

const getBasePath = () => process.env.NEXT_PUBLIC_BASE_PATH || '';

const PAGE_INDEX_PATH = '/data/performance-page-index.json';
const PAGE_MANIFEST_PATH = '/data/pages/manifest.json';
const SCAN_BATCH_SIZE = 4;

export type PerformancePageIndex = {
    v?: number;
    generatedAt?: string;
    pages: string[];
    ids: Record<string, number>;
};

type PageManifest = {
    total?: number;
    pageSize?: number;
    pages?: string[];
};

let pageIndexPromise: Promise<PerformancePageIndex | null> | null = null;
const pagePromises = new Map<string, Promise<Performance[] | null>>();
const foundCache = new Map<string, Performance | null>();

async function fetchJson(path: string): Promise<unknown> {
    try {
        const response = await fetch(`${getBasePath()}${path}`);
        if (!response.ok) return null;
        return await response.json();
    } catch {
        return null;
    }
}

/** 검증된 페이지 인덱스만 돌려준다. 모양이 어긋나면 null(→ manifest 순회 폴백). */
export function parsePageIndex(raw: unknown): PerformancePageIndex | null {
    if (!raw || typeof raw !== 'object') return null;
    const candidate = raw as Partial<PerformancePageIndex>;
    if (!Array.isArray(candidate.pages) || candidate.pages.length === 0) return null;
    if (!candidate.pages.every((p) => typeof p === 'string' && p.startsWith('/'))) return null;
    if (!candidate.ids || typeof candidate.ids !== 'object') return null;
    const ids: Record<string, number> = {};
    for (const [id, pageNo] of Object.entries(candidate.ids)) {
        if (typeof pageNo === 'number' && Number.isInteger(pageNo) && pageNo >= 1 && pageNo <= candidate.pages.length) {
            ids[id.normalize('NFC')] = pageNo;
        }
    }
    return { v: candidate.v, generatedAt: candidate.generatedAt, pages: candidate.pages, ids };
}

/** id(또는 aliasIds)가 같은 항목을 찾는다. 한글 자모 분해(NFD)로 들어온 링크도 NFC로 맞춘다. */
export function matchPerformanceId(list: Performance[], id: string): Performance | null {
    const target = String(id || '').normalize('NFC');
    return list.find((item) => item.id.normalize('NFC') === target || item.aliasIds?.some((alias) => alias.normalize('NFC') === target)) || null;
}

function loadPageIndex(): Promise<PerformancePageIndex | null> {
    if (!pageIndexPromise) {
        pageIndexPromise = fetchJson(PAGE_INDEX_PATH).then((raw) => parsePageIndex(raw));
    }
    return pageIndexPromise;
}

function loadPage(path: string): Promise<Performance[] | null> {
    let promise = pagePromises.get(path);
    if (!promise) {
        promise = fetchJson(path).then((raw) => {
            if (!Array.isArray(raw)) return null;
            return safePerformanceList(raw);
        });
        pagePromises.set(path, promise);
    }
    return promise;
}

async function scanManifestForId(id: string): Promise<Performance | null> {
    const raw = await fetchJson(PAGE_MANIFEST_PATH);
    const pages = (raw as PageManifest | null)?.pages;
    if (!Array.isArray(pages) || pages.length === 0) return null;

    for (let i = 0; i < pages.length; i += SCAN_BATCH_SIZE) {
        const batch = pages.slice(i, i + SCAN_BATCH_SIZE).filter((p): p is string => typeof p === 'string');
        const loaded = await Promise.all(batch.map((p) => loadPage(p)));
        for (const list of loaded) {
            const hit = list ? matchPerformanceId(list, id) : null;
            if (hit) return hit;
        }
    }
    return null;
}

/**
 * 데이터셋(pages/*.json)에서 id로 공연 하나를 찾는다. 없으면 null.
 * 결과는 세션 동안 캐시한다. 호출측은 늦게 도착한 결과를 적용하기 전에 현재 hash를 확인해야 한다.
 */
export async function lookupPerformanceById(id: string): Promise<Performance | null> {
    const key = String(id || '').normalize('NFC');
    if (!key) return null;
    if (foundCache.has(key)) return foundCache.get(key) ?? null;

    let hit: Performance | null = null;
    const index = await loadPageIndex();
    if (index) {
        const pageNo = index.ids[key];
        if (pageNo) {
            const page = await loadPage(index.pages[pageNo - 1]);
            hit = page ? matchPerformanceId(page, key) : null;
        }
    } else {
        hit = await scanManifestForId(key);
    }

    if (hit) foundCache.set(key, hit);
    return hit;
}
