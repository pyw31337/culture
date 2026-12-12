'use client';

import { useEffect, useState } from 'react';
import { GENRES } from '@/lib/constants';
import SectionInfoPopover from './SectionInfoPopover';
import { buildHomeInsight, type CultureAnalysis, type HomeInsight } from './home-insight-data';

// 어느 화면도 읽지 않던 culture_analysis.json(약 9.5KB) 집계를 홈 카드로 보여 준다.
// 불러오지 못하면 섹션 자체를 그리지 않는다(기존 홈은 그대로).
// 기준 시각·주의는 제목 옆 (i) 뒤에 두고, 마감 수치는 분석 생성일 기준으로 표기한다.
export default function HomeInsightCards() {
    const [insight, setInsight] = useState<HomeInsight | null>(null);

    useEffect(() => {
        let cancelled = false;
        const basePath = process.env.NEXT_PUBLIC_BASE_PATH || '';
        fetch(`${basePath}/data/culture_analysis.json`, { cache: 'no-cache' })
            .then((res) => (res.ok ? res.json() : null))
            .then((data: CultureAnalysis | null) => {
                if (cancelled || !data) return;
                const genreLabels = Object.fromEntries(GENRES.map((g) => [g.id, g.label]));
                setInsight(buildHomeInsight(data, genreLabels));
            })
            .catch(() => undefined);
        return () => { cancelled = true; };
    }, []);

    if (!insight) return null;

    return (
        <section aria-label="문화 일정 한눈에 보기">
            <div className="flex items-center gap-1.5">
                <h2 className="text-xl font-bold text-white light:text-gray-900">한눈에 보는 문화 일정</h2>
                <SectionInfoPopover
                    title="집계 기준"
                    description={`수집된 일정 전체를 센 집계입니다.${insight.generatedLabel ? ` 분석 생성: ${insight.generatedLabel} (한국 시간).` : ''} 원본 일정 갱신이 늦어지면 수치도 그 시점 기준입니다. 날짜가 없는 상시·기간 미정 일정은 마감 집계에 들어가지 않습니다.`}
                />
            </div>
            <div className="mt-4 grid grid-cols-1 min-[480px]:grid-cols-2 lg:grid-cols-4 gap-3">
                {insight.cards.map((card) => (
                    <div
                        key={card.key}
                        className="rounded-2xl border border-white/10 bg-white/5 px-4 py-4 light:border-gray-200 light:bg-gray-50"
                    >
                        <p className="text-[12px] font-semibold text-gray-400 light:text-gray-500">{card.label}</p>
                        <p className="mt-1 text-2xl font-extrabold tabular-nums text-white light:text-gray-900">{card.value}</p>
                        <p className="mt-1 text-[12px] leading-relaxed text-gray-400 light:text-gray-500">{card.sub}</p>
                    </div>
                ))}
            </div>
        </section>
    );
}
