import test from 'node:test';
import assert from 'node:assert/strict';
import { detailFields, fillBlanks, homepageFromHtml, htmlText } from '../scripts/fix-ggtour-links.mjs';

// ggtour.or.kr /api/v1/travel-info/tourism-info/{uuid} 응답 일부(의정부예술의전당, 2026-12-20 확인)
const SAMPLE = {
  overview: '의정부시청 부근에 있는 의정부예술의전당은 의정부 시민의 여가와 문화생활 증진을 위해 조성되었다.',
  homepage: '의정부예술의전당 <a href="http://www.uac.or.kr" target="_blank" title="새창">http://www.uac.or.kr</a>',
  tel: '031-828-5841',
  addr1: '경기도 의정부시 의정로 1',
  additionalDetail: {
    useTime: '공연에 따라 다름',
    restDate: '매주 월요일',
    useFee: '공연에 따라 다름',
    parkingInfo: '주차 가능(438면)<br>\n문의 031-828-5805~6',
    parkingFee: '입차 후 30분 이내 무료<br />\n초과 시 10분당 소형 200원, 대형 400원',
  },
};

test('htmlText: <br>은 " / "로, 태그·엔티티는 걷어 낸다', () => {
  assert.equal(htmlText('주차 가능(438면)<br>\n문의 031-828-5805~6'), '주차 가능(438면) / 문의 031-828-5805~6');
  assert.equal(htmlText('<b>A</b> &amp; B<br><br>'), 'A & B');
  assert.equal(htmlText(null), '');
  assert.equal(htmlText('안내<br>https://example.com/x'), '안내 / https://example.com/x', '주소의 // 를 줄바꿈으로 착각하지 않는다');
  assert.equal(htmlText('요금 1/2 할인'), '요금 1/2 할인');
});

test('homepageFromHtml: <a href>에서 주소만', () => {
  assert.equal(homepageFromHtml(SAMPLE.homepage), 'http://www.uac.or.kr');
  assert.equal(homepageFromHtml('홈페이지 https://example.com/a'), 'https://example.com/a');
  assert.equal(homepageFromHtml(''), '');
});

test('detailFields: 상세 응답을 우리 칸으로', () => {
  const f = detailFields(SAMPLE);
  assert.match(f.description, /^의정부시청 부근/);
  assert.equal(f.operatingHours, '공연에 따라 다름');
  assert.equal(f.closedDays, '매주 월요일');
  assert.equal(f.parking, '주차 가능(438면) / 문의 031-828-5805~6');
  assert.equal(f.website, 'http://www.uac.or.kr');
  assert.equal(f.contact, '031-828-5841');
  assert.equal(detailFields({}).description, undefined, '빈 값은 빼고 돌려준다');
});

test('fillBlanks: 빈 칸만 채우고 기존 값은 덮어쓰지 않는다', () => {
  const item = { description: '', contact: '031-000-0000', price: '공연에 따라 다름' };
  const filled = fillBlanks(item, detailFields(SAMPLE));
  assert.equal(item.contact, '031-000-0000');
  assert.match(item.description, /^의정부시청/);
  assert.ok(filled.includes('description'));
  assert.ok(!filled.includes('contact'));
});
