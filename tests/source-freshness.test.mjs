import test from 'node:test';
import assert from 'node:assert/strict';
import { contentHashOf, evaluateSource, resolveCollectedEvidence } from '../scripts/report-source-freshness.mjs';

const NOW = new Date('2026-12-23T03:18:30.000Z');
const codes = (v) => v.flags.map((f) => f.code);

test('커밋 시각만 있는 소스는 unknown-freshness warning이다', () => {
  const evidence = resolveCollectedEvidence({
    itemCollectedAt: null,
    prev: { lastSuccessAt: '2026-12-23T03:18:30.000Z', lastSuccessBasis: 'commit', lastRun: null },
    run: null,
    logRanAt: null,
    now: NOW,
  });
  assert.deepEqual(evidence, { lastCollectedAt: null, lastCollectedBasis: 'unknown' });
  const verdict = evaluateSource({
    entry: { freshDays: 7 }, itemCount: 1375, prev: { itemCount: 1375 }, allowEmpty: false,
    ...evidence, displayedItemCount: 1345, activeRawItemCount: 1375, unchangedDays: 0,
    fallbackNow: [], now: NOW,
  });
  assert.equal(verdict.status, 'warning');
  assert.ok(codes(verdict).includes('unknown-freshness'));
});

test('fallback 실행은 수집 시각을 갱신하지 않는다', () => {
  const evidence = resolveCollectedEvidence({
    itemCollectedAt: '2026-12-22T13:39:52.000Z',
    prev: null,
    run: { exit: 0, fallback: ['retaining 1375 existing items'] },
    logRanAt: NOW.toISOString(),
    now: NOW,
  });
  assert.deepEqual(evidence, { lastCollectedAt: '2026-12-22T13:39:52.000Z', lastCollectedBasis: 'item' });
});

test('KBO 비시즌 노출 0은 ok + zero-offseason이다', () => {
  const verdict = evaluateSource({
    entry: { seasonal: true, offseasonMonths: [11, 12, 1, 2] },
    itemCount: 2328, prev: { itemCount: 2328, prevCount: 1668 }, allowEmpty: false,
    lastCollectedAt: '2026-12-22T13:39:52.000Z', lastCollectedBasis: 'run-log',
    displayedItemCount: 0, activeRawItemCount: 0, unchangedDays: 90,
    fallbackNow: [], now: NOW,
  });
  assert.equal(verdict.status, 'ok');
  assert.equal(verdict.displayState, 'zero-offseason');
  assert.deepEqual(codes(verdict), []);
});

test('시즌 중 원본 386건인데 노출 0이면 zero-displayed warning이다', () => {
  const verdict = evaluateSource({
    entry: { freshDays: 3 }, itemCount: 386, prev: { itemCount: 386 }, allowEmpty: false,
    lastCollectedAt: '2026-12-23T01:00:00.000Z', lastCollectedBasis: 'item',
    displayedItemCount: 0, activeRawItemCount: 383, unchangedDays: 0,
    fallbackNow: [], now: NOW,
  });
  assert.equal(verdict.status, 'warning');
  assert.equal(verdict.displayState, 'zero-unexpected');
  assert.ok(codes(verdict).includes('zero-displayed'));
});

test('다른 출처로 합쳐져 노출되면 zero-displayed가 아니다', () => {
  const verdict = evaluateSource({
    entry: { freshDays: 3 }, itemCount: 386, prev: { itemCount: 386 }, allowEmpty: false,
    lastCollectedAt: '2026-12-23T01:00:00.000Z', lastCollectedBasis: 'item',
    displayedItemCount: 0, activeRawItemCount: 383, mergedItemCount: 373, unchangedDays: 0,
    fallbackNow: [], now: NOW,
  });
  assert.equal(verdict.displayState, 'merged');
  assert.ok(!codes(verdict).includes('zero-displayed'));
});

test('prevCount는 해시와 무관하게 직전 기록값이다', () => {
  const verdict = evaluateSource({
    entry: { seasonal: true, offseasonMonths: [12] },
    itemCount: 2328, prev: { itemCount: 2328, prevCount: 1668, hash: 'same', contentHash: 'same' },
    allowEmpty: false, lastCollectedAt: '2026-12-22T13:39:52.000Z', lastCollectedBasis: 'run-log',
    displayedItemCount: 0, activeRawItemCount: 0, unchangedDays: 0, fallbackNow: [], now: NOW,
  });
  assert.equal(verdict.prevCount, 2328);
});

test('contentHash는 수집 시각 필드를 제외한다', () => {
  const a = [{ id: 'x', title: '같은 내용', dataCollectedAt: '2026-12-22T13:39:52.000Z' }];
  const b = [{ id: 'x', title: '같은 내용', dataCollectedAt: '2026-12-23T03:18:30.000Z' }];
  assert.equal(contentHashOf(a), contentHashOf(b));
});

test('무변경이 오래돼도 수집 증거가 fresh하면 warning까지만 간다', () => {
  const base = {
    entry: { freshDays: 3 }, itemCount: 100, prev: { itemCount: 100 }, allowEmpty: false,
    displayedItemCount: 100, activeRawItemCount: 100, unchangedDays: 30, fallbackNow: [], now: NOW,
  };
  const fresh = evaluateSource({ ...base, lastCollectedAt: '2026-12-23T01:00:00.000Z', lastCollectedBasis: 'item' });
  assert.equal(fresh.status, 'warning');
  assert.ok(codes(fresh).includes('unchanged-warning'));
  const stale = evaluateSource({ ...base, lastCollectedAt: '2026-12-01T01:00:00.000Z', lastCollectedBasis: 'item' });
  assert.ok(codes(stale).includes('unchanged-stale'));
});
