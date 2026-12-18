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
  myrealtrip: ['myrealtrip-kids'],
};

// 수집기가 "새로 못 받아서 기존 데이터를 남겼다"고 말하는 로그 문구들
export const FALLBACK_PATTERNS = [
  /retaining \d+ existing/i,
  /keeping (the )?(previous|existing|last)/i,
  /skipping file save/i,
  /restoring its data checkpoint/i,
  /no items collected/i,
  /found 0 items(?! on page (?:[2-9]|\d{2,}))/i, // 2쪽 이후 0건은 페이지 끝이라 정상
  /found 0 (?:unique )?(?:performances|classes|places)/i,
  /stopping api enrichment/i,
  /kept their previous data/i,
  /Total collected: 0\b/i,
  /Saved 0 unique/i,
  /Error on page 1:/i,
];

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

function countItems(json) {
  if (Array.isArray(json)) return json.length;
  if (json && typeof json === 'object') {
    for (const key of ['items', 'data', 'performances', 'records']) {
      if (Array.isArray(json[key])) return json[key].length;
    }
    return Object.keys(json).length;
  }
  return 0;
}

function git(argsList) {
  try {
    return execFileSync('git', argsList, { cwd: root, stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 }).toString('utf8').trim();
  } catch {
    return '';
  }
}

const isShallow = git(['rev-parse', '--is-shallow-repository']) === 'true';

function lastCommitChange(relFile) {
  // 얕은 체크아웃이면 경계 커밋 시각이 나올 수 있다(실제보다 최근일 수 있음). 그래도 없는 것보다 낫다.
  const iso = git(['log', '-1', '--format=%cI', '--', relFile]);
  return iso ? new Date(iso).toISOString() : null;
}

function changedSinceHead(relFile) {
  // 작업 트리 내용이 HEAD와 다르면(이번 실행에서 새로 받음) true
  const out = git(['status', '--porcelain', '--', relFile]);
  return out.length > 0;
}

function fileHash(abs) {
  try {
    return crypto.createHash('sha1').update(fs.readFileSync(abs)).digest('hex').slice(0, 12);
  } catch {
    return null;
  }
}

/** Splits a local-data-update log into per-scraper sections and finds fallback lines. */
export function parseLocalLog(text) {
  const result = {}; // planName -> { exit, fallback: [lines] }
  let current = null;
  const lines = String(text || '').split(/\r?\n/);
  for (const line of lines) {
    const start = line.match(/^\[local-update\] >>> ([\w-]+) /);
    if (start) {
      current = start[1];
      result[current] = result[current] || { exit: null, fallback: [] };
      continue;
    }
    const end = line.match(/^\[local-update\] <<< ([\w-]+) exit=(\d+)/);
    if (end) {
      result[end[1]] = result[end[1]] || { exit: null, fallback: [] };
      result[end[1]].exit = Number(end[2]);
      current = null;
      continue;
    }
    const failed = line.match(/^\[local-update\] ([\w-]+) attempt \d+ failed/);
    if (failed) {
      result[failed[1]] = result[failed[1]] || { exit: null, fallback: [] };
      result[failed[1]].fallback.push(line.trim().slice(0, 200));
      continue;
    }
    const guard = line.match(/^\[retain-guard\] src\/data\/([\w.-]+\.json): (.*restored.*)$/);
    if (guard) {
      const key = '__file:' + guard[1];
      result[key] = result[key] || { exit: 0, fallback: [] };
      result[key].fallback.push(line.trim().slice(0, 200));
      continue;
    }
    if (current && FALLBACK_PATTERNS.some((re) => re.test(line))) {
      result[current].fallback.push(line.trim().slice(0, 200));
    }
  }
  return result;
}

function daysBetween(aIso, b) {
  if (!aIso) return null;
  return Math.round(((b.getTime() - new Date(aIso).getTime()) / 864e5) * 10) / 10;
}

export function evaluateSource({ entry, itemCount, prev, allowEmpty, lastSuccessAt, fallbackNow, now }) {
  const inOffseason = Array.isArray(entry.offseasonMonths) && entry.offseasonMonths.includes(now.getUTCMonth() + 1); const freshDays = inOffseason ? 120 : (entry.freshDays ?? (entry.seasonal ? DEFAULT_SEASONAL_FRESH_DAYS : DEFAULT_FRESH_DAYS));
  const staleDays = inOffseason ? 150 : (entry.staleDays ?? DEFAULT_STALE_DAYS);
  const ageDays = daysBetween(lastSuccessAt, now);
  const prevCount = typeof prev?.itemCount === 'number' ? prev.itemCount : null;
  const flags = [];
  if (ageDays === null || ageDays > freshDays) {
    flags.push({ code: 'stale', message: ageDays === null ? '마지막 정상 수집 시각을 알 수 없음' : ageDays + '일째 새 데이터 없음 (기대 주기 ' + freshDays + '일)' });
  }
  if (itemCount === 0 && !allowEmpty) flags.push({ code: 'zero', message: '데이터 0건' });
  if (prevCount !== null && prevCount >= DROP_MIN_BASE && itemCount < prevCount * DROP_RATIO) {
    flags.push({ code: 'drop', message: '건수 급감 ' + prevCount + ' → ' + itemCount });
  }
  if (fallbackNow && fallbackNow.length > 0) {
    flags.push({ code: 'fallback', message: '새로 못 받아 기존 데이터 유지: ' + fallbackNow[0] });
  }
  let status = 'ok';
  if (flags.length > 0) status = 'warning';
  if (flags.some((f) => f.code === 'zero') || (ageDays !== null && ageDays > staleDays) || flags.some((f) => f.code === 'drop')) status = 'failing';
  if (flags.some((f) => f.code === 'stale')) status = status === 'failing' ? 'failing' : 'stale';
  return { freshDays, staleDays, ageDays, prevCount, flags, status };
}

async function main() {
  const { SOURCE_REGISTRY } = await import(path.join(root, 'src/lib/source-registry.ts'));
  const contract = readJson(path.join(root, 'scripts/collection-contract.json'), { sources: [] });
  const allowEmptyByFile = new Map((contract.sources || []).map((s) => [s.file, Boolean(s.allow_empty)]));
  const previous = readJson(outPath, { sources: [] });
  // 직전 기록이 너무 오래됐으면(예: 8월에 멈춘 예전 파일) 건수 비교 기준으로 쓰지 않는다.
  const prevAgeDays = previous.generatedAt ? (NOW.getTime() - new Date(previous.generatedAt).getTime()) / 864e5 : Infinity;
  const prevUsable = prevAgeDays <= 7;
  const prevByKey = new Map((previous.sources || []).map((s) => [s.key, prevUsable ? s : { ...s, itemCount: undefined, prevCount: undefined, hash: undefined }]));

  const logText = logPath && fs.existsSync(logPath) ? fs.readFileSync(logPath, 'utf8') : '';
  const logSections = logText ? parseLocalLog(logText) : {};
  const logRanAt = logText ? NOW.toISOString() : null;

  // registry key -> { ran, ok, fallback }
  const runByKey = new Map();
  for (const [name, info] of Object.entries(logSections)) {
    if (name.startsWith('__file:')) continue;
    const keys = PLAN_TO_KEYS[name] || [name];
    for (const key of keys) runByKey.set(key, { exit: info.exit, fallback: [...info.fallback] });
  }
  for (const [name, info] of Object.entries(logSections)) {
    if (!name.startsWith('__file:')) continue;
    const file = name.slice('__file:'.length);
    const entry = SOURCE_REGISTRY.find((e) => e.file === file);
    if (!entry) continue;
    const run = runByKey.get(entry.key) || { exit: 0, fallback: [] };
    run.fallback.push(...info.fallback);
    runByKey.set(entry.key, run);
  }

  const sources = SOURCE_REGISTRY.map((entry) => {
    const rel = 'src/data/' + entry.file;
    const abs = path.join(root, rel);
    const exists = fs.existsSync(abs);
    const data = exists ? readJson(abs, []) : [];
    const itemCount = exists ? countItems(data) : 0;
    const collectedAt = exists ? latestCollectedAt(data, NOW) : null;
    const hash = exists ? fileHash(abs) : null;
    const prev = prevByKey.get(entry.key);
    const run = runByKey.get(entry.key);

    const candidates = [prev?.lastSuccessAt || null];
    if (exists && changedSinceHead(rel) && (!run || run.fallback.length === 0)) candidates.push(NOW.toISOString());
    else candidates.push(lastCommitChange(rel));
    if (run && run.exit === 0 && run.fallback.length === 0) candidates.push(logRanAt);
    // 항목에 실제 수집 시각이 있으면 그것만 믿는다(직전 기록·커밋 시각은 보존·정리 커밋으로 부풀려질 수 있다).
    const lastSuccessBasis = collectedAt ? 'collected' : 'commit';
    const lastSuccessAt = collectedAt || candidates.filter(Boolean).sort().pop() || null;

    const fallbackNow = run ? run.fallback : [];
    let fallbackStreak = prev?.fallbackStreak || 0;
    let lastFallbackAt = prev?.lastFallbackAt || null;
    let lastFallbackReason = prev?.lastFallbackReason || null;
    if (run) {
      if (fallbackNow.length > 0) {
        fallbackStreak += 1;
        lastFallbackAt = NOW.toISOString();
        lastFallbackReason = fallbackNow[0];
      } else if (run.exit === 0) {
        fallbackStreak = 0;
      }
    }

    const verdict = evaluateSource({
      entry,
      itemCount,
      prev,
      allowEmpty: allowEmptyByFile.get(entry.file) ?? false,
      lastSuccessAt,
      fallbackNow: fallbackNow.length > 0 ? fallbackNow : (fallbackStreak > 0 && lastFallbackReason ? [lastFallbackReason] : []),
      now: NOW,
    });

    // 직전 기록과 내용이 같으면 prevCount를 유지한다(같은 데이터로 여러 번 돌려도 "급감"이 사라지지 않게).
    const sameAsPrev = prev && prev.hash === hash;
    const prevCount = sameAsPrev ? prev.prevCount ?? null : (typeof prev?.itemCount === 'number' ? prev.itemCount : null);

    return {
      key: entry.key,
      label: entry.label,
      file: entry.file,
      homepage: entry.homepage,
      seasonal: Boolean(entry.seasonal),
      itemCount,
      prevCount,
      countDelta: prevCount === null ? null : itemCount - prevCount,
      hash,
      lastSuccessAt,
      lastSuccessBasis,
      ageDays: verdict.ageDays,
      freshDays: verdict.freshDays,
      staleDays: verdict.staleDays,
      lastRun: run ? { at: logRanAt, exit: run.exit, fallback: fallbackNow.slice(0, 3) } : prev?.lastRun || null,
      fallbackStreak,
      lastFallbackAt,
      lastFallbackReason,
      status: verdict.status,
      flags: verdict.flags,
      // 하위 호환(예전 화면/스크립트용)
      freshness: verdict.status === 'ok' ? 'fresh' : verdict.status === 'failing' ? 'stale' : 'aging',
    };
  });

  const flagged = sources.filter((s) => s.status !== 'ok');
  const report = {
    generatedAt: NOW.toISOString(),
    generator: 'scripts/report-source-freshness.mjs',
    logFile: logPath ? path.basename(logPath) : null,
    totals: {
      sources: sources.length,
      ok: sources.filter((s) => s.status === 'ok').length,
      stale: sources.filter((s) => s.status === 'stale').length,
      warning: sources.filter((s) => s.status === 'warning').length,
      failing: sources.filter((s) => s.status === 'failing').length,
      fresh: sources.filter((s) => s.status === 'ok').length,
    },
    sources,
  };
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(report, null, 2) + '\n', 'utf8');

  console.log('[freshness] ' + JSON.stringify(report.totals));
  for (const s of flagged) {
    console.log('[freshness] ' + s.status.toUpperCase() + ' ' + s.key + ' (' + s.label + ') count=' + s.itemCount + ' last=' + (s.lastSuccessAt || '?') + ' :: ' + s.flags.map((f) => f.code + ': ' + f.message).join(' | '));
    if (process.env.GITHUB_ACTIONS === 'true') console.log('::warning title=수집 신선도 ' + s.key + '::' + s.flags.map((f) => f.message).join(' / '));
  }
  if (flagsOut) {
    fs.writeFileSync(flagsOut, JSON.stringify(flagged.map((s) => ({ key: s.key, label: s.label, status: s.status, itemCount: s.itemCount, prevCount: s.prevCount, lastSuccessAt: s.lastSuccessAt, ageDays: s.ageDays, freshDays: s.freshDays, flags: s.flags, homepage: s.homepage })), null, 2));
  }
}

const invokedDirectly = process.argv[1] && /report-source-freshness\.mjs$/.test(process.argv[1]);
if (invokedDirectly) {
  main().catch((error) => {
    console.error('[freshness] failed (non-blocking): ' + (error && error.stack ? error.stack : error));
    process.exit(0);
  });
}
