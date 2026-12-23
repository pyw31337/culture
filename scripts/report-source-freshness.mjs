#!/usr/bin/env node
/**
 * 수집처별 신선도 감시 (source freshness monitor)
 *
 * 왜 만들었나: 음클래스(2026-07-01 종료)와 모카클래스가 몇 달 동안 멈춰 있었는데도 아무도 몰랐다.
 * 기존 감시는 "전체 작업이 실패했는지"만 봤고, 수집기가 0건을 받고도 기존 데이터를 그대로 남기면
 * 작업은 성공으로 끝났다. 예전 report-scraper-health.ts는 파이프라인에서 호출되지도 않았고(8월이 마지막),
 * 파일 수정시각(mtime)을 기준으로 해서 새로 체크아웃하면 늘 "fresh"로 보였다.
 *
 * 이 스크립트는 수집처마다 다음을 기록하고(public/data/scraper-health.json), 문제를 표시한다.
 *   - lastSuccessAt  마지막으로 "제대로" 수집된 시각
 *                    항목에 수집 시각(dataCollectedAt 등)이 있으면 그중 가장 최근 값(실제 수집 시각)을 쓴다.
 *                    없을 때만 데이터 내용이 바뀐 커밋 시각, 또는 이번 로컬 실행 로그에서 대체 동작 없이 끝난 시각.
 *                    (커밋 시각은 옛 데이터 보존·링크 정리 커밋에도 갱신돼 '최신'으로 잘못 보였다)
 *   - lastSuccessBasis 'collected'(실제 수집 시각) | 'commit'(커밋·로그 기준)
 *   - itemCount / prevCount / countDelta  건수와 직전 기록 대비 변화
 *   - flags          stale(기대 주기 안에 갱신 안 됨) · zero(0건) · drop(급감) · fallback(기존 데이터 유지로 대체)
 *
 * 사용법:
 *   node scripts/report-source-freshness.mjs [--log <local-data-update-*.log>] [--json-flags <out.json>]
 * 항상 exit 0 (감시가 배포를 막지 않는다). 문제는 콘솔과 --json-flags 파일로 내보낸다.
 */
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { execFileSync } from 'child_process';
import { latestCollectedAt } from './utils/collected-at.mjs';

const root = process.cwd();
const args = process.argv.slice(2);
const argValue = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const logPath = argValue('--log') || process.env.LOCAL_UPDATE_LOG_FILE || '';
const flagsOut = argValue('--json-flags') || '';
const nowArg = argValue('--now');
const NOW = nowArg ? new Date(nowArg) : new Date();
const dataDir = path.join(root, 'src/data');
const outPath = path.join(root, 'public/data/scraper-health.json');

const DEFAULT_FRESH_DAYS = 3;
const DEFAULT_SEASONAL_FRESH_DAYS = 7;
const DEFAULT_STALE_DAYS = 30;
const DROP_RATIO = Number(process.env.FRESHNESS_DROP_RATIO || 0.5);
const DROP_MIN_BASE = Number(process.env.FRESHNESS_DROP_MIN_BASE || 20);

// scraper-plan.json의 실행 이름 → source-registry 키
export const PLAN_TO_KEYS = {
  kbo: ['baseball'],
  kleague: ['football'],
  kovo: ['volleyball'],
  kbl: ['basketball'],
  movies: ['movie'],
  sssd: ['sssd-class'],
  'seoul-culture': ['seoul'],
  'mommom-activities': ['mommom-activity'],
  'mommom-exhibitions': ['mommom-exhibition'],
  'mommom-products': ['mommom-product'],
  conventions: ['kintex', 'bexco', 'setec'],
  popups: ['popup-store'],
  hotdeals: ['klook-deal'],
  'heritage-events': ['heritage'],
#!/usr/bin/env node
/**
 * 수집처별 신선도 감시. 원칙: 신선도는 실제 수집 시각으로만 잰다.
 * 커밋 시각·파일 변경·리포트 실행 시각은 신선도를 갱신하지 못하고,
 * fallback(기존 데이터 유지) 실행도 수집 시각을 갱신하지 않는다.
 * 실제 수집 증거는 item(항목의 dataCollectedAt 등)과 run-log(fallback 없이
 * 끝난 수집 실행 기록)뿐이며, 없으면 lastCollectedAt=null,
 * lastCollectedBasis='unknown' + unknown-freshness warning으로 표시한다.
 * lastSuccessAt/lastSuccessBasis는 하위 호환 별칭으로 위 값과 동일하다.
 * prevCount는 해시와 무관하게 직전 기록값, contentHash는 수집 시각 필드를
 * 제외한 해시로 unchangedSince/Days/Runs를 추적한다. 노출 건수는
 * source-funnel-report.json을 조인해 displayedItemCount/
 * activeRawItemCount/displayState로 기록한다(비시즌 노출 0은 정보성,
 * 시즌 중 원본>0인데 노출 0이면 zero-displayed warning).
 * 사용: node scripts/report-source-freshness.mjs [--log <log>] [--json-flags <out>]
 * 항상 exit 0.
 */
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { latestCollectedAt } from './utils/collected-at.mjs';

const root = process.cwd();
const args = process.argv.slice(2);
const argValue = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const logPath = argValue('--log') || process.env.LOCAL_UPDATE_LOG_FILE || '';
const flagsOut = argValue('--json-flags') || '';
const nowArg = argValue('--now');
const NOW = nowArg ? new Date(nowArg) : new Date();
const outPath = path.join(root, 'public/data/scraper-health.json');
const funnelPath = path.join(root, 'public/data/source-funnel-report.json');
const DEFAULT_FRESH_DAYS = 3;
const DEFAULT_SEASONAL_FRESH_DAYS = 7;
const DEFAULT_STALE_DAYS = 30;
const DROP_RATIO = Number(process.env.FRESHNESS_DROP_RATIO || 0.5);
const DROP_MIN_BASE = Number(process.env.FRESHNESS_DROP_MIN_BASE || 20);

export const PLAN_TO_KEYS = {
  kbo: ['baseball'], kleague: ['football'], kovo: ['volleyball'], kbl: ['basketball'],
  movies: ['movie'], sssd: ['sssd-class'], 'seoul-culture': ['seoul'],
  'mommom-activities': ['mommom-activity'], 'mommom-exhibitions': ['mommom-exhibition'],
  'mommom-products': ['mommom-product'], conventions: ['kintex', 'bexco', 'setec'],
  popups: ['popup-store'], hotdeals: ['klook-deal'], 'heritage-events': ['heritage'],
  myrealtrip: ['myrealtrip-kids'],
};

export const FALLBACK_PATTERNS = [
  /retaining \d+ existing/i, /keeping (the )?(previous|existing|last)/i,
  /skipping file save/i, /restoring its data checkpoint/i, /no items collected/i,
  /found 0 items(?! on page (?:[2-9]|\d{2,}))/i,
  /found 0 (?:unique )?(?:performances|classes|places)/i, /stopping api enrichment/i,
  /kept their previous data/i, /Total collected: 0\b/i, /Saved 0 unique/i, /Error on page 1:/i,
];

function readJson(file, fallback) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; } }
function countItems(json) {
  if (Array.isArray(json)) return json.length;
  if (json && typeof json === 'object') {
    for (const key of ['items', 'data', 'performances', 'records']) if (Array.isArray(json[key])) return json[key].length;
    return Object.keys(json).length;
  }
  return 0;
}
function fileHash(abs) { try { return crypto.createHash('sha1').update(fs.readFileSync(abs)).digest('hex').slice(0, 12); } catch { return null; } }

const COLLECTED_AT_FIELDS = new Set(['dataCollectedAt', 'lastCollectedAt', 'collectedAt', 'scrapedAt', 'fetchedAt', 'crawledAt', 'lastScrapedAt', 'sourceCollectedAt']);
function stableStringify(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return '[' + value.map(stableStringify).join(',') + ']';
  const parts = [];
  for (const key of Object.keys(value).sort()) {
    if (COLLECTED_AT_FIELDS.has(key)) continue;
    parts.push(JSON.stringify(key) + ':' + stableStringify(value[key]));
  }
  return '{' + parts.join(',') + '}';
}
/** 수집 시각 필드를 제외한 내용 해시. 스탬프만 바뀌면 같은 값이다. */
export function contentHashOf(data) { return crypto.createHash('sha1').update(stableStringify(data)).digest('hex').slice(0, 12); }

export function parseLocalLog(text) {
  const result = {};
  let current = null;
  for (const line of String(text || '').split(/\r?\n/)) {
    const start = line.match(/^\[local-update\] >>> ([\w-]+) /);
    if (start) { current = start[1]; result[current] = result[current] || { exit: null, fallback: [] }; continue; }
    const end = line.match(/^\[local-update\] <<< ([\w-]+) exit=(\d+)/);
    if (end) { result[end[1]] = result[end[1]] || { exit: null, fallback: [] }; result[end[1]].exit = Number(end[2]); current = null; continue; }
    const failed = line.match(/^\[local-update\] ([\w-]+) attempt \d+ failed/);
    if (failed) { result[failed[1]] = result[failed[1]] || { exit: null, fallback: [] }; result[failed[1]].fallback.push(line.trim().slice(0, 200)); continue; }
    const guard = line.match(/^\[retain-guard\] src\/data\/([\w.-]+\.json): (.*restored.*)$/);
    if (guard) { const key = '__file:' + guard[1]; result[key] = result[key] || { exit: 0, fallback: [] }; result[key].fallback.push(line.trim().slice(0, 200)); continue; }
    if (current && FALLBACK_PATTERNS.some((re) => re.test(line))) result[current].fallback.push(line.trim().slice(0, 200));
  }
  return result;
}

function daysBetween(aIso, b) { return aIso ? Math.round(((b.getTime() - new Date(aIso).getTime()) / 864e5) * 10) / 10 : null; }
function validPastIso(iso, now) {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  return Number.isFinite(t) && t <= now.getTime() + 5 * 60 * 1000 ? new Date(t).toISOString() : null;
}

/** 실제 수집 증거만으로 lastCollectedAt을 정한다. 옛 commit 근거는 버린다. */
export function resolveCollectedEvidence({ itemCollectedAt, prev, run, logRanAt, now }) {
  const candidates = [];
  const item = validPastIso(itemCollectedAt, now);
  if (item) candidates.push({ at: item, basis: 'item' });
  if (prev) {
    if (['item', 'run-log'].includes(prev.lastCollectedBasis)) {
      const at = validPastIso(prev.lastCollectedAt, now);
      if (at) candidates.push({ at, basis: prev.lastCollectedBasis });
    } else if (prev.lastSuccessBasis === 'collected') {
      const at = validPastIso(prev.lastSuccessAt, now);
      if (at) candidates.push({ at, basis: 'item' });
    }
    const lastRun = prev.lastRun;
    if (lastRun && lastRun.exit === 0 && (!lastRun.fallback || lastRun.fallback.length === 0)) {
      const at = validPastIso(lastRun.at, now);
      if (at) candidates.push({ at, basis: 'run-log' });
    }
  }
  if (run && run.exit === 0 && (!run.fallback || run.fallback.length === 0)) {
    const at = validPastIso(logRanAt, now);
    if (at) candidates.push({ at, basis: 'run-log' });
  }
  if (candidates.length === 0) return { lastCollectedAt: null, lastCollectedBasis: 'unknown' };
  candidates.sort((a, b) => (a.at === b.at ? (a.basis === 'item' ? -1 : 1) : a.at < b.at ? -1 : 1));
  const best = candidates[candidates.length - 1];
  return { lastCollectedAt: best.at, lastCollectedBasis: best.basis };
}

export function evaluateSource({ entry, itemCount, prev, allowEmpty, lastCollectedAt, lastCollectedBasis, displayedItemCount = null, activeRawItemCount = null, unchangedDays = null, fallbackNow, now }) {
  const inOffseason = Array.isArray(entry.offseasonMonths) && entry.offseasonMonths.includes(now.getUTCMonth() + 1);
  const freshDays = inOffseason ? 120 : (entry.freshDays ?? (entry.seasonal ? DEFAULT_SEASONAL_FRESH_DAYS : DEFAULT_FRESH_DAYS));
  const staleDays = inOffseason ? 150 : (entry.staleDays ?? DEFAULT_STALE_DAYS);
  const collectedAt = lastCollectedBasis === 'unknown' ? null : lastCollectedAt;
  const ageDays = daysBetween(collectedAt, now);
  const prevCount = typeof prev?.itemCount === 'number' ? prev.itemCount : null;
  const flags = [];
  if (!collectedAt) flags.push({ code: 'unknown-freshness', message: '실제 수집 시각을 알 수 없음 (커밋·실행 시각으로는 신선도를 재지 않음)' });
  else if (ageDays > freshDays) flags.push({ code: 'stale', message: ageDays + '일째 새 수집 없음 (기대 주기 ' + freshDays + '일)' });
  if (itemCount === 0 && !allowEmpty) flags.push({ code: 'zero', message: '데이터 0건' });
  if (prevCount !== null && prevCount >= DROP_MIN_BASE && itemCount < prevCount * DROP_RATIO) flags.push({ code: 'drop', message: '건수 급감 ' + prevCount + ' → ' + itemCount });
  if (fallbackNow && fallbackNow.length > 0) flags.push({ code: 'fallback', message: '새로 못 받아 기존 데이터 유지: ' + fallbackNow[0] });
  let displayState = 'zero-unknown';
  if (typeof displayedItemCount === 'number' && displayedItemCount > 0) displayState = 'displayed';
  else if (displayedItemCount === 0 && inOffseason) displayState = 'zero-offseason';
  else if (displayedItemCount === 0 && itemCount > 0) {
    displayState = 'zero-unexpected';
    flags.push({ code: 'zero-displayed', message: '원본 ' + itemCount + '건(활성 ' + (activeRawItemCount ?? '?') + '건)인데 노출 0건' });
  }
  if (!inOffseason && typeof unchangedDays === 'number') {
    const warnDays = Math.max(7, freshDays);
    const staleUnchangedDays = Math.max(14, freshDays * 2);
    const collectedFresh = ageDays !== null && ageDays <= freshDays;
    if (unchangedDays >= staleUnchangedDays && !collectedFresh) flags.push({ code: 'unchanged-stale', message: '내용이 ' + unchangedDays + '일째 그대로임 (수집 증거도 fresh하지 않음)' });
    else if (unchangedDays >= warnDays) flags.push({ code: 'unchanged-warning', message: '내용이 ' + unchangedDays + '일째 그대로임' + (collectedFresh ? ' (수집은 되고 있음)' : '') });
  }
  let status = flags.length > 0 ? 'warning' : 'ok';
  if (flags.some((f) => f.code === 'stale' || f.code === 'unchanged-stale')) status = 'stale';
  if (flags.some((f) => f.code === 'zero' || f.code === 'drop') || (ageDays !== null && ageDays > staleDays)) status = 'failing';
  return { freshDays, staleDays, ageDays, prevCount, flags, status, displayState, inOffseason };
}

async function main() {
  const { SOURCE_REGISTRY } = await import(path.join(root, 'src/lib/source-registry.ts'));
  const contract = readJson(path.join(root, 'scripts/collection-contract.json'), { sources: [] });
  const allowEmptyByFile = new Map((contract.sources || []).map((s) => [s.file, Boolean(s.allow_empty)]));
  const funnel = readJson(funnelPath, { rows: [] });
  const funnelByKey = new Map((funnel.rows || []).map((r) => [r.key, r]));
  const previous = readJson(outPath, { sources: [] });
  const prevAgeDays = previous.generatedAt ? (NOW.getTime() - new Date(previous.generatedAt).getTime()) / 864e5 : Infinity;
  const prevUsable = prevAgeDays <= 7;
  const prevByKey = new Map((previous.sources || []).map((s) => [s.key, prevUsable ? s : { ...s, itemCount: undefined, prevCount: undefined, hash: undefined }]));
  const logText = logPath && fs.existsSync(logPath) ? fs.readFileSync(logPath, 'utf8') : '';
  const logSections = logText ? parseLocalLog(logText) : {};
  const logRanAt = logText ? NOW.toISOString() : null;
  const runByKey = new Map();
  for (const [name, info] of Object.entries(logSections)) {
    if (name.startsWith('__file:')) continue;
    for (const key of PLAN_TO_KEYS[name] || [name]) runByKey.set(key, { exit: info.exit, fallback: [...info.fallback] });
  }
  for (const [name, info] of Object.entries(logSections)) {
    if (!name.startsWith('__file:')) continue;
    const entry = SOURCE_REGISTRY.find((e) => e.file === name.slice('__file:'.length));
    if (!entry) continue;
    const run = runByKey.get(entry.key) || { exit: 0, fallback: [] };
    run.fallback.push(...info.fallback);
    runByKey.set(entry.key, run);
  }
  const sources = SOURCE_REGISTRY.map((entry) => {
    const abs = path.join(root, 'src/data/' + entry.file);
    const exists = fs.existsSync(abs);
    const data = exists ? readJson(abs, []) : [];
    const itemCount = exists ? countItems(data) : 0;
    const prev = prevByKey.get(entry.key);
    const run = runByKey.get(entry.key);
    const { lastCollectedAt, lastCollectedBasis } = resolveCollectedEvidence({
      itemCollectedAt: exists ? latestCollectedAt(data, NOW) : null, prev, run, logRanAt, now: NOW,
    });
    const fallbackNow = run ? run.fallback : [];
    let fallbackStreak = prev?.fallbackStreak || 0;
    let lastFallbackAt = prev?.lastFallbackAt || null;
    let lastFallbackReason = prev?.lastFallbackReason || null;
    if (run && fallbackNow.length > 0) { fallbackStreak += 1; lastFallbackAt = NOW.toISOString(); lastFallbackReason = fallbackNow[0]; }
    else if (run && run.exit === 0) fallbackStreak = 0;
    const contentHash = exists ? contentHashOf(data) : null;
    let unchangedSince = NOW.toISOString();
    let unchangedRuns = 1;
    if (contentHash && prev?.contentHash === contentHash) {
      unchangedSince = validPastIso(prev.unchangedSince, NOW) || validPastIso(previous.generatedAt, NOW) || NOW.toISOString();
      unchangedRuns = (typeof prev.unchangedRuns === 'number' ? prev.unchangedRuns : 1) + 1;
    }
    const unchangedDays = daysBetween(unchangedSince, NOW);
    const funnelRow = funnelByKey.get(entry.key);
    const displayedItemCount = typeof funnelRow?.finalItemCount === 'number' ? funnelRow.finalItemCount : null;
    const activeRawItemCount = typeof funnelRow?.activeRawItemCount === 'number' ? funnelRow.activeRawItemCount : null;
    const verdict = evaluateSource({
      entry, itemCount, prev, allowEmpty: allowEmptyByFile.get(entry.file) ?? false,
      lastCollectedAt, lastCollectedBasis, displayedItemCount, activeRawItemCount, unchangedDays,
      fallbackNow: fallbackNow.length > 0 ? fallbackNow : (fallbackStreak > 0 && lastFallbackReason ? [lastFallbackReason] : []),
      now: NOW,
    });
    return {
      key: entry.key, label: entry.label, file: entry.file, homepage: entry.homepage,
      seasonal: Boolean(entry.seasonal), itemCount, prevCount: verdict.prevCount,
      countDelta: verdict.prevCount === null ? null : itemCount - verdict.prevCount,
      displayedItemCount, activeRawItemCount, displayState: verdict.displayState,
      hash: exists ? fileHash(abs) : null, contentHash, unchangedSince, unchangedDays, unchangedRuns,
      lastCollectedAt, lastCollectedBasis, lastSuccessAt: lastCollectedAt, lastSuccessBasis: lastCollectedBasis,
      ageDays: verdict.ageDays, freshDays: verdict.freshDays, staleDays: verdict.staleDays,
      lastRun: run ? { at: logRanAt, exit: run.exit, fallback: fallbackNow.slice(0, 3) } : prev?.lastRun || null,
      fallbackStreak, lastFallbackAt, lastFallbackReason, status: verdict.status, flags: verdict.flags,
      freshness: verdict.status === 'ok' ? 'fresh' : verdict.status === 'failing' ? 'stale' : 'aging',
    };
  });
  const flagged = sources.filter((s) => s.status !== 'ok');
  const report = {
    generatedAt: NOW.toISOString(), generator: 'scripts/report-source-freshness.mjs',
    logFile: logPath ? path.basename(logPath) : null,
    totals: {
      sources: sources.length, ok: sources.filter((s) => s.status === 'ok').length,
      stale: sources.filter((s) => s.status === 'stale').length,
      warning: sources.filter((s) => s.status === 'warning').length,
      failing: sources.filter((s) => s.status === 'failing').length,
      fresh: sources.filter((s) => s.status === 'ok').length,
    }, sources,
  };
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(report, null, 2) + '\n', 'utf8');
  console.log('[freshness] ' + JSON.stringify(report.totals));
  for (const s of flagged) {
    console.log('[freshness] ' + s.status.toUpperCase() + ' ' + s.key + ' (' + s.label + ') raw=' + s.itemCount + ' displayed=' + (s.displayedItemCount ?? '?') + ' collected=' + (s.lastCollectedAt || 'unknown') + ' (' + s.lastCollectedBasis + ') :: ' + s.flags.map((f) => f.code + ': ' + f.message).join(' | '));
    if (process.env.GITHUB_ACTIONS === 'true') console.log('::warning title=수집 신선도 ' + s.key + '::' + s.flags.map((f) => f.message).join(' / '));
  }
  if (flagsOut) {
    fs.writeFileSync(flagsOut, JSON.stringify(flagged.map((s) => ({
      key: s.key, label: s.label, status: s.status, itemCount: s.itemCount, prevCount: s.prevCount,
      countDelta: s.countDelta, displayedItemCount: s.displayedItemCount, activeRawItemCount: s.activeRawItemCount,
      displayState: s.displayState, unchangedDays: s.unchangedDays, unchangedRuns: s.unchangedRuns,
      lastCollectedAt: s.lastCollectedAt, lastCollectedBasis: s.lastCollectedBasis, lastSuccessAt: s.lastSuccessAt,
      ageDays: s.ageDays, freshDays: s.freshDays, flags: s.flags, homepage: s.homepage,
    })), null, 2));
  }
}
const invokedDirectly = process.argv[1] && /report-source-freshness\.mjs$/.test(process.argv[1]);
if (invokedDirectly) main().catch((error) => { console.error('[freshness] failed (non-blocking): ' + (error?.stack || error)); process.exit(0); });
