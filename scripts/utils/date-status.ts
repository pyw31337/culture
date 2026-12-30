import type { PerformanceDateStatus } from '../../src/types';
import { getPerformanceDateStatus } from '../../src/lib/event-dates';

export interface DateStatusCounts {
    scheduled: number;
    openRun: number;
    alwaysOpen: number;
    byReservation: number;
    unknown: number;
}

export type DateStatusGenreBucket = DateStatusCounts & { total: number };

export interface DateStatusSummary extends DateStatusCounts {
    total: number;
    /** 해석 가능한 날짜(기간)가 있는 비율 % */
    scheduledSharePct: number;
    /** 상시/연중무휴/오픈런(정해진 날짜 없이 운영) 비율 % */
    alwaysAvailableSharePct: number;
    /** 일정 정보가 없거나 해석 불가(진짜 미상) 비율 % */
    unknownSharePct: number;
}

export interface DateStatusReport {
    checkedAt: string;
    total: number;
    counts: DateStatusCounts;
    summary: DateStatusSummary;
    byGenre: Record<string, DateStatusGenreBucket>;
    bySource: Record<string, DateStatusGenreBucket>;
    unknownSamples: Array<{ id: string; title: string; genre?: string; source?: string; date?: string }>;
}

const STATUS_KEY: Record<PerformanceDateStatus, keyof DateStatusCounts> = {
    scheduled: 'scheduled',
    open_run: 'openRun',
    always_open: 'alwaysOpen',
    by_reservation: 'byReservation',
    unknown: 'unknown',
};

export function emptyDateStatusCounts(): DateStatusCounts {
    return { scheduled: 0, openRun: 0, alwaysOpen: 0, byReservation: 0, unknown: 0 };
}

export function addDateStatus(counts: DateStatusCounts, status: PerformanceDateStatus) {
    counts[STATUS_KEY[status]] += 1;
}

function pct(part: number, total: number) {
    return total > 0 ? Math.round((part / total) * 1000) / 10 : 0;
}

export function summarizeDateStatusCounts(counts: DateStatusCounts): DateStatusSummary {
    const total = counts.scheduled + counts.openRun + counts.alwaysOpen + counts.byReservation + counts.unknown;
    const alwaysAvailable = counts.alwaysOpen + counts.openRun + counts.byReservation;
    return {
        ...counts,
        total,
        scheduledSharePct: pct(counts.scheduled, total),
        alwaysAvailableSharePct: pct(alwaysAvailable, total),
        unknownSharePct: pct(counts.unknown, total),
    };
}

/**
 * 오늘(2026-12-30) 기준 데이터 감사:
 * 날짜를 파싱할 수 없는 항목을 '상시 운영'과 '일정 미정'으로 나눠 센다.
 */
export function buildDateStatusReport(
    performances: Array<{
        id: string;
        title: string;
        genre?: string;
        source?: string;
        date?: string | null;
        dateRaw?: string | null;
        dateStatus?: PerformanceDateStatus;
    }>,
    checkedAt = new Date().toISOString(),
): DateStatusReport {
    const counts = emptyDateStatusCounts();
    const byGenre: Record<string, DateStatusGenreBucket> = {};
    const bySource: Record<string, DateStatusGenreBucket> = {};
    const unknownSamples: DateStatusReport['unknownSamples'] = [];

    for (const performance of performances) {
        const status = getPerformanceDateStatus(performance);
        addDateStatus(counts, status);

        const genre = performance.genre || 'unknown';
        byGenre[genre] = byGenre[genre] || { total: 0, ...emptyDateStatusCounts() };
        byGenre[genre].total += 1;
        addDateStatus(byGenre[genre], status);

        const source = performance.source || 'unknown';
        bySource[source] = bySource[source] || { total: 0, ...emptyDateStatusCounts() };
        bySource[source].total += 1;
        addDateStatus(bySource[source], status);

        if (status === 'unknown' && unknownSamples.length < 20) {
            unknownSamples.push({
                id: performance.id,
                title: performance.title,
                genre: performance.genre,
                source: performance.source,
                date: performance.date || performance.dateRaw || '',
            });
        }
    }

    return {
        checkedAt,
        total: performances.length,
        counts,
        summary: summarizeDateStatusCounts(counts),
        byGenre,
        bySource,
        unknownSamples,
    };
}
