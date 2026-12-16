import Link from 'next/link';
import { GENRES, SPORTS_GENRES } from '@/lib/constants';
import { SOURCE_REGISTRY_BY_KEY } from '@/lib/source-registry';
import type { GenreCounts } from '@/lib/genre-availability';

// 종목 슬러그 → 수집처(source-registry) 키. 공식 홈페이지 링크를 거기서 가져온다.
const SPORT_SOURCE_KEY: Record<string, string> = {
    baseball: 'baseball',
    soccer: 'football',
    volleyball: 'volleyball',
    basketball: 'basketball',
    handball: 'handball',
};

export function isOffSeasonSport(slug: string, counts: GenreCounts): boolean {
    return SPORTS_GENRES.includes(slug) && (counts[slug] ?? 0) === 0;
}

/**
 * 비시즌 종목 안내 화면.
 * 경기가 0건일 때 404 대신 보여 준다. 개막일 같은 날짜는 공식 발표·수집 전에는 만들지 않는다.
 */
export default function OffSeasonGenre({ slug, counts }: { slug: string; counts: GenreCounts }) {
    const label = GENRES.find((g) => g.id === slug)?.label ?? slug;
    const source = SOURCE_REGISTRY_BY_KEY[SPORT_SOURCE_KEY[slug]];
    const inSeason = SPORTS_GENRES
        .filter((id) => id !== slug && (counts[id] ?? 0) > 0)
        .map((id) => ({ id, label: GENRES.find((g) => g.id === id)?.label ?? id, count: counts[id] ?? 0 }));

    return (
        <main className="min-h-screen bg-gray-900 text-white light:bg-white light:text-gray-900" data-offseason-genre={slug}>
            <div className="mx-auto flex max-w-xl flex-col gap-6 px-5 py-16">
                <div>
                    <p className="text-sm text-gray-400 light:text-gray-500">컬처플로우 스포츠</p>
                    <h1 className="mt-2 text-3xl font-bold">
                        {label} <span className="align-middle text-lg font-semibold text-gray-400 light:text-gray-500">(비시즌)</span>
                    </h1>
                </div>
                <p className="leading-relaxed text-gray-300 light:text-gray-700">
                    지금은 {label} 비시즌이라 예매할 수 있는 경기가 없습니다.
                    새 시즌 일정이 공식 발표되고 수집되면 이 페이지에 경기 목록이 자동으로 나타납니다.
                </p>
                <div className="flex flex-wrap gap-3">
                    {source?.homepage && (
                        <a
                            href={source.homepage}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="rounded-full bg-white px-4 py-2 text-sm font-semibold text-gray-900 light:bg-gray-900 light:text-white"
                        >
                            {source.label} 공식 일정 보기
                        </a>
                    )}
                    <Link href="/" className="rounded-full border border-gray-600 px-4 py-2 text-sm font-semibold light:border-gray-300">
                        전체 공연·전시 보기
                    </Link>
                </div>
                {inSeason.length > 0 && (
                    <div className="border-t border-gray-800 pt-6 light:border-gray-200">
                        <p className="mb-3 text-sm text-gray-400 light:text-gray-500">지금 시즌 중인 종목</p>
                        <div className="flex flex-wrap gap-2">
                            {inSeason.map((sport) => (
                                <Link
                                    key={sport.id}
                                    href={'/' + sport.id + '/'}
                                    className="rounded-full bg-gray-800 px-3 py-1.5 text-sm light:bg-gray-100"
                                >
                                    {sport.label} {sport.count}경기
                                </Link>
                            ))}
                        </div>
                    </div>
                )}
            </div>
        </main>
    );
}
