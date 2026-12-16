/**
 * 예매 바로가기 버튼 점검 도구
 * public/data/performances.json 에서 수집처별로 표본을 뽑아, 상세 화면의 '예매' 버튼이 여는 URL을
 * 화면 코드와 같은 함수(getBookingAction)로 계산하고 HTTP로 실제 열리는지 확인한다.
 *   npx tsx scripts/audit-booking-links.ts [--per-source=6] [--out=/tmp/booking-audit.json]
 */
import fs from 'fs';
import path from 'path';
import { getBookingAction } from '../src/lib/booking-action';
import type { Performance } from '../src/types';

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=')));
const PER_SOURCE = Number(args['per-source'] || 6);
const OUT = args.out || '/tmp/booking-audit.json';
const UA_MOBILE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const UA_DESKTOP = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36';

const items: Performance[] = JSON.parse(fs.readFileSync(path.resolve('public/data/performances.json'), 'utf8'));
const bySource = new Map<string, Performance[]>();
for (const item of items) {
    const key = item.source || '(none)';
    if (!bySource.has(key)) bySource.set(key, []);
    bySource.get(key)!.push(item);
}

function pick<T>(list: T[], n: number): T[] {
    if (list.length <= n) return list;
    const step = list.length / n;
    return Array.from({ length: n }, (_, i) => list[Math.floor(i * step)]);
}

const SOFT_404 = /(페이지를\s*찾을\s*수\s*없|존재하지\s*않는|삭제된|판매\s*종료|종료된\s*(공연|상품)|not\s*found|404|서비스가\s*원활하지)/i;

async function check(url: string, ua: string) {
    if (!url) return { status: 0, finalUrl: '', note: 'NO_URL' };
    try {
        const res = await fetch(url, { redirect: 'follow', headers: { 'User-Agent': ua, 'Accept-Language': 'ko-KR,ko;q=0.9' }, signal: AbortSignal.timeout(20000) });
        const text = (await res.text()).slice(0, 400000);
        const title = (text.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1] || '').trim().slice(0, 80);
        const finalUrl = res.url;
        const u0 = new URL(url); const u1 = new URL(finalUrl);
        const homeRedirect = (u1.pathname === '/' || u1.pathname === '') && u0.pathname.length > 1 && !u1.search;
        const soft = SOFT_404.test(title) || (text.length < 3000 && SOFT_404.test(text));
        return { status: res.status, finalUrl, title, note: homeRedirect ? 'HOME_REDIRECT' : soft ? 'SOFT_404?' : '' };
    } catch (error) {
        return { status: -1, finalUrl: '', note: String((error as Error).message || error).slice(0, 80) };
    }
}

async function main() {
    const rows: unknown[] = [];
    const tasks: Array<() => Promise<void>> = [];
    for (const [source, list] of [...bySource.entries()].sort()) {
        for (const item of pick(list, PER_SOURCE)) {
            tasks.push(async () => {
                const desktop = getBookingAction(item, { mobile: false });
                const mobile = getBookingAction(item, { mobile: true });
                const [d, m] = await Promise.all([check(desktop?.url || '', UA_DESKTOP), check(mobile?.url || '', UA_MOBILE)]);
                rows.push({ source, id: item.id, title: item.title, date: item.date, link: item.link, desktop, mobile, d, m });
            });
        }
    }
    const queue = [...tasks];
    await Promise.all(Array.from({ length: 12 }, async () => { while (queue.length) await queue.shift()!(); }));
    fs.writeFileSync(OUT, JSON.stringify(rows, null, 2));
    console.log('checked', rows.length, '→', OUT);
}

main();
