import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
    classifyPerformanceDateStatus,
    getPerformanceDateDetailLabel,
    getPerformanceDateShortLabel,
    getPerformanceDateStatus,
} from '../src/lib/event-dates';
import { buildDateStatusReport } from '../scripts/utils/date-status';

test('날짜 범위가 해석되면 scheduled', () => {
    assert.equal(classifyPerformanceDateStatus({ date: '2026.12.23 (수) ~ 2027.02.28 (일)' }), 'scheduled');
    assert.equal(classifyPerformanceDateStatus({ date: '', dateRaw: '20261230' }), 'scheduled');
    // 시작일이 있는 오픈런은 기간 행사로 본다
    assert.equal(classifyPerformanceDateStatus({ date: '2026.01.01 ~ 오픈런' }), 'scheduled');
});

test('상시/연중무휴는 always_open, OPEN RUN 은 open_run', () => {
    assert.equal(classifyPerformanceDateStatus({ date: '상시' }), 'always_open');
    assert.equal(classifyPerformanceDateStatus({ date: '상시운영' }), 'always_open');
    assert.equal(classifyPerformanceDateStatus({ date: '연중무휴' }), 'always_open');
    assert.equal(classifyPerformanceDateStatus({ date: 'OPEN RUN' }), 'open_run');
    assert.equal(classifyPerformanceDateStatus({ date: '오픈런' }), 'open_run');
});

test('예약 후 일정 확정 문구는 by_reservation, 나머지는 unknown', () => {
    assert.equal(classifyPerformanceDateStatus({ date: '예약 확정 후 만나는 시간을 조율합니다' }), 'by_reservation');
    assert.equal(classifyPerformanceDateStatus({ date: '운영시간 : 10:00 ~ 18:00' }), 'unknown');
    assert.equal(classifyPerformanceDateStatus({ date: '09:00' }), 'unknown');
    assert.equal(classifyPerformanceDateStatus({ date: '' }), 'unknown');
    assert.equal(classifyPerformanceDateStatus({ date: '상품 상세 페이지를 참고해주세요' }), 'unknown');
});

test('저장된 dateStatus 가 있으면 그대로 쓰고, 없으면 문자열로 분류한다', () => {
    assert.equal(getPerformanceDateStatus({ date: '상시', dateStatus: 'unknown' }), 'unknown');
    assert.equal(getPerformanceDateStatus({ date: '상시' }), 'always_open');
});

test('일정 라벨은 미상과 상시를 구분한다', () => {
    assert.equal(getPerformanceDateShortLabel({ date: '상시' }), '상시 운영');
    assert.equal(getPerformanceDateShortLabel({ date: '연중무휴' }), '연중무휴');
    assert.equal(getPerformanceDateShortLabel({ date: 'OPEN RUN' }), '오픈런');
    assert.equal(getPerformanceDateShortLabel({ date: '' }), '일정 미정');
    assert.equal(getPerformanceDateShortLabel({ date: '09:00' }), '일정 미정');
    assert.equal(getPerformanceDateShortLabel({ date: '2026.12.23 ~ 2027.02.28' }), '2026.12.23');
    assert.equal(getPerformanceDateDetailLabel({ date: '상시운영' }), '상시 운영');
    assert.equal(getPerformanceDateDetailLabel({ date: '연중무휴' }), '연중무휴');
    assert.equal(getPerformanceDateDetailLabel({ date: '예약 확정 후 조율' }), '예약 후 일정 안내');
    assert.equal(getPerformanceDateDetailLabel({ date: '' }), '일정 미정');
});

test('실데이터의 모든 항목이 다섯 상태 중 하나로 분류되고 합계가 전체와 같다', () => {
    const performancesPath = path.join(process.cwd(), 'public', 'data', 'performances.json');
    if (!fs.existsSync(performancesPath)) return;
    const performances = JSON.parse(fs.readFileSync(performancesPath, 'utf8')) as Array<{
        id: string; title: string; genre?: string; source?: string; date?: string; dateRaw?: string;
    }>;
    const report = buildDateStatusReport(performances);
    const score = report.counts.scheduled + report.counts.alwaysOpen + report.counts.openRun + report.counts.byReservation + report.counts.unknown;
    assert.equal(score, performances.length);
    assert.equal(report.total, performances.length);

    for (const performance of performances) {
        const status = classifyPerformanceDateStatus(performance);
        if (status === 'unknown') {
            assert.equal(/상시|연중\s*무휴|OPEN\s*RUN|오픈런/i.test(`${performance.date || ''} ${performance.dateRaw || ''}`), false);
        }
    }
});
