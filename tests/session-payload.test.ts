import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSessionsPayload } from '../scripts/utils/session-payload';

const NOW = new Date('2026-12-01T00:00:00Z');
const raw = [
    {
        link: 'https://tickets.interpark.com/goods/26001234',
        checkedAt: '2026-12-01T09:00:00Z',
        sessionsCheckedAt: '2026-12-01T09:00:00Z',
        sessions: [
            { date: '2026-12-24', time: '19:30', seq: '1' },
            { date: '2026-11-30', time: '19:30', seq: '0' },
        ],
    },
];

test('sessions attach by the item link, as before', () => {
    const payload = buildSessionsPayload(
        [{ id: 'kopis_1', link: 'https://tickets.interpark.com/goods/26001234' }],
        raw,
        NOW,
    );
    assert.deepEqual(payload.items.kopis_1.sessions, [['2026-12-24', '19:30']]);
});

test('a catalog card that absorbed the Interpark row still gets its sessions via bookingLinks', () => {
    // After cross-source dedupe the surviving KOPIS card no longer has an Interpark link of
    // its own; the seller page lives in bookingLinks.
    const payload = buildSessionsPayload(
        [{
            id: 'kopis_1',
            link: 'https://www.kopis.or.kr/por/db/pblprfr/pblprfrView.do?mt20id=PF123',
            website: '',
            bookingLinks: [{ url: 'https://tickets.interpark.com/goods/26001234' }],
        }],
        raw,
        NOW,
    );
    assert.ok(payload.items.kopis_1, 'session entry should exist for the merged card');
    assert.deepEqual(payload.items.kopis_1.sessions, [['2026-12-24', '19:30']]);
});

test('items with no Interpark code anywhere stay out of the payload', () => {
    const payload = buildSessionsPayload([{ id: 'kopis_2', link: 'https://www.kopis.or.kr/x' }], raw, NOW);
    assert.deepEqual(payload.items, {});
});
