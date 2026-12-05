import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_PERFORMANCE_ID_BYTES, normalizeIdList, normalizePerformanceId, truncateUtf8Bytes, utf8ByteLength } from '../src/lib/performance-id';

const longId = (tail: string) => `perf_${'가나다라마바사'.repeat(30)}_${tail}`;

test('short ids are returned untouched (idempotent)', () => {
    assert.equal(normalizePerformanceId('perf_짧은_id'), 'perf_짧은_id');
    const once = normalizePerformanceId(longId('a'));
    assert.equal(normalizePerformanceId(once), once);
});

test('long Korean ids fit the byte budget and never split a character', () => {
    const id = normalizePerformanceId(longId('a'));
    assert.ok(utf8ByteLength(id) <= MAX_PERFORMANCE_ID_BYTES);
    assert.ok(!id.includes('�'));
    assert.equal(truncateUtf8Bytes('가나다', 7), '가나');
});

test('normalization is deterministic and distinct ids stay distinct', () => {
    assert.equal(normalizePerformanceId(longId('a')), normalizePerformanceId(longId('a')));
    assert.notEqual(normalizePerformanceId(longId('a')), normalizePerformanceId(longId('b')));
});

test('a collision with a taken id is resolved with a new salt', () => {
    const first = normalizePerformanceId(longId('a'));
    const second = normalizePerformanceId(longId('a'), new Set([first]));
    assert.notEqual(first, second);
    assert.ok(utf8ByteLength(second) <= MAX_PERFORMANCE_ID_BYTES);
});

test('normalizeIdList rewrites only unsafe ids and reports them', () => {
    const items = [{ id: 'perf_ok' }, { id: longId('a') }, { id: longId('b') }];
    const original = items[1].id;
    const changed = normalizeIdList(items);
    assert.equal(items[0].id, 'perf_ok');
    assert.equal(changed.size, 2);
    assert.equal(changed.get(original), items[1].id);
    assert.equal(new Set(items.map((i) => i.id)).size, 3);
});
