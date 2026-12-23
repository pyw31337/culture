
const puppeteer = require('puppeteer');
const fs = require('fs');
const path = require('path');

const TARGET_URL = 'https://www.myrealtrip.com/search?tab=tour&q=%EB%A7%88%EB%A6%AC%ED%8A%B8%ED%82%A4%EC%A6%88';
const OUTPUT_FILE = path.join(__dirname, '../src/data/myrealtrip-kids.json');

function atomicWriteJson(filePath, data) {
    const tempPath = `${filePath}.${process.pid}.tmp`;
    fs.writeFileSync(tempPath, `${JSON.stringify(data, null, 2)}\n`);
    fs.renameSync(tempPath, filePath);
}

// Mobile UA for potentially lighter pages, but Desktop is probably safer for MyRealTrip structure which looks complex
// User's selectors look like Desktop structure.
const USER_AGENT = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

function slugify(text) {
    return text
        .replace(/[^a-zA-Z0-9가-힣]/g, '_')
        .replace(/_+/g, '_')
        .replace(/^_|_$/g, '');
}

function isChallengeTitle(title) {
    return /잠시만 기다리십시오|Just a moment|Attention Required|보안 확인/i.test(String(title || ''));
}

function readExisting() {
    try {
        const data = JSON.parse(fs.readFileSync(OUTPUT_FILE, 'utf8'));
        return Array.isArray(data) ? data.filter((item) => item && item.link) : [];
    } catch {
        return [];
    }
}

// 목록 링크가 먼저, 그다음 지난 데이터에만 있는 링크(중복 제거, 순서 유지).
function mergeLinks(listLinks, previousLinks) {
    return Array.from(new Set([...listLinks, ...previousLinks].filter(Boolean)));
}

function dedupeById(items) {
    const seen = new Set();
    return items.filter((item) => {
        const key = item.link || item.id;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
    });
}

// 검색 결과는 12개씩 무한 스크롤로 더 불러온다(2026-12 이후 per=200·분류 파라미터 무시).
// '전체 상품' 제목 아래 카드 중 분류가 '키즈'인 것만 고른다(위쪽 추천·다른 분류 제외).
async function collectListLinks(page) {
    const read = () => page.evaluate(() => {
        const header = Array.from(document.querySelectorAll('h2, h3')).find((h) => /전체 상품/.test(h.innerText || ''));
        const out = [];
        for (const a of document.querySelectorAll('a[href*="/products/"]')) {
            if (header && !(header.compareDocumentPosition(a) & Node.DOCUMENT_POSITION_FOLLOWING)) continue;
            const lines = (a.innerText || '').split('\n').map((s) => s.trim());
            const category = lines.find((s) => s.includes(' ∙ ')) || '';
            out.push({ href: a.href.split('?')[0], category });
        }
        return out;
    });
    let cards = await read();
    for (let round = 0, still = 0; round < 60 && still < 4; round++) {
        await page.evaluate(() => window.scrollBy(0, document.body.scrollHeight));
        await new Promise((r) => setTimeout(r, 1500));
        const next = await read();
        still = next.length > cards.length ? 0 : still + 1;
        cards = next;
    }
    return pickKidsLinks(cards);
}

// 국내 지역 이름(시·도, 시·군·구에서 '시/군/구'를 뗀 이름). 카드 앞쪽 지역 표기('도쿄 ∙ 키즈')로 해외 상품을 거른다.
const DOMESTIC_REGIONS = (() => {
    const set = new Set();
    try {
        const hierarchy = JSON.parse(fs.readFileSync(path.join(__dirname, '../src/data/korean_address_hierarchy.json'), 'utf8'));
        for (const [province, districts] of Object.entries(hierarchy)) {
            set.add(province);
            for (const district of districts) {
                const name = String(district).split(' ')[0];
                set.add(name);
                set.add(name.replace(/(시|군|구)$/, ''));
            }
        }
    } catch {
        // 지역 사전을 못 읽으면 지역 필터 없이 키즈 분류만 본다.
    }
    return set;
})();

function isDomesticRegion(label) {
    if (DOMESTIC_REGIONS.size === 0) return true;
    const name = String(label || '').trim();
    return DOMESTIC_REGIONS.has(name) || DOMESTIC_REGIONS.has(name.replace(/(특별시|광역시|특별자치시|특별자치도|도)$/, ''));
}

function pickKidsLinks(cards) {
    return Array.from(new Set(cards
        .filter((card) => {
            const m = String(card.category || '').match(/^(.*?)\s*∙\s*키즈\s*$/);
            return Boolean(m) && isDomesticRegion(m[1]);
        })
        .map((card) => card.href)));
}

// 목록을 제대로 받았으면 목록만, 막혔거나 지난번의 절반도 안 되면 지난 상품도 함께 새로 고친다.
function planLinks(listLinks, previousLinks) {
    const listOk = listLinks.length > 0 && listLinks.length >= previousLinks.length * 0.5;
    return listOk ? Array.from(new Set(listLinks)) : mergeLinks(listLinks, previousLinks);
}

module.exports = { isChallengeTitle, mergeLinks, dedupeById, pickKidsLinks, planLinks, isDomesticRegion, collectListLinks };

async function scrape() {
    console.log('launching browser...');
    let failed = false;
    const browser = await puppeteer.launch({
        headless: true,
        executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || undefined,
        args: ['--no-sandbox', '--disable-setuid-sandbox']
    });

    const existing = readExisting();
    const existingByLink = new Map(existing.map((item) => [item.link, item]));

    try {
        const page = await browser.newPage();
        await page.setUserAgent(USER_AGENT);
        await page.setViewport({ width: 1280, height: 800 });

        console.log(`Navigating to ${TARGET_URL}...`);
        await page.goto(TARGET_URL, { waitUntil: 'domcontentloaded', timeout: 20000 });

        // 목록은 스크롤해야 더 불러오므로, 링크 수가 늘지 않을 때까지 내린다.
        // 보안 확인(봇 확인) 화면이면 목록 없이 기존 상품만 새로 고친다.
        let listLinks = [];
        const title = await page.title().catch(() => '');
        if (isChallengeTitle(title)) {
            console.warn(`[myrealtrip] 검색 목록이 보안 확인 화면입니다 (${title}). 기존 상품만 새로 고칩니다.`);
        } else {
            await page.waitForSelector('a[href*="/products/"]', { timeout: 15000 }).catch(() => {});
            listLinks = await collectListLinks(page);
        }
        console.log(`Found ${listLinks.length} products in list.`);
        const links = planLinks(listLinks, existing.map((item) => item.link));
        const listSet = new Set(listLinks);
        console.log(`Refreshing ${links.length} products (${links.length - listLinks.length} from previous data).`);

        const results = [];
        // 이번에 못 읽은 상품은 지난 데이터 그대로 둔다(한 번의 실패로 상품이 사라지지 않게).
        const keepExisting = (url) => {
            const prev = existingByLink.get(url);
            if (!prev) return false;
            results.push(prev);
            return true;
        };
        const MAX_ITEMS = 500; // 키즈 분류 전체(2026-12 기준 약 330개)
        const collectedAt = new Date().toISOString();
        let gone = 0;
        let kept = 0;

        for (let i = 0; i < Math.min(links.length, MAX_ITEMS); i++) {
            const url = links[i];
            console.log(`[${i + 1}/${Math.min(links.length, MAX_ITEMS)}] Scraping ${url}...`);

            try {
                const pPage = await browser.newPage();
                await pPage.setUserAgent(USER_AGENT);
                const response = await pPage.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
                const status = response ? response.status() : 0;
                if (status === 404 || status === 410) {
                    // 판매가 끝나 사라진 상품은 목록에 없을 때만 뺀다.
                    await pPage.close();
                    if (!listSet.has(url)) { gone += 1; continue; }
                    if (keepExisting(url)) kept += 1;
                    continue;
                }
                if (isChallengeTitle(await pPage.title().catch(() => ''))) {
                    await pPage.close();
                    throw new Error('보안 확인 화면');
                }

                // Wait a bit for dynamic content
                await new Promise(r => setTimeout(r, 1000));

                const data = await pPage.evaluate(() => {
                    const getText = (sel) => document.querySelector(sel)?.innerText?.trim() || '';
                    const getSrc = (sel) => document.querySelector(sel)?.getAttribute('src') || '';

                    // User provided selectors
                    // Date: #USAGE_TIME > div > div > div > div > p
                    // Place: #USAGE_PLACE > div > div > div > p
                    // Price: #__next > main > div.css-1aij17q > div.css-9gwt02 > div > div > div > span
                    // Image: #__next > main > div.css-1aij17q > section > div.css-7h42y0 > div > div > div > div.swiper-slide.css-8wtcr7.swiper-slide-active > div > div > div > div > img

                    // Fallback selectors based on inspection
                    const dateText = getText('#USAGE_TIME > div > div > div > div > p') || getText('#USAGE_TIME p') || '상시/예약';
                    const placeText = getText('#USAGE_PLACE > div > div > div > p') || getText('#USAGE_PLACE p') || '장소 정보 없음';

                    // Price is tricky, looking for "원"
                    let priceText = '';

                    // Strategy 1: User's / Found Specific Class (Sticky Footer Price)
                    const robustPrice = document.querySelector('span.css-1z0ugyy');
                    if (robustPrice) {
                        priceText = robustPrice.innerText;
                    } else {
                        // Strategy 2: User's Specific Selector (Fallback)
                        const userSelector = document.querySelector('#__next > main > div[class*="css-"] > div[class*="css-"] > div > div > div > span'); // Slightly relaxed
                        if (userSelector && userSelector.innerText.includes('원')) {
                            priceText = userSelector.innerText;
                        } else {
                            // Strategy 3: Heuristic - Find '원' but exclude 'points' class (css-g86n38)
                            const priceSpans = Array.from(document.querySelectorAll('span'));
                            // Filter out points class and looking for reasonable price string
                            const candidates = priceSpans.filter(s =>
                                s.innerText.includes('원') &&
                                !s.classList.contains('css-g86n38') && // Points class
                                !s.innerText.includes('포인트') &&
                                s.innerText.replace(/[^0-9]/g, '').length > 3
                            );

                            // Pick the one that looks most like a main price (maybe largest font? or last one?)
                            // Usually sticky footer is last in DOM.
                            if (candidates.length > 0) {
                                priceText = candidates[candidates.length - 1].innerText;
                            }
                        }
                    }

                    // Image
                    const imgSrc = getSrc('.swiper-slide-active img') || getSrc('.product-image img') || getSrc('img[alt*="상품"]');
                    const titleText = getText('h1');

                    return {
                        title: titleText,
                        date: dateText,
                        venue: placeText,
                        price: priceText,
                        poster: imgSrc
                    };
                });

                await pPage.close();

                if (data.title && !isChallengeTitle(data.title)) {
                    results.push({
                        id: `kids_${slugify(data.title)}`,
                        title: data.title,
                        date: data.date.replace(/[\n\r]+/g, ' '), // Clean newlines
                        venue: data.venue,
                        price: data.price,
                        image: data.poster,
                        link: url,
                        genre: 'kids',
                        source: 'myrealtrip',
                        // Special flag for "Open Run" / "Always Available" logic
                        status: 'OPEN',
                        dataCollectedAt: collectedAt
                    });
                } else if (keepExisting(url)) {
                    kept += 1;
                }

            } catch (err) {
                console.error(`Failed to scrape ${url}:`, err.message);
                if (keepExisting(url)) kept += 1;
            }
        }

        console.log(`Scraped ${results.length - kept} items, kept ${kept} previous items, removed ${gone} ended items.`);
        atomicWriteJson(OUTPUT_FILE, dedupeById(results));

    } catch (e) {
        console.error('Scraping failed:', e);
        failed = true;
    } finally {
        await browser.close();
    }

    if (failed) {
        process.exitCode = 1;
    }
}

if (require.main === module) {
    scrape().catch((error) => {
        console.error(error);
        process.exit(1);
    });
}
