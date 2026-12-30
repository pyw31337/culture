import test from 'node:test';
import assert from 'node:assert/strict';
import {
    getAddressAreaLabel,
    isGenericOrNonVenueText,
    isMovieRatingText,
    normalizeVenueCandidate,
    normalizeVenueIdentity,
} from '../src/lib/venue-normalization';
import { transformPerformance } from '../src/lib/data-transformer';

test('영화 상영등급 문자열을 알아본다', () => {
    assert.equal(isMovieRatingText('15세이상관람가'), true);
    assert.equal(isMovieRatingText('등급 미정'), true);
    assert.equal(isMovieRatingText('전체관람가'), true);
    assert.equal(isMovieRatingText('청소년 관람불가'), true);
    assert.equal(isMovieRatingText('신세계본점 더 헤리티지 4F 뮤지엄'), false);
});

test('한/영 병기 장소명은 대표 이름 하나로 정리한다', () => {
    assert.equal(
        normalizeVenueCandidate('신세계본점 더 헤리티지 4F 뮤지엄/ THE HERITAGE 4F'),
        '신세계본점 더 헤리티지 4F 뮤지엄',
    );
    // 지역 나열·방 이름은 그대로 둔다
    assert.equal(normalizeVenueCandidate('서울/경기'), '서울/경기');
    assert.equal(normalizeVenueCandidate('중랑아트센터 프로그램실/시청각실'), '중랑아트센터 프로그램실/시청각실');
});

test('/ 가 있어도 장소명이면 generic 으로 보지 않는다 (인터파크 MONET 전시)', () => {
    const venue = normalizeVenueCandidate('신세계본점 더 헤리티지 4F 뮤지엄/ THE HERITAGE 4F');
    assert.equal(isGenericOrNonVenueText(venue), false);
    assert.equal(isGenericOrNonVenueText('［부산/해운대］ 부산요트투어 요트와'), true);
    assert.equal(isGenericOrNonVenueText('서울 마포구 합정동 355-7 / 주차불가 / 수업시간 : 총120분'), true);
    assert.equal(isGenericOrNonVenueText('서울/경기'), true);
    assert.equal(isGenericOrNonVenueText('중랑아트센터 프로그램실/시청각실'), false);
    // 날짜가 섞인 제목 형식·주소 조각은 장소명이 아니다
    assert.equal(isGenericOrNonVenueText('<뮤지컬> 백설공주 - 부산 (27/01/16)'), true);
    assert.equal(isGenericOrNonVenueText('· 동탄영천로'), true);
    assert.equal(normalizeVenueCandidate('［이천］ 파밀리에 승마장 승마체험'), '파밀리에 승마장 승마체험');
    assert.equal(normalizeVenueCandidate('［종로］리얼샷'), '리얼샷');
    assert.equal(isGenericOrNonVenueText(normalizeVenueCandidate('［이천］ 파밀리에 승마장 승마체험')), false);
    assert.equal(isGenericOrNonVenueText('［성북］ 빚다 도예공방 도자기만들기 / 물레체험 /'), true);
    assert.equal(isGenericOrNonVenueText('서울/장안동'), true);
    assert.equal(isGenericOrNonVenueText('입시- 주3회 일3시간/ 취미- 주2회 일2시간'), true);
    assert.equal(isGenericOrNonVenueText('Online Live Class'), true);
    assert.equal(isGenericOrNonVenueText('컬러몬스터'), false);
    assert.equal(isGenericOrNonVenueText('의정부실내체육관'), false);
});

test('venue 가 살아 있으면 약한 주소 때문에 장소를 지우지 않는다 (맘맘 The New Children\'s Museum)', () => {
    const result = normalizeVenueIdentity({
        genre: 'museum',
        venue: "The New Children's Museum",
        address: '서울특별시',
    });
    assert.equal(result.venue, "The New Children's Museum");
    assert.equal(result.address, '');
    assert.equal(result.clearCoordinates, true);
});

test('generic venue 는 주소 지역 라벨 또는 장소 확인 필요로 교체한다', () => {
    const area = normalizeVenueIdentity({ genre: 'class', venue: '모카클래스', address: '서울 마포구 서교동 371-7' });
    assert.equal(area.venue, '서울 마포구');
    const unknown = normalizeVenueIdentity({ genre: 'class', venue: '모카클래스', address: '' });
    assert.equal(unknown.venue, '장소 확인 필요');
    // '·' 구분 주소에서도 지역 라벨을 제대로 뽑는다
    assert.equal(getAddressAreaLabel('충청북도 · 제천시 · 염밭로'), '충북 제천시');
    assert.equal(getAddressAreaLabel('경기도 · 수원시 · 팔달구'), '경기 수원시');
});

test('영화는 등급이 venue 자리에 있어도 venue 를 비운다', () => {
    const fromRatingVenue = normalizeVenueIdentity({ genre: 'movie', venue: '15세이상관람가', address: '' });
    assert.equal(fromRatingVenue.venue, '');
    assert.equal(fromRatingVenue.venueChanged, true);

    const transformed = transformPerformance({
        id: 'movie_test',
        title: '테스트 영화',
        date: '2026.12.16.',
        venue: '12세이상관람가',
        ageRating: '12세이상관람가',
        genre: 'movie',
        link: 'https://example.com',
    } as never, 'movie');
    assert.equal(transformed.venue, '');
    assert.equal(transformed.ageRating, '12세이상관람가');

    // venue 가 비어 있는 영화도 제목을 장소로 채우지 않는다
    const emptyVenue = transformPerformance({
        id: 'movie_empty',
        title: '그랑프리 오브 유럽: 레이싱 대소동',
        date: '2027.01.06.',
        venue: '',
        ageRating: '전체관람가',
        genre: 'movie',
        link: 'https://example.com',
    } as never, 'movie');
    assert.equal(emptyVenue.venue, '');
});
