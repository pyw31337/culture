import test from 'node:test';
import assert from 'node:assert/strict';
import { parseLocalLog, evaluateSource } from '../scripts/report-source-freshness.mjs';
import { parseNolGoodsDetail, parseNolSchedules, nolCatalogPageUrls, extractNolGoodsCodes } from '../scripts/utils/interpark-api';
import { mapProduct, mapGenre } from '../scripts/scrape-timeticket';
import { parseMochaSitemap, parseMochaOg, normalizeMochaLink } from '../scripts/scrape-mochaclass';

test('freshness: log sections find fallback but ignore end-of-pagination', () => {
    const log = [
        '[local-update] >>> conventions (optional, timeout 1)', '[KINTEX] Found 0 items on page 2', '[local-update] <<< conventions exit=0',
        '[local-update] >>> mochaclass (critical, timeout 1)', 'MochaClass list scrape found 0 items; retaining 1238 existing items for the next retry.', '[local-update] <<< mochaclass exit=0',
        '[local-update] >>> kbo (critical, timeout 1)', 'Saved 1668 items', '[local-update] <<< kbo exit=0',
        '[retain-guard] src/data/heritage-events.json: record count dropped 843 → 19 (< 30%); restored the HEAD version so the last good data is kept.',
    ].join('\n');
    const r = parseLocalLog(log);
    assert.equal(r.conventions.fallback.length, 0);
    assert.equal(r.mochaclass.fallback.length, 1);
    assert.equal(r.kbo.fallback.length, 0);
    assert.equal(r['__file:heritage-events.json'].fallback.length, 1);
});

test('freshness: stale / zero / drop / fallback verdicts', () => {
    const now = new Date('2026-12-17T00:00:00Z');
    let v = evaluateSource({ entry: { key: 'x', freshDays: 7 }, itemCount: 0, prev: { itemCount: 1238 }, allowEmpty: false, lastCollectedAt: '2026-12-03T00:00:00Z', lastCollectedBasis: 'item', fallbackNow: [], now });
    assert.deepEqual(v.flags.map((f) => f.code).sort(), ['drop', 'stale', 'zero']);
    assert.equal(v.status, 'failing');
    v = evaluateSource({ entry: { key: 'x' }, itemCount: 100, prev: { itemCount: 100 }, allowEmpty: false, lastCollectedAt: '2026-12-16T12:00:00Z', lastCollectedBasis: 'item', fallbackNow: [], now });
    assert.equal(v.status, 'ok');
    v = evaluateSource({ entry: { key: 'x' }, itemCount: 100, prev: null, allowEmpty: false, lastCollectedAt: '2026-12-16T12:00:00Z', lastCollectedBasis: 'item', fallbackNow: ['retaining'], now });
    assert.equal(v.status, 'warning');
    v = evaluateSource({ entry: { key: 'x', seasonal: true }, itemCount: 0, prev: null, allowEmpty: true, lastCollectedAt: '2026-12-16T12:00:00Z', lastCollectedBasis: 'item', fallbackNow: [], now });
    assert.equal(v.status, 'ok');
});

test('interpark(NOL): goodsDetail and schedules parse', () => {
    const html = 'xx{\\"goodsDetail\\":{\\"goodsKey\\":\\"26007159:15711202\\",\\"goodsCode\\":\\"26007159\\",\\"goodsName\\":\\"뮤지컬 빨래\\",\\"placeName\\":\\"NOL 유니플렉스 2관\\",\\"viewRateName\\":\\"14세 이상 관람가\\",\\"runningTime\\":\\"165\\",\\"interMissionTime\\":\\"15\\",\\"playStartDate\\":\\"2026-06-11\\",\\"playEndDate\\":\\"2027-02-21\\",\\"detail\\":{}}} {\\"seatGradeName\\":\\"R석\\",\\"priceGradeName\\":\\"일반\\",\\"salesPrice\\":77000}';
    const d = parseNolGoodsDetail(html);
    assert.ok(d);
    assert.equal(d.goodsKey, '26007159:15711202');
    assert.equal(d.runningTime, '165');
    assert.deepEqual(d.prices, [{ label: 'R석', price: '77,000원' }]);
    const s = parseNolSchedules({ content: [{ playSeq: '201', playDate: '2026-12-17', playTime: '19:30' }, { playSeq: '201', playDate: '2026-12-17', playTime: '19:30' }] });
    assert.deepEqual(s, [{ date: '2026-12-17', time: '19:30', seq: '201' }]);
});

test('interpark(NOL): catalog pages use live NOL pages instead of the dead ranking API and 404 leisure slug', () => {
    const urls = nolCatalogPageUrls();
    assert.ok(urls.includes('https://nol.yanolja.com/ticket/display/ranking/musical'), 'NOL ranking pages replace the 404 ranking API');
    assert.ok(urls.includes('https://nol.yanolja.com/ticket/genre/exhibition'), 'exhibition is the live genre slug');
    assert.ok(!urls.some((url) => url.includes('/genre/leisure')), 'NOL has no leisure genre page (404)');
    assert.ok(!urls.some((url) => url.includes('contents/api/ranking')), 'tickets.interpark.com ranking API returns 404 since the NOL move');
    const codes = extractNolGoodsCodes('<a href="/ticket/products/26013993">x</a><script>{"productId":"26014015"}</script>');
    assert.deepEqual(codes.sort(), ['26013993', '26014015']);
});

test('timeticket: product JSON maps to our item shape', () => {
    assert.equal(mapGenre('연극', '키즈'), 'kids');
    const item = mapProduct({ number: 5150, name: '죽여주는 이야기', venue_name: '지인시어터', venue_address1: '서울특별시 종로구 동숭길 25', venue_coord: '37.57, 127.00', running_period: 'OPEN RUN', running_time: '약 90분', age_limit: '만 7세 이상', category: { main: '연극', sub: '코미디' }, pricing: { price_label: '16,400원', origin_price: 50000, sale_percent: 67 }, poster_small: 'https://x/p.jpg' });
    assert.ok(item);
    assert.equal(item.id, 'perf_죽여주는_이야기');
    assert.equal(item.link, 'https://timeticket.co.kr/product/5150');
    assert.equal(item.region, 'seoul');
    assert.equal(item.genre, 'play');
    assert.equal(item.runningTime, '90분');
    assert.equal(item.lat, 37.57);
});

test('mochaclass: sitemap defines live classes', () => {
    const links = parseMochaSitemap('<urlset><url><loc>https://mochaclass.com/class/6b212d3295ab64c8f1d45860</loc></url><url><loc>https://mochaclass.com/blog/a</loc></url></urlset>');
    assert.deepEqual([...links], ['https://mochaclass.com/class/6b212d3295ab64c8f1d45860']);
    assert.equal(normalizeMochaLink('https://mochaclass.com/class/abc123?x=1'), 'https://mochaclass.com/class/abc123');
    assert.deepEqual(parseMochaOg('<meta property="og:title" content="뜨개 클래스 | 모카클래스"><meta property="og:image" content="https://i/x.jpg">'), { title: '뜨개 클래스', image: 'https://i/x.jpg' });
    assert.equal(parseMochaOg('<meta property="og:title" content="모카클래스">'), null); }); test('freshness: offseason seasonal source is not stale, in-season is', () => { const entry = { key: 'baseball', seasonal: true, offseasonMonths: [12, 1, 2] }; const dec = evaluateSource({ entry, itemCount: 1668, prev: null, allowEmpty: false, lastCollectedAt: '2026-12-03T04:44:15.000Z', lastCollectedBasis: 'run-log', fallbackNow: [], now: new Date('2026-12-17T00:06:26.000Z') }); assert.equal(dec.status, 'ok'); const jun = evaluateSource({ entry, itemCount: 1668, prev: null, allowEmpty: false, lastCollectedAt: '2026-06-03T04:44:15.000Z', lastCollectedBasis: 'run-log', fallbackNow: [], now: new Date('2026-06-17T00:06:26.000Z') }); assert.equal(jun.status, 'stale');
});
