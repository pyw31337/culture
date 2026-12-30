
import React, { useState, useMemo, useCallback, memo, useRef } from 'react';
import { clsx } from 'clsx';
import { Heart, Star, MapPin, Calendar, Share2, Check, Plane, ChevronDown } from 'lucide-react';
import { GENRES, GENRE_STYLES } from '@/lib/constants';
import { extractFirstPrice, cleanTitle } from '@/lib/utils';
import ImageWithFallback from '../ImageWithFallback';
import { getExternalContentLink } from '@/lib/performance-links';
import { useDdayLabel } from '@/lib/use-dday';
import { getPerformanceDateShortLabel } from '@/lib/event-dates';
import { getSportsTicketBaySummary } from '@/lib/sports-ticketing';
import RecommendationReasonChips from './RecommendationReasonChips';
import SportsTeamLogoOverlay from './SportsTeamLogoOverlay';
import { getLdsMotion, nextPaint, setButtonDoneNoIcon } from '@/lib/lds-motion';

interface PerformanceListItemProps {
    perf: any;
    distLabel: string | null;
    venueInfo: any;
    onLocationClick: (loc: any) => void;
    isLiked?: boolean;
    onToggleLike?: (id: string, e: React.MouseEvent) => void;
    variant?: 'default' | 'yellow' | 'pink' | 'emerald';
    onShare?: (id: string) => Promise<boolean>;
    onDetail?: (perf: any) => void;
    onDetailPrepare?: () => void;
    searchMode?: 'keyword' | 'location';
    searchText?: string;
    priority?: boolean;
}

// Helper for Highlighting
const HighlightText = memo(({ text, keyword }: { text: string, keyword?: string }) => {
    if (!keyword || !text || !keyword.trim()) return <>{text}</>;

    try {
        const cleanKeyword = keyword.trim();
        // Escape special regex characters to prevent crash on keywords like "(", "[", etc.
        const escapedKeyword = cleanKeyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const regex = new RegExp(`(${escapedKeyword})`, 'gi');
        const parts = text.split(regex);

        return (
            <>
                {parts.map((part, i) =>
                    regex.test(part) ? <span key={i} className="bg-yellow-300 text-red-600 font-extrabold">{part}</span> : part
                )}
            </>
        );
    } catch (e) {
        console.warn("HighlightText regex error:", e);
        return <>{text}</>;
    }
});

HighlightText.displayName = 'HighlightText';

function PerformanceListItem({ perf, distLabel, venueInfo, onLocationClick, isLiked = false, onToggleLike, variant = 'default', onShare, onDetail, onDetailPrepare, searchMode = 'keyword', searchText, priority = false }: PerformanceListItemProps) {
    const genreStyle = useMemo(() => GENRE_STYLES[perf.genre] || {}, [perf.genre]);
    const externalLink = useMemo(() => getExternalContentLink(perf), [perf]);
    const sportsTicketBay = useMemo(() => getSportsTicketBaySummary(perf), [perf]);
    const displayPrice = typeof perf.price === 'string' && perf.price.trim()
        ? perf.price.trim()
        : sportsTicketBay?.label || '';
    const dDay = useDdayLabel(perf);
    const [isCopied, setIsCopied] = useState(false);
    const listRef = useRef<HTMLDivElement>(null);
    // Variant styles
    const outerVariantStyle = useMemo(() => variant === 'emerald'
        ? "border-emerald-500/30 shadow-[0_3px_14px_-8px_rgba(16,185,129,0.22)]"
        : variant === 'pink'
            ? "border-pink-500/30 shadow-[0_3px_14px_-8px_rgba(236,72,153,0.22)]"
            : variant === 'yellow'
                ? "border-yellow-500/30 shadow-[0_3px_14px_-8px_rgba(234,179,8,0.22)]"
                : "border-white/5 hover:border-white/15 light:border-black/5 light:hover:border-black/10 shadow-md light:shadow-none bg-gray-900 light:bg-white", [variant]);

    const contentBgStyle = useMemo(() => variant === 'emerald'
        ? "bg-emerald-950/40"
        : variant === 'pink'
            ? "bg-pink-950/40"
            : variant === 'yellow'
                ? "bg-yellow-950 light:bg-yellow-100"
                : "", [variant]);

    const handleShareClick = useCallback(async (e: React.MouseEvent) => {
        e.stopPropagation();
        if (!onShare) return;
        const btn = e.currentTarget as HTMLButtonElement;
        const M = getLdsMotion();
        M?.setButtonLoading?.(btn, true);
        try {
            const usedClipboard = await onShare(perf.id);
            if (usedClipboard) {
                setIsCopied(true);
                setTimeout(() => setIsCopied(false), 2000);
                setButtonDoneNoIcon(btn, { resetAfter: 1600 });
            } else {
                M?.shake?.(btn);
            }
        } finally {
            M?.setButtonLoading?.(btn, false);
        }
    }, [onShare, perf.id]);

    const handleLocationClick = useCallback((e: React.MouseEvent) => {
        e.stopPropagation();
        if (venueInfo?.lat) onLocationClick({ lat: venueInfo.lat, lng: venueInfo.lng, name: perf.venue });
    }, [venueInfo, onLocationClick, perf.venue]);

    const handleDetailClick = useCallback((e: React.MouseEvent) => {
        e.stopPropagation();
        if (!onDetail) return;
        /* 02 그 자리에서 펼치기 — 목록 행에서 상세 모달까지 FLIP */
        const M = getLdsMotion();
        const root = listRef.current;
        const run = () => { onDetail(perf); return nextPaint(); };
        if (M?.expandInPlace && root) M.expandInPlace(root, run, { target: '[data-cf-detail-view="modal"]', duration: 300 });
        else run();
    }, [onDetail, perf]);

    return (
        <div
            ref={listRef}
            className="perspective-1000 group relative hover:z-[2000]"
        >
            <div
                className={clsx(
                    "relative rounded-xl overflow-hidden flex border backface-hidden h-full",
                    outerVariantStyle
                )}
                style={{
                    transformStyle: 'preserve-3d',
                    WebkitMaskImage: '-webkit-radial-gradient(white, black)',
                }}
            >
                <div className="relative w-32 sm:w-48 shrink-0 aspect-[3/4] overflow-hidden isolate z-0 h-full">
                    <ImageWithFallback
                        src={perf.image || perf.poster}
                        backupSrc={perf.backupPoster}
                        placeholderInput={{
                            title: perf.title,
                            genre: perf.genre,
                            matchLabel: perf.homeTeam && perf.awayTeam ? `${perf.homeTeam} vs ${perf.awayTeam}` : null,
                        }}
                        optimizationWidth={priority ? 320 : 260}
                        quality={priority ? 68 : 58}
                        alt={perf.title}
                        fill
                        className="object-cover"
                        sizes="(max-width: 640px) 128px, 192px"
                        loading={priority ? 'eager' : 'lazy'}
                        priority={priority}
                        referrerPolicy="no-referrer"
                        style={{ zIndex: 2 }}
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent opacity-60 z-5" />

                    <SportsTeamLogoOverlay
                        performance={perf}
                        className="absolute top-1/2 left-0 w-full -translate-y-1/2 flex justify-between px-2 items-center z-10 pointer-events-none"
                        logoFrameClassName="flex shrink-0 items-center justify-center [&_img]:drop-shadow-lg h-16 w-20 sm:h-[60px] sm:w-[76px]"
                        vsClassName="inline-flex min-h-[18px] items-center justify-center rounded border border-white/10 bg-black/50 px-2 py-0.5 text-xs font-extrabold italic leading-none tabular-nums text-white/90 sm:text-sm"
                        showBackgroundIcon
                        backgroundIconSize={90}
                        backgroundIconClassName="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 opacity-[0.12] text-white pointer-events-none z-[-1]"
                    />

                    {distLabel && (
                        <div className="absolute bottom-1 right-1 z-[60] inline-flex min-h-[18px] items-center justify-center rounded border border-green-500/30 bg-black/80 px-2 py-0.5 text-xs font-extrabold leading-none tabular-nums text-green-400">
                            {distLabel}
                        </div>
                    )}

                    <button
                        onClick={(e) => {
                            e.stopPropagation();
                            if (!isLiked) {
                                const M = getLdsMotion();
                                const root = e.currentTarget.closest('.perspective-1000') as HTMLElement | null;
                                const photo = root?.querySelector('img') as HTMLElement | null;
                                M?.heartBurst?.(e.currentTarget, { target: photo || root || e.currentTarget, size: 112 });
                            }
                            if (onToggleLike) onToggleLike(perf.id, e);
                        }}
                        aria-label={isLiked ? "좋아요 취소" : "좋아요"}
                        aria-pressed={isLiked}
                        className="absolute bottom-1 left-12 p-2 rounded-full bg-black/40 border border-white/10 hover:bg-black/60 transition-colors z-[60] flex items-center justify-center group/heart"
                    >
                        <Heart
                            className={clsx(
                                "w-4 h-4 transition-colors duration-100",
                                isLiked
                                    ? "text-pink-500 fill-pink-500"
                                    : "text-gray-300 hover:text-pink-400"
                            )}
                        />
                    </button>
                    <button
                        onClick={handleShareClick}
                        aria-label="공유하기"
                        className="absolute bottom-1 left-1 p-2 rounded-full bg-black/40 border border-white/10 hover:bg-black/60 transition-colors z-[60] flex items-center justify-center group/share"
                    >
                        {isCopied ? (
                            <Check className="w-3.5 h-3.5 text-green-400" />
                        ) : (
                            <Share2 className="w-3.5 h-3.5 text-white group-hover/share:text-emerald-400 transition-colors" />
                        )}
                    </button>

                    {isCopied && (
                        <div className="absolute bottom-8 left-1 bg-black/90 text-white text-xs font-extrabold px-2 py-1 rounded-md whitespace-nowrap border border-white/20 z-[200] shadow-xl animate-scale-in">
                            복사됨!
                        </div>
                    )}
                </div>

                <div className={clsx(
                    "flex-1 p-3 sm:p-5 flex flex-col justify-between relative min-w-0",
                    contentBgStyle
                )}>
                    <div className="flex flex-col gap-1">
                        <div className="flex flex-wrap gap-2 mb-1 items-center">
                            <span className={clsx(
                                "inline-flex min-h-[20px] items-center justify-center rounded border px-2 py-0.5 text-xs font-extrabold leading-none whitespace-nowrap sm:text-xs",
                                genreStyle.twBg ? `${genreStyle.twBg} text-white border-white/10` : 'bg-gray-800 text-gray-400 border-gray-700'
                            )}>
                                {GENRES.find(g => g.id === perf.genre)?.label || perf.genre}
                            </span>

                            {dDay && (
                                <span className="inline-flex min-h-[20px] items-center justify-center rounded-full border border-white/20 bg-white/5 px-2 py-0.5 text-xs font-extrabold leading-none tabular-nums text-white light:border-slate-300 light:bg-slate-100 light:text-slate-700 sm:text-xs">
                                    {dDay}
                                </span>
                            )}

                            <span className={clsx(
                                "text-xs sm:text-xs flex items-center gap-1 ml-auto sm:ml-0",
                                variant === 'yellow' ? "text-gray-400 light:text-black light:font-extrabold" : "text-gray-400 light:text-black"
                            )}>
                                <Calendar className="w-3 h-3" />
                                {getPerformanceDateShortLabel(perf)}
                            </span>
                        </div>

                        <RecommendationReasonChips
                            reasons={perf.recommendationReasons}
                            comparisonTags={perf.comparisonTags}
                            className="mb-2"
                            compact
                        />

                        <a href={externalLink} target="_blank" rel="noopener noreferrer" className="block group/link" onClick={e => e.stopPropagation()}>
                            <h3 className={clsx(
                                "text-lg sm:text-xl font-extrabold leading-snug mb-1 transition-colors whitespace-normal break-keep [overflow-wrap:anywhere]",
                                searchMode === 'location' ? "group-hover/link:text-emerald-400" : "group-hover/link:text-[#a78bfa]",
                                variant === 'yellow' ? "text-white light:text-black light:font-extrabold" : "text-white light:text-black"
                            )}>
                                <HighlightText text={cleanTitle(perf.title) || '제목 없음'} keyword={searchText} />
                            </h3>
                        </a>

                        <div className="flex items-center gap-1 text-xs sm:text-sm text-gray-400 light:text-black mt-1">
                            {perf.genre === 'movie' ? (
                                <div className="text-gray-400 text-xs flex items-start gap-1 mb-2 whitespace-normal break-keep [overflow-wrap:anywhere]">
                                    {perf.gradeIcon ? (
                                        <img src={perf.gradeIcon} alt="Grade" className="h-[18px] w-auto object-contain" />
                                    ) : (
                                        <>
                                            <span className="inline-flex min-h-[18px] items-center justify-center rounded border border-cyan-400/30 px-1 text-xs font-extrabold leading-none text-cyan-400">등급</span>
                                            {perf.grade || perf.ageRating || (typeof perf.venue === 'string' && perf.venue.split('|').find((s: string) => s.includes('관람'))?.trim()) || '등급 미정'}
                                        </>
                                    )}
                                </div>
                            ) : perf.genre === 'travel' ? (
                                <div className="text-gray-400 light:text-black text-xs flex flex-col gap-0.5 mb-2 whitespace-normal break-keep [overflow-wrap:anywhere]">
                                    <div className="flex items-center gap-1 font-extrabold text-sky-400">
                                        <Plane className="w-3 h-3" />
                                        {perf.venue.split('|')[0]?.trim()}
                                    </div>
                                </div>
                            ) : (
                                <button
                                    onClick={handleLocationClick}
                                    className="hover:text-white light:hover:text-purple-600 hover:underline text-left text-gray-400 light:text-black text-xs flex items-start gap-1 mb-2 max-w-full"
                                >
                                    <MapPin className="w-3 h-3 flex-shrink-0" />
                                    <span className={clsx("whitespace-normal break-keep [overflow-wrap:anywhere] text-left", variant === 'yellow' && "light:font-extrabold")}><HighlightText text={perf.venue} keyword={searchText} /></span>
                                </button>
                            )}
                        </div>

                        {perf.genre === 'movie' && (perf.cast || perf.director || perf.movieInfo || perf.originalTitle || perf.productionCountry || perf.productionYear || perf.subGenre) && (
                            <div className="mt-2 text-xs text-gray-400 light:text-gray-900 space-y-0.5 border-t border-white/10 light:border-black/10 pt-2">
                                {perf.originalTitle && perf.originalTitle !== perf.title && (
                                    <div className="text-gray-500 italic mb-1">{perf.originalTitle}</div>
                                )}
                                {(perf.subGenre || perf.director || perf.cast) && (
                                    <div className="mt-2 space-y-1 text-xs text-gray-400">
                                        {(perf.productionCountry || perf.productionYear || perf.subGenre) && (
                                            <div className="flex flex-col gap-0.5 text-xs text-gray-400">
                                                {perf.subGenre && (
                                                    <div>
                                                        <span className="text-gray-500 light:text-gray-600 mr-1">장르:</span>
                                                        <span className="text-gray-400 light:text-gray-900">{perf.subGenre}</span>
                                                    </div>
                                                )}
                                                {perf.productionCountry && (
                                                    <div>
                                                        <span className="text-gray-500 light:text-gray-600 mr-1">제작국가:</span>
                                                        <span className="light:text-gray-900">{perf.productionCountry}</span>
                                                    </div>
                                                )}
                                                {perf.productionYear && (
                                                    <div>
                                                        <span className="text-gray-500 light:text-gray-600 mr-1">제작년도:</span>
                                                        <span className="light:text-gray-900">{perf.productionYear}</span>
                                                    </div>
                                                )}
                                            </div>
                                        )}

                                        {perf.director && (
                                            <div className="flex items-start gap-1">
                                                <span className="text-gray-500 light:text-gray-600 min-w-[24px]">감독</span>
                                                <span className="text-gray-300 light:text-black whitespace-normal break-keep [overflow-wrap:anywhere]">
                                                    {perf.director.split(',').map((d: string, i: number, arr: string[]) => (
                                                        <span key={i}>
                                                            <a
                                                                href={`https://search.naver.com/search.naver?query=${encodeURIComponent(d.trim())}`}
                                                                target="_blank"
                                                                rel="noopener noreferrer"
                                                                className="hover:text-white hover:underline decoration-white/30"
                                                                onClick={(e) => e.stopPropagation()}
                                                            >
                                                                {d.trim()}
                                                            </a>
                                                            {i < arr.length - 1 && ', '}
                                                        </span>
                                                    ))}
                                                </span>
                                            </div>
                                        )}

                                        {((perf.castWithLinks && perf.castWithLinks.length > 0) || (perf.cast && Array.isArray(perf.cast) && perf.cast.length > 0)) && (
                                            <div className="flex items-start gap-1">
                                                <span className="text-gray-500 light:text-gray-600 min-w-[24px]">출연</span>
                                                <span className="text-gray-300 light:text-black whitespace-normal break-keep [overflow-wrap:anywhere]">
                                                    {(perf.castWithLinks || perf.cast).map((c: any, i: number, arr: any[]) => {
                                                        const isObj = typeof c === 'object' && c !== null;
                                                        const name = isObj ? c.name : c;
                                                        const url = `https://search.naver.com/search.naver?query=${encodeURIComponent(name.replace('더보기', '').trim())}`;
                                                        return (
                                                            <span key={i}>
                                                                <a
                                                                    href={url}
                                                                    target="_blank"
                                                                    rel="noopener noreferrer"
                                                                    className="hover:text-white hover:underline decoration-white/30"
                                                                    onClick={(e) => e.stopPropagation()}
                                                                >
                                                                    {name.trim()}
                                                                </a>
                                                                {i < arr.length - 1 && ', '}
                                                            </span>
                                                        );
                                                    })}
                                                </span>
                                            </div>
                                        )}
                                    </div>
                                )}

                                {(perf.runningTime || perf.ageRating || displayPrice) && (
                                    <div className="text-gray-400 light:text-gray-900 mt-2 space-y-1">
                                        {perf.runningTime && (
                                            <div className="flex flex-col gap-0.5 text-xs text-gray-400">
                                                <div>
                                                    <span className="text-gray-500 light:text-gray-600 mr-1">플레이타임:</span>
                                                    <span className="light:text-black">{perf.runningTime}</span>
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        )}

                        {(displayPrice || perf.discount) && (
                            <div className="flex justify-between items-end mt-2 w-full border-t border-white/5 light:border-black/5 pt-2">
                                <div className="flex flex-col justify-end">
                                    {perf.discount && <span className="text-red-500 font-extrabold text-lg leading-none">{perf.discount}</span>}
                                </div>
                                <div className="flex flex-col items-end">
                                    {perf.originalPrice && perf.originalPrice !== perf.price && <span className="text-gray-500 text-xs line-through mb-0.5">{perf.originalPrice}</span>}
                                    <div className="flex items-baseline gap-2">
                                        {displayPrice && (() => {
                                            const extracted = extractFirstPrice(displayPrice);
                                            if (!extracted) return <span className="text-white light:text-black font-extrabold text-xl tracking-tighter">{displayPrice}</span>;
                                            return (
                                                <div className="text-white light:text-black drop-shadow-md leading-none text-right">
                                                    {extracted.price === '무료' ? (
                                                        <span className="text-lg font-extrabold">무료</span>
                                                    ) : (
                                                        <>
                                                            {extracted.label && <span className="text-xs text-gray-400 mr-1">{extracted.label}</span>}
                                                            <span className="text-lg font-extrabold">{extracted.price}</span>
                                                            <span className="text-xs font-normal ml-0.5">원</span>
                                                        </>
                                                    )}
                                                </div>
                                            );
                                        })()}
                                    </div>
                                </div>
                            </div>
                        )}

                        <div className="mt-auto pt-3 flex items-center gap-2">
                            <button
                                onClick={handleDetailClick}
                                className={clsx(
                                    "w-full py-3 transition-colors duration-100 flex items-center justify-center gap-1 text-xs sm:text-sm rounded-lg border text-left",
                                    "border-white/20 text-gray-400 hover:text-white hover:border-white/40 hover:bg-white/5",
                                    "light:border-0 light:bg-gray-100 light:text-gray-600 light:font-extrabold light:hover:bg-gray-200 light:hover:text-black"
                                )}
                            >
                                자세히 보기
                                <ChevronDown className="-rotate-90 w-3 h-3" />
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}

PerformanceListItem.displayName = 'PerformanceListItem';

function arePerformanceListItemPropsEqual(previous: PerformanceListItemProps, next: PerformanceListItemProps) {
    return previous.perf === next.perf
        && previous.distLabel === next.distLabel
        && previous.venueInfo === next.venueInfo
        && previous.isLiked === next.isLiked
        && previous.variant === next.variant
        && previous.onDetailPrepare === next.onDetailPrepare
        && previous.searchMode === next.searchMode
        && previous.searchText === next.searchText
        && previous.priority === next.priority;
}

export default memo(PerformanceListItem, arePerformanceListItemPropsEqual);
