/**
 * 타임티켓 수집기 (2026-12 개편판)
 *
 * 타임티켓이 2026년 하반기에 사이트를 새로 만들면서 예전 목록 주소(list.php?category=..&area=..)는
 * 새 주소(/list)로 넘어가고, 화면은 자바스크립트가 아래 JSON을 받아 그린다.
 *   - 목록: GET /list/data?cursor=...   (24개씩, next_cursor / has_more)
 *   - 상세: GET /product/{번호}/data     (공연장 주소·좌표, 기간, 가격표, 판매 상태)
 * 브라우저 셀렉터를 흉내 내던 예전 방식은 0건을 내며 12/3 이후 데이터가 멈춰 있었으므로,
 * 같은 JSON을 직접 읽는다. 판매 중(on_sale)인 상품만 담고, 목록에서 빠진 상품은 데이터에서도 빠진다.
 */
import fs from 'fs';
import path from 'path';
import { atomicWriteJson } from './utils/scraper-utils';
import { regionIdFromAddress } from '../src/lib/region-normalize';

const ORIGIN = 'https://timeticket.co.kr';
const OUTPUT_PATH = path.resolve(process.cwd(), 'src/data/timeticket.json');
const MAX_LIST_PAGES = Number(process.env.TIMETICKET_MAX_PAGES || 80);
const DETAIL_CONCURRENCY = Number(process.env.TIMETICKET_CONCURRENCY || 3);
const REQUEST_DELAY_MS = Number(process.env.TIMETICKET_DELAY_MS || 250);
const MIN_KEEP_RATIO = Number(process.env.TIMETICKET_MIN_KEEP_RATIO || 0.3);
const HEADERS = {
    'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
    'Accept': 'application/json',
    'Accept-Language': 'ko-KR,ko;q=0.9',
    'X-Requested-With': 'XMLHttpRequest',
};

export interface TimeTicketItem {
    id: string;
    title: string;
    image: string;
    date: string;
    venue: string;
    link: string;
    region: string;
    genre: string;
    price: string;
    originalPrice: string;
    discount: string;
    runningTime: string;
    ageLimit: string;
    ageRating: string;
    casting: string;
    address?: string;
    district?: string;
    lat?: number;
    lng?: number;
    description?: string;
    feesAndPrograms?: string;
    priceDetail?: string;
    synopsisImages?: string[];
    stillImages?: string[];
    backupPoster?: string;
    website?: string;
    sourceUpdatedAt?: string;
}

export function slugify(text: string): string {
    return text
        .replace(/[^a-zA-Z0-9가-힣]/g, '_')
        .replace(/_+/g, '_')
        .replace(/^_|_$/g, '');
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function getJson(url: string, attempt = 1): Promise<any> {
    const res = await fetch(url, { headers: HEADERS });
    if (!res.ok) {
        if (attempt < 3 && (res.status === 429 || res.status >= 500)) {
            await sleep(1500 * attempt);
            return getJson(url, attempt + 1);
        }
        throw new Error('HTTP ' + res.status + ' ' + url);
    }
    return res.json();
}

export function htmlToText(html?: string | null): string {
    return String(html || '')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/(li|p|div|h\d)>/gi, '\n')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ')
        .split('\n')
        .map((line) => line.replace(/\s+/g, ' ').trim())
        .filter(Boolean)
        .join('\n');
}

const won = (n?: number | null) => (typeof n === 'number' && n > 0 ? n.toLocaleString('ko-KR') + '원' : '');

export function mapGenre(main?: string, sub?: string): string {
    if (sub && sub.includes('키즈')) return 'kids';
    switch (main) {
        case '연극': return 'play';
        case '뮤지컬': return 'musical';
        case '콘서트': return 'concert';
        case '전시': return 'exhibition';
        default: return 'play';
    }
}

export function mapProduct(p: any, listItem?: any): TimeTicketItem | null {
    if (!p || !p.name || !p.number) return null;
    const title = String(p.name).trim();
    const link = ORIGIN + '/product/' + p.number;
    const address = [p.venue_address1, p.venue_address2].filter(Boolean).join(' ').trim();
    const [latRaw, lngRaw] = String(p.venue_coord || '').split(',').map((v: string) => Number(v.trim()));
    const image = p.square_medium || p.poster_small || listItem?.img || '';
    const pricing = p.pricing || {};
    const board: string[] = [];
    for (const group of Array.isArray(pricing.board) ? pricing.board : []) {
        for (const row of Array.isArray(group?.rows) ? group.rows : []) {
            if (row?.price) board.push((group.group ? group.group + ' ' : '') + (row.label || '') + ': ' + won(row.price) + (row.sale_percent ? ' (' + row.sale_percent + '%)' : ''));
        }
    }
    const description = [
        p.ai_summary?.summary ? '관람 후기 요약\n' + p.ai_summary.summary : '',
        htmlToText(p.use_html) ? '이용정보\n' + htmlToText(p.use_html) : '',
        htmlToText(p.notice_html) ? '안내\n' + htmlToText(p.notice_html) : '',
        htmlToText(p.caution_html) ? '유의사항\n' + htmlToText(p.caution_html) : '',
    ].filter(Boolean).join('\n\n');
    const region = regionIdFromAddress(address) || (String(listItem?.area || '').includes('대학로') ? 'seoul' : '');
    const districtMatch = address.match(/^\S+\s+(\S+(?:구|시|군))/);
    const item: TimeTicketItem = {
        id: 'perf_' + slugify(title),
        title,
        image,
        date: String(p.running_period || '').trim() || 'OPEN RUN',
        venue: String(p.venue_name || listItem?.venue || '').trim(),
        link,
        region: region || 'etc',
        genre: mapGenre(p.category?.main || listItem?.genre, p.category?.sub),
        price: pricing.price_label || won(pricing.retail_price) || won(listItem?.price),
        originalPrice: won(pricing.origin_price) || won(listItem?.origin_price),
        discount: pricing.sale_percent ? pricing.sale_percent + '%' : '',
        runningTime: String(p.running_time || '').replace(/^약\s*/, ''),
        ageLimit: String(p.age_limit || ''),
        ageRating: '',
        casting: '',
        address,
        district: districtMatch ? districtMatch[1] : '',
        description,
        feesAndPrograms: description,
        priceDetail: board.join('\n'),
        synopsisImages: [],
        stillImages: [],
        backupPoster: p.poster_small || image,
        website: link,
        sourceUpdatedAt: new Date().toISOString(),
    };
    if (Number.isFinite(latRaw) && Number.isFinite(lngRaw) && latRaw !== 0) {
        item.lat = latRaw;
        item.lng = lngRaw;
    }
    return item;
}

async function collectList(): Promise<any[]> {
    const seen = new Map<number, any>();
    let cursor = '';
    for (let page = 1; page <= MAX_LIST_PAGES; page++) {
        const url = ORIGIN + '/list/data' + (cursor ? '?cursor=' + encodeURIComponent(cursor) : '');
        const data = await getJson(url);
        const items = Array.isArray(data?.items) ? data.items : [];
        for (const item of items) if (item?.number) seen.set(item.number, item);
        console.log('  list page ' + page + ': +' + items.length + ' (total ' + seen.size + ')');
        if (!data?.has_more || !data?.next_cursor || items.length === 0) break;
        cursor = data.next_cursor;
        await sleep(REQUEST_DELAY_MS);
    }
    return Array.from(seen.values());
}

async function main() {
    console.log('Starting TimeTicket Scraper (JSON API)...');
    const existing: TimeTicketItem[] = fs.existsSync(OUTPUT_PATH) ? JSON.parse(fs.readFileSync(OUTPUT_PATH, 'utf-8')) : [];

    const listItems = await collectList();
    console.log('Phase 1: ' + listItems.length + ' products listed.');

    const results: TimeTicketItem[] = [];
    let offSale = 0;
    let failed = 0;
    for (let i = 0; i < listItems.length; i += DETAIL_CONCURRENCY) {
        const chunk = listItems.slice(i, i + DETAIL_CONCURRENCY);
        const mapped = await Promise.all(chunk.map(async (listItem) => {
            try {
                const data = await getJson(ORIGIN + '/product/' + listItem.number + '/data');
                const p = data?.product;
                if (p?.sale_state && p.sale_state !== 'on_sale') { offSale++; return null; }
                return mapProduct(p, listItem);
            } catch (error) {
                failed++;
                console.warn('  detail failed ' + listItem.number + ': ' + error);
                return null;
            }
        }));
        for (const item of mapped) if (item) results.push(item);
        await sleep(REQUEST_DELAY_MS);
    }

    const unique = new Map<string, TimeTicketItem>();
    for (const item of results) if (!unique.has(item.id)) unique.set(item.id, item);
    const finalItems = Array.from(unique.values());
    console.log('Phase 2: ' + finalItems.length + ' on sale (off sale ' + offSale + ', failed ' + failed + ').');

    if (finalItems.length === 0 || (existing.length > 0 && finalItems.length < existing.length * MIN_KEEP_RATIO && failed > 0)) {
        console.warn('Too few items collected (' + finalItems.length + ' vs existing ' + existing.length + '); keeping the previous file.');
        return;
    }
    atomicWriteJson(OUTPUT_PATH, finalItems);
    console.log('Saved ' + finalItems.length + ' items to ' + OUTPUT_PATH + ' (previous ' + existing.length + ').');
}

if (process.argv[1] && /scrape-timeticket/.test(process.argv[1])) {
    main().then(() => process.exit(0)).catch((error) => {
        console.error(error);
        process.exit(1);
    });
}
