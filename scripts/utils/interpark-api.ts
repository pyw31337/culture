/**
 * Read-only helpers for Interpark/NOL ticket public data.
 *
 * 2026-12: 인터파크 티켓이 NOL(놀, nol.yanolja.com/ticket)로 옮겨 가면서 예전 공개 API
 * 호스트(api-ticketfront.interpark.com)가 DNS에서 사라졌다(NXDOMAIN). 그래서 회차 수집이
 * 0건이었다. 지금은 NOL 화면이 쓰는 같은 공개 경로를 읽는다(로그인·쿠키 없음).
 *   - 상품 페이지  GET https://nol.yanolja.com/ticket/products/{goodsCode}
 *       서버가 그려 준 데이터(goodsDetail)에서 goodsKey(상품:공연장), 관람등급, 공연시간,
 *       기간, 포스터, 좌석 등급별 기본가를 읽는다.
 *   - 회차         GET https://nol.yanolja.com/ticket/products/api/schedules
 *       ?goodsKey={goodsCode}:{placeCode}&playStartDate=YYYY-MM-DD&playEndDate=YYYY-MM-DD
 *
 * Schedule only (date/time/sequence), following the k-skill ticket-availability guide.
 * Remaining-seat counts, seat numbers and any booking flow are intentionally NOT collected.
 * Requests are sequential per worker with a polite delay (default 350ms).
 */
import axios from 'axios';

const NOL_ORIGIN = 'https://nol.yanolja.com';
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const TIMEOUT_MS = Number(process.env.INTERPARK_API_TIMEOUT_MS || 15000);

// NOL 장르 목록 페이지 슬러그. 'leisure'는 NOL에 없는 슬러그(404)라
// 'exhibition'으로 바로잡았다(2026-12-28 실측: musical·play·family·classic·
// concert·sports·exhibition만 200, leisure 404).
export const NOL_GENRE_SLUGS = ['musical', 'play', 'family', 'classic', 'concert', 'sports', 'exhibition'];
// 예전 tickets.interpark.com/contents/api/ranking API는 404로 사라졌다(NOL 이전).
// 같은 랭킹은 NOL 화면 페이지(/ticket/display/ranking/{slug})로 그대로 볼 수 있다.
export const NOL_RANKING_SLUGS = ['musical', 'play', 'classic', 'concert', 'sports', 'family', 'exhibition'];
export const NOL_UPCOMING_GENRES = ['musical', 'play', 'kids', 'classic', 'concert', 'sports', 'exhibit', 'family'];

/** NOL 목록 HTML에서 상품 링크·내장 productId를 긁어낸다. */
export function extractNolGoodsCodes(html: string): string[] {
    const codes = new Set<string>();
    const text = String(html || '');
    for (const match of text.matchAll(/\/(?:ticket\/(?:places\/[^/]+\/)?products|goods)\/([A-Za-z0-9]+)/g)) {
        if (match[1] && !match[1].startsWith('L')) codes.add(match[1]);
    }
    for (const match of text.matchAll(/productId["']?\s*[:=]\s*["']?([0-9]{5,})/g)) {
        if (match[1]) codes.add(match[1]);
    }
    return Array.from(codes);
}

/** NOL 카탈로그(장르·예정·랭킹) HTML 페이지 주소 목록. */
export function nolCatalogPageUrls(): string[] {
    return [
        ...NOL_GENRE_SLUGS.map((slug) => `${NOL_ORIGIN}/ticket/genre/${slug}`),
        ...NOL_UPCOMING_GENRES.map((genre) => `${NOL_ORIGIN}/ticket/display/upcoming?genre=${genre}`),
        ...NOL_RANKING_SLUGS.map((slug) => `${NOL_ORIGIN}/ticket/display/ranking/${slug}`),
    ];
}

export type InterparkSession = {
    /** YYYY-MM-DD (KST) */
    date: string;
    /** HH:MM (KST) */
    time: string;
    /** Interpark play sequence id (e.g. "081"). */
    seq?: string;
};

export type InterparkApiEnrichment = {
    runningTime?: string;
    ageRating?: string;
    performanceTime?: string;
    price?: string;
    priceList?: { label: string; price: string }[];
    sessions?: InterparkSession[];
    sessionsCheckedAt?: string;
    /** True only when the product page actually answered with goods data. */
    detailsReachable?: boolean;
};

export type NolGoodsDetail = {
    goodsKey: string;
    goodsCode: string;
    goodsName?: string;
    placeCode?: string;
    placeName?: string;
    genreCode?: string;
    genreName?: string;
    viewRateName?: string;
    runningTime?: string;
    interMissionTime?: string;
    playStartDate?: string;
    playEndDate?: string;
    posterImageUrl?: string;
    goodsStatus?: string;
    prices: { label: string; price: string }[];
};

const responseStats: Record<string, number> = {};
function countResponse(key: string) {
    responseStats[key] = (responseStats[key] || 0) + 1;
}

/** HTTP outcome counts (e.g. {"200": 10, "403": 5, "error": 1}) for run diagnostics. */
export function getInterparkApiStats() {
    return { ...responseStats };
}

async function getRaw(url: string, accept: string, referer: string, params?: Record<string, string>): Promise<{ status: number; data: any; contentType: string } | null> {
    try {
        const response = await axios.get(url, {
            headers: { 'User-Agent': UA, Accept: accept, Referer: referer, 'Accept-Language': 'ko-KR,ko;q=0.9' },
            params,
            timeout: TIMEOUT_MS,
            validateStatus: () => true,
            responseType: 'text',
            transformResponse: (body) => body,
        });
        countResponse(String(response.status));
        return { status: response.status, data: response.data, contentType: String(response.headers['content-type'] || '') };
    } catch {
        countResponse('error');
        return null;
    }
}

function compact(value?: string | null) {
    return String(value || '').replace(/\r/g, '').replace(/[ \t]+/g, ' ').trim();
}

export function formatRunningTime(runningTime?: string, interMissionTime?: string) {
    const minutes = Number.parseInt(String(runningTime || ''), 10);
    if (!Number.isFinite(minutes) || minutes <= 0) return undefined;
    const intermission = Number.parseInt(String(interMissionTime || ''), 10);
    if (Number.isFinite(intermission) && intermission > 0) {
        return minutes + '분(인터미션 ' + intermission + '분 포함)';
    }
    return minutes + '분';
}

/** Parses the server-rendered goodsDetail block of a NOL ticket product page. */
export function parseNolGoodsDetail(html: string): NolGoodsDetail | null {
    const text = String(html || '').replace(/\\"/g, '"');
    const start = text.indexOf('"goodsDetail":{');
    if (start < 0) return null;
    const endMarker = text.indexOf('"detail":{', start);
    const block = text.slice(start, endMarker > start ? endMarker : start + 6000);
    const field = (key: string) => {
        const m = block.match(new RegExp('"' + key + '":"([^"]*)"'));
        return m ? compact(m[1]) : undefined;
    };
    const goodsKey = field('goodsKey');
    const goodsCode = field('goodsCode');
    if (!goodsKey || !goodsCode) return null;

    const prices: { label: string; price: string }[] = [];
    const byGrade = new Map<string, { price: number; preferred: boolean }>();
    const order: string[] = [];
    for (const m of text.matchAll(/"seatGradeName":"([^"]*)","priceGradeName":"([^"]*)","salesPrice":(\d+)/g)) {
        const label = compact(m[1]);
        if (!label) continue;
        const preferred = /일반|기본/.test(m[2]);
        const price = Number(m[3]);
        const current = byGrade.get(label);
        if (!current) {
            byGrade.set(label, { price, preferred });
            order.push(label);
        } else if (!current.preferred && preferred) {
            byGrade.set(label, { price, preferred });
        }
    }
    for (const label of order) {
        const entry = byGrade.get(label)!;
        prices.push({ label, price: entry.price === 0 ? '무료' : entry.price.toLocaleString('ko-KR') + '원' });
    }

    return {
        goodsKey,
        goodsCode,
        goodsName: field('goodsName'),
        placeCode: field('placeCode'),
        placeName: field('placeName'),
        genreCode: field('genreCode'),
        genreName: field('genreName'),
        viewRateName: field('viewRateName'),
        runningTime: field('runningTime'),
        interMissionTime: field('interMissionTime'),
        playStartDate: field('playStartDate'),
        playEndDate: field('playEndDate'),
        posterImageUrl: field('posterImageUrl'),
        goodsStatus: field('goodsStatus'),
        prices,
    };
}

const detailCache = new Map<string, NolGoodsDetail | null>();

export async function fetchNolGoodsDetail(goodsCode: string): Promise<NolGoodsDetail | null> {
    if (detailCache.has(goodsCode)) return detailCache.get(goodsCode) || null;
    const res = await getRaw(NOL_ORIGIN + '/ticket/products/' + encodeURIComponent(goodsCode), 'text/html', NOL_ORIGIN + '/ticket');
    const detail = res && res.status === 200 ? parseNolGoodsDetail(String(res.data || '')) : null;
    // 429/네트워크 오류는 일시적이다. null을 캐시하면 같은 상품의 회차 조회와
    // 다음 실행까지 실패가 고정되므로, 영구적인 응답(200/404 등)만 캐시한다.
    if (res && (detail || res.status !== 429)) detailCache.set(goodsCode, detail);
    return detail;
}

/** Backwards-compatible summary shape (goodsName, placeName, playStartDate, ...). */
export async function fetchInterparkSummary(goodsCode: string) {
    const detail = await fetchNolGoodsDetail(goodsCode);
    if (!detail) return null;
    return {
        goodsName: detail.goodsName,
        placeName: detail.placeName,
        viewRateName: detail.viewRateName,
        runningTime: detail.runningTime,
        interMissionTime: detail.interMissionTime,
        playStartDate: detail.playStartDate ? detail.playStartDate.replace(/-/g, '') : undefined,
        playEndDate: detail.playEndDate ? detail.playEndDate.replace(/-/g, '') : undefined,
        goodsLargeImageUrl: detail.posterImageUrl,
        genreCode: detail.genreCode,
        genreName: detail.genreName,
    };
}

/** Base price per seat grade ("일반"/기본 tier first). Discount tiers depend on eligibility, so they are skipped. */
export async function fetchInterparkBasePrices(goodsCode: string) {
    const detail = await fetchNolGoodsDetail(goodsCode);
    return detail ? detail.prices : [];
}

function toKstYmdDash(date: Date) {
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(date);
}

export function parseNolSchedules(body: any): InterparkSession[] | null {
    if (!body || !Array.isArray(body.content)) return null;
    const sessions: InterparkSession[] = [];
    const seen = new Set<string>();
    for (const entry of body.content) {
        const date = String(entry?.playDate || '');
        const rawTime = String(entry?.playTime || '');
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
        const time = /^\d{2}:\d{2}$/.test(rawTime) ? rawTime : (/^\d{4}$/.test(rawTime) ? rawTime.slice(0, 2) + ':' + rawTime.slice(2, 4) : '');
        const key = date + ' ' + time;
        if (seen.has(key)) continue;
        seen.add(key);
        sessions.push({ date, time, seq: entry?.playSeq ? String(entry.playSeq) : undefined });
    }
    return sessions.sort((a, b) => (a.date + ' ' + a.time).localeCompare(b.date + ' ' + b.time));
}

export async function fetchInterparkSessions(goodsCode: string, lookaheadDays = 120): Promise<InterparkSession[] | null> {
    const detail = await fetchNolGoodsDetail(goodsCode);
    if (!detail?.goodsKey) return null;
    const start = new Date();
    const end = new Date(start.getTime() + lookaheadDays * 86400000);
    const res = await getRaw(NOL_ORIGIN + '/ticket/products/api/schedules', 'application/json', NOL_ORIGIN + '/ticket/products/' + encodeURIComponent(goodsCode), {
        goodsKey: detail.goodsKey,
        playStartDate: toKstYmdDash(start),
        playEndDate: toKstYmdDash(end),
    });
    if (!res || res.status !== 200) return null;
    try {
        return parseNolSchedules(JSON.parse(String(res.data || '')));
    } catch {
        return null;
    }
}

export function sleep(ms: number) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Fetches summary/price (only when details are wanted) and sessions (only when
 * wanted), sequentially with a polite delay between calls.
 */
export async function fetchInterparkApiEnrichment(
    goodsCode: string,
    options: { details: boolean; sessions: boolean; delayMs: number; lookaheadDays?: number },
): Promise<InterparkApiEnrichment> {
    const result: InterparkApiEnrichment = {};
    if (options.details) {
        const detail = await fetchNolGoodsDetail(goodsCode);
        result.detailsReachable = detail !== null;
        if (detail) {
            const runningTime = formatRunningTime(detail.runningTime, detail.interMissionTime);
            if (runningTime) result.runningTime = runningTime;
            const age = compact(detail.viewRateName);
            if (age) result.ageRating = age;
            if (detail.prices.length > 0) {
                result.priceList = detail.prices;
                result.price = detail.prices.map((item) => item.label + ' ' + item.price).join('\n');
            }
        }
        if (options.sessions) await sleep(options.delayMs);
    }
    if (options.sessions) {
        const sessions = await fetchInterparkSessions(goodsCode, options.lookaheadDays);
        if (sessions) {
            result.sessions = sessions;
            result.sessionsCheckedAt = new Date().toISOString();
        }
    }
    return result;
}
