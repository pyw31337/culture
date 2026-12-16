import test from 'node:test';
import assert from 'node:assert/strict';
import { getHighlightRanges, hydrateSearchIndex, normalizeText, searchUnified } from '../src/lib/unified-search';

const raw = {
    v: 1,
    c: [
        ['a', '뮤지컬 레미제라블', '블루스퀘어', 'musical', '20261201', '20270301', '', '민우혁|최재림', 37.54, 127.0, 'seoul', ''],
        ['b', '레미제라블 콘서트', '예술의전당', 'concert', '20270110', '20270110', '', '', 37.48, 127.01, 'seoul', ''],
        ['c', '업싸이클 공예 클래스', '성수 공방', 'class', '20261201', '20271231', '', '', 37.54, 127.05, 'seoul', ''],
        ['d', '싸이 흠뻑쇼', '잠실주경기장', 'concert', '20270701', '20270702', '', '싸이', 37.51, 127.07, 'seoul', ''],
        ['e', '끝난 전시', '어딘가', 'exhibition', '20250101', '20250201', '', '', 37.5, 127.0, 'seoul', ''],
    ] as Array<[string, string, string, string, string, string, string, string, number, number, string, string]>,
    l: [
        ['블루스퀘어', '서울 용산구 이태원로 294', 37.54, 127.0, 3, 'v'],
        ['서울 중구', '서울 중구', 37.56, 126.99, 120, 'r'],
        ['서울', '서울', 37.55, 126.98, 4000, 'r'],
    ] as Array<[string, string, number, number, number, string]>,
};
const index = hydrateSearchIndex(raw);
const today = '2026-12-17';

test('normalizes spaces, case and punctuation', () => {
    assert.equal(normalizeText('  BTS 콘서트 (서울) '), 'bts콘서트서울');
});

test('exact/prefix titles rank above contains, ended items are excluded', () => {
    const r = searchUnified(index, '레미제라블', { today });
    assert.deepEqual(r.contents.map((h) => h.entry.id), ['b', 'a']);
    const ended = searchUnified(index, '끝난', { today });
    assert.equal(ended.totalContents, 0);
});

test('rejects mid-word Hangul hits but keeps token-start and cast hits', () => {
    const r = searchUnified(index, '싸이', { today });
    const ids = r.contents.map((h) => h.entry.id);
    assert.ok(ids.includes('d'));
    assert.ok(!ids.includes('c'));
});

test('choseong search', () => {
    const r = searchUnified(index, 'ㄹㅁㅈㄹㅂ', { today });
    assert.ok(r.contents.length >= 2);
});

test('locations are grouped separately and venue search hits both groups', () => {
    const r = searchUnified(index, '블루스퀘어', { today });
    assert.equal(r.locations[0].entry.name, '블루스퀘어');
    assert.equal(r.contents[0].entry.id, 'a');
    assert.equal(r.contents[0].matchedOn, 'venue');
    const region = searchUnified(index, '중구', { today });
    assert.equal(region.locations[0].entry.name, '서울 중구');
});

test('light typo tolerance', () => {
    const r = searchUnified(index, '레미제라브', { today });
    assert.ok(r.contents.some((h) => h.entry.id === 'a' || h.entry.id === 'b'));
});

test('highlight maps back to original text', () => {
    assert.deepEqual(getHighlightRanges('뮤지컬 레미 제라블', '레미제라블'), [[4, 10]]);
});
