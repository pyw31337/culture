import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSssdPrice } from '../scripts/utils/sssd-price.mjs';

test('할인 있는 개편 상세: 할인율·정상가·판매가를 읽고 쿠폰 줄은 무시한다', () => {
  const text = ['셀렉트', '솜씨셀렉트', '[수원] 저당 베이킹 창업 클래스', '13%', '2,000,000원', '1,740,000원', '쿠폰적용가', '쿠폰 받기',
    '나의 예상 구매가', '13%', '1,740,000원', '즉시할인', '12%', '-250,000원'].join('\n');
  assert.deepEqual(parseSssdPrice(text), { discountRate: '13%', originalPrice: '2,000,000원', finalPrice: '1,740,000원' });
});

test('할인 없는 상세: 가격 한 줄만 판매가로 쓴다', () => {
  assert.deepEqual(parseSssdPrice('도자기 원데이\n35,000원\n경기 파주시\n주차 가능'), { discountRate: '', originalPrice: '', finalPrice: '35,000원' });
});

test('가격 줄이 없으면 빈 값', () => {
  assert.deepEqual(parseSssdPrice('클래스 소개\n후기'), { discountRate: '', originalPrice: '', finalPrice: '' });
});
