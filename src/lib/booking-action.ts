import type { Performance } from '@/types';
import { toMobileUrl } from '@/lib/utils';
import { getExternalContentLink } from '@/lib/performance-links';
import { getSportsTicketingInfo } from '@/lib/sports-ticketing';
import { normalizeBookingUrl } from '@/lib/booking-url';

export { normalizeBookingUrl };

/**
 * 상세 화면 하단 '예매' 버튼이 어디로, 어떤 이름으로 가는지 한 곳에서 정한다.
 *  - booking : 해당 공연·상품의 예매/구매 페이지
 *  - official: 예매 기능은 없지만 행사 주최·공식 안내 페이지
 *  - search  : 정확한 예매 페이지를 모를 때 네이버 검색으로 예매처를 찾게 한다
 * URL이 없거나 서비스가 종료된 도메인이면 null을 돌려 버튼을 숨긴다.
 */
export type BookingActionKind = 'booking' | 'official' | 'search';
export type BookingAction = { url: string; label: string; kind: BookingActionKind };

const BOOKING_HOSTS = /(^|\.)(interpark\.com|nol\.yanolja\.com|leisure-web\.yanolja\.com|yes24\.com|ticketlink\.co\.kr|melon\.com|timeticket\.co\.kr|booking\.naver\.com|booking\.kakao\.com|mochaclass\.com|myrealtrip\.com|klook\.com|templestay\.com|trip\.coupang\.com|clipservice\.co\.kr|maketicket\.co\.kr|playticket\.co\.kr|nanumticket\.or\.kr|enticket\.com|sssd\.co\.kr|frip\.co\.kr)$/i;

const SEARCH_HOSTS = /(^|\.)search\.naver\.com$/i;

// 예매가 아니라 행사·장소 안내만 하는 수집처
const OFFICIAL_INFO_SOURCES = new Set([
    'festival', 'tourism', 'seoul', 'culture-portal', 'coex', 'kintex', 'bexco', 'setec',
    'gocamping', 'heritage', 'popup-store', 'mommom', 'mommom-exhibition', 'museum',
]);

function classify(url: string, p: Performance, fromOfficialBookingList: boolean): BookingActionKind {
    let host = '';
    try { host = new URL(url).hostname; } catch { /* noop */ }
    if (SEARCH_HOSTS.test(host)) return 'search';
    if (fromOfficialBookingList || BOOKING_HOSTS.test(host)) return 'booking';
    if (/mom-mom\.net$/i.test(host)) return /\/shop\//.test(url) ? 'booking' : 'official';
    if (OFFICIAL_INFO_SOURCES.has(p.source || '')) return 'official';
    return 'booking';
}

function labelFor(kind: BookingActionKind, p: Performance): string {
    if (kind === 'booking') return '예매하러 가기';
    if (kind === 'official') return '공식 페이지에서 보기';
    if (p.genre === 'movie') return '상영시간표 찾아보기';
    if (OFFICIAL_INFO_SOURCES.has(p.source || '')) return '네이버에서 정보 찾기';
    return '예매처 찾아보기';
}

export function getBookingAction(p: Performance, options: { mobile?: boolean } = {}): BookingAction | null {
    const mobile = Boolean(options.mobile);
    const finalize = (raw: string, fromList = false): BookingAction | null => {
        const normalized = normalizeBookingUrl(raw);
        if (!normalized) return null;
        const kind = classify(normalized, p, fromList);
        return { url: mobile ? toMobileUrl(normalized) : normalized, label: labelFor(kind, p), kind };
    };

    const sports = getSportsTicketingInfo(p);
    if (sports?.bookingUrl) return finalize(sports.bookingUrl);

    const officialBookingLinks = getOfficialBookingLinks(p);
    const external = normalizeBookingUrl(getExternalContentLink(p));
    // KOPIS 항목의 기본 링크는 KOPIS DB 페이지라 공식 예매처가 있으면 그쪽을 우선한다.
    if (officialBookingLinks.length > 0 && (!external || /kopis\.or\.kr/i.test(external) || SEARCH_HOSTS.test(safeHost(external)))) {
        return finalize(officialBookingLinks[0].url, true);
    }
    if (external) return finalize(external);
    // 링크가 죽은 도메인이라 비었으면 예매처 검색으로 대신한다.
    const query = OFFICIAL_INFO_SOURCES.has(p.source || '') ? [p.title, p.venue].filter(Boolean).join(' ') : p.title + ' 예매';
    return finalize('https://search.naver.com/search.naver?query=' + encodeURIComponent(query));
}

function safeHost(url: string) {
    try { return new URL(url).hostname; } catch { return ''; }
}

/** 상세 화면 '공식 예매처' 목록. 주소를 정리하고 중복·죽은 링크를 뺀다. */
export function getOfficialBookingLinks(p: Pick<Performance, 'bookingLinks'>): Array<{ name: string; url: string }> {
    if (!Array.isArray(p.bookingLinks)) return [];
    const seen = new Set<string>();
    const out: Array<{ name: string; url: string }> = [];
    for (const link of p.bookingLinks) {
        if (!link?.name || !link?.url) continue;
        const url = normalizeBookingUrl(link.url);
        if (!url || seen.has(url)) continue;
        seen.add(url);
        out.push({ name: link.name, url });
    }
    return out;
}
