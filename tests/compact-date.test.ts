import test from 'node:test';
import assert from 'node:assert/strict';
import { compactDateRange } from '../src/lib/utils';

test('기간은 연도를 두 자리로 줄여 한 줄에 들어가게 한다', () => {
    assert.equal(compactDateRange('2026.12.24 (목) ~ 2027.01.10 (일)'), '26.12.24 (목) ~ 27.01.10 (일)');
    assert.equal(compactDateRange('2026.12.24 (목)~2027.01.10 (일)'), '26.12.24 (목)~27.01.10 (일)');
});

test('하루짜리 날짜와 빈 값은 그대로 둔다', () => {
    assert.equal(compactDateRange('2026.12.24 (목) 19:00'), '2026.12.24 (목) 19:00');
    assert.equal(compactDateRange(''), '');
    assert.equal(compactDateRange(undefined), '');
});
