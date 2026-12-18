import test from 'node:test';
import assert from 'node:assert/strict';
import { latestCollectedAt, recordsOf } from '../scripts/utils/collected-at.mjs';

const NOW = new Date('2026-12-18T00:00:00Z');

test('항목의 수집 시각 중 가장 최근 값을 쓴다 (커밋 시각과 무관)', () => {
  const data = [
    { id: 'a', dataCollectedAt: '2026-10-11T16:51:22.167Z' },
    { id: 'b', dataCollectedAt: '2026-12-17T13:44:00.000Z' },
    { id: 'c' },
  ];
  assert.equal(latestCollectedAt(data, NOW), '2026-12-17T13:44:00.000Z');
});

test('보존된 옛 데이터만 있으면 옛 수집 시각이 그대로 나온다 (국가유산 행사 사례)', () => {
  const data = Array.from({ length: 843 }, (_, i) => ({ id: String(i), dataCollectedAt: '2026-10-11T16:51:22.167Z' }));
  assert.equal(latestCollectedAt(data, NOW), '2026-10-11T16:51:22.167Z');
});

test('수집 시각이 없는 원천은 null (호출 쪽이 커밋 시각으로 대체)', () => {
  assert.equal(latestCollectedAt([{ id: 'a' }, { id: 'b', title: 'x' }], NOW), null);
  assert.equal(latestCollectedAt([], NOW), null);
  assert.equal(latestCollectedAt(null, NOW), null);
});

test('미래 시각·해석 불가 값은 무시한다', () => {
  const data = [
    { dataCollectedAt: '2027-05-01T00:00:00Z' },
    { dataCollectedAt: 'not-a-date' },
    { collectedAt: '2026-12-01T00:00:00Z' },
  ];
  assert.equal(latestCollectedAt(data, NOW), '2026-12-01T00:00:00.000Z');
});

test('items/performances로 감싼 파일도 읽는다', () => {
  assert.equal(recordsOf({ items: [1, 2] }).length, 2);
  assert.equal(latestCollectedAt({ performances: [{ scrapedAt: '2026-12-10T00:00:00Z' }] }, NOW), '2026-12-10T00:00:00.000Z');
});
