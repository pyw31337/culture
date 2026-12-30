import test from 'node:test';
import assert from 'node:assert/strict';
import {
    cleanDisplayText,
    formatAgeRatingDisplay,
    formatPriceDisplay,
    formatVenueAmenities,
    formatVenueDisplay,
} from '../src/lib/display-normalize';

test('cleanDisplayText — 엔티티·마크다운·제로폭 문자 정리, 결측은 빈 문자열', () => {
    assert.equal(cleanDisplayText('공연 &amp; 전시'), '공연 & 전시');
    assert.equal(cleanDisplayText('**예매** `안내`'), '예매 안내');
    assert.equal(cleanDisplayText('[[입/퇴실 안내]]'), '입/퇴실 안내');
    assert.equal(cleanDisplayText('a\u00a0b\u200b  c'), 'a b c');
    assert.equal(cleanDisplayText('없음'), '');
    assert.equal(cleanDisplayText('N/A'), '');
    assert.equal(cleanDisplayText(null), '');
});

test('formatVenueDisplay — 장소 표시 통일, 안내 문구·끝 구분자 정리', () => {
    assert.equal(formatVenueDisplay('장소 확인 필요'), '');
    assert.equal(formatVenueDisplay('확인 필요'), '');
    assert.equal(formatVenueDisplay('경기 ·'), '경기');
    assert.equal(formatVenueDisplay('  예술의전당  '), '예술의전당');
    assert.equal(formatVenueDisplay('NOL 씨어터 합정 구, 신한카드 SOL페이 스퀘어'), 'NOL 씨어터 합정 구, 신한카드 SOL페이 스퀘어');
    assert.equal(formatVenueDisplay(''), '');
});

test('formatPriceDisplay — 좌석별 가격 줄바꿈을 " · " 한 줄로, 금액 쉼표 통일', () => {
    assert.equal(formatPriceDisplay('VIP석 70,000원\nR석 50,000원'), 'VIP석 70,000원 · R석 50,000원');
    assert.equal(formatPriceDisplay('전석 40000원'), '전석 40,000원');
    assert.equal(formatPriceDisplay('무료'), '무료');
    assert.equal(formatPriceDisplay(''), '');
});

test('formatVenueAmenities — 편의시설 라벨 정규화·중복 제거·" · " 구분', () => {
    assert.equal(
        formatVenueAmenities(['카페', '수유실', '장애인주차', '장애인 주차', '장애인 화장실', '엘리베이터']),
        '카페 · 수유실 · 장애인 주차 · 장애인 화장실 · 엘리베이터',
    );
    assert.equal(formatVenueAmenities(['카페', '카페', '']), '카페');
    assert.equal(formatVenueAmenities(undefined), '');
});

test('formatAgeRatingDisplay — 관람연령 표기 통일', () => {
    assert.equal(formatAgeRatingDisplay('전체관람가'), '전체 관람가');
    assert.equal(formatAgeRatingDisplay('15세이상관람가'), '15세 이상 관람가');
    assert.equal(formatAgeRatingDisplay('24개월 이상'), '24개월 이상');
    assert.equal(formatAgeRatingDisplay(''), '');
});
