'use client';

import { Fragment, useEffect, useState } from 'react';
import { formatStationDistance, resolveLedgerLinks, type LedgerLinksForItem } from '@/lib/ledger-links';

const EMPTY: LedgerLinksForItem = { artists: [], composers: [], stations: [] };

export function useLedgerLinks(item: { id: string; venueCanonicalId?: string; venue?: string }): LedgerLinksForItem {
    const [links, setLinks] = useState<LedgerLinksForItem>(EMPTY);
    const { id, venueCanonicalId, venue } = item;
    useEffect(() => {
        let canceled = false;
        resolveLedgerLinks({ id, venueCanonicalId, venue })
            .then((next) => { if (!canceled) setLinks(next); })
            .catch(() => undefined);
        return () => { canceled = true; };
    }, [id, venueCanonicalId, venue]);
    return links;
}

const rowClass = 'flex flex-wrap items-baseline gap-x-2 gap-y-1 text-left';
const labelClass = 'shrink-0 text-xs font-bold text-gray-500 dark:text-gray-400';
const linkClass = 'lds-entity font-bold text-emerald-600 underline decoration-emerald-600/30 underline-offset-2 hover:decoration-emerald-600 dark:text-emerald-400 dark:decoration-emerald-400/30 dark:hover:decoration-emerald-400 [overflow-wrap:anywhere]';
const metaClass = 'ml-1 text-xs font-medium text-gray-400 dark:text-gray-500';

/** 전시 작가(렛츠아트)·클래식 작곡가(렛츠뮤직) 연결. 출연진 바로 아래에 한 줄씩 붙인다. */
export function LedgerPeopleLinks({ links }: { links: LedgerLinksForItem }) {
    if (!links.artists.length && !links.composers.length) return null;
    return (
        <div className="flex flex-col gap-1.5 pt-2 text-sm" data-ledger-links="people">
            {links.artists.length > 0 && (
                <div className={rowClass}>
                    <span className={labelClass}>관련 작가<span className={metaClass}>렛츠아트</span></span>
                    <span className="flex min-w-0 flex-wrap items-baseline gap-x-1.5 gap-y-1">
                        {links.artists.map((artist, idx) => (
                            <Fragment key={artist.id}>
                                {idx > 0 && <span aria-hidden="true" className="text-gray-300 dark:text-gray-600">·</span>}
                                <a
                                    href={artist.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className={linkClass}
                                    data-kind="art_artist"
                                    data-id={artist.id}
                                    title={`${artist.name} 렛츠아트 작가 페이지 새 창에서 보기`}
                                    aria-label={`${artist.name} 렛츠아트 작가 페이지 새 창에서 보기`}
                                    onClick={(e) => e.stopPropagation()}
                                >
                                    {artist.name}
                                </a>
                            </Fragment>
                        ))}
                    </span>
                </div>
            )}
            {links.composers.length > 0 && (
                <div className={rowClass}>
                    <span className={labelClass}>관련 작곡가<span className={metaClass}>렛츠뮤직</span></span>
                    <span className="flex min-w-0 flex-wrap items-baseline gap-x-1.5 gap-y-1">
                        {links.composers.map((composer, idx) => (
                            <Fragment key={composer.name}>
                                {idx > 0 && <span aria-hidden="true" className="text-gray-300 dark:text-gray-600">·</span>}
                                <a
                                    href={composer.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className={linkClass}
                                    data-kind="music_track"
                                    data-id={composer.trackId}
                                    title={composer.search
                                        ? `${composer.composer} 렛츠뮤직 검색 결과 새 창에서 보기`
                                        : `${composer.composer}${composer.trackTitle ? ` 「${composer.trackTitle}」` : ''} 렛츠뮤직에서 듣기`}
                                    aria-label={composer.search
                                        ? `${composer.composer} 렛츠뮤직 검색 결과 새 창에서 보기`
                                        : `${composer.composer} 렛츠뮤직에서 듣기 새 창에서 보기`}
                                    onClick={(e) => e.stopPropagation()}
                                >
                                    {composer.name}
                                </a>
                            </Fragment>
                        ))}
                    </span>
                </div>
            )}
        </div>
    );
}

/** 공연장 800m 안의 지하철역(렛츠메트로). 정보 목록의 '주소' 바로 아래에 같은 행 구조로 넣는다. */
export function LedgerStationRow({ stations }: { stations: LedgerLinksForItem['stations'] }) {
    if (!stations.length) return null;
    return (
        <div className="flex items-start justify-between gap-4 py-2 border-b border-gray-50 dark:border-white/5 last:border-0" data-ledger-links="metro">
            <div className="flex items-start gap-3 min-w-0 flex-1">
                <div className="grid w-[6.75rem] shrink-0 grid-cols-[1rem_1fr] items-start gap-2 mt-[2px]">
                    <svg aria-hidden="true" viewBox="0 0 24 24" className="w-4 h-4 shrink-0 text-sky-500 opacity-80" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <rect x="5" y="3" width="14" height="14" rx="3" />
                        <path d="M5 11h14M9 17l-2 4M15 17l2 4M9 14h.01M15 14h.01" />
                    </svg>
                    <span className="text-xs font-bold text-gray-500 dark:text-gray-400 whitespace-nowrap leading-4">가까운 역</span>
                </div>
                <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3 gap-y-1 text-left">
                    {stations.map((station) => (
                        <span key={station.id} className="inline-flex max-w-full flex-wrap items-baseline">
                            <a
                                href={station.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className={`${linkClass} text-base`}
                                data-kind="metro_station"
                                data-id={station.id}
                                title={`${station.name}역 렛츠메트로에서 새 창으로 보기`}
                                aria-label={`${station.name}역 렛츠메트로에서 새 창으로 보기`}
                                onClick={(e) => e.stopPropagation()}
                            >
                                {station.name}
                            </a>
                            <span className={metaClass}>
                                {station.lines.length > 0 ? `${station.lines.join('·')} · ` : ''}{formatStationDistance(station.meters)}
                            </span>
                        </span>
                    ))}
                </div>
            </div>
        </div>
    );
}
