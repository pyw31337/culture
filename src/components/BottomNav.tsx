'use client';

import React from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { MapPin, Search, Map as MapIcon, CalendarDays, User } from 'lucide-react';
import { clsx } from 'clsx';
import { GENRES } from '@/lib/constants';
import { getGenreIcon, CloverIcon } from '@/components/GenreIcons';
import { useLetsAccount } from '@/hooks/useLetsAccount';

export type BottomMenuType = 'view' | 'category' | 'location' | 'venue-detail' | null;

interface BottomNavProps {
    activeMenu: BottomMenuType;
    currentViewMode: string;
    onMenuClick: (menu: BottomMenuType) => void;
    onMapClick: () => void;
    onCalendarClick: () => void;
    likeCount?: number;
    venueCount?: number;
    selectedGenre?: string;
    searchMode?: 'keyword' | 'location';
}

export const ListDetailsIcon = ({ className, size = 24 }: { className?: string; size?: number }) => (
    <svg
        xmlns="http://www.w3.org/2000/svg"
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={clsx("icon icon-tabler icons-tabler-outline icon-tabler-list-details", className)}
    >
        <path stroke="none" d="M0 0h24v24H0z" fill="none" />
        <path d="M13 5h8" />
        <path d="M13 9h5" />
        <path d="M13 15h8" />
        <path d="M13 19h5" />
        <path d="M3 5a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1l0 -4" />
        <path d="M3 15a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1l0 -4" />
    </svg>
);

/**
 * 하단 메뉴 5탭 — 지도 · 달력 · 검색 · 카테고리 · 마이(로그인 후)/로그인(로그인 전)
 * 검색은 가운데 떠 있는 버튼(위치·검색 시트), 마이 탭은 로그인 전 '로그인', 로그인 후 '마이'로 표시된다.
 */
export default function BottomNav({
    activeMenu,
    currentViewMode,
    onMenuClick,
    onMapClick,
    onCalendarClick,
    likeCount = 0,
    selectedGenre = 'all',
    searchMode = 'keyword',
}: BottomNavProps) {
    const router = useRouter();
    const pathname = usePathname();
    const { loggedIn } = useLetsAccount();

    const isMyPage = pathname.startsWith('/mypage');

    const categoryLabel = (selectedGenre && selectedGenre !== 'all')
        ? (GENRES.find(g => g.id === selectedGenre)?.label || '카테고리')
        : '카테고리';

    const CategoryIcon = (selectedGenre && selectedGenre !== 'all')
        ? ({ className }: { className?: string }) => (
            <span className={clsx(className, "flex items-center justify-center")}>
                {getGenreIcon(selectedGenre)}
            </span>
        )
        : CloverIcon;

    const leftItems = [
        {
            id: 'map',
            label: '지도',
            icon: MapIcon,
            action: () => {
                onMenuClick(null);
                onMapClick();
            },
        },
        {
            id: 'calendar',
            label: '달력',
            icon: CalendarDays,
            action: () => {
                onMenuClick(null);
                onCalendarClick();
            },
            isActive: currentViewMode === 'calendar',
        },
    ];

    const rightItems = [
        {
            id: 'category',
            label: categoryLabel,
            icon: CategoryIcon,
            action: () => onMenuClick(activeMenu === 'category' ? null : 'category'),
        },
        {
            id: 'mypage',
            label: loggedIn ? '마이' : '로그인',
            icon: User,
            action: () => router.push('/mypage'),
            isActive: isMyPage,
            badgeCount: likeCount,
        },
    ];

    interface NavItem {
        id: string;
        label: string;
        icon: React.ElementType;
        action: () => void;
        isActive?: boolean;
        badgeCount?: number;
    }

    const activeTone = (id: string) => (
        id === 'mypage' ? "text-pink-500 light:text-pink-600"
            : searchMode === 'location' ? "text-emerald-400 light:text-emerald-600"
                : "text-purple-400 light:text-purple-600"
    );

    const renderNavItem = (item: NavItem) => {
        const isActive = item.isActive || activeMenu === item.id;
        const Icon = item.icon;

        return (
            <button
                key={item.id}
                onClick={item.action}
                aria-current={isActive ? 'page' : undefined}
                className={clsx(
                    "flex flex-col items-center justify-center gap-1 flex-1 h-full transition-colors duration-150 relative group",
                    isActive
                        ? activeTone(item.id)
                        : "text-gray-400 hover:text-gray-200 light:text-gray-600 light:hover:text-black"
                )}
            >
                <div className="relative">
                    <Icon
                        className="w-5 h-5 transition-colors duration-150"
                        strokeWidth={isActive ? 2.5 : 2}
                    />
                    {item.badgeCount !== undefined && item.badgeCount > 0 && (
                        <span className="absolute -top-2 -right-2.5 inline-flex min-h-[18px] min-w-[18px] items-center justify-center rounded-full bg-gradient-to-r from-pink-500 to-rose-500 px-1 text-xs font-extrabold leading-none tabular-nums text-white shadow-lg shadow-pink-500/30 border border-white/20">
                            {item.badgeCount > 99 ? '99+' : item.badgeCount}
                        </span>
                    )}
                </div>
                <span className="text-xs font-semibold tracking-tight">
                    {item.label}
                </span>
            </button>
        );
    };

    return (
        <nav className="fixed bottom-0 left-0 right-0 z-[5000] pb-safe md:bottom-4 md:left-1/2 md:right-auto md:w-[min(560px,calc(100vw-32px))] md:-translate-x-1/2">
            <div className="relative max-w-7xl mx-auto px-2 md:px-0">
                {/* 가운데 떠 있는 검색 버튼 — 위치·검색 시트를 연다 */}
                <div className="absolute left-1/2 -translate-x-1/2 -top-6 z-10">
                    <button
                        onClick={() => onMenuClick(activeMenu === 'location' ? null : 'location')}
                        aria-label="검색"
                        className={clsx(
                            "w-[68px] h-[68px] rounded-full flex items-center justify-center transition-colors duration-150 shadow-lg",
                            searchMode === 'location'
                                ? "bg-gradient-to-br from-[#55df99] to-[#0090f5]"
                                : "bg-gradient-to-br from-[#a78bfa] via-[#c084fc] to-[#f472b6]",
                            "active:scale-95",
                            "bg-white light:bg-white",
                            activeMenu === 'location' && "ring-4 ring-white/20"
                        )}
                    >
                        {searchMode === 'location' ? (
                            <MapPin className="w-7 h-7 text-white" strokeWidth={2.5} />
                        ) : (
                            <Search className="w-7 h-7 text-white" strokeWidth={2.5} />
                        )}
                    </button>
                </div>

                {/* 하단 바 */}
                <div className={clsx(
                    "relative rounded-t-3xl overflow-hidden transition-colors duration-150 md:rounded-3xl md:border md:shadow-[0_8px_28px_rgba(0,0,0,0.16)]",
                    searchMode === 'location'
                        ? "bg-[#061712]/96 light:bg-white border-t border-emerald-500/20 light:border-black/5 shadow-[0_-4px_16px_rgba(0,0,0,0.18)] light:shadow-[0_-4px_14px_rgba(0,0,0,0.05)]"
                        : "bg-[#12071f]/96 light:bg-white border-t border-purple-500/20 light:border-black/5 shadow-[0_-4px_16px_rgba(0,0,0,0.18)] light:shadow-[0_-4px_14px_rgba(0,0,0,0.05)]"
                )}>
                    <div className="h-16 flex items-center">
                        <div className="flex-1 flex items-center justify-evenly h-full">
                            {leftItems.map(renderNavItem)}
                        </div>

                        {/* 가운데 검색 버튼 자리 */}
                        <div className="w-20" />

                        <div className="flex-1 flex items-center justify-evenly h-full">
                            {rightItems.map(renderNavItem)}
                        </div>
                    </div>
                </div>
            </div>
        </nav>
    );
}
