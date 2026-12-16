import test from 'node:test';
import assert from 'node:assert/strict';
import { processAndMergePerformances } from '../src/lib/performance-merger';

const row = (over = {}) => ({ id: 'p1', source: 'kopis', genre: 'musical', title: '레베카', venue: 'A극장', date: '2026.12.01 ~ 2026.12.31', ...over });

test('exact duplicate rows collapse to one', () => {
    assert.equal(processAndMergePerformances([row(), row({ id: 'p2' })]).length, 1);
});

test('same title at another venue is kept (touring shows)', () => {
    assert.equal(processAndMergePerformances([row(), row({ id: 'p2', venue: 'B극장' })]).length, 2);
});

test('sports on different days are different games', () => {
    const g = (date: string) => ({ id: date, source: 'x', genre: 'baseball', title: 'A vs B', venue: '구장', date });
    assert.equal(processAndMergePerformances([g('2026.04.01'), g('2026.04.02')]).length, 2);
});
