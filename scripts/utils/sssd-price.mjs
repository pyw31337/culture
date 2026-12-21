// 솜씨당 상세 페이지(2026 개편)는 가격을 #price-bar 없이 본문 맨 위에 줄로 보여 준다.
//   "13%" / "2,000,000원" / "1,740,000원" / "쿠폰적용가" / ... / "나의 예상 구매가" ...
// 할인이 없으면 "35,000원" 한 줄만 있다. 아래 쿠폰·즉시할인 줄(-250,000원 등)은 가격이 아니다.
const PRICE = /^[\d,]+\s*원$/;
const RATE = /^\d{1,2}\s*%$/;
const STOP = /나의 예상 구매가|즉시할인|쿠폰 받기|^쿠폰$/;

export function parseSssdPrice(text) {
  const lines = String(text || '').split('\n').map((line) => line.trim()).filter(Boolean);
  const stop = lines.findIndex((line) => STOP.test(line));
  const head = stop >= 0 ? lines.slice(0, stop) : lines.slice(0, 40);
  const first = head.findIndex((line) => PRICE.test(line));
  if (first < 0) return { discountRate: '', originalPrice: '', finalPrice: '' };
  const prices = [];
  for (let i = first; i < head.length && prices.length < 2 && PRICE.test(head[i]); i += 1) {
    prices.push(head[i].replace(/\s+/g, ''));
  }
  const rate = first > 0 && RATE.test(head[first - 1]) ? head[first - 1].replace(/\s+/g, '') : '';
  if (prices.length === 2) return { discountRate: rate, originalPrice: prices[0], finalPrice: prices[1] };
  return { discountRate: '', originalPrice: '', finalPrice: prices[0] };
}
