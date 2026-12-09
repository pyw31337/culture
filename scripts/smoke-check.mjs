#!/usr/bin/env node
/**
 * 컬처플로우 기본 동작 스모크 검사 (재발 방지용)
 *
 * 실제 브라우저(Playwright Chromium)로 아래 세 가지를 확인한다.
 *   ① 달력 일간뷰: 이전/다음 날짜 버튼이 다른 요소에 가려지지 않고,
 *      실제 클릭으로 날짜가 하루씩 이동하는지
 *   ② 달력 → 마이페이지 → 영화(/movie)로 이동한 뒤 세로 스크롤이 되는지
 *   ③ 마이페이지 맨 아래 내용이 하단 탭(과 떠 있는 검색 버튼)에 가리지 않는지,
 *      콘솔/페이지 에러가 0건인지
 *
 * 사용법
 *   node scripts/smoke-check.mjs                       # 라이브 사이트 검사
 *   node scripts/smoke-check.mjs --base http://localhost:3000
 *   node scripts/smoke-check.mjs --viewports 320,390,768,1440 --shots ./smoke-shots
 *   node scripts/smoke-check.mjs --headed              # 화면을 보며 확인
 *
 * 실패가 하나라도 있으면 종료 코드 1로 끝난다.
 */
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const argValue = (name, fallback) => {
    const i = args.indexOf(`--${name}`);
    return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};

const BASE = argValue('base', 'https://pyw31337.github.io/culture').replace(/\/$/, '');
const VIEWPORTS = argValue('viewports', '320,390,768,1440')
    .split(',')
    .map((v) => Number(v.trim()))
    .filter((v) => Number.isFinite(v) && v > 0);
const SHOTS = argValue('shots', path.join(process.cwd(), 'smoke-shots'));
const HEADED = args.includes('--headed');

fs.mkdirSync(SHOTS, { recursive: true });

const results = [];
const record = (viewport, check, ok, detail) => {
    results.push({ viewport, check, ok, detail });
    const mark = ok ? '  ✓' : '  ✗';
    console.log(`${mark} [${viewport}px] ${check}${detail ? ` — ${detail}` : ''}`);
};

const overlapArea = (a, b) => {
    if (!a || !b) return 0;
    const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
    const h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
    return w > 0 && h > 0 ? Math.round(w * h) : 0;
};

const rectOf = (selector) => `
  (() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, width: r.width, height: r.height };
  })()`;

const waitForApp = async (page) => {
    await page.waitForLoadState('domcontentloaded');
    // 좋아요·테마 등 클라이언트 상태가 붙을 시간을 준다.
    await page.waitForTimeout(1200);
};

const runCalendarDaily = async (page, viewport) => {
    await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await waitForApp(page);

    await page.getByRole('button', { name: '달력보기' }).first().click();
    await page.waitForSelector('[data-cf-cal-next]', { timeout: 15000 });
    await page.getByRole('button', { name: '일간', exact: true }).first().click();
    await page.waitForTimeout(600);

    const prevRect = await page.evaluate(rectOf('[data-cf-cal-prev]'));
    const nextRect = await page.evaluate(rectOf('[data-cf-cal-next]'));
    const dateRect = await page.evaluate(rectOf('[data-cf-cal-date]'));

    if (!prevRect || !nextRect || !dateRect) {
        record(viewport, '달력 일간뷰 이전/다음 버튼 존재', false, '버튼을 찾지 못함');
        return;
    }

    // ①-1 레이아웃: 버튼이 화면 안에 있고, 날짜 라벨과 겹치지 않는다.
    const inViewport = [prevRect, nextRect].every(
        (r) => r.width > 0 && r.height > 0 && r.x >= 0 && r.x + r.width <= viewport + 0.5
    );
    const hitsDate = overlapArea(prevRect, dateRect) + overlapArea(nextRect, dateRect);
    record(viewport, '이전/다음 버튼이 화면 안에 보임', inViewport, JSON.stringify({ prevRect, nextRect }));
    record(viewport, '이전/다음 버튼이 날짜 라벨과 겹치지 않음', hitsDate === 0, `겹침 ${hitsDate}px²`);

    // ①-2 실제 클릭 지점이 버튼 자신인지 (다른 알약·시트에 가려지지 않음)
    const hitTest = await page.evaluate(() => {
        const probe = (selector) => {
            const el = document.querySelector(selector);
            if (!el) return { ok: false, reason: 'missing' };
            const r = el.getBoundingClientRect();
            if (r.width === 0 || r.height === 0) return { ok: false, reason: 'zero-size' };
            const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
            const covered = Boolean(top && !(el === top || el.contains(top)));
            return { ok: !covered, coveredBy: covered ? (top?.closest('button')?.innerText || top?.tagName || '') : '' };
        };
        return { prev: probe('[data-cf-cal-prev]'), next: probe('[data-cf-cal-next]') };
    });
    record(viewport, '이전 버튼이 가려지지 않음', hitTest.prev.ok, hitTest.prev.coveredBy || '');
    record(viewport, '다음 버튼이 가려지지 않음', hitTest.next.ok, hitTest.next.coveredBy || '');

    // ①-3 클릭 → 날짜가 전날/다음날로 실제 이동
    const readDate = async () => (await page.locator('[data-cf-cal-date]').innerText()).replace(/\s+/g, ' ').trim();
    const startLabel = await readDate();
    await page.locator('[data-cf-cal-next]').click();
    await page.waitForTimeout(400);
    const afterNext = await readDate();
    await page.locator('[data-cf-cal-prev]').click();
    await page.waitForTimeout(400);
    const afterPrev = await readDate();
    await page.locator('[data-cf-cal-prev]').click();
    await page.waitForTimeout(400);
    const afterPrev2 = await readDate();

    record(viewport, '다음 날짜 버튼 클릭으로 날짜 변경', afterNext !== startLabel, `${startLabel} → ${afterNext}`);
    record(viewport, '이전 날짜 버튼 클릭으로 날짜 변경', afterPrev !== afterNext && afterPrev2 !== afterPrev, `${afterNext} → ${afterPrev} → ${afterPrev2}`);

    await page.screenshot({ path: path.join(SHOTS, `calendar-daily-${viewport}.png`) });

    // 달력 닫기 (다음 단계를 위해)
    await page.getByRole('button', { name: '달력 닫기' }).first().click();
    await page.waitForSelector('[data-cf-cal-next]', { state: 'detached', timeout: 10000 }).catch(() => { });
};

const gotoSidebar = async (page) => {
    const mypage = page.locator('nav button').filter({ hasText: /^(마이페이지|로그인)$/ }).first();
    await mypage.click();
    await page.waitForURL(/\/mypage/, { timeout: 20000 });
    await page.waitForSelector('.myp-shell', { timeout: 20000 });
    await page.waitForTimeout(1200);
};

const runMyPageBottom = async (page, viewport) => {
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForTimeout(900);

    const info = await page.evaluate(() => {
        const nav = document.querySelector('nav');
        const navRect = nav ? nav.getBoundingClientRect() : null;
        const searchBtn = [...document.querySelectorAll('nav button')].find((b) => {
            const r = b.getBoundingClientRect();
            return r.width >= 60 && r.width <= 76 && Math.abs(r.top + r.height / 2 - (navRect ? navRect.top : 0)) < 60;
        });
        const searchRect = searchBtn ? searchBtn.getBoundingClientRect() : null;

        // .myp 안에서 실제 글자나 이미지를 가진 가장 아래 요소를 찾는다.
        const nodes = [...document.querySelectorAll('.myp *')].filter((el) => {
            const r = el.getBoundingClientRect();
            if (r.width === 0 || r.height === 0) return false;
            const style = getComputedStyle(el);
            if (style.visibility === 'hidden' || style.display === 'none') return false;
            return el.childElementCount === 0 && (el.textContent || '').trim().length > 0;
        });
        const last = nodes.sort((a, b) => b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom)[0];
        const lastRect = last ? last.getBoundingClientRect() : null;
        const box = (r) => (r ? { x: r.x, y: r.y, width: r.width, height: r.height } : null);

        return {
            scrollY: Math.round(window.scrollY),
            maxScroll: Math.round(document.documentElement.scrollHeight - window.innerHeight),
            atBottom: Math.round(window.scrollY) >= Math.round(document.documentElement.scrollHeight - window.innerHeight) - 2,
            navRect: box(navRect),
            searchRect: box(searchRect),
            lastText: last ? (last.textContent || '').trim().slice(0, 60) : '',
            lastRect: box(lastRect),
        };
    });

    await page.screenshot({ path: path.join(SHOTS, `mypage-bottom-${viewport}.png`) });

    if (!info.navRect || !info.lastRect) {
        record(viewport, '마이페이지 하단 내용이 내비게이션에 가리지 않음', false, '요소를 찾지 못함');
        return;
    }
    const gap = Math.round(info.navRect.y - (info.lastRect.y + info.lastRect.height));
    const navHit = overlapArea(info.lastRect, info.navRect);
    const searchHit = overlapArea(info.lastRect, info.searchRect);
    record(
        viewport,
        '마이페이지 하단 내용이 하단 탭에 가리지 않음',
        info.atBottom && gap >= 16 && navHit === 0,
        `마지막 "${info.lastText}" / 탭까지 ${gap}px`
    );
    record(viewport, '마이페이지 하단 내용이 떠 있는 검색 버튼에 가리지 않음', searchHit === 0, `겹침 ${searchHit}px²`);
};

const runMovieScroll = async (page, viewport) => {
    // ② 달력 → 마이페이지 → 카테고리 시트 → 영화 (클라이언트 라우팅 경로 그대로)
    await page.locator('nav button').filter({ hasText: '카테고리' }).first().click();
    await page.waitForTimeout(900);
    const movieButton = page
        .locator('button, a')
        .filter({ hasText: /^영화(\s|$)/ })
        .first();
    await movieButton.click({ timeout: 15000 });
    await page.waitForURL(/\/movie/, { timeout: 20000 });
    await page.waitForTimeout(2000);

    const scroll = await page.evaluate(() => {
        const before = window.scrollY;
        window.scrollBy(0, 600);
        const after = window.scrollY;
        return {
            before,
            after,
            bodyOverflow: getComputedStyle(document.body).overflow,
            bodyPosition: getComputedStyle(document.body).position,
            htmlOverflow: getComputedStyle(document.documentElement).overflow,
        };
    });
    await page.screenshot({ path: path.join(SHOTS, `movie-${viewport}.png`) });
    record(
        viewport,
        '달력→마이페이지→영화 이동 후 세로 스크롤',
        scroll.after > 300,
        `scrollY ${scroll.before} → ${scroll.after} (body ${scroll.bodyOverflow}, ${scroll.bodyPosition}, html ${scroll.htmlOverflow})`
    );
};

const run = async () => {
    const browser = await chromium.launch({
        headless: !HEADED,
        args: ['--disable-dev-shm-usage', '--no-sandbox'],
    });

    for (const viewport of VIEWPORTS) {
        const context = await browser.newContext({ viewport: { width: viewport, height: 900 } });
        const page = await context.newPage();
        const errors = [];
        page.on('console', (msg) => {
            if (msg.type() === 'error') errors.push(`console: ${msg.text().slice(0, 200)}`);
        });
        page.on('pageerror', (err) => errors.push(`pageerror: ${String(err).slice(0, 200)}`));

        try {
            await runCalendarDaily(page, viewport);
            await gotoSidebar(page);
            await runMyPageBottom(page, viewport);
            await runMovieScroll(page, viewport);
        } catch (error) {
            record(viewport, '검사 수행', false, String(error).slice(0, 300));
        }

        const relevantErrors = errors.filter((e) => !/favicon|ERR_BLOCKED|net::ERR_/i.test(e));
        record(viewport, '콘솔/페이지 에러 0건', relevantErrors.length === 0, relevantErrors.slice(0, 3).join(' | '));

        await context.close();
    }

    await browser.close();

    const failed = results.filter((r) => !r.ok);
    const summary = {
        base: BASE,
        viewports: VIEWPORTS,
        shots: SHOTS,
        total: results.length,
        failed: failed.length,
        failures: failed,
        results,
    };
    fs.writeFileSync(path.join(SHOTS, 'smoke-report.json'), JSON.stringify(summary, null, 2));
    console.log(`\n${results.length - failed.length}/${results.length} 통과 · 스크린샷 ${SHOTS} · 리포트 ${path.join(SHOTS, 'smoke-report.json')}`);
    if (failed.length > 0) {
        console.error('\n실패 항목:');
        failed.forEach((f) => console.error(` - [${f.viewport}px] ${f.check}: ${f.detail}`));
        process.exit(1);
    }
};

run().catch((error) => {
    console.error(error);
    process.exit(1);
});
