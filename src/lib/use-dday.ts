'use client';

import { useEffect, useState } from 'react';
import type { Performance } from '@/types';
import { getDdayLabel } from './dday';

/**
 * D-day 배지는 "오늘"에 따라 글자가 달라진다.
 * 정적 빌드 시점의 날짜로 HTML을 굽고 클라이언트가 오늘 날짜로 다시 계산하면
 * 서버 HTML과 클라이언트 첫 렌더가 달라져 React 하이드레이션 오류(#418)가 난다.
 * 그래서 첫 렌더(SSR 포함)에서는 배지를 비워 두고, 마운트 뒤에 오늘 기준으로 계산한다.
 */
export function useDdayLabel(performance: Pick<Performance, 'date' | 'dateRaw'>): string | null {
    const [label, setLabel] = useState<string | null>(null);

    useEffect(() => {
        setLabel(getDdayLabel(performance));
    }, [performance.date, performance.dateRaw]);

    return label;
}
