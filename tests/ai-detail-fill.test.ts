import test from 'node:test';
import assert from 'node:assert/strict';
import { applyAiDetailExtractions, isTemplateDescription } from '../src/lib/ai-detail-fill';

const entry = (fields: object) => ({ items: { a: { imagesKey: 'k', checkedAt: '2026-01-01', fields } } });

test('template descriptions are recognised, real ones are not', () => {
    assert.equal(isTemplateDescription(''), true);
    assert.equal(isTemplateDescription('서울에서 특별한 공연/행사입니다'), true);
    assert.equal(isTemplateDescription('줄거리가 있는 진짜 설명'), false);
});

test('fills only empty fields and never overwrites source data', () => {
    const items = [{ id: 'a', runningTime: '', ageRating: '12세', cast: [], price: '정보없음', description: '액티비티 체험 콘텐츠입니다' }];
    const { items: out, stats } = applyAiDetailExtractions(items, entry({
        runningTime: '120분', ageRating: '전체', cast: ['홍길동'], priceList: [{ label: 'R석', price: '10,000원' }], summary: '요약',
    }));
    assert.equal(out[0].runningTime, '120분');
    assert.equal(out[0].ageRating, '12세');
    assert.deepEqual(out[0].cast, ['홍길동']);
    assert.equal(out[0].price, 'R석 10,000원');
    assert.equal(out[0].description, '요약');
    assert.equal(stats.items, 1);
});

test('looks up by aliasIds and leaves unrelated items alone', () => {
    const items = [{ id: 'z', aliasIds: ['a'], runningTime: '' }, { id: 'q', runningTime: '' }];
    const { items: out } = applyAiDetailExtractions(items, entry({ runningTime: '90분' }));
    assert.equal(out[0].runningTime, '90분');
    assert.equal(out[1].runningTime, '');
});

test('empty cache returns the same items', () => {
    const items = [{ id: 'a' }];
    assert.equal(applyAiDetailExtractions(items, {}).items, items);
});
