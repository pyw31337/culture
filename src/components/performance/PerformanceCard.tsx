
import React, { useState, useMemo, memo, useRef } from 'react';
import { clsx } from 'clsx';
import { Heart, Star, MapPin, Share2, ChevronRight } from 'lucide-react';
import BuildingStadium from '../BuildingStadium';
import { GENRES, GENRE_STYLES } from '@/lib/constants';
import { extractFirstPrice, cleanTitle, formatUnifiedDate, compactDateRange } from '@/lib/utils';
import ImageWithFallback from '../ImageWithFallback';
import { useDdayLabel } from '@/lib/use-dday';
import { getSportsTicketBaySummary } from '@/lib/sports-ticketing';
import RecommendationReasonChips from './RecommendationReasonChips';
import SportsTeamLogoOverlay from './SportsTeamLogoOverlay';
import { getLdsMotion, nextPaint, setButtonDoneNoIcon } from '@/lib/lds-motion';

interface PerformanceCardProps {
    perf: any;
    distLabel: string | null;
    venueInfo: any;
    onLocationClick: (loc: any) => void;
    variant?: 'default' | 'yellow' | 'pink' | 'emerald';
    isLiked?: boolean;
    onToggleLike?: (id: string, e: React.MouseEvent) => void;
    showRibbon?: boolean;
    ribbonText?: string;
    enableActions?: boolean;
    isGradient?: boolean;
    onShare?: (id: string) => Promise<boolean>;
    onDetail?: (perf: any) => void;
    onDetailPrepare?: () => void;
    searchMode?: 'keyword' | 'location';
    searchText?: string;
    priority?: boolean;
    enableEffects?: boolean;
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

function PerformanceCard({ perf, distLabel, venueInfo, onLocationClick, variant = 'default', isLiked = false, onToggleLike, showRibbon = false, ribbonText = '추천 콘텐츠', enableActions = false, isGradient = false, onShare, onDetail, onDetailPrepare, searchMode = 'keyword', searchText, priority = false, enableEffects = false }: PerformanceCardProps) {
    const [isCopied, setIsCopied] = useState(false);
    const cardRef = useRef<HTMLDivElement>(null);

    /* 02 그 자리에서 펼치기 — 카드에서 상세 모달까지 FLIP 으로 이어 준다(공용 SDK). */
    const openDetail = () => {
        if (!onDetail) return;
        const M = getLdsMotion();
        const root = cardRef.current;
        const run = () => { onDetail(perf); return nextPaint(); };
        if (M?.expandInPlace && root) M.expandInPlace(root, run, { target: '[data-cf-detail-view="modal"]', duration: 300 });
        else run();
    };

    const handleCardClick = (e: React.MouseEvent<HTMLDivElement>) => {
        const target = e.target as HTMLElement | null;
        if (target?.closest('button, a, [data-card-control=\"true\"]')) return;
        openDetail();
    };

    const handleCardKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        const target = e.target as HTMLElement | null;
        if (target?.closest('button, a, [data-card-control=\"true\"]')) return;
        e.preventDefault();
        openDetail();
    };

    const handleShareClick = async (e: React.MouseEvent) => {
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
    };

    const dDay = useDdayLabel(perf);
    const isMovie = perf.genre === 'movie';
    const formattedDate = compactDateRange(formatUnifiedDate(perf.date));
    // 영화는 가격 대신 상영 상태와 '상세정보'를 보여 준다. 상태는 오늘 날짜가 필요해 마운트 뒤(dDay가 정해진 뒤)에만 채운다.
    const movieStatus = isMovie
        ? (dDay === 'D-Day' ? '오늘 개봉' : /^D-\d+/.test(dDay || '') ? '개봉예정' : '상영중')
        : '';
    const shouldShowDateChip = Boolean(formattedDate && formattedDate !== dDay);
    const sportsTicketBay = useMemo(() => getSportsTicketBaySummary(perf), [perf]);
    const priceText = typeof perf.price === 'string' && perf.price.trim()
        ? perf.price.trim()
        : sportsTicketBay?.label || '';
    const priceFallbackText = sportsTicketBay?.sourceLabel || (['baseball', 'basketball', 'volleyball', 'soccer', 'handball'].includes(perf.genre)
        ? '예매처 확인'
        : '가격 확인');

    // 기본은 할인율·가격만. 공유·좋아요는 롤오버(마우스)·포커스·터치(누르는 동안)에서만 펼친다.
    const revealActionsClass = clsx(
        'flex shrink-0 items-end gap-0 max-w-0 overflow-hidden opacity-0 transition-[max-width,opacity] duration-150',
        '[&>button:not(:first-child)]:-ml-3',
        'group-hover:max-w-[84px] group-hover:overflow-visible group-hover:opacity-100',
        'group-focus-within:max-w-[84px] group-focus-within:overflow-visible group-focus-within:opacity-100',
        'group-active:max-w-[84px] group-active:overflow-visible group-active:opacity-100'
    );

    const heartButton = (
<button
                        data-card-control="true"
                        onClick={(e) => {
                            e.stopPropagation();
                            if (!isLiked) {
                                /* 01 하트 터뜨리기 — 켜는 클릭에서 카드 사진 위로 (React 가 aria-pressed 를 먼저 바꾸므로 직접 호출) */
                                const M = getLdsMotion();
                                const root = e.currentTarget.closest('.performance-card-root') as HTMLElement | null;
                                const photo = root?.querySelector('img') as HTMLElement | null;
                                M?.heartBurst?.(e.currentTarget, { target: photo || root || e.currentTarget, size: 112 });
                            }
                            if (onToggleLike) onToggleLike(perf.id, e);
                        }}
                        aria-label={isLiked ? "좋아요 취소" : "좋아요"}
                        aria-pressed={isLiked}
                        className="pointer-events-auto relative z-40 h-11 w-11 shrink-0 scale-[0.8] origin-left rounded-[14px] border border-white/15 bg-black/65 flex items-center justify-center transition-colors duration-100 hover:bg-black group/heart"
                    >
                        <Heart
                            className={clsx(
                                "w-5 h-5 transition-colors duration-100",
                                isLiked
                                    ? "text-pink-500 fill-pink-500"
                                    : "text-gray-300 hover:text-pink-400"
                            )}
                        />
                    </button>
    );

    const isInterestVariant = ['yellow', 'pink', 'emerald'].includes(variant);

    return (
        <div
            ref={cardRef}
            className="performance-card-root group h-full relative overflow-visible hover:z-[2000]"
        >
            <div
                className={
                    clsx(
                        "relative h-full rounded-[15px] isolate overflow-visible",
                        variant === 'default'
                            ? (searchMode === 'location'
                                ? "p-px border border-emerald-500/20 shadow-[0_4px_20px_-5px_rgba(16,185,129,0.1)]"
                                : "p-px")
                            : "",
                        variant === 'emerald'
                            ? "border border-emerald-500/40 shadow-[0_4px_20px_-5px_rgba(16,185,129,0.25)]"
                            : variant === 'pink'
                                ? "border border-pink-500/40 shadow-[0_4px_20px_-5px_rgba(236,72,153,0.25)]"
                                : variant === 'yellow'
                                    ? "border border-yellow-500/40 shadow-[0_4px_20px_-5px_rgba(234,179,8,0.25)]"
                                    : "border-0"
                    )
                }
            >
                {enableEffects && variant === 'default' && (
                    <div className="absolute inset-0 z-0 overflow-hidden rounded-[15px] pointer-events-none">
                        <div className="gold-shimmer-border" style={{ '--shimmer-color': isGradient ? (searchMode === 'location' ? '#34d399' : '#a78bfa') : 'gold' } as React.CSSProperties} />
                    </div>
                )}

                <div
                    className={clsx(
                        "gold-shimmer-main flex flex-col overflow-hidden h-full rounded-[15px] isolate cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-white/60",
                        isGradient
                            ? (searchMode === 'location'
                                ? "bg-gradient-to-br from-[#064e3b] to-[#0f172a]"
                                : "bg-gradient-to-br from-[#2e1065] to-[#0f172a]")
                            : "bg-gray-900"
                    )}
                    role={onDetail ? "button" : undefined}
                    tabIndex={onDetail ? 0 : undefined}
                    onClick={handleCardClick}
                    onKeyDown={handleCardKeyDown}
                >


                    {isInterestVariant ? (
                        <>
                            <div className="relative aspect-[3/4] overflow-hidden shrink-0">
                                <div className="absolute inset-0 z-0">
                                    <ImageWithFallback
                                        src={perf.image || perf.poster}
                                        backupSrc={perf.backupPoster}
                                        placeholderInput={{
                                            title: perf.title,
                                            genre: perf.genre,
                                            matchLabel: perf.homeTeam && perf.awayTeam ? `${perf.homeTeam} vs ${perf.awayTeam}` : null,
                                        }}
                                        optimizationWidth={priority ? 360 : 320}
                                        quality={priority ? 62 : 56}
                                        alt={perf.title}
                                        fill
                                        className="pointer-events-none object-cover"
                                        sizes="(max-width: 768px) 50vw, (max-width: 1200px) 33vw, 25vw"
                                        loading={priority ? 'eager' : 'lazy'}
                                        priority={priority}
                                        fastDisplay={priority}
                                        referrerPolicy="no-referrer"
                                        style={{ zIndex: 0, pointerEvents: 'none' }}
                                    />
                                    <div className="absolute inset-0 bg-gradient-to-t from-gray-900/40 via-transparent to-transparent opacity-60 z-[1]" />
                                </div>

                                <SportsTeamLogoOverlay
                                    performance={perf}
                                    className="absolute top-[42%] left-0 w-full -translate-y-1/2 flex justify-between px-2 items-center z-10 pointer-events-none"
                                    logoFrameClassName="flex h-14 w-[72px] shrink-0 items-center justify-center [&_img]:drop-shadow-lg"
                                    vsClassName="inline-flex min-h-[18px] items-center justify-center rounded-full border border-white/10 bg-black/50 px-2 py-0.5 text-xs font-extrabold italic leading-none tabular-nums text-white/90"
                                />

                                <div
                                    className={clsx(
                                        "absolute top-2 left-2 z-10 inline-flex min-h-[24px] items-center justify-center gap-1 rounded-full border px-2 py-1 text-xs font-extrabold leading-none",
                                        variant === 'yellow'
                                            ? "bg-black/80 text-yellow-500 border-yellow-500/30"
                                            : variant === 'pink'
                                                ? "bg-black/80 text-pink-500 border-pink-500/30"
                                                : "bg-black/80 text-emerald-500 border-emerald-500/30"
                                    )}
                                >
                                    {variant === 'yellow' ? <Star className="w-3 h-3 fill-yellow-500" /> : variant === 'pink' ? <Heart className="w-3 h-3 fill-pink-500" /> : <BuildingStadium className="w-3 h-3 fill-emerald-500" />}
                                    {variant === 'yellow' ? '알림' : variant === 'pink' ? '좋아요' : '찜한공연장'}
                                </div>

                                {(
                                    <div className="performance-card-actions absolute inset-x-0 bottom-0 z-50 p-4 pb-4 flex items-center gap-2 pointer-events-none">
                                        <div className={revealActionsClass}>
                                        {enableActions && <button
                                            data-card-control="true"
                                            onClick={handleShareClick}
                                            className="pointer-events-auto h-11 w-11 shrink-0 scale-[0.8] origin-left rounded-[14px] border border-white/15 bg-black/65 text-white flex items-center justify-center transition-colors duration-100 hover:bg-black"
                                            title="공유하기"
                                        >
                                            <Share2 className="w-5 h-5" />
                                            {isCopied && (
                                                <div className="absolute -top-10 left-4 bg-black text-xs px-2 py-1 rounded">복사됨</div>
                                            )}
                                        </button>}
                                        {heartButton}
                                        </div>
                                    </div>
                                )}
                            </div>

                            <div className={clsx(
                                "relative flex-1 overflow-hidden p-4 flex flex-col min-h-0",
                                variant === 'yellow' ? "bg-yellow-400" : variant === 'emerald' ? "bg-emerald-500" : "bg-pink-500"
                            )}>
                                <h3 className="font-extrabold text-lg text-black mb-1 whitespace-normal break-keep [overflow-wrap:anywhere] leading-snug">
                                    <HighlightText text={cleanTitle(perf.title)} keyword={searchText} />
                                </h3>

                                {!isMovie && (
                                    <div className="text-gray-800 text-sm flex items-center gap-1 mb-2">
                                        <MapPin className="w-3 h-3 text-gray-700 flex-shrink-0" />
                                        <button
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                onLocationClick({ lat: venueInfo?.lat, lng: venueInfo?.lng, name: perf.venue });
                                            }}
                                            className="whitespace-normal break-keep [overflow-wrap:anywhere] text-left hover:underline"
                                        >
                                            <HighlightText text={perf.venue} keyword={searchText} />
                                        </button>
                                    </div>
                                )}

                                <div className="mt-auto pt-2 border-t border-black/10 flex justify-between items-center text-black">
                                    <span className="inline-flex min-h-[18px] items-center justify-center rounded bg-black px-2 py-0.5 text-xs font-extrabold leading-none text-white">
                                        {isMovie && perf.rank ? `영화 #${perf.rank}위` : (GENRES.find(g => g.id === perf.genre)?.label || perf.genre)}
                                    </span>
                                    {dDay && <span className="inline-flex min-h-[20px] items-center justify-center rounded-full border border-white/30 px-2 text-xs font-extrabold leading-none tabular-nums text-white">{dDay}</span>}
                                    {shouldShowDateChip && <span className="relative z-20 inline-flex shrink-0 items-center self-center whitespace-nowrap rounded-full bg-black/55 px-2 py-0.5 align-middle text-xs font-extrabold leading-none text-white">{formattedDate}</span>}
                                </div>
                            </div>
                        </>
                    ) : (
                        <div className="relative aspect-[3/4] w-full overflow-hidden">
                            <ImageWithFallback
                                src={perf.image || perf.poster}
                                backupSrc={perf.backupPoster}
                                placeholderInput={{
                                    title: perf.title,
                                    genre: perf.genre,
                                    matchLabel: perf.homeTeam && perf.awayTeam ? `${perf.homeTeam} vs ${perf.awayTeam}` : null,
                                }}
                                optimizationWidth={priority ? 360 : 320}
                                quality={priority ? 62 : 56}
                                alt={perf.title}
                                fill
                                className="pointer-events-none object-cover rounded-[15px]"
                                sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                                loading={priority ? 'eager' : 'lazy'}
                                priority={priority}
                                fastDisplay={priority}
                                referrerPolicy="no-referrer"
                                style={{ zIndex: 0, pointerEvents: 'none' }}
                            />
                            <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/40 to-transparent z-[1]" />

                            {distLabel && (
                                <div className="absolute top-2 left-2 z-40 flex min-h-[22px] items-center justify-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-600 px-2 py-1 text-xs font-extrabold leading-none text-white">
                                    <MapPin className="w-3 h-3" />
                                    {distLabel}
                                </div>
                            )}

                            {/* Logos live in the space above the text block (never behind the badges/title), whatever the text height. */}
                            <div className="pointer-events-none absolute inset-0 z-30 flex flex-col justify-end">
                                <SportsTeamLogoOverlay
                                    performance={perf}
                                    className="relative z-10 flex min-h-0 flex-1 items-center justify-between px-3 pb-2 pt-9 pointer-events-none [container-type:inline-size]"
                                    logoFrameClassName="flex h-[30cqw] max-h-[104px] w-[38cqw] max-w-[132px] shrink-0 items-center justify-center [&_img]:drop-shadow-lg"
                                    vsClassName="inline-flex items-center justify-center rounded-full border border-white/10 bg-black/50 px-2 py-0.5 text-xs font-extrabold italic leading-none tabular-nums text-white/90 sm:text-base md:text-xl"
                                />
                                <div className="pointer-events-auto relative z-30 flex shrink-0 flex-col justify-end">
                                <div className="relative z-30 w-full p-4 pb-4">
                                    <div className="flex flex-wrap gap-2 mb-2 items-center">
                                        <span className={clsx(
                                            "inline-flex min-h-[22px] items-center justify-center rounded-full border px-3 py-1 text-xs font-extrabold leading-none shadow-sm text-white",
                                            GENRE_STYLES[perf.genre]?.twBg || (searchMode === 'location' ? 'bg-black/30 border-emerald-500/50 text-emerald-400' : 'bg-black/30 border-[#a78bfa]/50 text-[#a78bfa]')
                                        )}>
                                            {isMovie && perf.rank ? `영화 #${perf.rank}위` : (GENRES.find(g => g.id === perf.genre)?.label || perf.genre)}
                                        </span>
                                        {dDay && <span className="inline-flex min-h-[24px] items-center justify-center rounded-full border border-white/30 bg-transparent px-2 text-xs font-extrabold leading-none tabular-nums text-white">{dDay}</span>}
                                        {shouldShowDateChip && <span className="relative z-20 inline-flex shrink-0 items-center self-center whitespace-nowrap rounded-full bg-black/55 px-2 py-0.5 align-middle text-xs font-semibold leading-none text-gray-100">{formattedDate}</span>}
                                    </div>

                                    <h2 className="text-lg md:text-xl font-[800] tracking-tighter text-white mb-0.5 leading-snug whitespace-normal break-keep [overflow-wrap:anywhere]">
                                        <HighlightText text={cleanTitle(perf.title) || '제목 없음'} keyword={searchText} />
                                    </h2>

                                    <RecommendationReasonChips
                                        reasons={perf.recommendationReasons}
                                        comparisonTags={perf.comparisonTags}
                                        className="mb-2"
                                        compact
                                    />

                                    {!isMovie && (
                                        <div className="flex items-center gap-1 text-gray-300 text-xs font-semibold mt-1">
                                            <MapPin className={clsx("w-3.5 h-3.5 flex-shrink-0", searchMode === 'location' ? "text-emerald-400" : "text-[#a78bfa]")} />
                                            <button onClick={(e) => { e.stopPropagation(); onLocationClick?.({ lat: venueInfo?.lat, lng: venueInfo?.lng, name: perf.venue }); }} className="whitespace-normal break-keep [overflow-wrap:anywhere] text-left hover:underline">
                                                <HighlightText text={perf.venue || 'Online'} keyword={searchText} />
                                            </button>
                                        </div>
                                    )}

                                    {(
                                        <div className="flex items-end justify-between gap-2 mt-2 pt-2 border-t border-white/10">
                                            <div className="flex shrink-0 items-end gap-1">
                                                <div className={revealActionsClass}>
                                                {enableActions && onShare && (
                                                    <button
                                                        data-card-control="true"
                                                        onClick={handleShareClick}
                                                        className="relative z-40 h-11 w-11 shrink-0 scale-[0.8] origin-left rounded-[14px] border border-white/15 bg-black/70 text-white flex items-center justify-center transition-colors duration-100 hover:bg-black"
                                                        title="공유하기"
                                                    >
                                                        <Share2 className="w-5 h-5" />
                                                        {isCopied && <div className="absolute -top-10 left-0 bg-black text-xs px-2 py-1 rounded whitespace-nowrap">복사됨</div>}
                                                    </button>
                                                )}
                                                {heartButton}
                                                </div>
                                                {perf.discount && <span className="whitespace-nowrap text-red-500 font-extrabold text-base sm:text-lg leading-none pb-1">{perf.discount}</span>}
                                            </div>
                                            {isMovie && (
                                                <div className="flex min-w-0 flex-1 items-center justify-end gap-2 pb-1 text-sm font-extrabold leading-none text-white/90">
                                                    {dDay && <span className={clsx("whitespace-nowrap", movieStatus === '상영중' ? "text-emerald-300" : "text-amber-300")}>{movieStatus}</span>}
                                                    <span className="inline-flex items-center gap-0.5 whitespace-nowrap text-white/75">상세정보<ChevronRight className="h-4 w-4" aria-hidden="true" /></span>
                                                </div>
                                            )}
                                            {!isMovie && <div className="flex min-w-0 flex-1 flex-col items-end">
                                                {perf.originalPrice && perf.originalPrice !== perf.price && <span className="mb-0.5 max-w-full break-words text-right text-xs text-gray-500 line-through [overflow-wrap:anywhere]">{perf.originalPrice}</span>}
                                                <div className="flex max-w-full min-w-0 items-baseline gap-1 whitespace-nowrap text-white">
                                                    {(() => {
                                                        const extracted = extractFirstPrice(priceText);
                                                        if (!extracted) return <span className="block max-w-full min-w-0 break-words text-right text-sm font-extrabold leading-snug text-white/85 [overflow-wrap:anywhere] whitespace-normal break-keep">{priceText || priceFallbackText}</span>;
                                                        return (
                                                            <div className="leading-none text-right">
                                                                {extracted.price === '무료' ? (
                                                                    <span className="text-xl font-extrabold">무료</span>
                                                                ) : (
                                                                    <>
                                                                        {extracted.label && <span className="text-xs text-gray-400 mr-1">{extracted.label}</span>}
                                                                        <span className="text-xl font-extrabold">{extracted.price}</span>
                                                                        <span className="text-xs font-bold ml-0.5">원</span>
                                                                    </>
                                                                )}
                                                            </div>
                                                        );
                                                    })()}
                                                </div>
                                            </div>}
                                        </div>
                                    )}
                                </div>
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}

function arePerformanceCardPropsEqual(previous: PerformanceCardProps, next: PerformanceCardProps) {
    return previous.perf === next.perf
        && previous.distLabel === next.distLabel
        && previous.venueInfo === next.venueInfo
        && previous.variant === next.variant
        && previous.isLiked === next.isLiked
        && previous.showRibbon === next.showRibbon
        && previous.ribbonText === next.ribbonText
        && previous.enableActions === next.enableActions
        && previous.isGradient === next.isGradient
        && previous.onDetailPrepare === next.onDetailPrepare
        && previous.searchMode === next.searchMode
        && previous.searchText === next.searchText
        && previous.priority === next.priority
        && previous.enableEffects === next.enableEffects;
}

export default memo(PerformanceCard, arePerformanceCardPropsEqual);
