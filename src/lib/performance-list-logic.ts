/**
 * Pure helpers extracted from components/PerformanceList.tsx so they can be unit tested
 * (tests/performance-list-logic.test.ts). Behavior is unchanged from the inline versions.
 */
import type { Performance } from '@/types';
import { buildGenreCounts, type GenreCounts } from '@/lib/genre-availability';
import type { DateFilterId, PriceFilterId } from '@/lib/constants';

/** Category pages only show the genres of that page. */
export function scopeByCategory(
    all: Performance[],
    categoryGenreFilter: string | string[] | undefined | null,
    isCategoryPage: boolean,
) {
    if (!isCategoryPage || !categoryGenreFilter) return all;
    const allowed = new Set(Array.isArray(categoryGenreFilter) ? categoryGenreFilter : [categoryGenreFilter]);
    return all.filter((performance) => allowed.has(performance.genre));
}

/** Category pages keep the build-time aggregate counts; the home feed recomputes once everything is loaded. */
export function resolveGenreCounts(opts: {
    all: Performance[];
    initialGenreCounts?: GenreCounts | null;
    isCategoryPage: boolean;
    isDataFullyLoaded: boolean;
}): GenreCounts {
    const hasInitial = !!opts.initialGenreCounts && Object.keys(opts.initialGenreCounts).length > 0;
    if (opts.isCategoryPage && hasInitial) return opts.initialGenreCounts as GenreCounts;
    if (opts.isDataFullyLoaded) return buildGenreCounts(opts.all);
    if (hasInitial) return opts.initialGenreCounts as GenreCounts;
    return buildGenreCounts(opts.all);
}

export function resolveTotalItemCount(opts: {
    buildItemCount?: number | null;
    performanceTotal: number;
    genreCounts: GenreCounts;
    isCategoryPage: boolean;
}) {
    if (opts.buildItemCount && !opts.isCategoryPage) return opts.buildItemCount;
    if (opts.performanceTotal) return opts.performanceTotal;
    return Object.values(opts.genreCounts).reduce((sum, count) => sum + count, 0);
}

export function resolveDisplayFilteredCount(opts: {
    isSearchDataLoading: boolean;
    isDefaultBrowse: boolean;
    isCategoryPage: boolean;
    initialFilteredCount?: number | null;
    performanceTotal: number;
    filteredLength: number;
}) {
    if (opts.isSearchDataLoading) return 0;
    if (opts.isCategoryPage && opts.initialFilteredCount && opts.isDefaultBrowse) return opts.initialFilteredCount;
    if (!opts.isCategoryPage && opts.isDefaultBrowse && opts.performanceTotal > opts.filteredLength) return opts.performanceTotal;
    return opts.filteredLength;
}

/** First few cards of each rail, deduplicated by id, whose posters are preloaded. */
export function buildPosterWarmupItems(rails: {
    keyword: Performance[];
    personalized: Performance[];
    recommended: Performance[];
    display: Performance[];
}) {
    const seen = new Set<string>();
    const candidates = [
        ...rails.keyword.slice(0, 2),
        ...rails.personalized.slice(0, 2),
        ...rails.recommended.slice(0, 2),
        ...rails.display.slice(0, 4),
    ];
    return candidates.filter((item) => {
        if (!item?.id || seen.has(item.id)) return false;
        seen.add(item.id);
        return true;
    });
}

/** URL the search box pushes: genre path plus q/mode/lat/lng/venue/date/price. */
export function buildSearchUrl(opts: {
    query: string;
    mode: 'keyword' | 'location';
    location: { lat: number; lng: number; name: string } | null;
    genre: string;
    date: DateFilterId | null;
    price: PriceFilterId | null;
}) {
    const path = opts.genre === 'all' ? '/' : `/${opts.genre === 'play' ? 'theater' : opts.genre}`;
    const params = new URLSearchParams();
    if (opts.query.trim()) params.set('q', opts.query.trim());
    params.set('mode', opts.mode);
    if (opts.mode === 'location' && opts.location) {
        params.set('lat', String(opts.location.lat));
        params.set('lng', String(opts.location.lng));
        params.set('venue', opts.location.name);
    }
    if (opts.date) params.set('date', opts.date);
    if (opts.price) params.set('price', opts.price);
    return `${path}?${params.toString()}`;
}
