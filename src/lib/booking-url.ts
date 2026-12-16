/** 수집 데이터의 예매/공식 링크를 열 수 있는 주소로 정리한다. */
// 서비스가 종료됐거나 도메인이 무관한 사이트로 바뀐 곳
const DEAD_HOSTS = [/(^|\.)umclass\.com$/i];

// 주소 체계가 바뀌어 더 이상 열리지 않는 상세 주소 패턴
// - 경기관광플랫폼: 숫자 ID 상세(/travel-info/tourism-info/1388)가 '요청한 페이지를 찾을 수 없습니다'로 바뀌고 UUID 주소로 개편됨(2026-12 확인)
const DEAD_URL_PATTERNS = [/^https?:\/\/(www\.)?ggtour\.or\.kr\/travel-info\/tourism-info\/\d+\/?$/i];

// https를 지원하는 것이 확인된 예매처. KOPIS 예매처 링크에 남아 있는 http:// 주소를 https로 올린다.
const HTTPS_UPGRADE_HOSTS = /(^|\.)(interpark\.com|ticketlink\.co\.kr|yes24\.com|melon\.com|maketicket\.co\.kr|playticket\.co\.kr|sejongpac\.or\.kr|mcst\.go\.kr|naver\.com|kakao\.com|timeticket\.co\.kr)$/i;

export function normalizeBookingUrl(raw?: string | null): string {
    let url = (raw || '').trim();
    if (!url || url === '#') return '';
    if (url.startsWith('//')) url = 'https:' + url;
    if (!/^https?:\/\//i.test(url)) return '';
    let parsed: URL;
    try {
        parsed = new URL(url);
    } catch {
        return '';
    }
    if (DEAD_HOSTS.some((re) => re.test(parsed.hostname))) return '';
    if (DEAD_URL_PATTERNS.some((re) => re.test(url))) return '';

    // 예전 인터파크 상품 주소 → 현재 상품 주소(이후 NOL 티켓으로 자동 이동)
    if (/^ticket\.interpark\.com$/i.test(parsed.hostname) && /goodsinfo\.asp/i.test(parsed.pathname)) {
        const code = parsed.searchParams.get('GoodsCode') || parsed.searchParams.get('goodscode');
        if (code) return 'https://tickets.interpark.com/goods/' + encodeURIComponent(code);
    }
    if (parsed.protocol === 'http:' && HTTPS_UPGRADE_HOSTS.test(parsed.hostname)) {
        parsed.protocol = 'https:';
        return parsed.toString();
    }
    return url;
}

