'use client';

import React from 'react';
import { CalendarDays, ChevronRight, MapPin } from 'lucide-react';
import { clsx } from 'clsx';
import SectionInfoPopover from './SectionInfoPopover';

interface HomeQuickShortcutsProps {
    /** '이번 주말' 필터(?date=weekend)가 현재 적용 중인지 */
    isWeekendActive?: boolean;
    /** 위치 검색 모드이거나 현재 위치가 잡혀 있는지 */
    isNearbyActive?: boolean;
    /** 기존 주말 필터(?date=weekend)로 목록을 보여준다 — 새 기능이 아니다 */
    onWeekend: () => void;
    /** 지도를 열어 현재 위치 주변 공연장을 보여준다 — 새 기능이 아니다 */
    onNearby: () => void;
}

/**
 * 홈 히어로 바로 아래의 '바로 가기' — 첫 화면에서 '이번 주말'과
 * '내 주변'으로 바로 들어가는 히어로급 진입점.
 *
 * - '이번 주말'은 목록 위에 있던 작은 날짜 칩(?date=weekend)을 승격시킨
 *   것으로, 같은 필터·같은 URL을 쓴다. 필터 범위를 새로 만들지 않는다.
 * - '내 주변'은 지도 보기를 열어 현재 위치 주변을 보여준다. 위치
 *   권한을 허용해야 하고, 권한이 없으면 지도가 현재 위치를 잡지 못한다.
 *   두 설명은 화면에 직접 쓰지 않고 (i) 정보 마크 뒤에 둔다.
 */
export default function HomeQuickShortcuts({
    isWeekendActive = false,
    isNearbyActive = false,
    onWeekend,
    onNearby,
}: HomeQuickShortcutsProps) {
    return (
        <section aria-label="바로 가기" className="relative z-10 mx-auto w-full max-w-7xl px-4 pt-2 2xl:max-w-[1800px]">
            <div className="flex items-center gap-2">
                <h2 className="text-base font-black tracking-tight text-white light:text-black sm:text-lg">
                    바로 가기
                </h2>
                <SectionInfoPopover
                    title="바로 가기 안내"
                    description={
                        <>
                            <p>‘이번 주말’은 금요일 0시부터 일요일 밤까지 진행 중인 콘텐츠를 모읍니다. 장기 전시·공연처럼 기간이 겹치는 일정도 함께 보여요.</p>
                            <p className="mt-2">‘내 주변’은 지도를 열어 현재 위치 주변 공연장을 보여줍니다. 위치 권한을 허용해야 현재 위치를 찾을 수 있어요.</p>
                        </>
                    }
                />
            </div>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <button
                    type="button"
                    onClick={onWeekend}
                    aria-pressed={isWeekendActive}
                    className={clsx(
                        'group flex items-center justify-between gap-3 rounded-2xl border p-4 text-left shadow-lg transition-all hover:-translate-y-0.5 sm:p-5',
                        'border-purple-500/30 bg-gradient-to-r from-purple-600 to-pink-500 text-white shadow-purple-500/20',
                        isWeekendActive && 'ring-4 ring-white/25'
                    )}
                >
                    <span className="flex min-w-0 items-center gap-3">
                        <CalendarDays className="h-7 w-7 shrink-0" strokeWidth={2.25} />
                        <span className="min-w-0">
                            <span className="block truncate text-lg font-black leading-tight sm:text-xl">이번 주말</span>
                            <span className="block text-xs font-semibold text-white/80">주말에 볼 콘텐츠 보기</span>
                        </span>
                    </span>
                    <ChevronRight className="h-5 w-5 shrink-0 transition-transform group-hover:translate-x-1" />
                </button>
                <button
                    type="button"
                    onClick={onNearby}
                    aria-pressed={isNearbyActive}
                    className={clsx(
                        'group flex items-center justify-between gap-3 rounded-2xl border p-4 text-left shadow-lg transition-all hover:-translate-y-0.5 sm:p-5',
                        'border-emerald-500/30 bg-gradient-to-r from-[#55df99] to-[#0090f5] text-white shadow-emerald-500/20',
                        isNearbyActive && 'ring-4 ring-white/25'
                    )}
                >
                    <span className="flex min-w-0 items-center gap-3">
                        <MapPin className="h-7 w-7 shrink-0" strokeWidth={2.25} />
                        <span className="min-w-0">
                            <span className="block truncate text-lg font-black leading-tight sm:text-xl">내 주변</span>
                            <span className="block text-xs font-semibold text-white/80">지도에서 주변 공연장 보기</span>
                        </span>
                    </span>
                    <ChevronRight className="h-5 w-5 shrink-0 transition-transform group-hover:translate-x-1" />
                </button>
            </div>
        </section>
    );
}
