'use client';

import { useSyncExternalStore } from 'react';
import { formatCompactKoreanDateTime } from '@/lib/build-info';

// 데이터 기준 시각은 항상 상단에 보여 주고, 자동 수집이 멈춰도 화면은
// 정상처럼 보이므로 36시간 넘게 갱신되지 않았을 때만 오래됨 경고를 덧붙인다.
// 36시간은 이 저장소의 자체 기준이다(정적 내보내기라 수집이 멈춰도 눈치채기 어렵다).
// (정적 내보내기 HTML과 어긋나지 않도록 시간 비교는 마운트 후에만 한다.)
const STALE_AFTER_MS = 36 * 60 * 60 * 1000;

const subscribe = () => () => {};

export default function StaleDataNotice({ generatedAt }: { generatedAt?: string | null }) {
    // 서버(정적 HTML)에서는 항상 false, 브라우저에서만 실제 경과 시간을 계산한다.
    const isStale = useSyncExternalStore(
        subscribe,
        () => {
            const t = generatedAt ? Date.parse(generatedAt) : NaN;
            return Number.isFinite(t) && Date.now() - t > STALE_AFTER_MS;
        },
        () => false,
    );

    // 기준일 메타(public/data/build-info.json의 generatedAt)가 없으면
    // 날짜를 하드코딩하지 않고 아무것도 보여 주지 않는다.
    if (!generatedAt) return null;

    return (
        <div className="max-w-7xl 2xl:max-w-[1800px] mx-auto mt-4 px-4 relative z-10">
            <p
                role="status"
                className={
                    isStale
                        ? "rounded-2xl border border-amber-400/30 bg-amber-400/10 px-4 py-3 text-xs leading-5 text-amber-100 break-keep light:border-amber-300 light:bg-amber-50 light:text-amber-800"
                        : "rounded-2xl border border-white/10 bg-white/5 px-4 py-2 text-xs leading-5 text-gray-400 break-keep light:border-gray-200 light:bg-gray-50 light:text-gray-500"
                }
            >
                {isStale ? (
                    <>
                        최신 일정 반영이 늦어지고 있어요. 지금 보이는 정보는 {formatCompactKoreanDateTime(generatedAt)} 기준이니,
                        예매 전 예매처에서 한 번 더 확인해 주세요.
                    </>
                ) : (
                    <>데이터 마지막 갱신: {formatCompactKoreanDateTime(generatedAt)} 기준</>
                )}
            </p>
        </div>
    );
}
