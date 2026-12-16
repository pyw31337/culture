import test from 'node:test';
import assert from 'node:assert/strict';
import { getBookingAction, normalizeBookingUrl, getOfficialBookingLinks } from '../src/lib/booking-action';
import { getGenreNavigationItems } from '../src/lib/genre-availability';
import { parseHandballSchedule } from '../scripts/scrape-handball';
import type { Performance } from '../src/types';

const perf = (over: Partial<Performance>): Performance => ({ id: 'x', title: '레베카', date: '2026.12.20', venue: 'A', image: '', link: '', region: 'seoul', genre: 'musical', ...over } as Performance);

test('old interpark GoodsInfo URL becomes the current goods URL', () => {
    assert.equal(normalizeBookingUrl('http://ticket.interpark.com/Ticket/Goods/GoodsInfo.asp?GoodsCode=26016909'), 'https://tickets.interpark.com/goods/26016909');
});

test('http ticketlink is upgraded to https, unknown hosts are left alone', () => {
    assert.equal(normalizeBookingUrl('http://www.ticketlink.co.kr/product/67258'), 'https://www.ticketlink.co.kr/product/67258');
    assert.equal(normalizeBookingUrl('http://www.example-hall.or.kr/x'), 'http://www.example-hall.or.kr/x');
});

test('closed umclass domain yields no direct link (falls back to search)', () => {
    const action = getBookingAction(perf({ source: 'umclass', genre: 'class', link: 'https://www.umclass.com/classInfo/1' }));
    assert.equal(action?.kind, 'search');
});

test('KOPIS item prefers the official booking site over the KOPIS DB page', () => {
    const action = getBookingAction(perf({ source: 'kopis', link: 'https://www.kopis.or.kr/por/db/pblprfr/pblprfrView.do?mt20Id=PF1', bookingLinks: [{ name: '인터파크', url: 'http://ticket.interpark.com/Ticket/Goods/GoodsInfo.asp?GoodsCode=1' }] }));
    assert.deepEqual(action, { url: 'https://tickets.interpark.com/goods/1', label: '예매하러 가기', kind: 'booking' });
});

test('official info sources are labelled as official pages, movies as showtime search', () => {
    assert.equal(getBookingAction(perf({ source: 'coex', genre: 'exhibition', link: 'https://www.coex.co.kr/exhibitions/a' }))?.kind, 'official');
    assert.equal(getBookingAction(perf({ source: 'movie', genre: 'movie' }))?.label, '상영시간표 찾아보기');
});

test('official booking list removes duplicates after normalization', () => {
    const links = getOfficialBookingLinks({ bookingLinks: [{ name: 'A', url: 'http://www.ticketlink.co.kr/p/1' }, { name: 'B', url: 'https://www.ticketlink.co.kr/p/1' }] });
    assert.equal(links.length, 1);
});

test('every sport stays visible as 비시즌 when it has no games', () => {
    const items = getGenreNavigationItems({ musical: 3, basketball: 2 });
    const byId = Object.fromEntries(items.map((i) => [i.id, i]));
    for (const id of ['baseball', 'soccer', 'volleyball', 'handball']) {
        assert.equal(byId[id]?.disabled, true, id);
        assert.match(byId[id].label, /\(비시즌\)$/);
    }
    assert.equal(byId.basketball.disabled, undefined);
    assert.match(byId.movie.label, /\(준비 중\)$/);
});

test('handball parser reads the 2026-27 table layout (date/time/gender/round/score/broadcast/venue)', () => {
    const html = '<div class="record_table pc_only"><table><tbody>'
        + '<tr><td rowspan="2">2027.01.08 (금)</td><td>14:00</td><td>여</td><td>1R</td><td class="game_score"><div class="team home"><span class="name">SK슈가글라이더즈</span></div><a href="javascript:void(0);" class="score">- : -</a><div class="team away"><img src="/static/images/logo_api/logo_w_3.png"><span class="name">삼척시청</span></div></td><td>MAXPORTS</td><td><a href="./stadium.php">충남 보령종합체육관</a></td><td></td></tr>'
        + '<tr><td>16:00</td><td>남</td><td>1R</td><td class="game_score"><div class="team home"><span class="name">두산</span></div><a href="detail.php?match_seq=5510" class="score">1 : 2</a><div class="team away"><span class="name">SK호크스</span></div></td><td>MAXPORTS</td><td><a href="./stadium.php">티켓링크 라이브 아레나(핸드볼경기장)</a></td><td></td></tr>'
        + '</tbody></table></div>';
    const rows = parseHandballSchedule(html);
    assert.equal(rows.length, 2);
    assert.equal(rows[0].date, '2027-01-08 14:00');
    assert.equal(rows[0].venue, '보령종합체육관');
    assert.equal(rows[0].region, 'chungnam');
    assert.equal(rows[0].league, 'H리그 여자부');
    assert.equal(rows[1].date, '2027-01-08 16:00');
    assert.equal(rows[1].region, 'seoul');
    assert.equal(rows[1].link, 'https://www.koreahandball.com/game/detail.php?match_seq=5510');
});
