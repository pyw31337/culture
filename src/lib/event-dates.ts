import type { Performance, PerformanceDateStatus } from '@/types';

/** Date key (YYYY-MM-DD) in Asia/Seoul. */
export function getKstDateKey(now = new Date()): string {
    return new Date(now.getTime() + 9 * 3600 * 1000).toISOString().slice(0, 10);
}

const DATE_PATTERN = /(20\d{2})\s*[.\-/년]\s*(\d{1,2})\s*[.\-/월]\s*(\d{1,2})/g;

function toKey(year: string, month: string, day: string) {
    const m = Number(month);
    const d = Number(day);
    if (m < 1 || m > 12 || d < 1 || d > 31) return null;
    return `${year}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/**
 * Extracts the first and last calendar dates from free-form schedule text such as
 * "2026.10.01 ~ 2026.12.31", "2026-10-08 19:00", "20261008". Returns null keys when
 * the text has no parseable date (상시/오픈런 등).
 */
export function parseEventDateRange(value?: string | null): { start: string | null; end: string | null } {
    const text = String(value || '');
    const keys: string[] = [];
    for (const match of text.matchAll(DATE_PATTERN)) {
        const key = toKey(match[1], match[2], match[3]);
        if (key) keys.push(key);
    }
    if (keys.length === 0) {
        const compact = text.trim().match(/^(20\d{2})(\d{2})(\d{2})$/);
        if (compact) {
            const key = toKey(compact[1], compact[2], compact[3]);
            if (key) keys.push(key);
        }
    }
    if (keys.length === 0) return { start: null, end: null };
    // "2026.01.01 ~ 오픈런" / "2026.01.01 ~ 상시": open-ended, not a single-day event.
    const tildeIndex = text.search(/[~～]/);
    if (tildeIndex >= 0) {
        const tail = text.slice(tildeIndex + 1);
        const tailKeys = [...tail.matchAll(DATE_PATTERN)].map((match) => toKey(match[1], match[2], match[3])).filter(Boolean) as string[];
        return { start: keys[0], end: tailKeys.length > 0 ? tailKeys[tailKeys.length - 1] : null };
    }
    return { start: keys[0], end: keys[keys.length - 1] };
}

export const PERFORMANCE_DATE_STATUSES: PerformanceDateStatus[] = [
    'scheduled',
    'open_run',
    'always_open',
    'by_reservation',
    'unknown',
];

const OPEN_RUN_PATTERN = /OPEN\s*RUN|오픈런/i;
const ALWAYS_OPEN_PATTERN = /상시|연중\s*무휴/;
/**
 * 날짜가 없지만 '예약 후 조율'처럼 운영 방식이 정해진 일정 문구.
 * 운영시간만 적힌 문구("운영시간 : 10:00 ~ 18:00")는 여기에 넣지 않는다 — 진짜 일정 미정이다.
 */
const BY_RESERVATION_PATTERN = /예약\s*확정|일정\s*조율|일정을\s*조율|시간을\s*조율|조율합|협의|상담|예약\s*후|예약시|예약\s*시|별도\s*안내|추후\s*안내|안내\s*드립니다|안내\s*예정|결정됩니다|결정하는|옵션에서|옵션애서|옵션을\s*구매|옵션\s*\(시간\)|옵션별|시작시간을\s*선택|시간을\s*선택|일정을\s*확정|구매\s*후|신청\s*시|신청시|시간표|날짜별|날짜\s*별|날짜에\s*따라|일자\s*별|일자별|수업\s*일정|장소별\s*일정|장소별\s*수업일정|매주\s*(?:토|목|화|수|금|일)요일|시간이\s*다릅니다|시간이\s*상이|시간이\s*달라|시간을\s*꼭\s*확인|시간을\s*잘\s*확인|시간\s*확인\s*부탁|시간\s*확인해/;

export function isPerformanceDateStatus(value: unknown): value is PerformanceDateStatus {
    return typeof value === 'string' && (PERFORMANCE_DATE_STATUSES as string[]).includes(value);
}

/**
 * 일정 문자열을 상태로 분류한다. 날짜가 해석되면 항상 scheduled 가 우선한다
 * (예: "2026.01.01 ~ 오픈런"은 시작일이 있는 기간 행사).
 */
export function classifyPerformanceDateStatus(
    performance: { date?: string | null; dateRaw?: string | null },
): PerformanceDateStatus {
    const dateRange = parseEventDateRange(performance.date);
    const rawRange = parseEventDateRange(performance.dateRaw);
    if (dateRange.start || dateRange.end || rawRange.start || rawRange.end) return 'scheduled';

    const text = `${performance.date || ''} ${performance.dateRaw || ''}`.trim();
    if (!text) return 'unknown';
    if (OPEN_RUN_PATTERN.test(text)) return 'open_run';
    if (ALWAYS_OPEN_PATTERN.test(text)) return 'always_open';
    if (BY_RESERVATION_PATTERN.test(text)) return 'by_reservation';
    return 'unknown';
}

/** 저장된 dateStatus 가 있으면 그대로 쓰고, 없으면(구버전 데이터) 일정 문자열로 분류한다. */
export function getPerformanceDateStatus(
    performance: { date?: string | null; dateRaw?: string | null; dateStatus?: PerformanceDateStatus },
): PerformanceDateStatus {
    if (isPerformanceDateStatus(performance.dateStatus)) return performance.dateStatus;
    return classifyPerformanceDateStatus(performance);
}

export const PERFORMANCE_DATE_STATUS_LABELS: Record<PerformanceDateStatus, string> = {
    scheduled: '',
    open_run: '오픈런',
    always_open: '상시 운영',
    by_reservation: '예약 후 일정 안내',
    unknown: '일정 미정',
};

/** 목록 카드에 쓰는 짧은 일정 라벨. 날짜가 없을 때 '상시'로 뭉뚱그리지 않는다. */
export function getPerformanceDateShortLabel(
    performance: { date?: string | null; dateRaw?: string | null; dateStatus?: PerformanceDateStatus },
): string {
    const status = getPerformanceDateStatus(performance);
    const raw = String(performance.date || performance.dateRaw || '').trim();
    if (status === 'scheduled') return raw.split('~')[0].trim() || '일정 미정';
    if (status === 'always_open') return /연중\s*무휴/.test(raw) ? '연중무휴' : '상시 운영';
    if (status === 'by_reservation') return '예약 후 안내';
    return PERFORMANCE_DATE_STATUS_LABELS[status];
}

/** 상세 정보의 '일정' 행에 쓰는 라벨. scheduled 의 날짜 포맷은 호출자가 한다. */
export function getPerformanceDateDetailLabel(
    performance: { date?: string | null; dateRaw?: string | null; dateStatus?: PerformanceDateStatus },
): string {
    const status = getPerformanceDateStatus(performance);
    const raw = String(performance.date || performance.dateRaw || '').trim();
    if (status === 'always_open') return /연중\s*무휴/.test(raw) ? '연중무휴' : '상시 운영';
    return PERFORMANCE_DATE_STATUS_LABELS[status];
}

/** Genres that are not dated events (now-showing movies, OTT titles). */
const UNDATED_GENRES = new Set(['movie', 'ott']);

/**
 * True when a dated event has clearly finished (end date before today, KST).
 * Undated items and movies/OTT are never treated as ended.
 */
export function isPerformanceEnded(performance: Pick<Performance, 'date' | 'genre'> & { dateRaw?: string }, todayKey = getKstDateKey()): boolean {
    if (UNDATED_GENRES.has(performance.genre)) return false;
    const { end } = parseEventDateRange(performance.date || performance.dateRaw);
    return Boolean(end && end < todayKey);
}

export function dropEndedPerformances<T extends Pick<Performance, 'date' | 'genre'>>(items: T[], todayKey = getKstDateKey()): T[] {
    const filtered = items.filter((item) => !isPerformanceEnded(item, todayKey));
    return filtered.length === items.length ? items : filtered;
}
