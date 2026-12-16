import test from 'node:test';
import assert from 'node:assert/strict';
import {
    dedupeCrossSourcePerformances, extractTicketIds, judgmentKey, normalizeDedupeTitle,
    normalizeDedupeVenue, titleSimilarity, titleVariants,
} from '../src/lib/cross-source-dedupe';

const kopis = (over = {}) => ({
    id: 'kopis_1', source: 'kopis', genre: 'musical', title: '레베카', venue: '샤롯데씨어터',
    date: '2026.12.01 ~ 2027.02.28', price: '정보없음', bookingLinks: [], ...over,
});
const interpark = (over = {}) => ({
    id: 'interpark_1', source: 'interpark', genre: 'musical', title: '뮤지컬 레베카', venue: '샤롯데씨어터',
    date: '2026.12.01 ~ 2027.02.28', price: 'R석 150,000원', link: 'https://tickets.interpark.com/goods/26001234', ...over,
});

test('normalization strips genre prefix, brackets and punctuation', () => {
    assert.equal(normalizeDedupeTitle('뮤지컬 〈레베카〉 [대학로]'), '레베카');
    assert.equal(normalizeDedupeVenue('샤롯데씨어터 (잠실)'), '샤롯데씨어터');
    assert.ok(titleVariants('대학로1등 코믹연극 〈타임〉').includes('타임'));
    assert.ok(titleVariants('〈그날들〉 - 부산').includes('그날들'));
});

test('titleSimilarity: identical 1, unrelated low, empty 0', () => {
    assert.equal(titleSimilarity('레베카', '레베카'), 1);
    assert.equal(titleSimilarity('', '레베카'), 0);
    assert.ok(titleSimilarity('레베카', '오페라의유령') < 0.3);
});

test('extractTicketIds reads seller ids from urls', () => {
    assert.deepEqual(extractTicketIds('https://tickets.interpark.com/goods/26001234'), ['interpark:26001234']);
    assert.deepEqual(extractTicketIds('https://ticket.yes24.com/Perf/55555'), ['yes24:55555']);
    assert.deepEqual(extractTicketIds(''), []);
    assert.equal(judgmentKey('b', 'a'), 'a|b');
});

test('same show on KOPIS and Interpark merges into the KOPIS card with a booking link', () => {
    const result = dedupeCrossSourcePerformances([interpark(), kopis()]);
    assert.equal(result.items.length, 1);
    assert.equal(result.merged, 1);
    const card = result.items[0];
    assert.equal(card.source, 'kopis');
    assert.equal(card.price, 'R석 150,000원');
    assert.ok(card.bookingLinks.some((l: { url: string }) => l.url.includes('26001234')));
});

test('ticket id in KOPIS bookingLinks merges even when titles differ', () => {
    const k = kopis({ title: '레베카 (내한)', bookingLinks: [{ name: '인터파크', url: 'https://tickets.interpark.com/goods/26001234' }] });
    const i = interpark({ title: '완전히 다른 홍보 문구 공연', venue: '다른 극장' });
    assert.equal(dedupeCrossSourcePerformances([k, i]).items.length, 1);
});

test('same title at a different venue or non-overlapping dates stays separate', () => {
    assert.equal(dedupeCrossSourcePerformances([kopis(), interpark({ venue: '부산 드림씨어터' })]).items.length, 2);
    assert.equal(dedupeCrossSourcePerformances([kopis(), interpark({ date: '2027.06.01 ~ 2027.07.01' })]).items.length, 2);
});

test('two rows of the same source are never folded together here', () => {
    assert.equal(dedupeCrossSourcePerformances([kopis(), kopis({ id: 'kopis_2' })]).items.length, 2);
});

test('movies and unknown sources are ignored', () => {
    const items = [kopis({ genre: 'movie' }), interpark({ genre: 'movie' }), { id: 'x', source: 'other', title: '레베카' }];
    const result = dedupeCrossSourcePerformances(items);
    assert.equal(result.items.length, 3);
    assert.equal(result.merged, 0);
});

test('AI judgments: confident "same" merges a gray pair, low confidence does not', () => {
    const k = kopis({ title: '아이다 인 콘서트' });
    const i = interpark({ title: '아이다 콘서트 앙상블' });
    const base = dedupeCrossSourcePerformances([k, i]);
    assert.equal(base.merged, 0);
    assert.equal(base.grayZone.length, 1, 'fixture must be a gray-zone pair');
    const key = base.grayZone[0].key;
    const verdict = (confidence: number) => ({ judgments: { [key]: { same: true, confidence, reason: '', model: 't', judgedAt: '' } } });
    assert.equal(dedupeCrossSourcePerformances([k, i], verdict(0.9)).items.length, 1);
    assert.equal(dedupeCrossSourcePerformances([k, i], verdict(0.5)).items.length, 2);
    const no = { judgments: { [key]: { same: false, confidence: 0.95, reason: '', model: 't', judgedAt: '' } } };
    assert.equal(dedupeCrossSourcePerformances([k, i], no).items.length, 2);
});

test('input order does not change which card survives', () => {
    const a = dedupeCrossSourcePerformances([kopis(), interpark()]).items[0].id;
    const b = dedupeCrossSourcePerformances([interpark(), kopis()]).items[0].id;
    assert.equal(a, b);
});

test('a merged card keeps a poster and the catalog id, whichever row carried them', () => {
    // 포스터 무결성: 포스터는 이긴 행에 없으면 진 행에서 가져와야 한다(둘 다 없으면 그대로 비어 있음).
    const withPoster = kopis({ poster: '/images/posters/kopis.webp', posterUrl: '/images/posters/kopis.webp' });
    const sellerWithout = interpark({ price: 'R석 150,000원', cast: ['홍길동'], runningTime: '150분' });
    const merged = dedupeCrossSourcePerformances([withPoster, sellerWithout]).items[0];
    assert.equal(merged.id, 'kopis_1');
    assert.equal(merged.poster, '/images/posters/kopis.webp');

    const headWithout = kopis();
    const sellerWith = interpark({ poster: '/images/posters/interpark.webp' });
    const other = dedupeCrossSourcePerformances([headWithout, sellerWith]).items[0];
    assert.equal(other.id, 'kopis_1');
    assert.equal(other.poster, '/images/posters/interpark.webp');
});
