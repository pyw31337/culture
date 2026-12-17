/**
 * UI rule: text must never leave its box.
 * Opens list pages and the detail modal of the items with the longest unbroken tokens
 * (URLs, codes) and fails when any text node extends past its containing box.
 * Boxes that clip on purpose (overflow hidden/auto/scroll, e.g. truncate or carousels) are fine.
 *
 *   npm run dev -- -p 3111   (or serve out/)
 *   node scripts/audit-text-overflow.cjs [baseUrl=http://localhost:3111] [widths=1280,390]
 */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const BASE = (process.argv[2] || 'http://localhost:3111').replace(/\/+$/, '');
const WIDTHS = (process.argv[3] || '1280,390').split(',').map(Number);
const PAGES = ['/', '/volleyball/', '/basketball/', '/musical/', '/concert/', '/theater/', '/exhibition/', '/map/', '/calendar/'];
const TEXT_FIELDS = ['bookingNotice', 'description', 'title', 'venue', 'address', 'price', 'ageRating', 'runningTime', 'notice', 'ageDetail'];

function pickItems(perGenre = 3) {
    const data = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'public', 'data', 'performances.json'), 'utf8'));
    const items = Array.isArray(data) ? data : data.items || [];
    const longest = (p) => Math.max(0, ...TEXT_FIELDS.flatMap((k) => (typeof p[k] === 'string' ? p[k].split(/\s+/).map((t) => t.length) : [])));
    const byGenre = new Map();
    for (const p of items) byGenre.set(p.genre, [...(byGenre.get(p.genre) || []), p]);
    return [...byGenre.values()].flatMap((list) => list.sort((a, b) => longest(b) - longest(a)).slice(0, perGenre).map((p) => p.id));
}

function findOverflow() {
    const bad = [];
    const seen = new Set();
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
        const node = walker.currentNode;
        if (!node.textContent.trim()) continue;
        const el = node.parentElement;
        if (!el || ['SCRIPT', 'STYLE', 'NOSCRIPT'].includes(el.tagName)) continue;
        let box = el;
        while (box && getComputedStyle(box).display === 'inline') box = box.parentElement;
        if (!box) continue;
        const cs = getComputedStyle(box);
        if (/(hidden|auto|scroll|clip)/.test(cs.overflowX) || cs.visibility === 'hidden') continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        const rr = range.getBoundingClientRect();
        if (!rr.width) continue;
        const br = box.getBoundingClientRect();
        if ((rr.right > br.right + 1.5 || rr.left < br.left - 1.5) && !seen.has(box)) {
            seen.add(box);
            bad.push(`${box.tagName}.${String(box.className).slice(0, 70)} "${node.textContent.trim().slice(0, 40)}" +${Math.round(rr.right - br.right)}px`);
        }
    }
    return bad.slice(0, 8);
}

(async () => {
    const targets = [...PAGES, ...pickItems()];
    const browser = await chromium.launch();
    const failures = [];
    for (const width of WIDTHS) {
        const page = await browser.newPage({ viewport: { width, height: 900 } });
        for (const target of targets) {
            const url = target.startsWith('/') ? `${BASE}${target}` : `${BASE}/#p=${encodeURIComponent(target)}`;
            await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => {});
            await page.waitForTimeout(2500);
            const bad = await page.evaluate(findOverflow);
            if (bad.length) failures.push({ width, target, bad });
        }
        await page.close();
    }
    await browser.close();
    console.log(`[text-overflow] checked ${targets.length} targets x ${WIDTHS.length} widths, failures: ${failures.length}`);
    failures.forEach((f) => console.log(JSON.stringify(f)));
    process.exit(failures.length ? 1 : 0);
})();
