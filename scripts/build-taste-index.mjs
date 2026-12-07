// 취향 분석·맞춤 추천용 공연·전시 색인 — public/data/taste-index.json
// 좋아요한 것들의 공통점(장르·지역·요금대·실내/야외·평일/주말·관람연령)을 브라우저에서
// 바로 계산할 수 있게, 목록 카드에 필요한 만큼만 압축해 둔다.
// 사용: node scripts/build-taste-index.mjs  (build 스크립트가 매번 새로 만든다)
import { readFile, writeFile } from 'node:fs/promises';

const SRC = 'public/data/performances.json';
const OUT = 'public/data/taste-index.json';

const GENRES = [
  ['class', '문화 강좌 · 클래스'], ['museum', '미술관 · 박물관'], ['classic_tradition', '클래식 · 국악'],
  ['activity', '액티비티 · 체험'], ['musical', '뮤지컬'], ['concert', '콘서트'], ['exhibition', '전시'],
  ['play', '연극'], ['tourism', '관광 · 여행'], ['basketball', '농구'], ['volleyball', '배구'],
  ['movie', '영화'], ['etc', '기타'],
];
const GENRE_INDEX = new Map(GENRES.map(([id], i) => [id, i]));
const REGIONS = [
  ['seoul', '서울'], ['gyeonggi', '경기'], ['busan', '부산'], ['jeju', '제주'], ['daegu', '대구'],
  ['incheon', '인천'], ['gyeongnam', '경남'], ['gyeongbuk', '경북'], ['gangwon', '강원'],
  ['chungnam', '충남'], ['daejeon', '대전'], ['chungbuk', '충북'], ['jeonbuk', '전북'],
  ['jeonnam', '전남'], ['gwangju', '광주'], ['ulsan', '울산'], ['sejong', '세종'], ['전국', '전국'],
];
const REGION_INDEX = new Map(REGIONS.map(([id], i) => [id, i]));
const PRICE = ['무료', '1만원 이하', '1~3만원', '3~5만원', '5만원 이상'];
const INDOOR = ['실내', '야외 · 야외형', '알 수 없음'];
const TIME = ['요일 무관 · 상시', '주말 · 휴일', '평일', '알 수 없음'];
const AGE = ['전체 관람가', '유아 동반', '12세 이하 관람가', '15세 관람가', '청소년·성인', '알 수 없음'];

const OUTDOOR_GENRES = new Set(['tourism', 'activity']);
const OUTDOOR_WORDS = /야외|공원|한강|해변|바다|숲|캠핑|축제|야시장|플리마켓|정원|수영장|워터|스키|트레킹|둘레길/;
const INDOOR_WORDS = /극장|홀|아트센터|미술관|박물관|갤러리|센터|스튜디오|전시관|도서관|공연장|시네마|영화관/;

function priceBand(price) {
  const s = String(price || '');
  if (!s.trim() || s.includes('무료') || /^0원?$/.test(s.trim())) return 0;
  const nums = [...s.matchAll(/([0-9][0-9,]*)\s*원/g)].map((m) => Number(m[1].replace(/,/g, '')));
  if (!nums.length) return 2;
  const min = Math.min(...nums.filter((n) => n > 0));
  if (!Number.isFinite(min)) return 2;
  if (min <= 10000) return 1;
  if (min <= 30000) return 2;
  if (min <= 50000) return 3;
  return 4;
}

function indoorBand(item) {
  const text = `${item.genre || ''} ${item.venue || ''} ${item.title || ''} ${(item.description || '').slice(0, 120)}`;
  if (OUTDOOR_WORDS.test(text) || OUTDOOR_GENRES.has(item.genre)) return 1;
  if (INDOOR_WORDS.test(text)) return 0;
  return 2;
}

function timeBand(date) {
  const s = String(date || '');
  if (/주말|매주\s*[토일]|\(토\)|\(일\)|휴일/.test(s) && !/\(월\)/.test(s)) return 1;
  if (/평일|매주\s*[월화수목금]/.test(s) && !/\(토\)|\(일\)/.test(s)) return 2;
  if (/상시|매일|연중|~\s*\d/.test(s)) return 0;
  return 3;
}

function ageBand(age) {
  const s = String(age || '');
  if (!s.trim()) return 5;
  if (/전체|모두/.test(s)) return 0;
  if (/36개월|미취학|유아|아동/.test(s)) return 1;
  if (/7세|8세|9세|10세|11세|12세/.test(s)) return 2;
  if (/13세|14세|15세|16세|17세/.test(s)) return 3;
  if (/18세|19세|청소년관람불가|성인/.test(s)) return 4;
  return 5;
}

function thumbOf(item) {
  const img = item.image || item.poster || item.posterUrl || '';
  return img ? String(img).replace(/^\/culture/, '') : '';
}

const raw = JSON.parse(await readFile(SRC, 'utf8'));
const list = Array.isArray(raw) ? raw : raw.performances || [];
const items = [];
for (const it of list) {
  const id = it.id ? String(it.id) : '';
  if (!id) continue;
  const g = GENRE_INDEX.get(it.genre);
  items.push([
    id,
    String(it.title || '').slice(0, 90),
    g == null ? GENRES.length : g,
    REGION_INDEX.has(it.region) ? REGION_INDEX.get(it.region) : REGIONS.length,
    priceBand(it.price),
    indoorBand(it),
    timeBand(it.date),
    ageBand(it.ageRating || it.age),
    thumbOf(it),
    String(it.venue || '').slice(0, 40),
  ]);
}

const data = {
  v: 1,
  generatedAt: new Date().toISOString(),
  genres: GENRES.map(([, n]) => n),
  regions: REGIONS.map(([, n]) => n),
  prices: PRICE,
  indoor: INDOOR,
  time: TIME,
  age: AGE,
  items,
};
await writeFile(OUT, JSON.stringify(data));
console.log(`taste-index: ${items.length}건 → ${OUT} (${(JSON.stringify(data).length / 1024).toFixed(0)}KB)`);
