'use client';

import { stripBasePath } from '@/lib/base-path';
import { Suspense, useEffect, useRef, useState, useCallback, useMemo } from 'react';
import { GENRES, GENRE_STYLES, SPORTS_GENRES } from '@/lib/constants';
import { getDistanceFromLatLonInKm } from '@/lib/utils';
import { clsx } from 'clsx';
import { Performance, FavoriteVenuePreference } from '@/types';
import { X, Heart, RotateCw, Plus, Minus, ExternalLink, Locate, Filter, CloudSun, Calendar, Droplets, Navigation, Search } from 'lucide-react';
import { useRouter } from 'next/navigation';
import SearchParamsBridge from './SearchParamsBridge';

// Empty URLSearchParams sentinel for static prerender. See
// SearchParamsBridge for rationale.
const EMPTY_SEARCH_PARAMS = new URLSearchParams();
import { useUserPreferences } from '@/hooks/useUserPreferences';
import { usePerformanceData } from '@/hooks/usePerformanceData';
import { buildGenreCounts, getAvailableGenres, getGenreNavigationItems, isGenreAvailable, type GenreCounts } from '@/lib/genre-availability';
import type { DataBuildInfo } from '@/lib/build-info';
import { createFavoriteVenuePreference, favoriteVenueMatchesIdentity } from '@/lib/favorite-venues';
import { getExternalContentLink } from '@/lib/performance-links';
import Portal from './ui/Portal';
import ImageWithFallback from './ImageWithFallback';
import { loadKakaoMapSdk } from '@/lib/kakao-map-sdk';
import CinemaTimetablePanel from './CinemaTimetablePanel';
import UnifiedSearchResults, { type ResultTab, type UnifiedSelection } from './search/UnifiedSearchResults';
import { useUnifiedSearch } from '@/hooks/useUnifiedSearch';
import { addRecentSearch, clearRecentSearches, getRecentSearches, removeRecentSearch, type ContentEntry, type LocationEntry } from '@/lib/unified-search';

// Weather interface
interface DailyWeather {
    date: string;
    maxTemp: number;
    minTemp: number;
    avgTemp: number;
    pop: number; // probability of precipitation
    rain: number;
    snow: number;
    weatherCode: number;
}

interface Cinema {
    name: string;
    address: string;
    lat: number;
    lng: number;
    brand: string;
    relayTheaterId?: string;
}
interface Venue {
    name?: string;
    address?: string;
    lat?: number;
    lng?: number;
    district?: string;
    refined_name?: string;
}

type MapSearchCenter = {
    lat: number;
    lng: number;
    name: string;
    /** Optional zoom level to apply when the center comes from a search pick. */
    level?: number;
};

type VenueGroup = Venue & {
    groupKey: string;
    venueName: string;
    venueKey: string;
    address?: string;
    lat: number;
    lng: number;
    brand?: string;
    relayTheaterId?: string;
    type: 'performance' | 'cinema';
    performances: Performance[];
    kakaoLatLng: KakaoLatLng | null;
    firstAppearanceIndex: number;
};

type MapVenueGroupPayload = Omit<VenueGroup, 'kakaoLatLng' | 'performances'> & {
    performances: Performance[];
};

type GenreStyle = (typeof GENRE_STYLES)[keyof typeof GENRE_STYLES];

function getCinemaMarkerLabel(brand?: string) {
    if (!brand) return '영';
    if (/cgv/i.test(brand)) return 'C';
    if (/롯데/.test(brand)) return 'L';
    if (/메가박스/.test(brand)) return 'M';
    return '영';
}

interface KakaoLatLng {
    getLat(): number;
    getLng(): number;
}

interface KakaoBounds {
    contain(latlng: KakaoLatLng): boolean;
    extend(latlng: KakaoLatLng): void;
    getSouthWest(): KakaoLatLng;
    getNorthEast(): KakaoLatLng;
}

interface KakaoMap {
    getBounds(): KakaoBounds;
    getCenter(): KakaoLatLng;
    panTo(latlng: KakaoLatLng): void;
    setCenter(latlng: KakaoLatLng): void;
    setLevel(level: number, options?: { animate?: boolean }): void;
    getLevel(): number;
    setBounds(bounds: KakaoBounds, top?: number, right?: number, bottom?: number, left?: number): void;
    relayout(): void;
}

interface KakaoOverlay {
    setMap(map: KakaoMap | null): void;
}

interface KakaoMarker {
    setMap(map: KakaoMap | null): void;
    setImage(image: unknown): void;
    setZIndex(zIndex: number): void;
    getZIndex(): number;
    _venueName?: string;
    _groupKey?: string;
    _color?: string;
    _text?: string;
    _normalIcon?: unknown;
    _selectedIcon?: unknown;
}

interface KakaoClusterer {
    clear(): void;
    addMarkers(markers: KakaoMarker[], noDraw?: boolean): void;
    removeMarkers(markers: KakaoMarker[], noDraw?: boolean): void;
    redraw(): void;
}

interface KakaoGeocoderAddressResult {
    road_address?: {
        address_name?: string;
    };
    address: {
        address_name: string;
    };
}

interface WeatherApiResponse {
    daily?: {
        time: string[];
        temperature_2m_max: number[];
        temperature_2m_min: number[];
        temperature_2m_mean: number[];
        precipitation_probability_max: number[];
        rain_sum: number[];
        snowfall_sum: number[];
        weather_code: number[];
    };
}

const SEOUL_STATION = { lat: 37.554648, lng: 126.972559 };
const MAX_RENDERED_MARKERS = 320;
const DEFAULT_RENDERED_MARKERS = 160;
let mapVenueGroupsCache: VenueGroup[] | null = null;
let mapVenueGroupsPromise: Promise<VenueGroup[]> | null = null;

const getBasePath = () => process.env.NEXT_PUBLIC_BASE_PATH || '';

function normalizeSearchValue(value?: string | null) {
    return (value || '').replace(/\s+/g, '').toLowerCase();
}

type MapIndexPayload = {
    v: number;
    g: Array<{
        k: string; n: string; vk?: string; a?: string; r?: string; t?: string;
        lat: number; lng: number; f?: number; p: Array<Record<string, unknown>>;
    }>;
};

function hydrateMapIndex(payload: MapIndexPayload): VenueGroup[] {
    const groups: VenueGroup[] = [];
    for (const g of payload.g || []) {
        if (!Number.isFinite(g.lat) || !Number.isFinite(g.lng)) continue;
        const venueKey = g.vk || g.n;
        const performances = (g.p || []).map((raw) => ({
            venue: g.n,
            venueKey,
            address: g.a || '',
            region: g.r || '',
            lat: g.lat,
            lng: g.lng,
            ...raw,
        }) as unknown as Performance);
        groups.push({
            groupKey: g.k,
            venueName: g.n,
            venueKey,
            address: g.a,
            lat: g.lat,
            lng: g.lng,
            type: g.t === 'cinema' ? 'cinema' : 'performance',
            performances,
            kakaoLatLng: null,
            firstAppearanceIndex: g.f ?? 0,
        });
    }
    return groups;
}

async function fetchMapGroups(): Promise<VenueGroup[]> {
    // 1) compact, pre-deduplicated index generated at build time (~4.7MB vs ~23MB before)
    try {
        const response = await fetch(getBasePath() + '/data/map-index.json');
        if (response.ok) {
            const groups = hydrateMapIndex(await response.json() as MapIndexPayload);
            if (groups.length > 0) return groups;
        }
    } catch (error) {
        console.warn('map-index.json unavailable, falling back to map-venues.json', error);
    }
    // 2) legacy venue-grouped payload
    const response = await fetch(getBasePath() + '/data/map-venues.json');
    const payload = (response.ok ? await response.json() : []) as MapVenueGroupPayload[];
    return payload
        .filter((group) => Number.isFinite(group.lat) && Number.isFinite(group.lng))
        .map((group) => ({
            ...group,
            type: group.type || 'performance',
            performances: Array.isArray(group.performances) ? group.performances : [],
            kakaoLatLng: null,
        } satisfies VenueGroup));
}

function loadMapVenueGroups() {
    if (mapVenueGroupsCache) return Promise.resolve(mapVenueGroupsCache);
    if (mapVenueGroupsPromise) return mapVenueGroupsPromise;

    mapVenueGroupsPromise = fetchMapGroups()
        .then((groups) => {
            mapVenueGroupsCache = groups;
            return groups;
        })
        .catch((error) => {
            console.warn('Failed to load venue-grouped map payload', error);
            return [] as VenueGroup[];
        })
        .finally(() => {
            mapVenueGroupsPromise = null;
        });

    return mapVenueGroupsPromise;
}

/**
 * Merge groups that are the same venue (same normalized name within 50m).
 * O(n) via name buckets – the previous pairwise scan was O(n²) with a regex per
 * comparison and froze the main thread for ~10s on phones (≈4k groups → ~8M checks).
 */
function mergeDuplicateVenueGroups(groupsMap: Map<string, VenueGroup>) {
    const buckets = new Map<string, VenueGroup[]>();
    for (const group of Array.from(groupsMap.values())) {
        if (group.type === 'cinema') continue;
        const nameKey = normalizeSearchValue(group.venueName);
        const candidates = buckets.get(nameKey);
        const duplicate = candidates?.find((candidate) => getDistanceFromLatLonInKm(candidate.lat, candidate.lng, group.lat, group.lng) <= 0.05);
        if (duplicate) {
            const seen = new Set(duplicate.performances.map((perf) => perf.id));
            const additions = group.performances.filter((perf) => !seen.has(perf.id));
            if (additions.length > 0) duplicate.performances = [...duplicate.performances, ...additions];
            groupsMap.delete(group.groupKey);
            continue;
        }
        if (candidates) candidates.push(group);
        else buckets.set(nameKey, [group]);
    }
}

function escapeHtml(value: string) {
    return value.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] as string));
}

function getGenreStyle(genreId?: string): GenreStyle {
    return GENRE_STYLES[genreId as keyof typeof GENRE_STYLES] ?? GENRE_STYLES.all;
}

function getMarkerRenderBudget(map: KakaoMap | null) {
    if (!map) return DEFAULT_RENDERED_MARKERS;

    const level = map.getLevel();
    const desktopBudget = level >= 8
        ? 120
        : level >= 6
            ? 180
            : level >= 4
                ? 260
                : MAX_RENDERED_MARKERS;
    const isCompactViewport = typeof window !== 'undefined' && window.innerWidth < 768;
    return isCompactViewport ? Math.max(90, Math.round(desktopBudget * 0.68)) : desktopBudget;
}

function isVenueWithinBounds(venue: Pick<VenueGroup, 'lat' | 'lng'>, bounds: KakaoBounds) {
    const southWest = bounds.getSouthWest();
    const northEast = bounds.getNorthEast();
    return venue.lat >= southWest.getLat()
        && venue.lat <= northEast.getLat()
        && venue.lng >= southWest.getLng()
        && venue.lng <= northEast.getLng();
}

interface MapViewProps {
    initialPerformances: Performance[];
    initialCinemas?: Cinema[];
    initialGenreCounts?: GenreCounts;
    buildInfo?: DataBuildInfo | null;
    lastUpdated: string;
    embeddedSearchParams?: string;
    onClose?: () => void;
    favoriteVenues?: FavoriteVenuePreference[];
    onToggleFavoriteVenue?: (venue: FavoriteVenuePreference) => void;
}

export default function MapView({
    initialPerformances,
    initialCinemas = [],
    initialGenreCounts,
    buildInfo,
    lastUpdated,
    embeddedSearchParams,
    onClose,
    favoriteVenues: propFavoriteVenues,
    onToggleFavoriteVenue: propOnToggleFavoriteVenue,
}: MapViewProps) {
    const router = useRouter();
    // searchParams is populated by <SearchParamsBridge> after mount. Initial
    // render uses EMPTY_SEARCH_PARAMS so the static prerender doesn't bail out
    // to client-side rendering.
    const [searchParams, setSearchParams] = useState<URLSearchParams>(() => (
        embeddedSearchParams ? new URLSearchParams(embeddedSearchParams) : EMPTY_SEARCH_PARAMS
    ));
    const isEmbedded = typeof embeddedSearchParams === 'string';

    // Self-contained state from URL params
    const searchMode = (searchParams.get('mode') as 'keyword' | 'location') || 'keyword';
    const searchText = searchParams.get('q') || '';
    const paramLat = searchParams.get('lat') ? parseFloat(searchParams.get('lat')!) : null;
    const paramLng = searchParams.get('lng') ? parseFloat(searchParams.get('lng')!) : null;
    const centerName = searchParams.get('venue') || '';

    // Default center: try user's GPS first, fall back to Seoul Station
    const [geoCenter, setGeoCenter] = useState<MapSearchCenter | null>(null); const [geoFailed, setGeoFailed] = useState(false); const [isRetryingLocation, setIsRetryingLocation] = useState(false);
    const [isCategoryMenuOpen, setIsCategoryMenuOpen] = useState(false);
    const [selectedMapGenre, setSelectedMapGenre] = useState<string>(() => {
        const params = embeddedSearchParams ? new URLSearchParams(embeddedSearchParams) : (typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : EMPTY_SEARCH_PARAMS);
        const paramGenre = params.get('genre');
        if (paramGenre) return paramGenre;
        if (typeof window !== 'undefined') {
            const parts = stripBasePath(window.location.pathname).split('/').filter(Boolean);
            if (parts.length > 0 && parts[0] !== 'map' && parts[0] !== 'p' && parts[0] !== 'calendar') {
                return parts[0];
            }
        }
        return 'all';
    });
    const [precomputedVenueGroups, setPrecomputedVenueGroups] = useState<VenueGroup[] | null>(() => mapVenueGroupsCache);
    
    // Independent search center for the map - triggers marker reloading
    const [mapSearchCenter, setMapSearchCenter] = useState<MapSearchCenter | null>(null);

    // --- Unified search (contents + locations) ---
    const [mapQuery, setMapQuery] = useState('');
    const [hasSearchIntent, setHasSearchIntent] = useState(false);
    const [isSearchFocused, setIsSearchFocused] = useState(false);
    const [isSearchPanelOpen, setIsSearchPanelOpen] = useState(false);
    const [searchTab, setSearchTab] = useState<ResultTab>('all');
    const [searchActiveIndex, setSearchActiveIndex] = useState(-1);
    const [recentSearches, setRecentSearches] = useState<string[]>([]);
    const [highlightPerfId, setHighlightPerfId] = useState<string | null>(null);
    const searchItemsRef = useRef<UnifiedSelection[]>([]);
    const searchInputRef = useRef<HTMLInputElement>(null);
    const pendingFocusPerfRef = useRef<string | null>(null);
    const handleSearchItemsChange = useCallback((items: UnifiedSelection[]) => {
        searchItemsRef.current = items;
    }, []);

    const [weatherData, setWeatherData] = useState<DailyWeather[]>([]);
    const [isWeatherLoading, setIsWeatherLoading] = useState(false);
    const [isWeatherOpen, setIsWeatherOpen] = useState(false);
    const [weatherAddress, setWeatherAddress] = useState<string>('');
    const [showExtendedForecast, setShowExtendedForecast] = useState(false);
    const [mapLoadError, setMapLoadError] = useState<string | null>(null);

    const getGenreFromLocation = useCallback((params: URLSearchParams) => {
        const paramGenre = params.get('genre');
        if (paramGenre) return paramGenre;
        if (typeof window !== 'undefined') {
            const parts = stripBasePath(window.location.pathname).split('/').filter(Boolean);
            if (parts.length > 0 && parts[0] !== 'map' && parts[0] !== 'p' && parts[0] !== 'calendar') {
                return parts[0];
            }
        }
        return 'all';
    }, []);

    useEffect(() => {
        if (isEmbedded || typeof window === 'undefined') return;
        const nextParams = new URLSearchParams(window.location.search);
        setSearchParams(nextParams);
        setSelectedMapGenre(getGenreFromLocation(nextParams));
    }, [getGenreFromLocation, isEmbedded]);

    useEffect(() => {
        if (!isEmbedded || typeof embeddedSearchParams !== 'string') return;
        const nextParams = new URLSearchParams(embeddedSearchParams);
        setSearchParams(nextParams);
        setSelectedMapGenre(getGenreFromLocation(nextParams));
    }, [embeddedSearchParams, getGenreFromLocation, isEmbedded]);

    const handleSearchParams = useCallback((params: URLSearchParams) => {
        const nextParams = new URLSearchParams(params.toString());
        if (!nextParams.toString() && typeof window !== 'undefined' && window.location.search) {
            const locationParams = new URLSearchParams(window.location.search);
            setSearchParams(locationParams);
            setSelectedMapGenre(getGenreFromLocation(locationParams));
            return;
        }

        setSearchParams(nextParams);
        setSelectedMapGenre(getGenreFromLocation(nextParams));
    }, [getGenreFromLocation]);

    const geoAttempted = useRef(false);

    // Request geolocation on mount (only if no explicit lat/lng in URL)
    useEffect(() => {
        if (geoAttempted.current || paramLat) return;
        geoAttempted.current = true;

        if (!navigator.geolocation) {
            setGeoFailed(true);
            return;
        }

        navigator.geolocation.getCurrentPosition(
            (pos) => {
                setGeoCenter({ lat: pos.coords.latitude, lng: pos.coords.longitude, name: '내 위치' }); setGeoFailed(false);
            },
            () => {
                setGeoFailed(true);
            },
            { enableHighAccuracy: false, timeout: 5000, maximumAge: 300000 }
        );
    }, [paramLat]); const retryGeolocation = useCallback(() => { if (!navigator.geolocation) { setGeoFailed(true); return; } setIsRetryingLocation(true); navigator.geolocation.getCurrentPosition((pos) => { const lat = pos.coords.latitude; const lng = pos.coords.longitude; setGeoCenter({ lat, lng, name: '내 위치' }); setGeoFailed(false); setIsRetryingLocation(false); setMapSearchCenter({ lat, lng, name: '내 위치' }); }, () => { setGeoFailed(true); setIsRetryingLocation(false); }, { enableHighAccuracy: true, timeout: 10000 }); }, []);

    // Resolve center: URL params > GPS > Seoul Station
    const centerLocation = useMemo(() => {
        if (paramLat && paramLng) {
            return { lat: paramLat, lng: paramLng, name: centerName };
        }
        if (geoCenter) return geoCenter;
        return { ...SEOUL_STATION, name: '서울역' };
    }, [paramLat, paramLng, centerName, geoCenter]);

    // Update mapSearchCenter when initial centerLocation is resolved.
    // Explicit URL coordinates must win even if the first static render started
    // with the Seoul fallback before SearchParamsBridge hydrated.
    useEffect(() => {
        if (Number.isFinite(paramLat) && Number.isFinite(paramLng)) {
            setMapSearchCenter(centerLocation);
            return;
        }

        setMapSearchCenter((previousCenter) => previousCenter ?? centerLocation);
    }, [centerLocation, paramLat, paramLng]);

    // Load full data client-side
    // The map renders from the compact venue-group index only. It used to also pull
    // map-items.json + venues.json (another ~11MB) and re-group them on the main thread.
    const { cinemas: clientCinemas } = usePerformanceData({
        initialPerformances,
        performanceLoadPolicy: 'initial-only',
        backgroundLoadPriority: 'immediate',
        loadCinemas: true,
        loadVenues: false,
    });
    const isDataFullyLoaded = precomputedVenueGroups !== null;
    const unifiedSearch = useUnifiedSearch({
        query: mapQuery,
        enabled: hasSearchIntent,
        genres: selectedMapGenre && selectedMapGenre !== 'all' ? [selectedMapGenre] : null,
        contentLimit: 60,
        locationLimit: 30,
    });
    const allPerformances = useMemo(() => {
        if (!precomputedVenueGroups) return initialPerformances;
        const list: Performance[] = [];
        for (const group of precomputedVenueGroups) {
            for (const perf of group.performances) list.push(perf);
        }
        return list;
    }, [initialPerformances, precomputedVenueGroups]);

    useEffect(() => {
        let isCancelled = false;

        void loadMapVenueGroups().then((groups) => {
            if (!isCancelled) {
                setPrecomputedVenueGroups(groups);
            }
        });

        return () => {
            isCancelled = true;
        };
    }, []);
    const cinemas = clientCinemas.length > 0 ? clientCinemas : initialCinemas;
    const genreCounts = useMemo(() => {
        if (isDataFullyLoaded) return buildGenreCounts(allPerformances);
        if (initialGenreCounts && Object.keys(initialGenreCounts).length > 0) return initialGenreCounts;
        return buildGenreCounts(allPerformances);
    }, [allPerformances, initialGenreCounts, isDataFullyLoaded]);
    const availableGenres = useMemo(() => getAvailableGenres(genreCounts), [genreCounts]);
    const genreNavigationItems = useMemo(() => getGenreNavigationItems(genreCounts), [genreCounts]);
    const totalItemCount = useMemo(() => {
        if (buildInfo?.itemCount) return buildInfo.itemCount;
        return Object.values(genreCounts).reduce((sum, count) => sum + count, 0);
    }, [buildInfo?.itemCount, genreCounts]);
    const availableGenreCount = useMemo(() => {
        return availableGenres.filter((genre) => genre.id !== 'all').length;
    }, [availableGenres]);

    // Self-contained user preferences
    const { favoriteVenues: localFavoriteVenues, toggleFavoriteVenue: localToggleFavoriteVenue } = useUserPreferences();
    const favoriteVenues = propFavoriteVenues !== undefined ? propFavoriteVenues : localFavoriteVenues;
    const toggleFavoriteVenue = propOnToggleFavoriteVenue !== undefined ? propOnToggleFavoriteVenue : localToggleFavoriteVenue;

    useEffect(() => {
        const requestedGenre = searchParams.get('genre');
        if (requestedGenre && requestedGenre === selectedMapGenre) return;

        const hasGenreCounts = Object.values(genreCounts).some((count) => count > 0);
        if (!hasGenreCounts) return;

        if (selectedMapGenre !== 'all' && !isGenreAvailable(genreCounts, selectedMapGenre)) {
            setSelectedMapGenre('all');
        }
    }, [genreCounts, searchParams, selectedMapGenre]);


    // === Map State ===
    const mapRef = useRef<HTMLDivElement>(null);
    const [mapInstance, setMapInstance] = useState<KakaoMap | null>(null);
    const [selectedVenue, setSelectedVenue] = useState<string | null>(null);
    const [visibleVenues, setVisibleVenues] = useState<VenueGroup[]>([]);

    useEffect(() => {
        if (!selectedVenue || !scrollRef.current) return;
        const container = scrollRef.current;
        const cardElement = container.querySelector(`[data-group-key="${selectedVenue}"]`) as HTMLElement;
        if (cardElement) {
            const containerWidth = container.clientWidth;
            const cardWidth = cardElement.clientWidth;
            const cardLeft = cardElement.offsetLeft;
            const targetScrollLeft = cardLeft - (containerWidth / 2) + (cardWidth / 2);
            container.scrollTo({
                left: targetScrollLeft,
                behavior: 'smooth'
            });
        }
    }, [selectedVenue]);
    const [renderedMarkerVenues, setRenderedMarkerVenues] = useState<VenueGroup[]>([]);
    const [showSearchHereBtn, setShowSearchHereBtn] = useState(false);
    const [isMapReady, setIsMapReady] = useState(false);
    const markersRef = useRef<KakaoMarker[]>([]);
    const markersByGroupKeyRef = useRef<Map<string, KakaoMarker>>(new Map());
    const selectedVenueRef = useRef<string | null>(null);
    const previousSelectedVenueRef = useRef<string | null>(null);
    const renderedMarkerKeyRef = useRef('');
    const mapOverlaysRef = useRef<KakaoOverlay[]>([]);
    const popupOverlayRef = useRef<KakaoOverlay | null>(null);

    const allVenueGroups = useRef<Record<string, VenueGroup>>({});
    const allVenuesList = useRef<VenueGroup[]>([]);
    const centerLocationRef = useRef<MapSearchCenter>(centerLocation);
    const selectedMapGenreRef = useRef(selectedMapGenre);
    const lastProcessedCenterRef = useRef<MapSearchCenter | null>(null);

    // Drag scroll for venue list
    const scrollRef = useRef<HTMLDivElement>(null);
    const [isDragging, setIsDragging] = useState(false);
    const [startX, setStartX] = useState(0);
    const [scrollLeft, setScrollLeft] = useState(0);
    const isDragClicked = useRef(false);

    const onMouseDown = (e: React.MouseEvent) => {
        setIsDragging(true);
        isDragClicked.current = false;
        if (scrollRef.current) {
            setStartX(e.pageX - scrollRef.current.offsetLeft);
            setScrollLeft(scrollRef.current.scrollLeft);
        }
    };
    const onMouseLeave = () => setIsDragging(false);
    const onMouseUp = () => setIsDragging(false);
    const onMouseMove = (e: React.MouseEvent) => {
        if (!isDragging || !scrollRef.current) return;
        e.preventDefault();
        const x = e.pageX - scrollRef.current.offsetLeft;
        const walk = (x - startX) * 2;
        if (Math.abs(walk) > 30) isDragClicked.current = true;
        scrollRef.current.scrollLeft = scrollLeft - walk;
    };

    // --- Data Processing ---
    const processedData = useMemo(() => {
        const isMovieMode = selectedMapGenre === 'movie';
        const isAllMode = selectedMapGenre === 'all' || !selectedMapGenre;
        const groupsMap = new Map<string, VenueGroup>();

        if (precomputedVenueGroups && (!isMovieMode || isAllMode)) {
            const keyword = searchMode === 'keyword' ? normalizeSearchValue(searchText) : '';

            for (const venueGroup of precomputedVenueGroups) {
                if (venueGroup.venueName.includes('투어패스') && venueGroup.lat > 37.4 && venueGroup.lng > 130.8) continue;

                const filteredPerformances = venueGroup.performances.filter((perf) => {
                    if (!isAllMode && perf.genre !== selectedMapGenre) return false;
                    if (!keyword) return true;

                    return [
                        perf.title,
                        perf.venue,
                        perf.venueKey,
                        perf.address,
                        perf.homeTeam,
                        perf.awayTeam,
                    ].some((value) => normalizeSearchValue(value).includes(keyword));
                });

                if (!isAllMode && filteredPerformances.length === 0) continue;

                const groupKeywordMatch = !keyword || [
                    venueGroup.venueName,
                    venueGroup.venueKey,
                    venueGroup.address,
                ].some((value) => normalizeSearchValue(value).includes(keyword));

                if (filteredPerformances.length === 0 && !groupKeywordMatch) continue;

                groupsMap.set(venueGroup.groupKey, {
                    ...venueGroup,
                    performances: filteredPerformances.length > 0 ? filteredPerformances : venueGroup.performances,
                    kakaoLatLng: null,
                });
            }
        }

        if (isMovieMode || isAllMode) {
            // Cinemas no longer pretend every branch screens the box-office top 10;
            // the popup loads that branch's real timetable from the relay instead.
            for (let i = 0; i < cinemas.length; i++) {
                const cinema = cinemas[i];
                if (!groupsMap.has(cinema.name)) {
                    groupsMap.set(cinema.name, {
                        groupKey: cinema.name,
                        venueName: cinema.name,
                        venueKey: cinema.name,
                        address: cinema.address,
                        lat: cinema.lat,
                        lng: cinema.lng,
                        brand: cinema.brand,
                        relayTheaterId: cinema.relayTheaterId,
                        type: 'cinema',
                        performances: [],
                        kakaoLatLng: null,
                        firstAppearanceIndex: i
                    });
                }
            }
        }

        mergeDuplicateVenueGroups(groupsMap);
        let list = Array.from(groupsMap.values()).filter((venue) => venue.lat && venue.lng);
        let isFallback = false;

        // Ensure Map NEVER stays empty even if strict filter yields 0 matches
        if (list.length === 0 && precomputedVenueGroups && precomputedVenueGroups.length > 0) {
            isFallback = true;
            for (const venueGroup of precomputedVenueGroups) {
                if (Number.isFinite(venueGroup.lat) && Number.isFinite(venueGroup.lng)) {
                    groupsMap.set(venueGroup.groupKey, {
                        ...venueGroup,
                        type: venueGroup.type || 'performance',
                        performances: venueGroup.performances || [],
                        kakaoLatLng: null,
                    });
                }
            }
            mergeDuplicateVenueGroups(groupsMap);
            list = Array.from(groupsMap.values());
        }

        list.sort((a, b) => (a.firstAppearanceIndex ?? 99999) - (b.firstAppearanceIndex ?? 99999));

        if (mapSearchCenter && !isNaN(mapSearchCenter.lat) && !isNaN(mapSearchCenter.lng)) {
            // Equirectangular distance is plenty for ordering and ~10x cheaper than haversine
            // inside a comparator (which ran it ~2·n·log n times).
            const cLat = mapSearchCenter.lat;
            const cLng = mapSearchCenter.lng;
            const cosLat = Math.cos((cLat * Math.PI) / 180);
            const keyed = list.map((venue) => {
                const dx = (venue.lng - cLng) * cosLat;
                const dy = venue.lat - cLat;
                return { venue, d: venue.venueName === mapSearchCenter.name ? -1 : dx * dx + dy * dy };
            });
            keyed.sort((a, b) => a.d - b.d);
            list = keyed.map((item) => item.venue);
        }

        return { groups: Object.fromEntries(groupsMap), list, isFallback };
    }, [precomputedVenueGroups, cinemas, mapSearchCenter, searchMode, searchText, selectedMapGenre]);

    useEffect(() => {
        centerLocationRef.current = centerLocation;
        selectedMapGenreRef.current = selectedMapGenre;
    }, [centerLocation, selectedMapGenre]);

    useEffect(() => {
        selectedVenueRef.current = selectedVenue;
    }, [selectedVenue]);

    const selectMarkerVenuesForMap = useCallback((map: KakaoMap | null) => {
        const venuesForMap = allVenuesList.current;
        const markerBudget = getMarkerRenderBudget(map);
        if (!map || venuesForMap.length <= markerBudget) {
            return venuesForMap.slice(0, markerBudget);
        }

        const bounds = map.getBounds();
        const center = map.getCenter();
        const selectedKey = selectedVenueRef.current;
        let candidates = venuesForMap.filter((venue) => isVenueWithinBounds(venue, bounds));

        if (selectedKey) {
            const selectedVenueInList = venuesForMap.find((venue) => venue.groupKey === selectedKey);
            if (selectedVenueInList && !candidates.some((venue) => venue.groupKey === selectedKey)) {
                candidates = [selectedVenueInList, ...candidates];
            }
        }

        if (candidates.length <= markerBudget) return candidates;

        return candidates
            .sort((left, right) => {
                if (left.groupKey === selectedKey) return -1;
                if (right.groupKey === selectedKey) return 1;
                return getDistanceFromLatLonInKm(center.getLat(), center.getLng(), left.lat, left.lng) -
                    getDistanceFromLatLonInKm(center.getLat(), center.getLng(), right.lat, right.lng);
            })
            .slice(0, markerBudget);
    }, []);

    const updateRenderedMarkerVenues = useCallback((map: KakaoMap | null) => {
        const nextVenues = selectMarkerVenuesForMap(map);
        const nextKey = nextVenues.map((venue) => venue.groupKey).join('|');
        if (nextKey === renderedMarkerKeyRef.current) return;
        renderedMarkerKeyRef.current = nextKey;
        setRenderedMarkerVenues(nextVenues);
    }, [selectMarkerVenuesForMap]);

    useEffect(() => {
        allVenueGroups.current = processedData.groups;
        allVenuesList.current = processedData.list;
        const initialCount = selectedMapGenre !== 'all' ? 200 : 20;
        setVisibleVenues(processedData.list.slice(0, initialCount));
        updateRenderedMarkerVenues(mapInstance);
    }, [mapInstance, processedData, selectedMapGenre, updateRenderedMarkerVenues]);

    const handleSearchHereInternal = useCallback((map: KakaoMap) => {
        if (!map || !window.kakao?.maps?.LatLng) return;
        const bounds = map.getBounds();
        const center = map.getCenter();
        const isMovieMode = selectedMapGenre === 'movie';

        const visible = allVenuesList.current.filter((venue) => (
            isMovieMode || isVenueWithinBounds(venue, bounds)
        ));

        if (isMovieMode && center) {
            visible.sort((a, b) => getDistanceFromLatLonInKm(center.getLat(), center.getLng(), a.lat, a.lng) - getDistanceFromLatLonInKm(center.getLat(), center.getLng(), b.lat, b.lng));
        }

        setVisibleVenues(visible.slice(0, isMovieMode ? 50 : 200));
        // Keep the search button visible after search (user may want to search again)
    }, [selectedMapGenre]);

    const handleSearchHere = () => {
        if (!mapInstance) return;
        const center = mapInstance.getCenter();
        setMapSearchCenter({
            lat: center.getLat(),
            lng: center.getLng(),
            name: '현 위치'
        });
        handleSearchHereInternal(mapInstance);
    };

    const getNearbyVenues = useCallback((lat: number, lng: number, firstKey?: string) => {
        const cosLat = Math.cos((lat * Math.PI) / 180);
        const keyed = allVenuesList.current.map((venue) => {
            const dx = (venue.lng - lng) * cosLat;
            const dy = venue.lat - lat;
            return { venue, d: venue.groupKey === firstKey ? -1 : dx * dx + dy * dy };
        });
        keyed.sort((a, b) => a.d - b.d);
        return keyed.slice(0, 60).map((item) => item.venue);
    }, []);

    const closeSearchPanel = useCallback(() => {
        setIsSearchPanelOpen(false);
        setIsSearchFocused(false);
        setSearchActiveIndex(-1);
        searchInputRef.current?.blur();
    }, []);

    const revealVenueGroup = useCallback((group: VenueGroup, perfId?: string) => {
        setHighlightPerfId(perfId ?? null);
        setPerfVisibleCount(30);
        setSelectedVenue(group.groupKey);
        setVisibleVenues(getNearbyVenues(group.lat, group.lng, group.groupKey));
        setShowSearchHereBtn(false);
        if (mapInstance && window.kakao?.maps?.LatLng) {
            const k = window.kakao.maps;
            if (mapInstance.getLevel() > 4) mapInstance.setLevel(4);
            mapInstance.setCenter(new k.LatLng(group.lat, group.lng));
        }
    }, [getNearbyVenues, mapInstance]);

    const findGroupForPerf = useCallback((perfId: string) => (
        allVenuesList.current.find((group) => group.performances.some((perf) => perf.id === perfId)) || null
    ), []);

    const focusSearchContent = useCallback((entry: ContentEntry) => {
        const group = findGroupForPerf(entry.id);
        if (group) {
            revealVenueGroup(group, entry.id);
            return;
        }
        const existsInIndex = precomputedVenueGroups?.some((g) => g.performances.some((perf) => perf.id === entry.id));
        if (existsInIndex && selectedMapGenre !== 'all') {
            // Hidden by the current category filter: widen, then focus once regrouped.
            pendingFocusPerfRef.current = entry.id;
            setSelectedMapGenre('all');
            return;
        }
        if (entry.lat && entry.lng) {
            setSelectedVenue(null);
            setMapSearchCenter({ lat: entry.lat, lng: entry.lng, name: entry.venue || entry.title, level: 4 });
            return;
        }
        // No coordinates at all (online/OTT etc.): open the detail page instead.
        router.push('/p/' + encodeURIComponent(entry.id) + '/');
    }, [findGroupForPerf, precomputedVenueGroups, revealVenueGroup, router, selectedMapGenre]);

    const focusSearchLocation = useCallback((entry: LocationEntry) => {
        const depth = entry.name.split(' ').length;
        const level = entry.locationKind === 'region'
            ? (depth <= 1 ? 10 : depth === 2 ? 7 : 5)
            : 4;
        setSelectedVenue(null);
        setHighlightPerfId(null);
        setShowSearchHereBtn(false);
        setMapSearchCenter({ lat: entry.lat, lng: entry.lng, name: entry.name, level });
    }, []);

    const handleSearchSelect = useCallback((selection: UnifiedSelection) => {
        setRecentSearches(addRecentSearch(mapQuery.trim() || (selection.kind === 'content' ? selection.entry.title : selection.entry.name)));
        closeSearchPanel();
        if (selection.kind === 'content') focusSearchContent(selection.entry);
        else focusSearchLocation(selection.entry);
    }, [closeSearchPanel, focusSearchContent, focusSearchLocation, mapQuery]);

    useEffect(() => {
        const pending = pendingFocusPerfRef.current;
        if (!pending) return;
        const group = findGroupForPerf(pending);
        if (!group) return;
        pendingFocusPerfRef.current = null;
        revealVenueGroup(group, pending);
    }, [findGroupForPerf, processedData, revealVenueGroup]);

    const openSearchPanel = useCallback(() => {
        setHasSearchIntent(true);
        setIsSearchFocused(true);
        setIsSearchPanelOpen(true);
        setRecentSearches(getRecentSearches());
        setIsCategoryMenuOpen(false);
    }, []);

    const handleSearchKeyDown = useCallback((event: React.KeyboardEvent<HTMLInputElement>) => {
        const items = searchItemsRef.current;
        if (event.key === 'ArrowDown') {
            event.preventDefault();
            setIsSearchPanelOpen(true);
            setSearchActiveIndex((index) => (items.length === 0 ? -1 : (index + 1) % items.length));
        } else if (event.key === 'ArrowUp') {
            event.preventDefault();
            setSearchActiveIndex((index) => (items.length === 0 ? -1 : index <= 0 ? items.length - 1 : index - 1));
        } else if (event.key === 'Enter') {
            if (event.nativeEvent.isComposing) return;
            event.preventDefault();
            const pick = items[searchActiveIndex] || items[0];
            if (pick) handleSearchSelect(pick);
        } else if (event.key === 'Escape') {
            closeSearchPanel();
        }
    }, [closeSearchPanel, handleSearchSelect, searchActiveIndex]);

    useEffect(() => {
        setSearchActiveIndex(-1);
    }, [mapQuery, searchTab]);

    // SEOUL_STATION is defined above at component level

    // --- Map Init ---
    useEffect(() => {
        let sdkTimeout: ReturnType<typeof setTimeout> | null = null;
        let cancelled = false;

        const initializeMap = () => {
            if (cancelled) return;
            if (!mapRef.current) {
                setTimeout(initializeMap, 30);
                return;
            }
            if (mapRef.current.clientWidth === 0 || mapRef.current.clientHeight === 0) {
                setTimeout(initializeMap, 30);
                return;
            }
            if (!window.kakao?.maps?.load) return;
            window.kakao.maps.load(() => {
                if (cancelled || !mapRef.current) return;
                const k = window.kakao.maps;
                if (!k.Map || !k.LatLng) return;
                if (sdkTimeout) {
                    clearTimeout(sdkTimeout);
                    sdkTimeout = null;
                }

                let initialCenter = SEOUL_STATION;
                let initialLevel = 8;
                const nextCenterLocation = centerLocationRef.current;
                const nextGenre = selectedMapGenreRef.current;

                if (nextCenterLocation) {
                    initialCenter = { lat: nextCenterLocation.lat, lng: nextCenterLocation.lng };
                    const isMatched = allVenuesList.current.some(v => 
                        v.venueName === nextCenterLocation.name ||
                        v.venueKey === nextCenterLocation.name ||
                        v.groupKey === nextCenterLocation.name
                    );
                    initialLevel = isMatched ? 4 : (nextGenre === 'movie' ? 7 : 6);
                } else if (allVenuesList.current.length > 0) {
                    const first = allVenuesList.current[0];
                    initialCenter = { lat: first.lat, lng: first.lng };
                    initialLevel = SPORTS_GENRES.includes(nextGenre) ? 7 : 6;
                }

                const options = { center: new k.LatLng(initialCenter.lat, initialCenter.lng), level: initialLevel };
                const map = new k.Map(mapRef.current, options) as KakaoMap;
                (map as any).setZoomable(true);
                (map as any).setDraggable(true);

                lastProcessedCenterRef.current = { lat: initialCenter.lat, lng: initialCenter.lng, name: nextCenterLocation?.name || '' };

                mapOverlaysRef.current.forEach(o => o.setMap(null));
                mapOverlaysRef.current = [];
                setMapInstance(map);
                setMapLoadError(null);

                setIsMapReady(true);
                setTimeout(() => {
                    if (map && typeof map.relayout === 'function') {
                        map.relayout();
                        map.setCenter(new k.LatLng(initialCenter.lat, initialCenter.lng));
                    }
                }, 200);
            });
        };

        void loadKakaoMapSdk()
            .then(initializeMap)
            .catch(() => {
                if (!cancelled) {
                    setMapLoadError('지도 SDK를 불러오지 못했습니다. 잠시 후 다시 시도해주세요.');
                }
            });

        sdkTimeout = setTimeout(() => {
            if (!cancelled && !window.kakao?.maps) {
                setMapLoadError('지도 SDK를 불러오지 못했습니다. 잠시 후 다시 시도해주세요.');
            }
        }, 5000);

        return () => {
            cancelled = true;
            if (sdkTimeout) {
                clearTimeout(sdkTimeout);
            }
        };
    }, []);

    useEffect(() => {
        if (!mapInstance || !isMapReady || !window.kakao?.maps?.event) return;

        const kakaoEvent = window.kakao.maps.event;
        let viewportUpdateTimer: ReturnType<typeof setTimeout> | null = null;
        const handleIdle = () => {
            if (viewportUpdateTimer) clearTimeout(viewportUpdateTimer);
            viewportUpdateTimer = setTimeout(() => {
                viewportUpdateTimer = null;
                updateRenderedMarkerVenues(mapInstance);
            }, 120);
        };
        const handleViewportChanged = () => setShowSearchHereBtn(true);

        kakaoEvent.addListener(mapInstance, 'idle', handleIdle);
        kakaoEvent.addListener(mapInstance, 'dragend', handleViewportChanged);
        kakaoEvent.addListener(mapInstance, 'zoom_changed', handleViewportChanged);
        handleIdle();

        return () => {
            if (viewportUpdateTimer) clearTimeout(viewportUpdateTimer);
            kakaoEvent.removeListener(mapInstance, 'idle', handleIdle);
            kakaoEvent.removeListener(mapInstance, 'dragend', handleViewportChanged);
            kakaoEvent.removeListener(mapInstance, 'zoom_changed', handleViewportChanged);
        };
    }, [isMapReady, mapInstance, updateRenderedMarkerVenues]);

    // Relayout Kakao Map automatically on any container size changes
    useEffect(() => {
        if (!mapInstance || !mapRef.current) return;
        const map = mapInstance;
        const observer = new ResizeObserver(() => {
            if (typeof map.relayout === 'function') {
                map.relayout();
            }
        });
        observer.observe(mapRef.current);
        return () => {
            observer.disconnect();
        };
    }, [mapInstance]);

    // --- Reactive Map Updates ---
    useEffect(() => {
        if (!mapInstance || !isMapReady || !isDataFullyLoaded) return;
        const map = mapInstance;
        const k = window.kakao.maps;

        mapOverlaysRef.current.forEach(o => o.setMap(null));
        mapOverlaysRef.current = [];

        if (mapSearchCenter) {
            const loc = new k.LatLng(mapSearchCenter.lat, mapSearchCenter.lng);
            
            // Check if coordinates are the same as last processed
            const isSameCoords = lastProcessedCenterRef.current &&
                lastProcessedCenterRef.current.lat === mapSearchCenter.lat &&
                lastProcessedCenterRef.current.lng === mapSearchCenter.lng;

            // Check if there is a matching venue in the list
            const matchedVenue = allVenuesList.current.find(v => 
                v.venueName === mapSearchCenter.name ||
                v.venueKey === mapSearchCenter.name ||
                v.groupKey === mapSearchCenter.name
            );

            if (isSameCoords) {
                if (matchedVenue && selectedVenue !== matchedVenue.groupKey) {
                    setSelectedVenue(matchedVenue.groupKey);
                }
                return;
            }

            lastProcessedCenterRef.current = mapSearchCenter;

            if (matchedVenue) {
                map.setLevel(mapSearchCenter.level ?? 4);
                map.panTo(new k.LatLng(matchedVenue.lat, matchedVenue.lng));
                setSelectedVenue(matchedVenue.groupKey);
                setVisibleVenues(getNearbyVenues(matchedVenue.lat, matchedVenue.lng, matchedVenue.groupKey));
            } else {
                if (mapSearchCenter.level) {
                    map.setLevel(mapSearchCenter.level);
                    map.setCenter(loc);
                } else if (mapSearchCenter.name !== '현 위치') {
                    map.panTo(loc);
                }

                const content = `<div class="flex flex-col items-center pointer-events-none" style="transform: translateY(-100%); margin-top: 12px;">
                    <div class="inline-flex min-h-[26px] items-center justify-center rounded-lg border border-red-400 bg-red-500 px-3 py-1 text-xs font-extrabold leading-none whitespace-nowrap text-white shadow-md">
                        ${escapeHtml(mapSearchCenter.name || '검색 위치')}
                    </div>
                    <div class="w-4 h-4 bg-red-500 border-2 border-white rounded-full shadow-lg relative">
                        <div class="absolute inset-0 bg-red-500 rounded-full animate-ping opacity-50"></div>
                    </div>
                </div>`;
                const overlay = new k.CustomOverlay({ map, position: loc, content, zIndex: 100 });
                mapOverlaysRef.current.push(overlay);

                if (mapSearchCenter.level) {
                    setVisibleVenues(getNearbyVenues(mapSearchCenter.lat, mapSearchCenter.lng));
                } else {
                    handleSearchHereInternal(map);
                }
            }
        } else if (allVenuesList.current.length > 0) {
            const first = allVenuesList.current[0];
            map.panTo(new k.LatLng(first.lat, first.lng));
            map.setLevel(SPORTS_GENRES.includes(selectedMapGenre) ? 6 : 5);
            setSelectedVenue(first.groupKey);
        }
    }, [getNearbyVenues, handleSearchHereInternal, isMapReady, mapInstance, mapSearchCenter, selectedMapGenre, processedData.list, isDataFullyLoaded]);

    // --- Markers & Clusterer ---
    const clustererRef = useRef<KakaoClusterer | null>(null);
    const iconCache = useRef<Record<string, string>>({});
    const markerImageCache = useRef<Record<string, unknown>>({});

    const getMarkerIcon = useCallback((text: string, color: string, isSelected: boolean) => {
        const size = isSelected ? 54 : 48;
        const r = isSelected ? 20 : 16;
        const key = `${text}-${color}-${isSelected}`;
        if (iconCache.current[key]) return iconCache.current[key];

        const center = size / 2;
        const strokeColor = isSelected ? '#ef4444' : 'white';
        const strokeWidth = isSelected ? 3 : 2;

        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
            <circle cx="${center}" cy="${center}" r="${r}" fill="${color}" stroke="${strokeColor}" stroke-width="${strokeWidth}" />
            <text x="${center}" y="${center + 1}" dominant-baseline="middle" text-anchor="middle" fill="white" font-size="${isSelected ? 14 : 12}" font-family="Pretendard, sans-serif" font-weight="900">${text}</text>
        </svg>`;
        const iconUrl = `data:image/svg+xml;base64,${window.btoa(unescape(encodeURIComponent(svg)))}`;
        iconCache.current[key] = iconUrl;
        return iconUrl;
    }, []);

    const createMarkerImage = useCallback((text: string, color: string, isSelected: boolean) => {
        const k = window.kakao.maps;
        const size = isSelected ? 54 : 48;
        const key = `${text}-${color}-${isSelected}`;
        if (markerImageCache.current[key]) return markerImageCache.current[key];

        const markerImage = new k.MarkerImage(
            getMarkerIcon(text, color, isSelected),
            new k.Size(size, size),
            new k.Point(size / 2, size / 2)
        );
        markerImageCache.current[key] = markerImage;
        return markerImage;
    }, [getMarkerIcon]);

    const updateMarkerSelection = useCallback((nextSelectedVenue: string | null) => {
        if (!mapInstance || !isMapReady) return;
        const updateMarker = (groupKey: string | null, isSelected: boolean) => {
            if (!groupKey) return;
            const marker = markersByGroupKeyRef.current.get(groupKey);
            if (!marker || !marker._text || !marker._color || !marker._groupKey) return;

            const markerImage = isSelected ? marker._selectedIcon : marker._normalIcon;
            if (!markerImage) return;
            marker.setImage(markerImage);
            marker.setZIndex(isSelected ? 100 : 10);
        };

        const previousSelectedVenue = previousSelectedVenueRef.current;
        if (previousSelectedVenue !== nextSelectedVenue) {
            updateMarker(previousSelectedVenue, false);
            updateMarker(nextSelectedVenue, true);
            previousSelectedVenueRef.current = nextSelectedVenue;
        } else {
            updateMarker(nextSelectedVenue, true);
        }
    }, [isMapReady, mapInstance]);

    useEffect(() => {
        if (!mapInstance || !isMapReady) return;
        const k = window.kakao.maps;

        const clusterer = new k.MarkerClusterer({
            map: mapInstance, averageCenter: true, minLevel: 6, disableClickZoom: false,
            styles: [{
                width: '40px', height: '40px', background: 'rgba(16, 185, 129, 0.9)',
                borderRadius: '10px', color: '#fff', textAlign: 'center',
                fontWeight: 'bold', lineHeight: '36px', fontSize: '14px',
                border: '2px solid white'
            }]
        });
        clustererRef.current = clusterer;
        const markersByGroupKey = markersByGroupKeyRef.current;

        return () => {
            clusterer.clear();
            markersRef.current.forEach((marker) => {
                marker.setMap(null);
                k.event.removeListener(marker, 'click');
            });
            markersRef.current = [];
            markersByGroupKey.clear();
            if (clustererRef.current === clusterer) {
                clustererRef.current = null;
            }
        };
    }, [isMapReady, mapInstance]);

    useEffect(() => {
        if (!mapInstance || !isMapReady || !clustererRef.current) return;
        const k = window.kakao.maps;
        const clusterer = clustererRef.current;
        const markersByGroupKey = markersByGroupKeyRef.current;
        const nextVenueKeys = new Set(renderedMarkerVenues.map((venue) => venue.groupKey));
        const markersToRemove: KakaoMarker[] = [];

        markersByGroupKey.forEach((marker, groupKey) => {
            if (nextVenueKeys.has(groupKey)) return;
            markersToRemove.push(marker);
            marker.setMap(null);
            k.event.removeListener(marker, 'click');
            markersByGroupKey.delete(groupKey);
        });

        const markersToAdd: KakaoMarker[] = [];
        renderedMarkerVenues.forEach((venue) => {
            if (markersByGroupKey.has(venue.groupKey)) return;
            const primaryGenre = venue.performances[0]?.genre || selectedMapGenre || 'all';
            const style = getGenreStyle(primaryGenre);
            const color = venue.type === 'cinema' ? '#4f46e5' : (style.hex || '#4b5563');
            const text = venue.type === 'cinema' ? getCinemaMarkerLabel(venue.brand) : venue.performances.length.toString();
            const isSelected = selectedVenueRef.current === venue.groupKey;

            const normalIcon = createMarkerImage(text, color, false);
            const selectedIcon = createMarkerImage(text, color, true);

            const marker = new k.Marker({
                position: new k.LatLng(venue.lat, venue.lng), image: isSelected ? selectedIcon : normalIcon,
                zIndex: isSelected ? 100 : 10,
                clickable: true
            }) as KakaoMarker;

            k.event.addListener(marker, 'click', () => {
                setSelectedVenue(venue.groupKey);
                mapInstance.panTo(new k.LatLng(venue.lat, venue.lng));
            });

            marker._venueName = venue.venueName;
            marker._groupKey = venue.groupKey;
            marker._color = color;
            marker._text = text;
            marker._normalIcon = normalIcon;
            marker._selectedIcon = selectedIcon;
            markersToAdd.push(marker);
            markersByGroupKey.set(venue.groupKey, marker);
        });

        if (markersToRemove.length > 0) clusterer.removeMarkers(markersToRemove, true);
        if (markersToAdd.length > 0) clusterer.addMarkers(markersToAdd, true);
        if (markersToRemove.length > 0 || markersToAdd.length > 0) clusterer.redraw();
        markersRef.current = Array.from(markersByGroupKey.values());
        updateMarkerSelection(selectedVenueRef.current);
    }, [createMarkerImage, isMapReady, mapInstance, renderedMarkerVenues, selectedMapGenre, updateMarkerSelection]);

    // Selection update
    useEffect(() => {
        updateMarkerSelection(selectedVenue);
    }, [selectedVenue, updateMarkerSelection]);

    // Search auto-bounding
    useEffect(() => {
        if (!mapInstance || !isMapReady || !searchText) return;
        const k = window.kakao.maps;
        const bounds = new k.LatLngBounds();
        let hasValidCoords = false;
        allVenuesList.current.forEach(v => {
            if (v.lat && v.lng) { bounds.extend(new k.LatLng(v.lat, v.lng)); hasValidCoords = true; }
        });
        if (hasValidCoords) {
            setTimeout(() => {
                if (allVenuesList.current.length === 1) {
                    mapInstance.setCenter(new k.LatLng(allVenuesList.current[0].lat, allVenuesList.current[0].lng));
                    mapInstance.setLevel(4);
                } else {
                    mapInstance.setBounds(bounds, 120, 50, 150, 50);
                }
            }, 100);
        }
    }, [mapInstance, isMapReady, searchText]);

    // Popup management
    const [popupContainerRef, setPopupContainerRef] = useState<HTMLDivElement | null>(null);
    const [perfVisibleCount, setPerfVisibleCount] = useState(30);
    const selectedVenueData = selectedVenue ? allVenueGroups.current[selectedVenue] : null;
    const isPopupFavorite = useMemo(() => {
        if (!selectedVenue || !selectedVenueData) return false;
        return favoriteVenues.some((favoriteVenue) =>
            favoriteVenueMatchesIdentity(favoriteVenue, {
                venueName: selectedVenueData.venueName,
                venueKey: selectedVenueData.venueKey,
                locationKey: selectedVenue,
            })
        );
    }, [selectedVenue, selectedVenueData, favoriteVenues]);

    useEffect(() => {
        if (!mapInstance || !isMapReady) return;
        const k = window.kakao.maps;

        if (popupOverlayRef.current) { popupOverlayRef.current.setMap(null); popupOverlayRef.current = null; }
        if (!selectedVenue) return;

        const venueValue = allVenueGroups.current[selectedVenue];
        if (!venueValue || !venueValue.lat || !venueValue.lng) return;

        const container = document.createElement('div');
        container.style.pointerEvents = 'auto';

        const overlay = new k.CustomOverlay({
            position: new k.LatLng(venueValue.lat, venueValue.lng),
            content: container, yAnchor: 0, xAnchor: 0, zIndex: 1000, clickable: true
        });

        overlay.setMap(mapInstance);
        popupOverlayRef.current = overlay;
        setPopupContainerRef(container);

        return () => {
            if (popupOverlayRef.current) { popupOverlayRef.current.setMap(null); popupOverlayRef.current = null; }
        };
    }, [mapInstance, isMapReady, selectedVenue]);

    useEffect(() => { if (selectedVenue) setPerfVisibleCount(30); }, [selectedVenue]);

    const handlePerfScroll = (e: React.UIEvent<HTMLDivElement>) => {
        const { scrollTop, scrollHeight, clientHeight } = e.currentTarget;
        if (scrollTop + clientHeight >= scrollHeight - 50) {
            if (selectedVenueData && perfVisibleCount < selectedVenueData.performances.length) {
                setPerfVisibleCount(prev => prev + 20);
            }
        }
    };

    const handleZoomIn = () => { if (mapInstance) mapInstance.setLevel(mapInstance.getLevel() - 1, { animate: true }); };
    const handleZoomOut = () => { if (mapInstance) mapInstance.setLevel(mapInstance.getLevel() + 1, { animate: true }); };

    const handleClose = () => {
        if (onClose) {
            onClose();
            return;
        }

        // Navigate to the list view matching the currently selected category on the map
        const genrePath = (selectedMapGenre && selectedMapGenre !== 'all') ? `/${selectedMapGenre}` : '/';
        
        // Preserve other search params if they exist (mode, q, lat, lng, etc.)
        const params = new URLSearchParams(searchParams.toString());
        // We don't need the 'genre' param if we use the path, but 'all' is the root path
        if (selectedMapGenre === 'all') {
            params.delete('genre');
        } else {
            params.set('genre', selectedMapGenre);
        }
        
        router.push(`${genrePath}?${params.toString()}`);
    };

    // My Location
    const [isLocating, setIsLocating] = useState(false);
    const myLocationOverlayRef = useRef<KakaoOverlay | null>(null);

    const handleMyLocation = useCallback(() => {
        if (!mapInstance || !isMapReady) return;
        if (!navigator.geolocation) { alert('이 브라우저에서는 위치 서비스를 지원하지 않습니다.'); return; }

        setIsLocating(true);
        navigator.geolocation.getCurrentPosition(
            (pos) => {
                const { latitude, longitude } = pos.coords;
                const k = window.kakao.maps;
                const loc = new k.LatLng(latitude, longitude) as KakaoLatLng;

                // Use setCenter + setLevel (no animation) to avoid panTo conflict
                mapInstance.setCenter(loc);
                mapInstance.setLevel(4);

                // Remove previous my-location overlay
                if (myLocationOverlayRef.current) { myLocationOverlayRef.current.setMap(null); }

                const content = `<div class="flex flex-col items-center pointer-events-none" style="transform: translateY(-50%);">
                    <div class="inline-flex min-h-[18px] items-center justify-center rounded-lg border border-blue-400 bg-blue-500 px-2 py-0.5 text-xs font-extrabold leading-none whitespace-nowrap text-white shadow-md">내 위치</div>
                    <div class="w-4 h-4 bg-blue-500 border-2 border-white rounded-full shadow-lg relative">
                        <div class="absolute inset-0 bg-blue-500 rounded-full animate-ping opacity-50"></div>
                    </div>
                </div>`;
                const overlay = new k.CustomOverlay({ map: mapInstance, position: loc, content, zIndex: 99 }) as KakaoOverlay;
                myLocationOverlayRef.current = overlay;
                mapOverlaysRef.current.push(overlay);

                // Sort venues by distance from my location
                const sorted = [...allVenuesList.current].sort((a, b) =>
                    getDistanceFromLatLonInKm(latitude, longitude, a.lat, a.lng) - getDistanceFromLatLonInKm(latitude, longitude, b.lat, b.lng)
                );
                // Show more venues when locating
                setVisibleVenues(sorted.slice(0, selectedMapGenre === 'movie' ? 100 : 300));
                setShowSearchHereBtn(false);
                setIsLocating(false);
                
                // Update search center to my location
                setMapSearchCenter({ lat: latitude, lng: longitude, name: '내 위치' });
            },
            () => {
                setIsLocating(false);
                alert('위치를 가져올 수 없습니다. 위치 권한을 확인해주세요.');
            },
            { enableHighAccuracy: true, timeout: 10000 }
        );
    }, [isMapReady, mapInstance, selectedMapGenre]);

    // Weather Fetching Logic
    const fetchWeather = useCallback(async () => {
        if (!mapInstance) return;
        const center = mapInstance.getCenter();
        const lat = center.getLat();
        const lng = center.getLng();

        setIsWeatherLoading(true);
        setIsWeatherOpen(true);
        setShowExtendedForecast(false);

        try {
            // 1. Get Address using Kakao Geocoder
            const geocoder = new window.kakao.maps.services.Geocoder() as {
                coord2Address: (
                    lng: number,
                    lat: number,
                    callback: (result: KakaoGeocoderAddressResult[], status: string) => void
                ) => void;
            };
            geocoder.coord2Address(lng, lat, (result, status) => {
                if (status === window.kakao.maps.services.Status.OK) {
                    const addr = result[0].road_address?.address_name || result[0].address.address_name;
                    setWeatherAddress(addr);
                }
            });

            // 2. Fetch Weather from Open-Meteo (14 days)
            const response = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&daily=weather_code,temperature_2m_max,temperature_2m_min,temperature_2m_mean,precipitation_probability_max,rain_sum,snowfall_sum&timezone=auto&forecast_days=14`);
            const data = await response.json() as WeatherApiResponse;

            const dailyForecast = data.daily;
            if (dailyForecast) {
                const forecast: DailyWeather[] = dailyForecast.time.map((time: string, idx: number) => ({
                    date: time,
                    maxTemp: dailyForecast.temperature_2m_max[idx],
                    minTemp: dailyForecast.temperature_2m_min[idx],
                    avgTemp: dailyForecast.temperature_2m_mean[idx],
                    pop: dailyForecast.precipitation_probability_max[idx],
                    rain: dailyForecast.rain_sum[idx],
                    snow: dailyForecast.snowfall_sum[idx],
                    weatherCode: dailyForecast.weather_code[idx]
                }));
                setWeatherData(forecast);
            }
        } catch (error) {
            console.error('Weather fetch error:', error);
        } finally {
            setIsWeatherLoading(false);
        }
    }, [mapInstance]);

    const getWeatherIcon = (code: number) => {
        if (code <= 3) return <CloudSun className="w-6 h-6 text-yellow-500" />;
        if (code <= 48) return <div className="w-6 h-6 text-gray-400">☁️</div>;
        if (code <= 67) return <Droplets className="w-6 h-6 text-blue-500" />;
        if (code <= 77) return <div className="w-6 h-6 text-blue-200">❄️</div>;
        if (code <= 82) return <Droplets className="w-6 h-6 text-blue-600" />;
        return <div className="w-6 h-6 text-gray-500">⛈️</div>;
    };

    return (
        <div
            className="lds-bd is-in fixed inset-0 z-[999999] flex items-center justify-center"
            style={{ zIndex: 999999, backgroundColor: 'var(--lds-scrim, rgba(0, 0, 0, .5))' }}
        >
            {/* Isolated URL params bridge - see SearchParamsBridge for rationale. */}
            {!isEmbedded && (
                <Suspense fallback={null}>
                    <SearchParamsBridge onParams={handleSearchParams} />
                </Suspense>
            )}
            <div className="relative w-full h-full bg-white dark:bg-black overflow-hidden shadow-2xl flex flex-col">
                {/* Controls */}
                <div className="absolute top-4 right-4 z-[100] flex flex-col gap-2">
                    <button onClick={handleClose}
                        className="p-2 bg-white/80 dark:bg-black/50 text-gray-900 dark:text-white rounded-full hover:bg-white dark:hover:bg-black/70 transition shadow-md" title="닫기">
                        <X className="w-6 h-6" />
                    </button>
                    <div className="flex flex-col bg-white/80 dark:bg-black/50 rounded-full shadow-md overflow-hidden">
                        <button onClick={handleZoomIn}
                            className="p-3 text-gray-900 dark:text-white hover:bg-white dark:hover:bg-black/70 transition border-b border-gray-200 dark:border-gray-800" title="확대">
                            <Plus className="w-5 h-5" />
                        </button>
                        <button onClick={handleZoomOut}
                            className="p-3 text-gray-900 dark:text-white hover:bg-white dark:hover:bg-black/70 transition" title="축소">
                            <Minus className="w-5 h-5" />
                        </button>
                    </div>
                    {/* My Location Button - inverted colors */}
                    <button onClick={handleMyLocation} disabled={isLocating}
                        className={clsx("p-3 rounded-full shadow-md transition",
                            isLocating
                                ? "bg-blue-500 text-white animate-pulse"
                                : "bg-gray-900 dark:bg-white text-white dark:text-gray-900 hover:bg-black dark:hover:bg-gray-100"
                        )} title="내 위치">
                        <Locate className="w-5 h-5" />
                    </button>
                    {/* Weather Button */}
                    <button onClick={() => isWeatherOpen ? setIsWeatherOpen(false) : fetchWeather()}
                        className={clsx("p-3 rounded-full shadow-md transition bg-white dark:bg-gray-800 text-gray-900 dark:text-white hover:bg-gray-100 dark:hover:bg-gray-700",
                            isWeatherOpen && "ring-2 ring-blue-500"
                        )} title="날씨 확인">
                        <CloudSun className="w-5 h-5" />
                    </button>
                </div>

                {/* Search Here Button relocated to bottom for better mobile UX */}

                {geoFailed && !(mapLoadError && !isMapReady) && (<div className="absolute inset-x-0 top-20 z-[125] flex justify-center px-4 pointer-events-none"><div className="pointer-events-auto w-full max-w-md rounded-2xl border border-amber-200 bg-white/95 px-4 py-3 text-sm text-slate-700 shadow-xl backdrop-blur-md dark:border-amber-900/60 dark:bg-slate-900/95 dark:text-slate-200"><div className="flex items-start justify-between gap-2"><p className="leading-relaxed">내 위치를 가져올 수 없어 서울역 중심으로 보여주고 있습니다. 위치 권한을 확인한 뒤 다시 시도해 주세요.</p><button onClick={() => setGeoFailed(false)} className="shrink-0 rounded-full p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label="안내 닫기"><X size={14} /></button></div><button onClick={retryGeolocation} disabled={isRetryingLocation} className="mt-3 inline-flex items-center rounded-full bg-slate-900 px-3 py-2 text-xs font-bold text-white transition hover:bg-slate-700 disabled:opacity-50 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200">{isRetryingLocation ? '위치를 확인하는 중…' : '다시 시도'}</button></div></div>)}                {!isDataFullyLoaded && allPerformances.length === 0 && (
                    <div className="absolute inset-x-0 top-20 z-[120] flex justify-center px-4 pointer-events-none">
                        <div className="pointer-events-auto rounded-full bg-black/70 px-4 py-2 text-sm font-bold text-white shadow-lg backdrop-blur-md">
                            지도 데이터를 불러오는 중...
                        </div>
                    </div>
                )}

                {mapLoadError && !isMapReady && (
                    <div className="absolute inset-x-0 top-20 z-[125] flex justify-center px-4 pointer-events-none">
                        <div className="pointer-events-auto max-w-md rounded-2xl border border-amber-200 bg-white/95 px-4 py-3 text-sm text-slate-700 shadow-xl backdrop-blur-md dark:border-amber-900/60 dark:bg-slate-900/95 dark:text-slate-200">
                            <div className="font-extrabold text-amber-600 dark:text-amber-400">지도를 표시하지 못하고 있어요</div>
                            <p className="mt-1 leading-relaxed">{mapLoadError}</p>
                            <button
                                onClick={() => window.location.reload()}
                                className="mt-3 inline-flex items-center rounded-full bg-slate-900 px-3 py-2 text-xs font-bold text-white transition hover:bg-slate-700 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200"
                            >
                                새로고침
                            </button>
                        </div>
                    </div>
                )}

                <div
                    ref={mapRef}
                    className="w-full h-full bg-gray-200 dark:bg-gray-800"
                />

                {/* Left Controls: Category Filter + Unified Search */}
                <div className="absolute top-4 left-4 right-[72px] sm:right-auto sm:w-[min(560px,calc(100%-96px))] z-[150] flex items-start gap-2">
                    <div className="relative shrink-0">
                        <button
                            onClick={() => { setIsCategoryMenuOpen(!isCategoryMenuOpen); if (isSearchPanelOpen) closeSearchPanel(); }}
                            aria-haspopup="listbox"
                            aria-expanded={isCategoryMenuOpen}
                            className={clsx(
                                "flex h-11 items-center gap-1.5 px-3.5 sm:px-4 bg-white/90 dark:bg-black/60 text-gray-900 dark:text-white rounded-full hover:bg-white dark:hover:bg-black/70 transition shadow-md border border-gray-200 dark:border-gray-800 font-bold text-sm backdrop-blur",
                                isCategoryMenuOpen && "ring-2 ring-blue-500"
                            )}
                        >
                        <Filter className="w-4 h-4" />
                            <span className="hidden sm:inline">카테고리 ({genreNavigationItems.find(g => g.id === selectedMapGenre)?.label || '전체'})</span>
                            <span className="sm:hidden whitespace-nowrap">{genreNavigationItems.find(g => g.id === selectedMapGenre)?.label || '전체'}</span>
                        </button>

                        {isCategoryMenuOpen && (
                            <div
                                role="listbox"
                                aria-label="카테고리 선택"
                                className="absolute top-full left-0 mt-2 w-56 sm:w-60 max-h-[70vh] overflow-y-auto overflow-x-hidden bg-white dark:bg-gray-900 rounded-2xl shadow-2xl border border-gray-200/80 dark:border-gray-800 p-1.5 animate-fade-in-down pointer-events-auto custom-scrollbar"
                            >
                                <div className="flex flex-col gap-0.5">
                                    {/* Category Order matching GENRES list in constants.ts */}
                                    {genreNavigationItems.map(genre => {
                                        const isSel = selectedMapGenre === genre.id;
                                        const style = getGenreStyle(genre.id);
                                        return (
                                            <button
                                                key={genre.id}
                                                type="button"
                                                role="option"
                                                aria-selected={isSel}
                                                disabled={genre.disabled}
                                                aria-disabled={genre.disabled}
                                                title={genre.hint}
                                                onClick={() => {
                                                    if (genre.disabled) return;
                                                    setSelectedMapGenre(genre.id);
                                                    setIsCategoryMenuOpen(false);
                                                }}
                                                className={clsx(
                                                    "flex items-center justify-between gap-2 w-full px-3 py-2 min-h-[38px] rounded-xl border transition-colors text-[13px] leading-snug text-left group",
                                                    genre.disabled
                                                        ? "cursor-not-allowed border-dashed border-gray-200/90 text-gray-400 opacity-65 grayscale dark:border-gray-800 dark:text-gray-500"
                                                        : isSel
                                                            ? "border-transparent bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 font-bold"
                                                            : "border-transparent text-gray-700 dark:text-gray-300 font-medium hover:bg-gray-50 dark:hover:bg-gray-800/80"
                                                )}
                                            >
                                                <span className="flex items-center gap-2.5 min-w-0">
                                                    <span className={clsx("shrink-0 flex items-center justify-center w-[18px] h-[18px] transition-transform group-active:scale-90", isSel ? "text-blue-600 dark:text-blue-400" : "text-gray-300 dark:text-gray-600")}>
                                                        {isSel ? (
                                                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
                                                                <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2" />
                                                                <circle cx="12" cy="12" r="5.5" fill="currentColor" />
                                                            </svg>
                                                        ) : (
                                                            <span className="w-[18px] h-[18px] rounded-full border-2 border-current opacity-60 block" aria-hidden="true" />
                                                        )}
                                                    </span>
                                                    <span className="text-left leading-snug">{genre.label}</span>
                                                </span>
                                                <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: style.hex }} aria-hidden="true" />
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        )}
                    </div>
                    <form
                        role="search"
                        onSubmit={(event) => event.preventDefault()}
                        className={clsx(
                            "relative flex h-11 min-w-0 flex-1 items-center rounded-full border bg-white/95 dark:bg-gray-900/90 shadow-md backdrop-blur transition",
                            isSearchFocused ? "border-[#7c3aed] ring-2 ring-[#7c3aed]/25" : "border-gray-200 dark:border-gray-800"
                        )}
                    >
                        <Search className="pointer-events-none absolute left-3.5 h-4 w-4 text-[#7c3aed]" aria-hidden="true" />
                        <input
                            ref={searchInputRef}
                            type="search"
                            inputMode="search"
                            enterKeyHint="search"
                            autoComplete="off"
                            spellCheck={false}
                            value={mapQuery}
                            onChange={(event) => { setMapQuery(event.target.value); setIsSearchPanelOpen(true); setSearchTab('all'); }}
                            onFocus={openSearchPanel}
                            onBlur={() => setIsSearchFocused(false)}
                            onKeyDown={handleSearchKeyDown}
                            placeholder="공연·장소·동네 검색"
                            aria-label="콘텐츠와 지역 통합 검색"
                            role="combobox"
                            aria-expanded={isSearchPanelOpen}
                            aria-controls="map-unified-search-panel"
                            aria-activedescendant={searchActiveIndex >= 0 ? 'map-usr-opt-' + searchActiveIndex : undefined}
                            className="h-full w-full min-w-0 bg-transparent pl-10 pr-9 text-[15px] font-bold text-gray-900 placeholder:text-gray-400 placeholder:font-medium focus:outline-none dark:text-white [&::-webkit-search-cancel-button]:hidden"
                        />
                        {mapQuery && (
                            <button type="button" aria-label="검색어 지우기"
                                onMouseDown={(event) => event.preventDefault()}
                                onClick={() => { setMapQuery(''); setIsSearchPanelOpen(true); searchInputRef.current?.focus(); }}
                                className="absolute right-2 flex h-7 w-7 items-center justify-center rounded-full bg-gray-100 text-gray-500 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300">
                                <X className="h-3.5 w-3.5" />
                            </button>
                        )}
                    </form>
                </div>

                {/* Unified search results – bottom sheet (full height while typing so the keyboard never hides it) */}
                {isSearchPanelOpen && (
                    <div
                        id="map-unified-search-panel"
                        className={clsx(
                            "absolute inset-x-0 bottom-0 z-[140] flex flex-col rounded-t-3xl border-t border-white/10 light:border-gray-200 bg-[#141418]/97 light:bg-white/97 shadow-[0_-12px_40px_rgba(0,0,0,0.35)] backdrop-blur-xl transition-[height] duration-300 ease-out",
                            "lg:inset-x-auto lg:left-4 lg:bottom-4 lg:w-[440px] lg:rounded-3xl lg:border",
                            isSearchFocused ? "h-[calc(100%-72px)] lg:h-[calc(100%-88px)]" : "h-[58%] lg:h-[calc(100%-88px)]"
                        )}
                        onTouchStart={() => { if (isSearchFocused) searchInputRef.current?.blur(); }}
                        onMouseDown={(event) => { if ((event.target as HTMLElement).closest('button')) event.preventDefault(); }}
                    >
                        <div className="flex items-center justify-between px-4 pt-2.5 shrink-0">
                            <div className="mx-auto h-1 w-10 rounded-full bg-white/20 light:bg-gray-300 lg:hidden" aria-hidden="true" />
                        </div>
                        <div className="flex items-center justify-between px-4 pt-1 shrink-0">
                            <p className="text-sm font-extrabold text-white light:text-gray-900">
                                {mapQuery.trim() ? <>통합 검색 <span className="text-[#a78bfa] light:text-[#7c3aed]">‘{mapQuery.trim()}’</span></> : '무엇을 찾고 있나요?'}
                            </p>
                            <button type="button" onClick={closeSearchPanel} aria-label="검색 결과 닫기"
                                className="flex h-8 w-8 items-center justify-center rounded-full text-gray-400 hover:bg-white/10 hover:text-white light:hover:bg-gray-100 light:hover:text-black">
                                <X className="h-4 w-4" />
                            </button>
                        </div>
                        <UnifiedSearchResults
                            className="min-h-0 flex-1"
                            idPrefix="map-usr"
                            layout="tabs"
                            tab={searchTab}
                            onTabChange={setSearchTab}
                            query={mapQuery}
                            results={unifiedSearch.results}
                            status={unifiedSearch.status}
                            isPending={unifiedSearch.isSettling || unifiedSearch.isPlacesLoading}
                            activeIndex={searchActiveIndex}
                            onActiveIndexChange={setSearchActiveIndex}
                            onItemsChange={handleSearchItemsChange}
                            onSelect={handleSearchSelect}
                            recentSearches={recentSearches}
                            onRecentSelect={(term) => { setMapQuery(term); setSearchTab('all'); setIsSearchPanelOpen(true); }}
                            onRecentRemove={(term) => setRecentSearches(removeRecentSearch(term))}
                            onRecentClear={() => setRecentSearches(clearRecentSearches())}
                            distanceFrom={mapInstance ? { lat: mapInstance.getCenter().getLat(), lng: mapInstance.getCenter().getLng() } : null}
                        />
                    </div>
                )}

                {/* Weather Popup */}
                {/* Weather Popup */}
                {isWeatherOpen && (
                    <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 z-[200] w-[90%] max-w-md bg-white/95 dark:bg-gray-900/95 backdrop-blur-md rounded-3xl shadow-2xl border border-white/20 dark:border-white/10 overflow-hidden animate-fade-in-up pointer-events-auto">
                        <div className="p-4 border-b border-gray-100 dark:border-gray-800 flex justify-between items-start">
                            <div className="flex gap-3 flex-1 pr-2">
                                <div className="p-2 bg-blue-100 dark:bg-blue-900/50 rounded-xl shrink-0 mt-0.5">
                                    <CloudSun className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                                </div>
                                <div className="flex flex-col gap-0.5">
                                    <h3 className="text-base font-extrabold text-gray-900 dark:text-white leading-tight">
                                        <span className="text-blue-600 dark:text-blue-400">
                                            {(() => {
                                                if (!weatherAddress) return '위치 정보';
                                                // Remove house numbers/digits and stop at Dong level
                                                const parts = weatherAddress.split(' ');
                                                const dongIdx = parts.findIndex(p => p.endsWith('동') || p.endsWith('가') || p.endsWith('로'));
                                                if (dongIdx !== -1) return parts.slice(0, dongIdx + 1).join(' ');
                                                return weatherAddress;
                                            })()}
                                        </span> 날씨 정보
                                    </h3>
                                    <div className="flex items-center gap-2 text-gray-400 dark:text-gray-500 text-xs">
                                        <Navigation className="w-2.5 h-2.5" />
                                        <span>현재 지도 중앙 위치</span>
                                    </div>
                                </div>
                            </div>
                            <button onClick={() => setIsWeatherOpen(false)} className="p-2 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-full transition shrink-0 -mt-1 -mr-1">
                                <X className="w-5 h-5 text-gray-400" />
                            </button>
                        </div>
                        
                        <div className="p-3">
                            {isWeatherLoading ? (
                                <div className="flex flex-col items-center py-10 gap-3">
                                    <RotateCw className="w-8 h-8 text-blue-500 animate-spin" />
                                    <span className="text-sm text-gray-500">날씨 데이터를 가져오고 있습니다...</span>
                                </div>
                            ) : (
                                <>
                                    <div className={clsx(
                                        "space-y-2 custom-scrollbar pr-1 transition-all duration-500 ease-in-out",
                                        showExtendedForecast ? "max-h-[520px] overflow-y-auto overflow-x-hidden" : "max-h-none overflow-visible"
                                    )}>
                                        {weatherData.slice(0, showExtendedForecast ? 14 : 7).map((day, idx) => {
                                        const d = new Date(day.date);
                                        const dayName = d.toLocaleDateString('ko-KR', { weekday: 'short' });
                                        const dateStr = `${d.getMonth() + 1}.${d.getDate()}`;
                                        
                                        return (
                                            <div key={day.date} className={clsx(
                                                "flex items-center justify-between p-3 rounded-2xl border transition-colors",
                                                idx === 0 ? "bg-blue-50/50 dark:bg-blue-900/20 border-blue-200/50 dark:border-blue-800/50" : "bg-gray-50/30 dark:bg-gray-800/20 border-transparent"
                                            )}>
                                                <div className="w-12 shrink-0">
                                                    <div className="text-xs font-extrabold text-gray-600 dark:text-gray-300">{idx === 0 ? '오늘' : dayName}</div>
                                                    <div className="text-xs text-gray-400 font-medium">{dateStr}</div>
                                                </div>
                                                
                                                <div className="flex-1 flex items-center justify-center gap-3">
                                                    <div className="flex flex-col items-center scale-90">
                                                        {getWeatherIcon(day.weatherCode)}
                                                    </div>
                                                    
                                                    <div className="flex items-center gap-2">
                                                        <div className="flex flex-col items-center px-4">
                                                            <div className="text-sm font-extrabold text-gray-900 dark:text-white">{day.maxTemp.toFixed(0)}°</div>
                                                            <div className="text-xs text-rose-500 font-bold leading-none">MAX</div>
                                                        </div>
                                                        <div className="flex flex-col items-center px-4">
                                                            <div className="text-sm font-extrabold text-gray-500 dark:text-gray-400">{day.minTemp.toFixed(0)}°</div>
                                                            <div className="text-xs text-blue-500 font-bold leading-none">MIN</div>
                                                        </div>
                                                    </div>
                                                </div>
                                                
                                                <div className="w-16 text-right">
                                                    <div className="flex items-center justify-end gap-1 text-xs font-extrabold text-blue-600 dark:text-blue-400">
                                                        <Droplets className="w-2.5 h-2.5" />
                                                        {day.pop}%
                                                    </div>
                                                    {(day.rain > 0 || day.snow > 0) && (
                                                        <div className="text-xs text-gray-400 mt-0.5">
                                                            {day.rain > 0 && `비 ${day.rain}mm`}
                                                            {day.snow > 0 && `눈 ${day.snow}cm`}
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                        );
                                    })}
                                    </div>

                                    {!showExtendedForecast && weatherData.length > 7 && (
                                        <button
                                            onClick={() => setShowExtendedForecast(true)}
                                            className="mt-4 w-full py-3 bg-gray-50 dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-600 dark:text-gray-400 text-xs font-bold rounded-2xl border border-gray-100 dark:border-gray-800 transition-all flex items-center justify-center gap-2 group"
                                        >
                                            <Calendar className="w-4 h-4 transition-transform group-hover:scale-110" />
                                            날씨 더보기 (다음 일주일)
                                        </button>
                                    )}
                                </>
                            )}
                        </div>
                    </div>
                )}
                    {selectedVenue && selectedVenueData && popupContainerRef && (
                        <Portal customContainer={popupContainerRef}>
                            <div className="flex flex-col items-center" style={{
                                filter: 'drop-shadow(0 10px 15px rgba(0,0,0,0.5))',
                                position: 'absolute',
                                bottom: '26px', /* 26px clears the marker top edge */
                                transform: 'translateX(-50%)' /* Center horizontally exactly over marker */
                            }}>
                                <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-700 w-[min(360px,calc(100vw-24px))] overflow-hidden flex flex-col shadow-2xl">
                                    <div className="bg-gray-50 dark:bg-gray-800 px-3 py-2.5 flex justify-between items-start border-b border-gray-100 dark:border-gray-800">
                                        <div className="min-w-0 flex-1">
                                            <h3 className="text-gray-900 dark:text-white font-bold text-base leading-snug whitespace-normal break-keep [overflow-wrap:anywhere]">{selectedVenueData.venueName}</h3>
                                            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 leading-snug whitespace-normal break-keep [overflow-wrap:anywhere]">{selectedVenueData.address || '주소 정보 없음'}</p>
                                        </div>
                                        <button onClick={(e) => {
                                            e.stopPropagation();
                                            toggleFavoriteVenue(createFavoriteVenuePreference({
                                                venueName: selectedVenueData.venueName,
                                                venueKey: selectedVenueData.venueKey,
                                                locationKey: selectedVenue,
                                                address: selectedVenueData.address,
                                                lat: selectedVenueData.lat,
                                                lng: selectedVenueData.lng,
                                            }));
                                        }}
                                            className={clsx("p-1 rounded-full transition-colors ml-2 shrink-0",
                                                isPopupFavorite ? "hover:bg-pink-100 dark:hover:bg-pink-900/50"
                                                    : "hover:bg-gray-100 dark:hover:bg-gray-700")}
                                        >
                                            <Heart className={clsx("w-4 h-4", isPopupFavorite ? 'text-pink-500 fill-pink-500' : 'text-gray-400')} />
                                        </button>
                                        <button onClick={() => setSelectedVenue(null)} className="text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white ml-2 shrink-0">
                                            <X size={16} />
                                        </button>
                                    </div>

                                    {selectedVenueData.type === 'cinema' ? (
                                        <div className="max-h-[300px] overflow-y-auto overflow-x-hidden custom-scrollbar bg-white dark:bg-gray-900 border-b border-indigo-100 dark:border-indigo-800">
                                            <CinemaTimetablePanel
                                                target={{
                                                    name: selectedVenueData.venueName,
                                                    brand: selectedVenueData.brand,
                                                    lat: selectedVenueData.lat,
                                                    lng: selectedVenueData.lng,
                                                    relayTheaterId: selectedVenueData.relayTheaterId,
                                                }}
                                            />
                                        </div>
                                    ) : selectedVenueData.lat && selectedVenueData.lng ? (
                                        <div className="bg-indigo-50 dark:bg-indigo-900/30 px-2.5 py-2 border-b border-indigo-100 dark:border-indigo-800">
                                            <button
                                                onClick={() => {
                                                    const params = new URLSearchParams();
                                                    params.set('mode', 'location');
                                                    params.set('lat', String(selectedVenueData.lat));
                                                    params.set('lng', String(selectedVenueData.lng));
                                                    params.set('venue', selectedVenueData.venueName);

                                                    const basePath = (selectedMapGenre && selectedMapGenre !== 'all') ? `/${selectedMapGenre}` : '/';
                                                    router.push(`${basePath}?${params.toString()}`);
                                                    onClose?.();
                                                }}
                                                className="flex items-center justify-center gap-2 w-full py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-lg transition-colors shadow-sm">
                                                <ExternalLink size={12} />
                                                주변 공연 목록보기
                                            </button>
                                        </div>
                                    ) : null}

                                    {selectedVenueData.performances.length > 0 && (
                                    <div className="max-h-[260px] overflow-y-auto overflow-x-hidden custom-scrollbar bg-white dark:bg-gray-900 p-2 space-y-1.5" onScroll={handlePerfScroll}>
                                        {(highlightPerfId && selectedVenueData.performances.some((perf) => perf.id === highlightPerfId)
                                            ? [
                                                ...selectedVenueData.performances.filter((perf) => perf.id === highlightPerfId),
                                                ...selectedVenueData.performances.filter((perf) => perf.id !== highlightPerfId),
                                            ]
                                            : selectedVenueData.performances
                                        ).slice(0, perfVisibleCount).map((p) => (
                                            <a key={p.id} href={getExternalContentLink(p)} target="_blank" rel="noopener noreferrer"
                                                className={clsx(
                                                    "flex min-w-0 w-full gap-2.5 overflow-hidden bg-gray-50 dark:bg-gray-800/50 p-2 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 transition border border-gray-100 dark:border-gray-800 hover:border-gray-300 dark:hover:border-gray-600 group",
                                                    p.id === highlightPerfId && "ring-2 ring-[#7c3aed] border-transparent"
                                                )}>
                                                {p.image ? (
                                                    <div className="relative h-14 w-10 shrink-0 overflow-hidden rounded bg-gray-200 dark:bg-gray-950">
                                                        <ImageWithFallback
                                                            src={p.image || p.poster || p.backupPoster || p.posterUrl || ''}
                                                            backupSrc={p.backupPoster || p.posterUrl || p.poster}
                                                            alt={p.title}
                                                            fill
                                                            optimizationWidth={80}
                                                            sizes="40px"
                                                            className="object-cover"
                                                        />
                                                    </div>
                                                ) : (
                                                    <div className="w-10 h-14 bg-gray-200 dark:bg-gray-800 rounded flex items-center justify-center shrink-0">
                                                        <Heart size={10} className="text-gray-400 dark:text-gray-600" />
                                                    </div>
                                                )}
                                                <div className="flex-1 min-w-0">
                                                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mb-0.5 min-w-0">
                                                        <span className={clsx("inline-flex shrink-0 items-center justify-center rounded-[3px] px-1.5 py-[2px] text-xs font-extrabold leading-none text-white whitespace-nowrap", getGenreStyle(p.genre).twBg || 'bg-gray-600')}>
                                                            {GENRES.find(g => g.id === p.genre)?.label}
                                                        </span>
                                                        <span className="text-xs text-gray-500 dark:text-gray-400 leading-snug whitespace-normal break-keep [overflow-wrap:anywhere]">{p.date}</span>
                                                    </div>
                                                    <h4 className="text-xs font-bold text-gray-900 dark:text-gray-200 group-hover:text-emerald-600 dark:group-hover:text-emerald-400 whitespace-normal break-keep [overflow-wrap:anywhere] leading-snug">
                                                        {p.title}
                                                    </h4>
                                                </div>
                                            </a>
                                        ))}
                                    </div>
                                    )}
                                </div>
                                <div className="w-4 h-4 bg-white dark:bg-gray-900 border-r border-b border-gray-200 dark:border-gray-700 transform rotate-45 -mt-2 z-0 relative shadow-sm"></div>
                            </div>
                        </Portal>
                    )}

                <div className={clsx(isSearchPanelOpen && "hidden lg:block")}>
                <div className="absolute bottom-0 left-0 right-0 z-[90] bg-gradient-to-t from-white/95 dark:from-gray-900 via-white/80 dark:via-gray-900/80 to-transparent pt-10 pb-3 px-4 sm:px-6 pointer-events-none">
                    {showSearchHereBtn && isMapReady && (
                        <div className="absolute top-3 left-1/2 transform -translate-x-1/2 z-[100] w-full flex justify-center pointer-events-none">
                            <button onClick={handleSearchHere}
                                className="px-5 py-3 bg-blue-600/90 backdrop-blur-sm text-white rounded-full font-extrabold shadow-xl hover:bg-blue-700 transition flex items-center gap-3 text-sm animate-fade-in-up border border-white/20 pointer-events-auto">
                                <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
                                현 위치에서 검색
                            </button>
                        </div>
                    )}
                    {visibleVenues.length > 0 && (
                        <div id="venue-scroll-container" ref={scrollRef}
                            className={`flex items-stretch gap-3 overflow-x-auto overscroll-x-contain pb-2 scrollbar-hide select-none pointer-events-auto [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden ${isDragging ? 'cursor-grabbing' : 'cursor-grab'}`}
                            style={{ WebkitOverflowScrolling: 'touch', overscrollBehaviorX: 'contain', touchAction: 'pan-x pan-y' }}
                            onMouseDown={onMouseDown} onMouseLeave={onMouseLeave} onMouseUp={onMouseUp} onMouseMove={onMouseMove}>
                            {visibleVenues.map((v) => {
                                const isFavorite = favoriteVenues.some((favoriteVenue) =>
                                    favoriteVenueMatchesIdentity(favoriteVenue, {
                                        venueName: v.venueName,
                                        venueKey: v.venueKey,
                                        locationKey: v.groupKey,
                                    })
                                );
                                const isSelected = selectedVenue === v.groupKey;

                                let distanceLabel = '';
                                const hasCenter = mapSearchCenter && !isNaN(mapSearchCenter.lat) && !isNaN(mapSearchCenter.lng);
                                const hasVenueCoords = v.lat && v.lng && !isNaN(v.lat) && !isNaN(v.lng);

                                if (hasCenter && hasVenueCoords) {
                                    const dist = getDistanceFromLatLonInKm(mapSearchCenter!.lat, mapSearchCenter!.lng, v.lat, v.lng);
                                    distanceLabel = `${dist.toFixed(1)}km`;
                                }

                                const primaryGenre = v.performances[0]?.genre || selectedMapGenre || 'all';
                                const style = getGenreStyle(primaryGenre);
                                const isCinemaObj = v.type === 'cinema';
                                const bgClass = isCinemaObj ? 'bg-indigo-600' : style.twBg.replace('bg-', 'bg-');

                                const selectVenue = () => {
                                    try {
                                        const newSelected = v.groupKey === selectedVenue ? null : v.groupKey;
                                        setSelectedVenue(newSelected);
                                        if (newSelected && mapInstance && v.lat && v.lng) {
                                            const k = window.kakao.maps;
                                            if (typeof k.LatLng === 'function') {
                                                const moveLatLon = new k.LatLng(v.lat, v.lng);
                                                if (mapInstance.getLevel() > 4) {
                                                    mapInstance.setLevel(4);
                                                    setTimeout(() => {
                                                        try {
                                                            mapInstance.panTo(moveLatLon);
                                                        } catch (e) {
                                                            console.error('Error panning map:', e);
                                                        }
                                                    }, 50);
                                                } else {
                                                    mapInstance.panTo(moveLatLon);
                                                }
                                            }
                                        }
                                    } catch (e) {
                                        console.error('Error selecting venue:', e);
                                    }
                                };

                                return (
                                    <div role="button" tabIndex={0} key={v.groupKey}
                                        data-group-key={v.groupKey}
                                        onClick={(e) => {
                                            if (isDragClicked.current) { e.preventDefault(); return; }
                                            selectVenue();
                                        }}
                                        onKeyDown={(e) => {
                                            if (e.key !== 'Enter' && e.key !== ' ') return;
                                            e.preventDefault();
                                            selectVenue();
                                        }}
                                        className={clsx(
                                            "shrink-0 w-72 sm:w-80 px-3.5 py-3 rounded-xl shadow-xl text-left flex flex-col items-stretch justify-start gap-1 overflow-hidden transition-all duration-300 cursor-pointer",
                                            isSelected
                                                ? `${bgClass} text-white scale-[1.03] shadow-2xl`
                                            : "bg-white/95 dark:bg-gray-800/95 border border-gray-200 dark:border-gray-700 hover:bg-white dark:hover:bg-gray-800 hover:scale-[1.01]"
                                        )}>
                                        <div className="flex justify-between items-start gap-2 w-full min-w-0">
                                            <h4 className={clsx("min-w-0 flex-1 font-extrabold text-sm leading-snug whitespace-normal break-keep [overflow-wrap:anywhere]", isSelected ? "text-white" : "text-gray-900 dark:text-white")}>{v.venueName}</h4>
                                            <button onClick={(e) => {
                                                e.stopPropagation();
                                                toggleFavoriteVenue(createFavoriteVenuePreference({
                                                    venueName: v.venueName,
                                                    venueKey: v.venueKey,
                                                    locationKey: v.groupKey,
                                                    address: v.address,
                                                    lat: v.lat,
                                                    lng: v.lng,
                                                }));
                                            }}
                                                className={clsx("ml-2 p-1 rounded-full transition-colors",
                                                    isFavorite ? (isSelected ? "bg-white/20 hover:bg-white/30" : "hover:bg-pink-100 dark:hover:bg-pink-900/50")
                                                        : (isSelected ? "hover:bg-white/20 hover:text-white" : "hover:bg-gray-100 dark:hover:bg-gray-700"))}>
                                                <Heart className={clsx("w-4 h-4", isFavorite ? (isSelected ? 'text-white fill-white' : 'text-pink-500 fill-pink-500') : (isSelected ? 'text-white/60' : 'text-gray-400'))} />
                                            </button>
                                        </div>
                                        <span className={clsx("block w-full text-xs leading-snug whitespace-normal break-keep [overflow-wrap:anywhere]", isSelected ? "text-white/85" : "text-gray-500 dark:text-gray-400")}>{v.address}</span>
                                        <div className="mt-auto flex w-full flex-wrap items-center justify-between gap-x-2 gap-y-1 pt-1.5 text-xs">
                                            <span className={clsx("font-bold", isSelected ? "text-white" : "text-emerald-600 dark:text-emerald-400")}>
                                                {isCinemaObj ? '상영시간표 보기' : `${v.performances.length}개 콘텐츠`}
                                            </span>
                                            {distanceLabel && (
                                                <span className={clsx("ml-auto inline-flex min-h-[18px] items-center justify-center rounded-full px-2 py-0.5 text-xs font-bold leading-none tabular-nums",
                                                    isSelected ? "bg-white/20 text-white" : "bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400")}>
                                                    {distanceLabel}
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                    {processedData.isFallback && (
                        <div className="flex items-center justify-center pb-2 pointer-events-auto">
                            <span className="inline-flex min-h-[28px] items-center justify-center rounded-full border border-amber-300 bg-amber-100/90 px-4 py-2 text-xs font-bold leading-none text-amber-700 shadow backdrop-blur dark:border-amber-700 dark:bg-amber-900/90 dark:text-amber-300">
                                💡 조건에 일치하는 결과가 없어 전체 공연장을 표시합니다.
                            </span>
                        </div>
                    )}
                    {visibleVenues.length === 0 && isMapReady && (
                        <div className="flex items-center justify-center py-6 pointer-events-auto">
                            <span className="text-sm text-gray-500 dark:text-gray-400 font-medium bg-white/80 dark:bg-gray-800/80 backdrop-blur px-4 py-2 rounded-full shadow">
                                주변 공연장을 불러오고 있습니다.
                            </span>
                        </div>
                    )}
                </div>
                </div>
            </div>
        </div>
    );
}
