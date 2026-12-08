import { useState, useEffect, useCallback } from 'react';
import type { FavoriteVenuePreference } from '@/types';
import { safeStorage } from '@/lib/safeStorage';
import { dedupeFavoriteVenuePreferences, normalizeFavoriteVenuePreference } from '@/lib/favorite-venues';

export function useUserPreferences() {
    const [likedIds, setLikedIds] = useState<string[]>([]);
    const [favoriteVenues, setFavoriteVenues] = useState<FavoriteVenuePreference[]>([]);
    const [savedKeywords, setSavedKeywords] = useState<string[]>([]);
    const [isStorageLoaded, setIsStorageLoaded] = useState(false);
    const [theme, setTheme] = useState<'light' | 'dark'>('light');

    // Initial Load
    useEffect(() => {
        setSavedKeywords(safeStorage.get<string[]>('culture_keywords', []));
        setLikedIds(safeStorage.get<string[]>('culture_likes', []));
        const storedFavoriteVenues = safeStorage.get<unknown[]>('culture_favorite_venues', []);
        const migratedFavoriteVenues = Array.isArray(storedFavoriteVenues)
            ? dedupeFavoriteVenuePreferences(
                storedFavoriteVenues
                    .map(normalizeFavoriteVenuePreference)
                    .filter((item): item is FavoriteVenuePreference => Boolean(item))
            )
            : [];
        setFavoriteVenues(migratedFavoriteVenues);

        // 컬처플로우 기본은 라이트 — 'dark'를 고른 사용자만 어둡게
        const storedTheme = safeStorage.get<'light' | 'dark'>('theme', 'light');
        setTheme(storedTheme);
        if (storedTheme === 'light') {
            document.documentElement.classList.remove('dark');
        } else {
            document.documentElement.classList.add('dark');
        }

        setIsStorageLoaded(true);
    }, []);

    // Persistence
    useEffect(() => {
        if (isStorageLoaded) safeStorage.set('culture_likes', likedIds);
    }, [likedIds, isStorageLoaded]);

    useEffect(() => {
        if (isStorageLoaded) safeStorage.set('culture_favorite_venues', favoriteVenues);
    }, [favoriteVenues, isStorageLoaded]);

    useEffect(() => {
        if (isStorageLoaded) safeStorage.set('culture_keywords', savedKeywords);
    }, [savedKeywords, isStorageLoaded]);

    const toggleTheme = useCallback(() => {
        const newTheme = theme === 'dark' ? 'light' : 'dark';
        setTheme(newTheme);
        if (newTheme === 'light') {
            document.documentElement.classList.remove('dark');
        } else {
            document.documentElement.classList.add('dark');
        }
        safeStorage.set('theme', newTheme);
    }, [theme]);

    // 좋아요 — 이 기기(localStorage)에 즉시 반영하고, 로그인했다면 렛츠 계정에도 남긴다.
    // 계정에 남은 좋아요는 취향 분석(taste)과 다른 기기에서 이어진다.
    const toggleLike = useCallback((id: string) => {
        const has = likedIds.includes(id);
        setLikedIds(prev => (prev.includes(id) ? prev.filter(lid => lid !== id) : [...prev, id]));
        const A = (window as unknown as { LetsAuth?: { token?: string | null; setReaction?: (i: string, v: number) => Promise<number | null> } }).LetsAuth;
        if (A && A.token && typeof A.setReaction === 'function') {
            A.setReaction(id, has ? 0 : 1).catch(() => { /* 기기에는 남아 있다 */ });
        }
    }, [likedIds]);

    // 로그인한 계정의 좋아요(다른 기기에서 누른 것 포함)를 이 기기 목록에 합친다.
    useEffect(() => {
        let alive = true;
        let tries = 0;
        const merge = () => {
            if (!alive) return;
            const A = (window as unknown as { LetsAuth?: { token?: string | null; reactions?: Record<string, { value: number }> } }).LetsAuth;
            if (!A) {
                if (++tries < 30) setTimeout(merge, 200);
                return;
            }
            if (!A.token) return;
            const ids = Object.keys(A.reactions || {})
                .filter((k) => k.startsWith('culture:') && A.reactions && A.reactions[k]?.value === 1)
                .map((k) => k.slice('culture:'.length));
            if (!ids.length) return;
            setLikedIds(prev => {
                const add = ids.filter((id) => !prev.includes(id));
                return add.length ? [...prev, ...add] : prev;
            });
        };
        merge();
        return () => { alive = false; };
    }, []);

    const toggleFavoriteVenue = useCallback((favoriteVenue: FavoriteVenuePreference | string) => {
        const normalized = normalizeFavoriteVenuePreference(favoriteVenue);
        if (!normalized) return;

        setFavoriteVenues(prev => {
            const exists = prev.some((venue) => venue.id === normalized.id);
            if (exists) {
                return prev.filter((venue) => venue.id !== normalized.id);
            }
            return dedupeFavoriteVenuePreferences([...prev, normalized]);
        });
    }, []);

    const addKeyword = useCallback((keyword: string) => {
        setSavedKeywords(prev => {
            if (!prev.includes(keyword)) {
                return [...prev, keyword];
            }
            return prev;
        });
    }, []);

    const removeKeyword = useCallback((keyword: string) => {
        setSavedKeywords(prev => prev.filter(k => k !== keyword));
    }, []);

    return {
        likedIds,
        setLikedIds,
        favoriteVenues,
        setFavoriteVenues,
        savedKeywords,
        setSavedKeywords,
        isStorageLoaded,
        theme,
        toggleTheme,
        toggleLike,
        toggleFavoriteVenue,
        addKeyword,
        removeKeyword
    };
}
