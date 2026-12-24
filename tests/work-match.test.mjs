import test from 'node:test';
import assert from 'node:assert/strict';
import { judgeMatch, judgeWikipedia, sameRomanizedName, titleMatch, tmdbCandidate, workIdentity } from '../scripts/lib/work-match.mjs';
import { needsLookup, orderWanted, pickKmdbResult, pickResult } from '../scripts/lib/work-schema.mjs';
import { cacheKey, fetchKobisInfo } from '../scripts/resolve-work-posters.mjs';

// 아래 값은 2026-12-24 에 KOBIS·TMDB 로 직접 확인한 실제 작품이다.
const kobis = (title, year, { en = '', og = '', open = '', rt = 0, dir = [], cast = [], nation = ['한국'] } = {}) => workIdentity(
  { id: 'kobis-1', title, year },
  { movieNmEn: en, movieNmOg: og, prdtYear: String(year), openDt: open, showTm: String(rt || ''), nations: nation.map((nationNm) => ({ nationNm })),
    directors: dir.length ? [{ peopleNm: dir[0], peopleNmEn: dir[1] || '' }] : [], actors: cast.map((peopleNm) => ({ peopleNm, peopleNmEn: '' })) },
);
const tmdb = (title, original_title, release_date, { rt = 0, lang = 'ko', dir = '', cast = [], kr = '' } = {}) => tmdbCandidate({
  title, original_title, release_date, runtime: rt, original_language: lang,
  credits: { crew: dir ? [{ job: 'Director', name: dir }] : [], cast: cast.map((name) => ({ name })) },
  release_dates: { results: kr ? [{ iso_3166_1: 'KR', release_dates: [{ release_date: kr }] }] : [] },
});

test('제목과 연도까지 같아도 감독이 다르면 다른 작품이다', () => {
  const cases = [
    [kobis('기적', 2020, { en: 'Miracle', open: '20210915', rt: 116, dir: ['이장훈', 'LEE Janghoon'] }), tmdb('기적', '기적', '2020-11-26', { rt: 82, dir: '민병훈' })],
    [kobis('소울메이트', 2020, { en: 'Soulmate', open: '20230315', rt: 123, dir: ['민용근', 'MIN Yong-keun'] }), tmdb('소울메이트', 'توأم روحي', '2020-08-19', { rt: 106, lang: 'ar', dir: 'Othman Abu Laban' })],
    [kobis('트라이앵글', 2009, { en: 'Triangle', open: '20091119', rt: 90, dir: ['지영수', 'JI Young-soo'] }), tmdb('트라이앵글', 'Triangle', '2009-10-16', { rt: 99, lang: 'en', dir: '크리스토퍼 스미스' })],
    [kobis('보호자', 2021, { en: 'A Man of Reason', open: '20230815', rt: 97, dir: ['정우성', 'JUNG Woo-sung'] }), tmdb('보호자', 'Okul Tıraşı', '2021-08-20', { rt: 85, lang: 'tr', dir: 'Ferit Karahan' })],
    [kobis('목격자', 2017, { en: 'The Witness', open: '20180815', rt: 111, dir: ['조규장', 'CHO Kyu-jang'] }), tmdb('목격자', '目擊者', '2017-03-30', { rt: 118, lang: 'zh', dir: '程偉豪' })],
  ];
  for (const [w, c] of cases) assert.deepEqual(judgeMatch(w, c), { ok: false, reason: '감독 다름' }, w.title);
});

test('큐 순서와 포스터 없는 정확 일치, 연도만 가까운 오매칭 방지', () => {
  const detail = { id: 'detail' }; const retry = { id: 'retry' }; const fresh = { id: 'fresh' };
  assert.deepEqual(orderWanted([fresh, retry, detail], { isDetailWaiting: (w) => w === detail, isRetry: (w) => w === retry }), [detail, retry, fresh]);
  assert.equal(pickResult([{ id: 1, title: 'Oldboy', release_date: '2005-01-01', poster_path: null }], '올드보이', 2003, { title_en: 'Oldboy' })?.id, 1);
  assert.equal(pickResult([{ id: 2, title: '다른 영화', release_date: '2003-01-01', poster_path: '/x.jpg' }], '올드보이', 2003, { title_en: 'Oldboy' }), undefined);
});

test('제목이 같아도 연도가 다르면 다른 작품이다', () => {
  const cases = [
    [kobis('차이나타운', 2014, { open: '20150429', rt: 109, dir: ['한준희', 'HAN Jun-hee'] }), tmdb('차이나타운', 'Chinatown', '1974-06-20', { rt: 130, lang: 'en', dir: '로만 폴란스키' })],
    [kobis('인생은 아름다워', 2020, { open: '20220928', rt: 122, dir: ['최국희', 'CHOI Kook-hee'] }), tmdb('인생은 아름다워', 'La vita è bella', '1997-12-20', { rt: 116, lang: 'it', dir: '로베르토 베니니' })],
    [kobis('리볼버', 2023, { open: '20240807', rt: 114, dir: ['오승욱', 'OH Seung-uk'] }), tmdb('리볼버', 'Revolver', '2005-09-11', { rt: 111, lang: 'en', dir: '가이 리치' })],
  ];
  for (const [w, c] of cases) assert.equal(judgeMatch(w, c).reason, '연도 다름', w.title);
});

test('제목이 일부만 같은 작품과 다른 판본은 채택하지 않는다', () => {
  const cases = [
    [kobis('생일', 2018, { rt: 120, dir: ['이종언', 'LEE Jong-un'] }), tmdb('생일선물', '생일선물', '2018-12-31', { rt: 24, dir: '김미지' })],
    [kobis('브로큰', 2020, { rt: 99, dir: ['김진황', 'KIM Jin-hwang'] }), tmdb('브로큰 하츠 갤러리', 'The Broken Hearts Gallery', '2020-09-11', { rt: 109, lang: 'en', dir: 'Natalie Krinsky' })],
    // 영어 제목·상영시간이 비슷해도 감독을 확인할 수 없으면 비운다
    [kobis('타로', 2024, { en: 'Tarot', rt: 93 }), tmdb('타로: 죽음의 카드', 'Tarot', '2024-05-01', { rt: 92, lang: 'en', dir: '스펜서 코헨' })],
    // 같은 감독의 확장판은 극장판 포스터를 쓰지 않는다
    [kobis('독전: 익스텐디드 컷', 2017, { open: '20180718', rt: 131, dir: ['이해영', 'LEE Hae-young'] }), tmdb('독전', '독전', '2018-05-22', { rt: 123, dir: '이해영' })],
  ];
  for (const [w, c] of cases) assert.equal(judgeMatch(w, c).ok, false, w.title);
  assert.equal(titleMatch({ title: '돈' }, { title: '돈 워리', originalTitle: "Don't Worry" }), '');
});

test('표기만 다른 같은 작품은 유지한다', () => {
  const cases = [
    // 로마자 감독 이름
    [kobis('결혼식 후에', 2009, { open: '20091203', rt: 100, dir: ['김윤철', ''] }), tmdb('결혼식 후에', '결혼식 후에', '2009-12-03', { rt: 110, dir: 'Kim Yun-cheol' })],
    // 한자 감독 이름: 원제와 상영시간으로 확인
    [kobis('극장판 짱구는 못말려: 우리들의 공룡일기', 2024, { og: '映画クレヨンしんちゃん オラたちの恐竜日記', open: '20241218', rt: 105, dir: ['사사키 시노부', 'Shinobu Sasaki'], nation: ['일본'] }),
      tmdb('극장판 짱구는 못말려: 우리들의 공룡일기', 'クレヨンしんちゃん オラたちの恐竜日記', '2024-08-09', { rt: 106, lang: 'ja', dir: '佐々木忍', kr: '2024-12-18' })],
    // 한자 감독 이름·판본별 상영시간 차이: 출연 두 명 이상 일치
    [kobis('나쁜놈은 죽는다', 2015, { rt: 103, dir: ['손호', ''], cast: ['손예진', '진백림', '신현준'] }), tmdb('나쁜놈은 죽는다', '坏蛋必须死', '2015-11-27', { rt: 110, lang: 'zh', dir: '孙皓', cast: ['손예진', '신현준'] })],
    // 부제 앞뒤가 바뀐 제목, 부제가 붙은 제목
    [kobis('강철중: 공공의 적 1-1', 2008, { rt: 127, dir: ['강우석'] }), tmdb('공공의 적 1-1: 강철중', '공공의 적 1-1: 강철중', '2008-06-19', { rt: 127, dir: '강우석' })],
    [kobis('백야행', 2009, { rt: 135, dir: ['박신우', 'PARK Sin-woo'] }), tmdb('백야행: 하얀 어둠 속을 걷다', '백야행: 하얀 어둠 속을 걷다', '2009-11-19', { rt: 135, dir: 'Park Shin-woo' })],
    // 재개봉: 연도는 달라도 감독·상영시간이 같다
    [kobis('노리개: 그녀의 눈물', 2019, { rt: 101, dir: ['최승호'] }), tmdb('노리개: 그녀의 눈물', '노리개: 그녀의 눈물', '2013-04-17', { rt: 101, dir: '최승호' })],
  ];
  for (const [w, c] of cases) assert.deepEqual(judgeMatch(w, c), { ok: true, confirmed: true }, w.title);
});

test('감독을 모르면 제목·연도로만 맞추고 확인되지 않은 것으로 표시한다', () => {
  const w = workIdentity({ title: '기생충', year: 2019 });
  assert.deepEqual(judgeMatch(w, tmdb('기생충', '기생충', '2019-05-30', { dir: '봉준호' })), { ok: true, confirmed: false });
  assert.equal(judgeMatch(workIdentity({ title: '기생충' }), tmdb('기생충', '기생충', '2019-05-30')).ok, false, '연도를 모르면 비운다');
  assert.equal(judgeMatch(w, tmdb('기생충', '기생충', '')).ok, false, '후보의 연도를 모르면 비운다');
  const film = kobis('스위치', 2021, { dir: ['마대윤'] });
  const tv = tmdbCandidate({ name: '스위치', original_name: '스위치', first_air_date: '2021-03-01', original_language: 'ko' });
  assert.equal(judgeMatch(film, tv).reason, '감독 확인 불가', '극장 영화를 동명 TV 물로 잇지 않는다');
});

test('한글 이름과 로마자 이름 비교', () => {
  for (const [ko, en] of [['김승주', 'Kim Seung-ju'], ['박성범', 'Park Seong-beom'], ['임철빈', 'Cheol-bin Yim'], ['김태일', 'Taeil Kim'], ['이세종', 'Lee Se-jong'], ['천유림', 'Cheon Yu-rim']]) assert.ok(sameRomanizedName(ko, en), `${ko} ${en}`);
  for (const [ko, en] of [['정우성', 'Ferit Karahan'], ['이장훈', 'Min Byung-hoon'], ['손재곤', 'Jay Lowi']]) assert.equal(sameRomanizedName(ko, en), false, `${ko} ${en}`);
});

test('pickResult: 비슷한 제목·연도 미상·구분되지 않는 동명 작품은 고르지 않는다', () => {
  const row = (id, title, date) => ({ id, title, original_title: title, release_date: date, poster_path: `/${id}.jpg` });
  assert.equal(pickResult([row(1, '생일선물', '2018-12-31')], '생일', 2018), undefined);
  assert.equal(pickResult([row(1, '생일선물', '2018-12-31'), row(2, '생일', '2019-04-03')], '생일', 2018).id, 2);
  assert.equal(pickResult([row(1, '기적', '2020-11-26'), row(2, '기적', '2020-01-01')], '기적', 2020), undefined);
  assert.equal(pickResult([row(1, '기적', '')], '기적', 2020), undefined);
  assert.equal(pickResult([row(1, '기적', '2020-11-26')], '기적', null), undefined);
});

test('KMDb 폴백도 감독이 다른 동명 작품을 고르지 않는다', () => {
  const doc = (DOCID, title, director, runtime) => ({ DOCID, title, repRlsDate: '20201126', runtime, nation: '대한민국', directors: { director: [{ directorNm: director }] } });
  const w = kobis('기적', 2020, { open: '20210915', rt: 116, dir: ['이장훈', 'LEE Janghoon'] });
  const list = [doc('A', '기적', '민병훈', '82'), doc('B', '기적', '이장훈', '117')];
  assert.equal(pickKmdbResult(list, '기적', 2020, w).DOCID, 'B');
  assert.equal(pickKmdbResult(list.slice(0, 1), '기적', 2020, w), null);
  assert.equal(pickKmdbResult(list, '기적', 2020), null, '감독을 모르면 동명 두 건을 가를 수 없다');
  assert.equal(pickKmdbResult([doc('C', '기적의 시간', '이장훈', '')], '기적', 2020, w), null);
});

test('위키백과 폴백은 제목·연도와 알려진 감독이 모두 맞는 문서만 쓴다', () => {
  const w = kobis('기적', 2020, { open: '20210915', dir: ['이장훈', 'LEE Janghoon'] });
  assert.equal(judgeWikipedia(w, { title: '기적 (2021년 영화)', extract: '《기적》은 2021년 개봉한 영화이다. 이장훈 감독이 연출했다.' }).ok, true);
  assert.equal(judgeWikipedia(w, { title: '기적 (영화)', extract: '《기적》은 2020년 개봉한 영화이다. 민병훈 감독이 연출했다.' }).ok, false);
  assert.equal(judgeWikipedia(w, { title: '기적 (영화)', extract: '《기적》은 1955년 영화이다. 이장훈.' }).reason, '연도 다름');
  assert.equal(judgeWikipedia(w, { title: '기적의 시간', extract: '2020년 영화. 이장훈 감독.' }).ok, false);
});

test('KOBIS 상세 조회: 키·kobis id 가 없으면 부르지 않고, 오류는 삼키지 않는다', async () => {
  let n = 0;
  const reply = (body) => async () => { n++; return { ok: true, json: async () => body }; };
  assert.equal(await fetchKobisInfo('kobis-1', { key: '', fetchImpl: reply({}) }), null);
  assert.equal(await fetchKobisInfo('the-host-2006', { key: 'k', fetchImpl: reply({}) }), null);
  assert.equal(n, 0);
  assert.equal((await fetchKobisInfo('kobis-1', { key: 'k', fetchImpl: reply({ movieInfoResult: { movieInfo: { movieNm: '가' } } }) })).movieNm, '가');
  await assert.rejects(() => fetchKobisInfo('kobis-1', { key: 'k', fetchImpl: reply({ faultInfo: { errorCode: '320011' } }) }), /KOBIS 오류/);
});

test('제목·연도가 같은 다른 작품은 캐시 키를 나누고, 비운 항목은 다음 실행에서 다시 찾는다', () => {
  const works = { '둥지:2020': { id: 'kobis-20202365' } };
  assert.equal(cacheKey(works, { id: 'kobis-20202365', title: '둥지', year: 2020 }), '둥지:2020');
  assert.equal(cacheKey(works, { id: 'kobis-20202488', title: '둥지', year: 2020 }), '둥지:2020:kobis-20202488');
  const miss = { poster: '', schema: 2, tried_tv: true, checked_at: new Date().toISOString() };
  assert.equal(needsLookup(miss), false);
  assert.equal(needsLookup({ ...miss, recheck: true }), true);
});
