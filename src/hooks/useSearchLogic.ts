import { useState, useEffect, useMemo, useCallback } from 'react';
import { Performance } from '@/types';
import { useUnifiedSearch } from '@/hooks/useUnifiedSearch';
import type { UnifiedSearchResults } from '@/lib/unified-search';
import type { UnifiedSelection } from '@/components/search/UnifiedSearchResults';

interface UseSearchLogicProps {
    allPerformances: Performance[];
    initialSearchText?: string;
}

type SearchLocation = { lat: number; lng: number; name: string };
type UserLocation = { lat: number; lng: number };

/**
 * Legacy flat result shape still consumed by PerformanceList handlers
 * (type 'location' moves the list to that place; anything else is content).
 */
export type LegacySearchResult = {
    type: 'location' | 'stage' | 'video';
    name: string;
    address?: string;
    lat?: number;
    lng?: number;
    id?: string;
    category?: string;
    source?: string;
    venueId?: string;
};

export function selectionToLegacyResult(selection: UnifiedSelection): LegacySearchResult {
    if (selection.kind === 'location') {
        const e = selection.entry;
        return {
            type: 'location',
            name: e.name,
            address: e.address,
            lat: e.lat,
            lng: e.lng,
            category: e.category,
            source: e.locationKind === 'place' ? 'kakao' : 'local',
            venueId: e.placeId,
        };
    }
    const e = selection.entry;
    return { type: e.genre === 'movie' ? 'video' : 'stage', name: e.title, address: e.venue, id: e.id, lat: e.lat, lng: e.lng };
}

function flatten(results: UnifiedSearchResults): LegacySearchResult[] {
    return [
        ...results.contents.map((hit) => selectionToLegacyResult({ kind: 'content', entry: hit.entry })),
        ...results.locations.map((hit) => selectionToLegacyResult({ kind: 'location', entry: hit.entry })),
    ];
}

/**
 * Main page search state. Since the unified-search upgrade there is no 공연/지역 mode
 * switch in the UI: one query returns 콘텐츠 + 지역 groups. 'searchMode' remains only as
 * the *applied* list filter (keyword text vs. a picked location + radius).
 */
export function useSearchLogic({ initialSearchText = '' }: UseSearchLogicProps) {
    const [searchText, setSearchText] = useState(initialSearchText);
    const [searchMode, setSearchMode] = useState<'keyword' | 'location'>('keyword');
    const [searchLocation, setSearchLocation] = useState<SearchLocation | null>(null);
    const [userLocation, setUserLocation] = useState<UserLocation | null>(null);
    const [userAddress, setUserAddress] = useState<string | null>(null);
    const [radius, setRadius] = useState<number>(1);
    const [isDropdownOpen, setIsDropdownOpen] = useState(false);
    const [highlightedIndex, setHighlightedIndex] = useState<number>(-1);
    const [searchIntent, setSearchIntent] = useState(false);

    useEffect(() => {
        setSearchText(initialSearchText);
    }, [initialSearchText]);

    useEffect(() => {
        // Old builds persisted the 공연/지역 toggle; it no longer exists.
        try { localStorage.removeItem('cultureflow_search_mode'); } catch { /* ignore */ }
    }, []);

    // While a picked location is applied, the box shows its name – don't re-search it.
    const isShowingPickedLocation = searchMode === 'location' && Boolean(searchLocation) && searchText === searchLocation?.name;
    const unified = useUnifiedSearch({
        query: isShowingPickedLocation ? '' : searchText,
        enabled: searchIntent || isDropdownOpen,
        contentLimit: 40,
        locationLimit: 20,
    });

    const searchResults = useMemo(() => flatten(unified.results), [unified.results]);

    useEffect(() => {
        setHighlightedIndex(-1);
    }, [unified.results]);

    const activateSearch = useCallback(() => setSearchIntent(true), []);

    return {
        searchText,
        setSearchText,
        searchMode,
        setSearchMode,
        searchLocation,
        setSearchLocation,
        userLocation,
        setUserLocation,
        userAddress,
        setUserAddress,
        radius,
        setRadius,
        isDropdownOpen,
        setIsDropdownOpen,
        highlightedIndex,
        setHighlightedIndex,
        searchResults,
        kakaoSearchResults: [] as LegacySearchResult[],
        unifiedResults: unified.results,
        unifiedStatus: unified.status,
        isUnifiedPending: unified.isSettling || unified.isPlacesLoading,
        activateSearch,
    };
}
