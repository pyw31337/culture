import fs from 'fs';
import path from 'path';
import * as cheerio from 'cheerio';
import { atomicWriteJson } from './utils/scraper-utils';

export interface Performance {
    id: string;
    title: string;
    image: string;
    date: string;
    venue: string;
    link: string;
    region: string;
    genre: string;
    league?: string;
    address?: string;
    lat?: number;
    lng?: number;
    homeTeam?: string;
    awayTeam?: string;
    homeTeamLogo?: string;
    awayTeamLogo?: string;
}

// 한국핸드볼연맹 일정 페이지는 기본 요청에 시즌 전체 일정(남/여)을 한 표로 내려준다.
// 2026-27 시즌부터 표에 '성별'·'라운드' 칸이 추가되면서 칸 순서 기반 파싱이 깨져
// 0건이 저장되던 문제가 있었다. 칸 순서 대신 클래스/링크로 칸을 찾는다.
const TARGET_URL = 'https://www.koreahandball.com/game/schedule_list.php';
const SITE_ORIGIN = 'https://www.koreahandball.com';
const OUTPUT_PATH = path.resolve(process.cwd(), 'src/data/handball.json');
const HANDBALL_POSTER = '/images/handball_poster.png';

const HANDBALL_LOGOS: Record<string, string> = {
    '두산': '/images/logos/handball/doosan_official.png',
    'SK호크스': '/images/logos/handball/sk_hawks_official.png',
    '하남시청': '/images/logos/handball/hanam_official.png',
    '상무 피닉스': '/images/logos/handball/sangmu_official.png',
    '상무': '/images/logos/handball/sangmu_official.png',
    '인천도시공사': '/images/logos/handball/incheon_official.png',
    '충남도청': '/images/logos/handball/chungnam_official.png',
    '대구광역시청': '/images/logos/handball/daegu_official.png',
    '경남개발공사': '/images/logos/handball/gyeongnam_official.png',
    '삼척시청': '/images/logos/handball/samcheok_official.png',
    '서울시청': '/images/logos/handball/seoul_official.png',
    '광주도시공사': '/images/logos/handball/gwangju_official.png',
    '부산시설공단': '/images/logos/handball/busan_official.png',
    '인천광역시청': '/images/logos/handball/incheon_women_official.png',
    'SK슈가글라이더즈': '/images/logos/handball/SK슈가글라이더즈.png',
};

// 연맹 표기 → 사이트 장소 사전 표기
const VENUE_MAP: Record<string, string> = {
    'SK핸드볼경기장': '티켓링크 라이브 아레나(핸드볼경기장)',
    '티켓링크 라이브 아레나(핸드볼경기장)': '티켓링크 라이브 아레나(핸드볼경기장)',
    '인천선학체육관': '인천선학체육관',
    '부산 기장체육관': '부산 기장체육관',
    '기장체육관': '부산 기장체육관',
    '광주 빛고을체육관': '광주 빛고을체육관',
    '빛고을체육관': '광주 빛고을체육관',
    '여수 진남체육관': '여수진남체육관',
    '광명 시민체육관': '광명시민체육관',
    '광명체육관': '광명시민체육관',
    '삼척 시민체육관': '삼척시민체육관',
    '충남 보령종합체육관': '보령종합체육관',
    '남동체육관': '인천남동체육관',
    '수원체육관': '수원실내체육관',
    '청주대석우문화체육관': '청주대학교석우문화체육관',
};

// 경기장 좌표·주소. 장소 사전에 없거나 좌표가 빠진 곳 때문에 경기가 지도/목록에서 빠지지 않게 한다.
// 출처: src/data/venues.json(기존 사전), 보령·여수·광명은 카카오 로컬 키워드 검색(2026-12-17 조회).
const VENUE_GEO: Record<string, { address: string; lat: number; lng: number }> = {
    '티켓링크 라이브 아레나(핸드볼경기장)': { address: '서울 송파구 올림픽로 424', lat: 37.521785, lng: 127.11652 },
    '인천선학체육관': { address: '인천 연수구 경원대로 526', lat: 37.4296175, lng: 126.7034866 },
    '삼척시민체육관': { address: '강원 삼척시 뒷나루길 153', lat: 37.4593991, lng: 129.1737175 },
    '보령종합체육관': { address: '충남 보령시 남포면 보령남로 339', lat: 36.3150350431938, lng: 126.603803543699 },
    '여수진남체육관': { address: '전남광주통합특별시 여수시 진남체육관길 74', lat: 34.762725714184306, lng: 127.72575334032385 },
    '광명시민체육관': { address: '경기 광명시 오리로 703', lat: 37.46341488696885, lng: 126.87081290343576 },
};

function getKstTodayStart() {
    const formatter = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' });
    const [year, month, day] = formatter.format(new Date()).split('-').map(Number);
    return new Date(Date.UTC(year, month - 1, day));
}

function getScheduleDate(value: string) {
    const match = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!match) return null;
    return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
}

function isUpcomingOrToday(value: string) {
    const scheduleDate = getScheduleDate(value);
    if (!scheduleDate) return false;
    return scheduleDate >= getKstTodayStart();
}

function slugify(text: string) {
    return text.replace(/[^a-zA-Z0-9가-힣]/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '');
}

export function classifyRegion(venue: string): string {
    if (!venue) return 'etc';
    if (venue.includes('서울') || venue.includes('핸드볼경기장') || venue.includes('티켓링크')) return 'seoul';
    if (venue.includes('인천') || venue.includes('선학') || venue.includes('남동')) return 'incheon';
    if (venue.includes('광명') || venue.includes('수원') || venue.includes('하남')) return 'gyeonggi';
    if (venue.includes('부산') || venue.includes('기장')) return 'busan';
    if (venue.includes('대구')) return 'daegu';
    if (venue.includes('광주') || venue.includes('빛고을')) return 'gwangju';
    if (venue.includes('여수') || venue.includes('진남')) return 'jeonnam';
    if (venue.includes('삼척')) return 'gangwon';
    if (venue.includes('보령') || venue.includes('충남')) return 'chungnam';
    if (venue.includes('청주') || venue.includes('충북')) return 'chungbuk';
    return 'etc';
}

function absoluteUrl(src: string | undefined) {
    if (!src) return '';
    if (/^https?:\/\//.test(src)) return src;
    return SITE_ORIGIN + (src.startsWith('/') ? src : '/' + src);
}

export function parseHandballSchedule(html: string): Performance[] {
    const $ = cheerio.load(html);
    const rows = $('.record_table.pc_only table tbody tr').toArray();
    const results: Performance[] = [];
    const seen = new Set<string>();
    let currentDate = '';

    for (const tr of rows) {
        const $tr = $(tr);
        const cells = $tr.children('td').toArray();
        if (cells.length === 0) continue;

        const dateMatch = $(cells[0]).text().trim().match(/(\d{4})\.(\d{2})\.(\d{2})/);
        const offset = dateMatch ? 1 : 0;
        if (dateMatch) currentDate = dateMatch[1] + '-' + dateMatch[2] + '-' + dateMatch[3];
        if (!currentDate) continue;

        const timeText = $(cells[offset]).text().trim();
        const time = /^\d{1,2}:\d{2}$/.test(timeText) ? timeText : '00:00';
        const genderText = $(cells[offset + 1]).text().trim();
        const league = genderText === '여' ? 'H리그 여자부' : genderText === '남' ? 'H리그 남자부' : 'H리그';

        const content = $tr.find('td.game_score').first();
        const homeTeam = content.find('.team.home .name').text().trim();
        const awayTeam = content.find('.team.away .name').text().trim();
        if (!homeTeam || !awayTeam) continue;

        const venueRaw = $tr.find('a[href*="stadium.php"]').first().text().trim();
        const venue = VENUE_MAP[venueRaw] || venueRaw;
        const homeTeamLogo = HANDBALL_LOGOS[homeTeam] || absoluteUrl(content.find('.team.home img').attr('src'));
        const awayTeamLogo = HANDBALL_LOGOS[awayTeam] || absoluteUrl(content.find('.team.away img').attr('src'));

        const detailHref = content.find('a.score[href*="match_seq"]').attr('href');
        const link = detailHref ? SITE_ORIGIN + '/game/' + detailHref.replace(/^\.?\//, '') : TARGET_URL;

        const title = homeTeam + ' vs ' + awayTeam;
        const id = 'handball_' + currentDate.replace(/-/g, '') + '_' + slugify(title);
        if (seen.has(id)) continue;
        seen.add(id);

        results.push({
            id,
            title,
            image: HANDBALL_POSTER,
            date: currentDate + ' ' + time,
            venue,
            link,
            region: classifyRegion(venue),
            ...(VENUE_GEO[venue] || {}),
            genre: 'handball',
            league,
            homeTeam,
            awayTeam,
            homeTeamLogo,
            awayTeamLogo,
        });
    }
    return results;
}

async function scrapeHandball() {
    console.log('Starting Korea Handball Scraper (static HTML)...');
    const response = await fetch(TARGET_URL, {
        headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36' },
        signal: AbortSignal.timeout(60000),
    });
    if (!response.ok) throw new Error('Handball schedule HTTP ' + response.status);
    const html = await response.text();
    const performances = parseHandballSchedule(html);
    const finalData = performances.filter((p) => process.env.SCRAPE_KEEP_PAST_SPORTS === '1' || isUpcomingOrToday(p.date));

    console.log('Total matches collected: ' + performances.length);
    console.log('Upcoming/current matches retained: ' + finalData.length);

    // 표 구조가 또 바뀌어 0건이 되면 기존 파일을 비우지 않는다(비시즌과 파싱 실패를 구분).
    if (performances.length === 0) {
        const hasRows = /record_table/.test(html);
        console.warn('No handball rows parsed' + (hasRows ? ' although the schedule table exists — parser may be outdated.' : '.') + ' Keeping the previous file.');
        if (hasRows && fs.existsSync(OUTPUT_PATH)) {
            process.exitCode = 1;
            return;
        }
    }
    if (performances.length > 0 && finalData.length === 0) {
        console.log('No upcoming handball matches remain (offseason). Writing an empty seasonal file.');
    }
    atomicWriteJson(OUTPUT_PATH, finalData);
    console.log('Saved to ' + OUTPUT_PATH);
}

if (process.argv[1] && /scrape-handball\.ts$/.test(process.argv[1])) {
    scrapeHandball().catch((err) => {
        console.error(err);
        process.exit(1);
    });
}
