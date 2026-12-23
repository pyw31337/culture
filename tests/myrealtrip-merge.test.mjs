import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { isChallengeTitle, mergeLinks, dedupeById, pickKidsLinks, planLinks } = require('../scripts/scrape-myrealtrip.js');

test('보안 확인 화면 제목을 알아본다', () => {
    assert.equal(isChallengeTitle('잠시만 기다리십시오…'), true);
    assert.equal(isChallengeTitle('Just a moment...'), true);
    assert.equal(isChallengeTitle('[키즈] 국립중앙박물관 도슨트 투어'), false);
});

test('목록 링크가 적어도 지난 상품 링크를 함께 새로 고친다', () => {
    const list = ['https://x/products/1', 'https://x/products/2'];
    const prev = ['https://x/products/2', 'https://x/products/3'];
    assert.deepEqual(mergeLinks(list, prev), ['https://x/products/1', 'https://x/products/2', 'https://x/products/3']);
    assert.deepEqual(mergeLinks([], prev), prev);
});

test('같은 링크는 한 번만 남긴다', () => {
    const items = [{ id: 'a', link: 'l1' }, { id: 'b', link: 'l1' }, { id: 'c', link: 'l2' }];
    assert.deepEqual(dedupeById(items).map((x) => x.id), ['a', 'c']);
});

test('국내 키즈 분류 카드만 고른다', () => {
    const cards = [
        { href: 'https://x/products/1', category: '서울 ∙ 키즈' },
        { href: 'https://x/products/2', category: '다낭 ∙ 뷰티·웰니스' },
        { href: 'https://x/products/1', category: '서울 ∙ 키즈' },
        { href: 'https://x/products/3', category: '' },
        { href: 'https://x/products/4', category: '도쿄 ∙ 키즈' },
        { href: 'https://x/products/5', category: '경기도 ∙ 키즈' },
    ];
    assert.deepEqual(pickKidsLinks(cards), ['https://x/products/1', 'https://x/products/5']);
});

test('목록이 충분하면 목록만, 적으면 지난 상품도 새로 고친다', () => {
    const prev = Array.from({ length: 100 }, (_, i) => `https://x/products/p${i}`);
    const good = Array.from({ length: 200 }, (_, i) => `https://x/products/n${i}`);
    assert.equal(planLinks(good, prev).length, 200);
    assert.equal(planLinks(good.slice(0, 12), prev).length, 112);
    assert.equal(planLinks([], prev).length, 100);
});
