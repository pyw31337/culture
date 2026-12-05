import test from 'node:test';
import assert from 'node:assert/strict';
import type { Performance } from '../src/types';
import {
    buildPosterWarmupItems, buildSearchUrl, resolveDisplayFilteredCount, resolveGenreCounts, resolveTotalItemCount, scopeByCategory,
} from '../src/lib/performance-list-logic';

const p = (id: string, genre = 'musical') => ({ id, genre }) as unknown as Performance;

test('scopeByCategory filters only on category pages', () => {
    const all = [p('1', 'musical'), p('2', 'play'), p('3', 'concert')];
    assert.equal(scopeByCategory(all, 'musical', false), all);
    assert.equal(scopeByCategory(all, null, true), all);
    assert.deepEqual(scopeByCategory(all, 'musical', true).map((x) => x.id), ['1']);
    assert.deepEqual(scopeByCategory(all, ['musical', 'play'], true).map((x) => x.id), ['1', '2']);
});

test('resolveGenreCounts prefers build-time counts on category pages and before full load', () => {
    const all = [p('1'), p('2'), p('3', 'play')];
    const initial = { all: 99, musical: 99 };
    assert.equal(resolveGenreCounts({ all, initialGenreCounts: initial, isCategoryPage: true, isDataFullyLoaded: true }), initial);
    assert.equal(resolveGenreCounts({ all, initialGenreCounts: initial, isCategoryPage: false, isDataFullyLoaded: false }), initial);
    const live = resolveGenreCounts({ all, initialGenreCounts: initial, isCategoryPage: false, isDataFullyLoaded: true });
    assert.equal(live.musical, 2);
    assert.equal(live.play, 1);
    assert.equal(resolveGenreCounts({ all, initialGenreCounts: {}, isCategoryPage: true, isDataFullyLoaded: false }).musical, 2);
});

test('resolveTotalItemCount order: build count, total, sum of genres', () => {
    const base = { performanceTotal: 0, genreCounts: { a: 2, b: 3 }, isCategoryPage: false };
    assert.equal(resolveTotalItemCount({ ...base, buildItemCount: 100 }), 100);
    assert.equal(resolveTotalItemCount({ ...base, buildItemCount: 100, isCategoryPage: true }), 5);
    assert.equal(resolveTotalItemCount({ ...base, buildItemCount: 100, performanceTotal: 50 , isCategoryPage: true }), 50);
    assert.equal(resolveTotalItemCount({ ...base, buildItemCount: null }), 5);
});

test('resolveDisplayFilteredCount', () => {
    const base = { isSearchDataLoading: false, isDefaultBrowse: true, isCategoryPage: false, initialFilteredCount: 40, performanceTotal: 100, filteredLength: 10 };
    assert.equal(resolveDisplayFilteredCount({ ...base, isSearchDataLoading: true }), 0);
    assert.equal(resolveDisplayFilteredCount(base), 100);
    assert.equal(resolveDisplayFilteredCount({ ...base, isCategoryPage: true }), 40);
    assert.equal(resolveDisplayFilteredCount({ ...base, isDefaultBrowse: false }), 10);
    assert.equal(resolveDisplayFilteredCount({ ...base, performanceTotal: 5 }), 10);
});

test('buildPosterWarmupItems takes the head of each rail and dedupes by id', () => {
    const rail = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => p(`${prefix}${i}`));
    const out = buildPosterWarmupItems({ keyword: rail('k', 5), personalized: [p('k0'), p('x')], recommended: rail('r', 5), display: rail('d', 9) });
    assert.deepEqual(out.map((x) => x.id), ['k0', 'k1', 'x', 'r0', 'r1', 'd0', 'd1', 'd2', 'd3']);
});

test('buildSearchUrl builds genre path and params', () => {
    const base = { query: '  레베카 ', mode: 'keyword' as const, location: null, genre: 'all', date: null, price: null };
    assert.equal(buildSearchUrl(base), '/?q=%EB%A0%88%EB%B2%A0%EC%B9%B4&mode=keyword');
    assert.ok(buildSearchUrl({ ...base, genre: 'play' }).startsWith('/theater?'));
    assert.ok(buildSearchUrl({ ...base, genre: 'musical' }).startsWith('/musical?'));
    const loc = buildSearchUrl({ ...base, query: '', mode: 'location', location: { lat: 37.5, lng: 127, name: '샤롯데씨어터' } });
    assert.ok(loc.includes('lat=37.5') && loc.includes('lng=127') && loc.includes('venue='));
    assert.ok(!buildSearchUrl({ ...base, location: { lat: 1, lng: 2, name: 'x' } }).includes('lat='));
});
