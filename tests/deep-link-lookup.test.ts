import test from 'node:test';
import assert from 'node:assert/strict';
import { matchPerformanceId, parsePageIndex, lookupPerformanceById } from '../src/lib/deep-link-lookup';
import type { Performance } from '../src/types';

const item = (id: string, title: string, extra: Partial<Performance> = {}) => ({ id, title, ...extra }) as Performance;

test('parsePageIndex rejects malformed payloads and drops out-of-range page numbers', () => {
    assert.equal(parsePageIndex(null), null);
    assert.equal(parsePageIndex({ pages: [], ids: {} }), null);
    assert.equal(parsePageIndex({ pages: ['data/pages/page-001.json'], ids: {} }), null);
    const idx = parsePageIndex({
        v: 1,
        pages: ['/data/pages/page-001.json', '/data/pages/page-002.json'],
        ids: { a: 1, b: 2, bad: 3, zero: 0, text: '1' },
    });
    assert.deepEqual(idx?.ids, { a: 1, b: 2 });
});

test('matchPerformanceId matches id and aliasIds', () => {
    const list = [item('a', 'A', { aliasIds: ['old-a'] }), item('b', 'B')];
    assert.equal(matchPerformanceId(list, 'a')?.title, 'A');
    assert.equal(matchPerformanceId(list, 'old-a')?.id, 'a');
    assert.equal(matchPerformanceId(list, 'missing'), null);
});

test('lookupPerformanceById fetches only the page that holds the deep-linked id', async () => {
    const calls: string[] = [];
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
        const url = String(input);
        calls.push(url);
        if (url === '/data/performance-page-index.json') {
            return new Response(JSON.stringify({
                v: 1,
                pages: ['/data/pages/page-001.json', '/data/pages/page-002.json'],
                ids: { perf_deep: 2, alias_deep: 2 },
            }), { status: 200, headers: { 'content-type': 'application/json' } });
        }
        if (url === '/data/pages/page-002.json') {
            return new Response(JSON.stringify([
                { id: 'other', title: '다른 공연', date: '2026.01.01' },
                { id: 'perf_deep', title: '깊은 링크 공연', date: '2026.01.02', venue: '극장', aliasIds: ['alias_deep'] },
            ]), { status: 200 });
        }
        return new Response('not found', { status: 404 });
    }) as typeof fetch;

    try {
        const found = await lookupPerformanceById('perf_deep');
        assert.equal(found?.title, '깊은 링크 공연');
        assert.equal(found?.venue, '극장');

        // aliasIds로도 같은 페이지에서 찾는다(page-001은 받지 않는다).
        const alias = await lookupPerformanceById('alias_deep');
        assert.equal(alias?.id, 'perf_deep');

        // 인덱스에 없는 id는 다른 페이지를 더 받지 않는다.
        const missing = await lookupPerformanceById('nope');
        assert.equal(missing, null);
        assert.deepEqual(calls, ['/data/performance-page-index.json', '/data/pages/page-002.json']);
    } finally {
        globalThis.fetch = originalFetch;
    }
});
