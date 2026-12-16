'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { loadKakaoMapSdk } from '@/lib/kakao-map-sdk';
import { collapseDuplicateLeadingLocationToken } from '@/lib/location-text';
import {
    buildLocationEntry,
    EMPTY_RESULTS,
    getLoadedSearchIndex,
    isChoseongQuery,
    loadSearchIndex,
    normalizeText,
    searchUnified,
    type LocationEntry,
    type SearchIndex,
    type UnifiedSearchResults,
} from '@/lib/unified-search';

type KakaoPlace = {
    id?: string;
    place_name: string;
    road_address_name?: string;
    address_name?: string;
    y: string;
    x: string;
    category_group_name?: string;
    category_name?: string;
};

type KakaoServices = {
    Places?: new () => {
        keywordSearch: (
            query: string,
            callback: (data: KakaoPlace[], status: unknown) => void,
            options?: { size?: number },
        ) => void;
    };
    Status?: { OK?: unknown };
};

function getKakaoServices(): KakaoServices | undefined {
    if (typeof window === 'undefined') return undefined;
    const kakao = (window as unknown as { kakao?: { maps?: { services?: KakaoServices } } }).kakao;
    return kakao?.maps?.services;
}

function runKakaoKeywordSearch(query: string): Promise<LocationEntry[]> {
    return loadKakaoMapSdk().then(() => new Promise<LocationEntry[]>((resolve) => {
        const kakao = (window as unknown as { kakao?: { maps?: { load?: (cb: () => void) => void } } }).kakao;
        const finish = () => {
            const services = getKakaoServices();
            if (!services?.Places) {
                resolve([]);
                return;
            }
            const ps = new services.Places();
            ps.keywordSearch(query, (data, status) => {
                if (status !== services.Status?.OK || !Array.isArray(data)) {
                    resolve([]);
                    return;
                }
                const lower = query.toLowerCase();
                resolve(data
                    .filter((place) => {
                        const category = place.category_name || '';
                        const irrelevant = /서비스,산업|부동산|기업|금융|의료|병원|약국/.test(category);
                        return !irrelevant || place.place_name.toLowerCase().includes(lower);
                    })
                    .map((place) => buildLocationEntry({
                        name: collapseDuplicateLeadingLocationToken(place.place_name),
                        address: collapseDuplicateLeadingLocationToken(place.road_address_name || place.address_name || ''),
                        lat: parseFloat(place.y),
                        lng: parseFloat(place.x),
                        locationKind: 'place',
                        category: place.category_group_name || (place.category_name || '').split('>').pop()?.trim(),
                        placeId: place.id,
                    }))
                    .filter((entry) => Number.isFinite(entry.lat) && Number.isFinite(entry.lng)));
            }, { size: 10 });
        };
        if (kakao?.maps?.load) kakao.maps.load(finish);
        else finish();
    })).catch(() => []);
}

const placesCache = new Map<string, LocationEntry[]>();

export type UnifiedSearchStatus = 'idle' | 'loading' | 'ready' | 'error';

type UseUnifiedSearchOptions = {
    query: string;
    /** Start loading the index (e.g. on first focus). Once loaded it stays loaded. */
    enabled: boolean;
    genres?: string[] | null;
    contentLimit?: number;
    locationLimit?: number;
    debounceMs?: number;
    withKakaoPlaces?: boolean;
};

export function useUnifiedSearch({
    query,
    enabled,
    genres = null,
    contentLimit,
    locationLimit,
    debounceMs = 120,
    withKakaoPlaces = true,
}: UseUnifiedSearchOptions) {
    const [index, setIndex] = useState<SearchIndex | null>(() => getLoadedSearchIndex());
    const [status, setStatus] = useState<UnifiedSearchStatus>(() => (getLoadedSearchIndex() ? 'ready' : 'idle'));
    const [debouncedQuery, setDebouncedQuery] = useState(query);
    const [places, setPlaces] = useState<{ query: string; items: LocationEntry[] }>({ query: '', items: [] });
    const [isPlacesLoading, setIsPlacesLoading] = useState(false);
    const latestQueryRef = useRef(query);

    const ensureLoaded = useCallback(() => {
        if (getLoadedSearchIndex()) {
            setIndex(getLoadedSearchIndex());
            setStatus('ready');
            return;
        }
        setStatus((s) => (s === 'ready' ? s : 'loading'));
        loadSearchIndex()
            .then((loaded) => {
                setIndex(loaded);
                setStatus('ready');
            })
            .catch(() => setStatus('error'));
    }, []);

    useEffect(() => {
        // Lazy: only fetch once the user shows intent (focus) or a query is present.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        if ((enabled || query.trim()) && !index) ensureLoaded();
    }, [enabled, ensureLoaded, index, query]);

    useEffect(() => {
        latestQueryRef.current = query;
        if (!query.trim()) {
            // eslint-disable-next-line react-hooks/set-state-in-effect
            setDebouncedQuery('');
            return;
        }
        const timer = setTimeout(() => setDebouncedQuery(query), debounceMs);
        return () => clearTimeout(timer);
    }, [debounceMs, query]);

    useEffect(() => {
        const q = query.trim();
        if (!withKakaoPlaces || q.length < 2 || isChoseongQuery(q)) {
            // eslint-disable-next-line react-hooks/set-state-in-effect
            setIsPlacesLoading(false);
            return;
        }
        const cacheKey = normalizeText(q);
        const cached = placesCache.get(cacheKey);
        if (cached) {
            setPlaces({ query: q, items: cached });
            setIsPlacesLoading(false);
            return;
        }
        setIsPlacesLoading(true);
        let cancelled = false;
        const timer = setTimeout(() => {
            void runKakaoKeywordSearch(q).then((items) => {
                placesCache.set(cacheKey, items);
                if (cancelled || latestQueryRef.current.trim() !== q) return;
                setPlaces({ query: q, items });
                setIsPlacesLoading(false);
            });
        }, 280);
        return () => {
            cancelled = true;
            clearTimeout(timer);
        };
    }, [query, withKakaoPlaces]);

    const genresKey = genres ? genres.join(',') : '';
    const results: UnifiedSearchResults = useMemo(() => {
        if (!debouncedQuery.trim()) return EMPTY_RESULTS;
        const extra = places.query && normalizeText(places.query) === normalizeText(debouncedQuery) ? places.items : [];
        return searchUnified(index, debouncedQuery, {
            genres: genresKey ? genresKey.split(',') : null,
            contentLimit,
            locationLimit,
            extraLocations: extra,
        });
    }, [contentLimit, debouncedQuery, genresKey, index, locationLimit, places]);

    const isSettling = query.trim() !== debouncedQuery.trim();

    return { results, status, ensureLoaded, isPlacesLoading, isSettling, index };
}
