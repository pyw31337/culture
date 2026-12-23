import type { Performance } from '@/types';
import { GENRES, SPORTS_GENRES, VALID_GENRE_SLUGS } from '@/lib/constants';

export type GenreCounts = Record<string, number>;
export type GenreNavigationItem = {
    id: string;
    label: string;
    count?: number;
    disabled?: boolean;
    offseason?: boolean;
    /** 비활성 항목에 마우스를 올리거나 스크린리더가 읽을 안내 문구 */
    hint?: string;
};

const SLUG_TO_GENRE: Record<string, string> = {
    theater: 'play',
};

// 컬처플로우가 다루는 종목은 경기가 0건(비시즌)이어도 항상 메뉴에 남겨
// '이런 카테고리도 있다'는 걸 알 수 있게 한다.
const OFFSEASON_VISIBLE_GENRES = new Set<string>(SPORTS_GENRES);

export function buildGenreCounts(performances: Array<Pick<Performance, 'genre'>>): GenreCounts {
    return performances.reduce<GenreCounts>((counts, performance) => {
        const genre = performance.genre?.trim();
        if (!genre) return counts;
        counts[genre] = (counts[genre] ?? 0) + 1;
        return counts;
    }, {});
}

export function getGenreCount(counts: GenreCounts, genre: string): number {
    if (genre === 'all') {
        return Object.values(counts).reduce((sum, count) => sum + count, 0);
    }

    if (genre === 'sports') {
        return SPORTS_GENRES.reduce((sum, sportGenre) => sum + (counts[sportGenre] ?? 0), 0);
    }

    const normalizedGenre = SLUG_TO_GENRE[genre] ?? genre;
    return counts[normalizedGenre] ?? 0;
}

export function isGenreAvailable(counts: GenreCounts, genre: string): boolean {
    return getGenreCount(counts, genre) > 0;
}

export function getAvailableGenres(counts: GenreCounts) {
    return GENRES.filter((genre) => genre.id === 'all' || isGenreAvailable(counts, genre.id));
}

export function getGenreNavigationItems(counts: GenreCounts): GenreNavigationItem[] {
    const availableGenres: GenreNavigationItem[] = getAvailableGenres(counts).map((genre) => ({
        ...genre,
        count: getGenreCount(counts, genre.id),
    }));
    const availableIds = new Set(availableGenres.map((genre) => genre.id));
    // 데이터가 0건인 카테고리도 숨기지 않고 비활성으로 보여준다.
    // - 스포츠: '(비시즌)'
    // - 그 밖의 카테고리: 수집이 잠시 비었을 때 '(준비 중)'
    const emptyGenres = GENRES
        .filter((genre) => genre.id !== 'all' && !availableIds.has(genre.id))
        .map((genre) => {
            const offseason = OFFSEASON_VISIBLE_GENRES.has(genre.id);
            return {
                ...genre,
                count: 0,
                label: `${genre.label} ${offseason ? '(비시즌)' : '(준비 중)'}`,
                disabled: true,
                offseason,
                hint: offseason
                    ? `${genre.label}은 지금 비시즌이라 예정된 경기가 없습니다. 시즌이 시작되면 경기 일정이 자동으로 표시됩니다.`
                    : `${genre.label} 정보를 다시 모으는 중입니다. 잠시 후 다시 확인해 주세요.`,
            };
        });

    // 스포츠는 진행 중/비시즌 순서가 섞이지 않도록 활성 → 비시즌 순으로 뒤에 붙인다.
    return [...availableGenres, ...emptyGenres];
}

export function getAvailableGenreIds(counts: GenreCounts): string[] {
    return getAvailableGenres(counts).map((genre) => genre.id);
}

export function getAvailableGenreSlugs(counts: GenreCounts): string[] {
    return VALID_GENRE_SLUGS.filter((slug) => isGenreAvailable(counts, slug));
}

export function getGenreFilterFromSlug(genre: string): string | string[] {
    if (genre === 'sports') return SPORTS_GENRES;
    return SLUG_TO_GENRE[genre] ?? genre;
}
