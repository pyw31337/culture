#!/usr/bin/env node
/**
 * 수집처 신선도 문제를 GitHub 이슈로 하나씩 연다(수집처당 이슈 1개).
 *   - 문제 있는 수집처: "[수집 신선도] <key> · <이름>" 이슈를 열거나, 이미 열려 있으면 본문을 최신으로 고친다.
 *   - 회복한 수집처: 열린 이슈에 회복 댓글을 달고 닫는다.
 * 입력: node scripts/report-source-freshness.mjs --json-flags <file> 이 만든 파일.
 * 사용: GH_TOKEN=... node scripts/sync-freshness-issues.mjs <flags.json> [--dry-run]
 */
import fs from 'fs';
import { execFileSync } from 'child_process';

const LABEL = 'source-freshness';
const BT = String.fromCharCode(96);
const file = process.argv[2];
const dryRun = process.argv.includes('--dry-run');
const runUrl = process.env.RUN_URL || '';
const flagged = JSON.parse(fs.readFileSync(file, 'utf8'));

function gh(args) {
  const joined = args.join(' ');
  if (dryRun && !(joined.startsWith('issue list') || joined.startsWith('label list'))) {
    console.log('[dry-run] gh ' + args.map((a) => (a.length > 80 ? a.slice(0, 80) + '…' : a)).join(' '));
    return '';
  }
  return execFileSync('gh', args, { stdio: ['ignore', 'pipe', 'inherit'] }).toString('utf8');
}

const STATUS_KO = { stale: '갱신 멈춤', warning: '주의', failing: '실패' };
const titleFor = (s) => '[수집 신선도] ' + s.key + ' · ' + s.label;
const keyFromTitle = (title) => {
  const m = String(title).match(/^\[수집 신선도\] ([\w-]+)/);
  return m ? m[1] : null;
};

function toKst(iso) {
  if (!iso) return '알 수 없음';
  return new Date(iso).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', hour12: false }) + ' KST';
}

function bodyFor(s) {
  return [
    '자동 감시(scripts/report-source-freshness.mjs)가 이 수집처에서 문제를 찾았습니다.',
    '',
    '- 상태: **' + (STATUS_KO[s.status] || s.status) + '**',
    '- 지금 건수: ' + s.itemCount + (s.prevCount != null ? ' (직전 기록 ' + s.prevCount + ')' : ''),
    '- 마지막 정상 수집: ' + toKst(s.lastSuccessAt) + (s.ageDays != null ? ' (' + s.ageDays + '일 전, 기대 주기 ' + s.freshDays + '일)' : ''),
    s.homepage ? '- 수집처: ' + s.homepage : '',
    '',
    '### 찾은 문제',
    ...s.flags.map((f) => '- ' + BT + f.code + BT + ' ' + f.message),
    '',
    '### 뜻',
    '- stale: 기대 주기 안에 새 데이터가 들어오지 않았습니다. 사이트 구조가 바뀌었거나, 막혔거나, 서비스가 끝났을 수 있습니다.',
    '- zero: 데이터가 0건입니다.',
    '- drop: 직전 기록보다 건수가 절반 아래로 줄었습니다.',
    '- fallback: 수집기가 새 데이터를 못 받아 예전 데이터를 그대로 남겼습니다(작업은 성공처럼 끝남).',
    '',
    '회복하면 이 이슈는 자동으로 닫힙니다.' + (runUrl ? ' 확인한 실행: ' + runUrl : ''),
  ].join('\n');
}

function main() {
  try {
    const labels = gh(['label', 'list', '--limit', '200', '--json', 'name', '--jq', '.[].name']).split('\n');
    if (!labels.includes(LABEL)) gh(['label', 'create', LABEL, '--color', 'D93F0B', '--description', '수집처별 신선도 감시']);
  } catch (e) {
    console.warn('[freshness-issues] label check failed: ' + e);
  }
  const open = JSON.parse(gh(['issue', 'list', '--label', LABEL, '--state', 'open', '--limit', '200', '--json', 'number,title']) || '[]');
  const openByKey = new Map(open.map((i) => [keyFromTitle(i.title), i]).filter(([k]) => k));
  const flaggedKeys = new Set(flagged.map((s) => s.key));

  for (const s of flagged) {
    const existing = openByKey.get(s.key);
    if (existing) {
      gh(['issue', 'edit', String(existing.number), '--title', titleFor(s), '--body', bodyFor(s)]);
      console.log('[freshness-issues] updated #' + existing.number + ' ' + s.key);
    } else {
      gh(['issue', 'create', '--title', titleFor(s), '--label', LABEL, '--body', bodyFor(s)]);
      console.log('[freshness-issues] opened ' + s.key);
    }
  }
  for (const [key, issue] of openByKey) {
    if (flaggedKeys.has(key)) continue;
    gh(['issue', 'close', String(issue.number), '--comment', '수집이 다시 정상으로 돌아와 자동으로 닫습니다.' + (runUrl ? ' ' + runUrl : '')]);
    console.log('[freshness-issues] closed #' + issue.number + ' ' + key);
  }
}

main();
