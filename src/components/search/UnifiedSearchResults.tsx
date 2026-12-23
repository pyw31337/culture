'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { clsx } from 'clsx';
import { Building2, Clock, Film, Loader2, MapPin, Navigation, Search, Sparkles, Ticket, X } from 'lucide-react';
import ImageWithFallback from '@/components/ImageWithFallback';
import { GENRE_STYLES } from '@/lib/constants';
import {
    formatContentDate,
    getHighlightRanges,
    SEARCH_SUGGESTIONS,
    type ContentEntry,
    type LocationEntry,
    type UnifiedSearchResults as Results,
} from '@/lib/unified-search';
import type { UnifiedSearchStatus } from '@/hooks/useUnifiedSearch';

export type UnifiedSelection =
    | { kind: 'content'; entry: ContentEntry }
    | { kind: 'location'; entry: LocationEntry };

export type ResultTab = 'all' | 'content' | 'location';

/**
 * Show 지역 above 콘텐츠 when the query is clearly a place ("강남", "종로", "예술의전당"):
 * an exact place/region-name hit that outranks the best content hit.
 */
export function shouldShowLocationsFirst(results: Results) {
    const topLocation = results.locations[0]?.score ?? 0;
    const topContent = results.contents[0]?.score ?? 0;
    return topLocation >= 950 && topLocation > topContent;
}

/** Flat, keyboard-navigable order of what is rendered. */
export function getSelectableItems(results: Results, tab: ResultTab, maxPerSection: { content: number; location: number }): UnifiedSelection[] {
    const contents = tab === 'location' ? [] : results.contents.slice(0, tab === 'all' ? maxPerSection.content : undefined);
    const locations = tab === 'content' ? [] : results.locations.slice(0, tab === 'all' ? maxPerSection.location : undefined);
    const contentItems = contents.map((hit) => ({ kind: 'content' as const, entry: hit.entry }));
    const locationItems = locations.map((hit) => ({ kind: 'location' as const, entry: hit.entry }));
    return shouldShowLocationsFirst(results) ? [...locationItems, ...contentItems] : [...contentItems, ...locationItems];
}

export function Highlight({ text, query, className }: { text: string; query: string; className?: string }) {
    const ranges = useMemo(() => getHighlightRanges(text, query), [text, query]);
    if (ranges.length === 0) return <span className={className}>{text}</span>;
    const [start, end] = ranges[0];
    return (
        <span className={className}>
            {text.slice(0, start)}
            <mark className="bg-transparent text-[#a78bfa] light:text-purple-600 font-extrabold">{text.slice(start, end)}</mark>
            {text.slice(end)}
        </span>
    );
}

const LOCATION_KIND_LABEL: Record<LocationEntry['locationKind'], string> = {
    venue: '공연장·장소',
    cinema: '영화관',
    region: '지역',
    place: '장소',
};

function LocationIcon({ entry }: { entry: LocationEntry }) {
    if (entry.locationKind === 'region') return <Navigation className="w-4 h-4" />;
    if (entry.locationKind === 'cinema') return <Film className="w-4 h-4" />;
    if (entry.locationKind === 'venue') return <Building2 className="w-4 h-4" />;
    return <MapPin className="w-4 h-4" />;
}

type Props = {
    query: string;
    results: Results;
    status: UnifiedSearchStatus;
    isPending?: boolean; // debounce or Kakao still running
    activeIndex: number;
    onActiveIndexChange?: (index: number) => void;
    onSelect: (selection: UnifiedSelection) => void;
    /** 'sections' stacks 콘텐츠 then 지역 (dropdown); 'tabs' shows a segmented control (map bottom sheet). */
    layout?: 'sections' | 'tabs';
    tab?: ResultTab;
    onTabChange?: (tab: ResultTab) => void;
    maxPerSection?: { content: number; location: number };
    recentSearches?: string[];
    onRecentSelect?: (term: string) => void;
    onRecentRemove?: (term: string) => void;
    onRecentClear?: () => void;
    suggestions?: string[];
    onSeeAllContents?: () => void;
    distanceFrom?: { lat: number; lng: number } | null;
    className?: string;
    idPrefix?: string;
    /** Receives the rendered, keyboard-navigable order whenever it changes. */
    onItemsChange?: (items: UnifiedSelection[]) => void;
};

function distanceLabel(from: { lat: number; lng: number } | null | undefined, lat: number, lng: number) {
    if (!from || !lat || !lng) return '';
    const R = 6371;
    const dLat = ((lat - from.lat) * Math.PI) / 180;
    const dLng = ((lng - from.lng) * Math.PI) / 180;
    const a = Math.sin(dLat / 2) ** 2 + Math.cos((from.lat * Math.PI) / 180) * Math.cos((lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
    const km = R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return km < 1 ? Math.round(km * 1000) + 'm' : km < 100 ? km.toFixed(1) + 'km' : Math.round(km) + 'km';
}

export default function UnifiedSearchResults({
    query,
    results,
    status,
    isPending = false,
    activeIndex,
    onActiveIndexChange,
    onSelect,
    layout = 'sections',
    tab = 'all',
    onTabChange,
    maxPerSection = { content: 5, location: 4 },
    recentSearches = [],
    onRecentSelect,
    onRecentRemove,
    onRecentClear,
    suggestions = SEARCH_SUGGESTIONS,
    onSeeAllContents,
    distanceFrom,
    className,
    idPrefix = 'usr',
    onItemsChange,
}: Props) {
    const listRef = useRef<HTMLDivElement>(null);
    const [showAllInSection, setShowAllInSection] = useState<{ content: boolean; location: boolean }>({ content: false, location: false });
    useEffect(() => {
        setShowAllInSection({ content: false, location: false });
    }, [query]);

    const effectiveMax = {
        content: showAllInSection.content ? 40 : maxPerSection.content,
        location: showAllInSection.location ? 20 : maxPerSection.location,
    };
    const items = useMemo(
        () => (query.trim() ? getSelectableItems(results, layout === 'tabs' ? tab : 'all', effectiveMax) : []),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [results, layout, tab, effectiveMax.content, effectiveMax.location, query],
    );
    useEffect(() => {
        onItemsChange?.(items);
    }, [items, onItemsChange]);

    useEffect(() => {
        if (activeIndex < 0 || !listRef.current) return;
        const el = listRef.current.querySelector('[data-result-index="' + activeIndex + '"]');
        if (el && 'scrollIntoView' in el) (el as HTMLElement).scrollIntoView({ block: 'nearest' });
    }, [activeIndex]);

    const trimmed = query.trim();

    // ---- empty query: recent + suggestions
    if (!trimmed) {
        return (
            <div className={clsx('p-4', className)}>
                <div className="mb-5">
                    <div className="flex items-center justify-between mb-2.5 px-1">
                        <h4 className="text-[13px] font-extrabold text-gray-400 light:text-gray-600 flex items-center gap-1.5">
                            <Clock className="w-3.5 h-3.5" /> 최근 검색어
                        </h4>
                        {recentSearches.length > 0 && onRecentClear && (
                            <button type="button" onClick={onRecentClear} className="text-xs text-gray-500 hover:text-gray-300 light:hover:text-gray-800">
                                전체 삭제
                            </button>
                        )}
                    </div>
                    {recentSearches.length === 0 ? (
                        <p className="text-sm text-gray-500 px-1">최근 검색 기록이 없어요.</p>
                    ) : (
                        <div className="flex flex-wrap gap-2">
                            {recentSearches.map((term) => (
                                <span key={term} className="inline-flex items-center gap-1 rounded-full border border-white/10 light:border-gray-200 bg-white/5 light:bg-gray-50 pl-3 pr-1.5 py-1.5 text-sm text-gray-200 light:text-gray-800">
                                    <button type="button" onClick={() => onRecentSelect?.(term)} className="font-bold">{term}</button>
                                    {onRecentRemove && (
                                        <button type="button" aria-label={term + ' 삭제'} onClick={() => onRecentRemove(term)} className="p-0.5 rounded-full text-gray-500 hover:text-white light:hover:text-black">
                                            <X className="w-3 h-3" />
                                        </button>
                                    )}
                                </span>
                            ))}
                        </div>
                    )}
                </div>
                <div>
                    <h4 className="text-[13px] font-extrabold text-gray-400 light:text-gray-600 flex items-center gap-1.5 mb-2.5 px-1">
                        <Sparkles className="w-3.5 h-3.5 text-[#a78bfa]" /> 이렇게 검색해 보세요
                    </h4>
                    <div className="flex flex-wrap gap-2">
                        {suggestions.map((term) => (
                            <button key={term} type="button" onClick={() => onRecentSelect?.(term)}
                                className="rounded-full bg-purple-500/10 light:bg-purple-50 text-[#c4b5fd] light:text-purple-700 px-3 py-1.5 text-sm font-bold hover:bg-purple-500/20 light:hover:bg-purple-100 transition-colors">
                                {term}
                            </button>
                        ))}
                    </div>
                    <p className="mt-3 px-1 text-xs text-gray-500">공연·전시 제목, 출연진, 공연장, 동네·역 이름을 한 번에 찾아요. 초성(예: ㅁㅈㅋ)도 돼요.</p>
                </div>
            </div>
        );
    }

    const isLoadingIndex = status === 'loading' || status === 'idle';
    const contentHits = layout === 'tabs' && tab === 'location' ? [] : results.contents.slice(0, layout === 'tabs' ? undefined : effectiveMax.content);
    const locationHits = layout === 'tabs' && tab === 'content' ? [] : results.locations.slice(0, layout === 'tabs' ? undefined : effectiveMax.location);
    const nothing = results.totalContents === 0 && results.totalLocations === 0;

    let runningIndex = 0;
    const renderContent = (hit: Results['contents'][number]) => {
        const index = runningIndex++;
        const entry = hit.entry;
        const style = GENRE_STYLES[entry.genre] || GENRE_STYLES.all;
        const isActive = index === activeIndex;
        return (
            <li key={'c-' + entry.id} role="option" aria-selected={isActive} id={idPrefix + '-opt-' + index}>
                <button
                    type="button"
                    data-result-index={index}
                    onMouseEnter={() => onActiveIndexChange?.(index)}
                    onClick={() => onSelect({ kind: 'content', entry })}
                    className={clsx(
                        'w-full text-left flex items-center gap-3 px-3 py-2.5 rounded-xl transition-colors',
                        isActive ? 'bg-white/10 light:bg-purple-50' : 'hover:bg-white/5 light:hover:bg-gray-50',
                    )}
                >
                    <div className="relative h-14 w-10 shrink-0 overflow-hidden rounded-md bg-white/5 light:bg-gray-100">
                        {entry.image ? (
                            <ImageWithFallback src={entry.image} alt="" fill optimizationWidth={80} sizes="40px" className="object-cover"
                                placeholderInput={{ title: entry.title, genre: entry.genre }} />
                        ) : (
                            <div className="flex h-full w-full items-center justify-center text-gray-500"><Ticket className="w-4 h-4" /></div>
                        )}
                    </div>
                    <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 mb-0.5">
                            {entry.genreLabel && (
                                <span className={clsx('inline-flex shrink-0 items-center rounded px-1.5 py-[2px] text-xs font-extrabold leading-none text-white', style.twBg)}>
                                    {entry.genreLabel}
                                </span>
                            )}
                            <span className="text-xs text-gray-400 light:text-gray-500 whitespace-normal break-keep [overflow-wrap:anywhere] leading-snug">{formatContentDate(entry)}</span>
                        </div>
                        <Highlight text={entry.title} query={hit.matchedOn === 'title' ? trimmed : ''}
                            className="block whitespace-normal break-keep [overflow-wrap:anywhere] leading-snug text-[15px] font-extrabold text-white light:text-gray-900" />
                        <div className="whitespace-normal break-keep [overflow-wrap:anywhere] leading-snug text-xs text-gray-400 light:text-gray-500">
                            <Highlight text={entry.venue} query={hit.matchedOn === 'venue' ? trimmed : ''} />
                            {hit.sameTitleCount > 1 && <span className="ml-1 text-gray-500">외 {hit.sameTitleCount - 1}곳</span>}
                            {hit.matchedOn === 'cast' && (
                                <span className="ml-1.5 text-[#a78bfa] light:text-purple-600">출연 {entry.cast.find((c) => getHighlightRanges(c, trimmed).length > 0) || ''}</span>
                            )}
                        </div>
                    </div>
                    {distanceFrom && entry.lat ? (
                        <span className="shrink-0 text-xs font-bold text-gray-400">{distanceLabel(distanceFrom, entry.lat, entry.lng)}</span>
                    ) : null}
                </button>
            </li>
        );
    };

    const renderLocation = (hit: Results['locations'][number]) => {
        const index = runningIndex++;
        const entry = hit.entry;
        const isActive = index === activeIndex;
        const subtitle = entry.locationKind === 'region'
            ? (entry.count > 0 ? '진행 중인 콘텐츠 ' + entry.count.toLocaleString() + '개' : '지역')
            : entry.address;
        return (
            <li key={'l-' + entry.locationKind + '-' + entry.name + '-' + entry.lat} role="option" aria-selected={isActive} id={idPrefix + '-opt-' + index}>
                <button
                    type="button"
                    data-result-index={index}
                    onMouseEnter={() => onActiveIndexChange?.(index)}
                    onClick={() => onSelect({ kind: 'location', entry })}
                    className={clsx(
                        'w-full text-left flex items-center gap-3 px-3 py-2.5 rounded-xl transition-colors',
                        isActive ? 'bg-white/10 light:bg-emerald-50' : 'hover:bg-white/5 light:hover:bg-gray-50',
                    )}
                >
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-400 light:bg-emerald-50 light:text-emerald-600">
                        <LocationIcon entry={entry} />
                    </div>
                    <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                            <Highlight text={entry.name} query={trimmed} className="whitespace-normal break-keep [overflow-wrap:anywhere] leading-snug text-[15px] font-extrabold text-white light:text-gray-900" />
                            <span className="shrink-0 rounded bg-white/10 light:bg-gray-100 px-1.5 py-[2px] text-xs font-bold text-gray-300 light:text-gray-600">
                                {entry.category || LOCATION_KIND_LABEL[entry.locationKind]}
                            </span>
                        </div>
                        <div className="whitespace-normal break-keep [overflow-wrap:anywhere] leading-snug text-xs text-gray-400 light:text-gray-500">
                            {subtitle}
                            {entry.locationKind === 'venue' && entry.count > 0 && (
                                <span className="ml-1.5 font-bold text-emerald-400 light:text-emerald-600">콘텐츠 {entry.count}개</span>
                            )}
                        </div>
                    </div>
                    {distanceFrom ? (
                        <span className="shrink-0 text-xs font-bold text-gray-400">{distanceLabel(distanceFrom, entry.lat, entry.lng)}</span>
                    ) : null}
                </button>
            </li>
        );
    };

    const sectionHeader = (label: string, count: number, accent: 'purple' | 'emerald', more?: { shown: number; onMore: () => void }) => (
        <div className="flex items-center justify-between px-3 pt-3 pb-1.5">
            <h4 className="text-[13px] font-extrabold text-gray-300 light:text-gray-700 flex items-center gap-1.5">
                <span className={clsx('inline-block h-1.5 w-1.5 rounded-full', accent === 'purple' ? 'bg-[#a78bfa]' : 'bg-emerald-400')} />
                {label}
                <span className={clsx('text-xs', accent === 'purple' ? 'text-[#a78bfa] light:text-purple-600' : 'text-emerald-400 light:text-emerald-600')}>
                    {count.toLocaleString()}
                </span>
            </h4>
            {more && count > more.shown && (
                <button type="button" onClick={more.onMore} className="text-xs font-bold text-gray-400 hover:text-white light:hover:text-black">
                    더보기
                </button>
            )}
        </div>
    );

    const locationsFirst = shouldShowLocationsFirst(results);
    // Content section: index order must match getSelectableItems, so render order decides runningIndex.
    const renderContentSection = () => (
        <>
                        {contentHits.length > 0 && (
                            <section aria-label="콘텐츠 검색 결과" className={clsx(locationsFirst && locationHits.length > 0 && 'mt-1 border-t border-white/5 light:border-gray-100')}>
                                {sectionHeader('콘텐츠', results.totalContents, 'purple', layout === 'sections' ? {
                                    shown: effectiveMax.content,
                                    onMore: () => setShowAllInSection((s) => ({ ...s, content: true })),
                                } : undefined)}
                                <ul className="px-1.5">{contentHits.map(renderContent)}</ul>
                                {onSeeAllContents && (
                                    <button type="button" onClick={onSeeAllContents}
                                        className="mx-3 mt-1 mb-1 flex w-[calc(100%-1.5rem)] items-center justify-center gap-1.5 rounded-xl border border-white/10 light:border-gray-200 py-2 text-xs font-extrabold text-gray-300 light:text-gray-700 hover:bg-white/5 light:hover:bg-gray-50">
                                        <Search className="w-3.5 h-3.5" /> ‘{trimmed}’ 콘텐츠 전체를 목록으로 보기
                                    </button>
                                )}
                            </section>
                        )}
        </>
    );
    const renderLocationSection = () => (
        <>
                        {locationHits.length > 0 && (
                            <section aria-label="지역 검색 결과" className={clsx(!locationsFirst && contentHits.length > 0 && 'mt-1 border-t border-white/5 light:border-gray-100')}>
                                {sectionHeader('지역', results.totalLocations, 'emerald', layout === 'sections' ? {
                                    shown: effectiveMax.location,
                                    onMore: () => setShowAllInSection((s) => ({ ...s, location: true })),
                                } : undefined)}
                                <ul className="px-1.5">{locationHits.map(renderLocation)}</ul>
                            </section>
                        )}
        </>
    );
    // runningIndex follows call order, which matches getSelectableItems' order.
    const renderSections = () => {
        const first = locationsFirst ? renderLocationSection() : renderContentSection();
        const second = locationsFirst ? renderContentSection() : renderLocationSection();
        return <>{first}{second}</>;
    };

    return (
        <div className={clsx('flex flex-col min-h-0', className)}>
            {layout === 'tabs' && (
                <div role="tablist" aria-label="검색 결과 구분" className="flex gap-1 p-1 mx-3 mt-3 rounded-full bg-white/5 light:bg-gray-100 shrink-0">
                    {([
                        ['all', '전체', results.totalContents + results.totalLocations],
                        ['content', '콘텐츠', results.totalContents],
                        ['location', '지역', results.totalLocations],
                    ] as Array<[ResultTab, string, number]>).map(([id, label, count]) => (
                        <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => onTabChange?.(id)}
                            className={clsx(
                                'flex-1 rounded-full px-3 py-1.5 text-[13px] font-extrabold transition-colors',
                                tab === id ? 'bg-[#7c3aed] text-white shadow' : 'text-gray-400 light:text-gray-600 hover:text-white light:hover:text-black',
                            )}>
                            {label} <span className={clsx('ml-0.5 text-xs', tab === id ? 'text-white/80' : 'text-gray-500')}>{count > 99 ? '99+' : count}</span>
                        </button>
                    ))}
                </div>
            )}

            <div ref={listRef} className="overflow-y-auto overflow-x-hidden overscroll-contain min-h-0 flex-1 pb-2 custom-scrollbar" role="listbox" aria-label="통합 검색 결과">
                {isLoadingIndex && nothing ? (
                    <div className="flex items-center justify-center gap-2 py-8 text-sm text-gray-400">
                        <Loader2 className="w-4 h-4 animate-spin" /> 검색 데이터를 불러오는 중…
                    </div>
                ) : status === 'error' && nothing ? (
                    <div className="py-8 text-center text-sm text-gray-400">검색 데이터를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.</div>
                ) : nothing && !isPending ? (
                    <div className="py-8 px-6 text-center">
                        <p className="text-sm text-gray-300 light:text-gray-700">
                            <strong className="text-[#a78bfa] light:text-purple-600">‘{trimmed}’</strong>에 대한 콘텐츠·지역 결과가 없어요.
                        </p>
                        <p className="mt-1 text-xs text-gray-500">띄어쓰기를 바꾸거나, 동네·역 이름 또는 초성으로 검색해 보세요.</p>
                        <div className="mt-4 flex flex-wrap justify-center gap-2">
                            {suggestions.slice(0, 6).map((term) => (
                                <button key={term} type="button" onClick={() => onRecentSelect?.(term)}
                                    className="rounded-full bg-purple-500/10 light:bg-purple-50 text-[#c4b5fd] light:text-purple-700 px-3 py-1.5 text-xs font-bold">
                                    {term}
                                </button>
                            ))}
                        </div>
                    </div>
                ) : (
                    <>
                        {renderSections()}
                        {layout === 'tabs' && tab !== 'all' && (tab === 'content' ? contentHits : locationHits).length === 0 && (
                            <div className="py-8 text-center text-sm text-gray-400">
                                {tab === 'content' ? '일치하는 콘텐츠가 없어요.' : '일치하는 지역이 없어요.'}
                            </div>
                        )}
                        {isPending && (
                            <div className="flex items-center justify-center gap-1.5 py-2 text-xs text-gray-500">
                                <Loader2 className="w-3 h-3 animate-spin" /> 장소를 더 찾는 중…
                            </div>
                        )}
                    </>
                )}
            </div>
        </div>
    );
}
