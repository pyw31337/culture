import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { formatStationDistance, pickLedgerLinks } from '../src/lib/ledger-links';

const root = process.cwd();
const read = (p: string) => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'));
const norm = (v: string) => String(v ?? '').normalize('NFKC').toLowerCase().trim().replace(/\s+/g, ' ');
const shardOf = (v: string) => {
    let h = 0;
    for (const ch of norm(v)) h = (h * 31 + (ch.codePointAt(0) ?? 0)) % 256;
    return h.toString(16).padStart(2, '0');
};

test('ledger/index.json 은 lets.ledger_index.v1 규격을 따르고 샤드가 모두 있다', () => {
    const index = read('public/ledger/index.json');
    assert.equal(index.schema, 'lets.ledger_index.v1');
    assert.equal(index.owner, 'culture');
    assert.match(index.updated_at, /\+09:00$/);
    const kind = index.kinds.culture_item;
    assert.equal(kind.buckets, 256);
    assert.equal(kind.shard_template, 'ledger/name-shards/item/{shard}.json');
    assert.equal(kind.landing_template, 'culture/#p={id}');
    const performances = read('public/data/performances.json');
    assert.equal(kind.count, performances.length);
    const ids = new Set(performances.map((p: { id: string }) => p.id));
    let keys = 0;
    for (let i = 0; i < 256; i += 1) {
        const hh = i.toString(16).padStart(2, '0');
        const shard = read(`public/ledger/name-shards/item/${hh}.json`);
        for (const [key, rows] of Object.entries(shard) as Array<[string, Array<{ id: string }>]>) {
            keys += 1;
            assert.equal(shardOf(key), hh, `${key} 가 잘못된 버킷 ${hh} 에 있음`);
            assert.equal(norm(key), key);
            for (const row of rows) assert.ok(ids.has(row.id), `${row.id} 는 performances.json 에 없음`);
        }
    }
    assert.equal(kind.indexed_keys, keys);
});

test('data/missing-queue.json 은 lets.missing_queue.v1 표준 필드만 쓴다', () => {
    const queue = read('public/data/missing-queue.json');
    assert.equal(queue.schema, 'lets.missing_queue.v1');
    assert.equal(queue.service, 'culture');
    const allowed = new Set(['id', 'name', 'entity_kind', 'owner', 'source_service', 'context_url', 'context_snippet', 'count', 'status', 'reason', 'candidates', 'raw_id', 'first_seen', 'last_seen', 'ext']);
    const owners: Record<string, string> = { person: 'people', art_artist: 'art', music_track: 'music', metro_station: 'metro' };
    const seen = new Set<string>();
    for (const item of queue.items) {
        for (const key of Object.keys(item)) assert.ok(allowed.has(key), `허용되지 않은 필드 ${key}`);
        for (const key of ['id', 'name', 'entity_kind', 'owner', 'source_service', 'context_url', 'count', 'status', 'reason', 'first_seen', 'last_seen']) {
            assert.ok(item[key] !== undefined, `${key} 누락`);
        }
        assert.equal(item.owner, owners[item.entity_kind]);
        assert.equal(item.source_service, 'culture');
        assert.ok(['open', 'resolved', 'ambiguous', 'rejected'].includes(item.status));
        assert.ok(['not_found', 'ambiguous', 'stale', 'invalid'].includes(item.reason));
        if (item.status === 'ambiguous' || item.reason === 'ambiguous') {
            assert.ok(Array.isArray(item.candidates) && item.candidates.length >= 2);
            for (const c of item.candidates) assert.ok(c.id);
        }
        const expected = crypto.createHash('sha1').update(`culture|${item.entity_kind}|${norm(item.name)}`, 'utf8').digest('hex').slice(0, 12);
        assert.equal(item.id, expected);
        assert.ok(!seen.has(item.id));
        seen.add(item.id);
        assert.match(item.context_url, /^https:\/\/pyw31337\.github\.io\/culture\/#p=/);
    }
});

test('ledger-links.json 의 연결은 캐노니컬 URL 과 800m 기준을 지킨다', () => {
    const links = read('public/data/ledger-links.json');
    for (const entry of Object.values(links.items) as Array<{ artists?: Array<{ url: string }>; composers?: Array<{ url: string }> }>) {
        for (const a of entry.artists ?? []) assert.match(a.url, /^https:\/\/pyw31337\.github\.io\/art\/collection\.html\?type=artist&id=a-/);
        for (const c of entry.composers ?? []) assert.match(c.url, /^https:\/\/pyw31337\.github\.io\/music\/(player\.html\?id=|explore\.html\?q=)/);
    }
    for (const stations of (Object.values(links.items) as Array<{ stations?: Array<{ id: string; meters: number; url: string }> }>).map((e) => e.stations).filter(Boolean) as Array<Array<{ id: string; meters: number; url: string }>>) {
        assert.ok(stations.length >= 1 && stations.length <= 3);
        for (const s of stations) {
            assert.match(s.id, /^st-[0-9a-f]{16}$/);
            assert.ok(s.meters <= 800);
            assert.equal(s.url, `https://pyw31337.github.io/metro/?station=${s.id}`);
        }
    }
});

test('pickLedgerLinks 는 공연 id 와 공연장 id 로 연결을 고른다', () => {
    const file = {
        items: { a: { artists: [{ name: '고희동', id: 'a-1', url: 'u' }] } },
    };
    file.items.a = { ...file.items.a, stations: [{ id: 'st-0000000000000000', name: '시청', meters: 120, lines: ['1호선'], url: 'm' }] } as never;
    assert.deepEqual(pickLedgerLinks(file, { id: 'a', venueCanonicalId: 'v1' }).artists.length, 1);
    assert.deepEqual(pickLedgerLinks(file, { id: 'a', venueCanonicalId: 'v1' }).stations.length, 1);
    assert.deepEqual(pickLedgerLinks(file, { id: 'b', venue: '없음' }), { artists: [], composers: [], stations: [] });
    assert.equal(formatStationDistance(320), '320m');
});
