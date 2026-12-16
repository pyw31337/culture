#!/usr/bin/env node
// 수집 계약 검증 (shadow 모드)
//
// scripts/collection-contract.json에 등록된 31개 소스(src/lib/source-registry.ts의
// SOURCE_REGISTRY와 일치해야 함)에 대해 다음만 판정한다.
//   - 파일 존재/JSON 파싱 가능 여부
//   - 빈 목록 허용 여부 (allow_empty 차등: 허용 소스만 빈 목록이 정상)
//   - 직전 커밋(HEAD) 대비 급감: warning_ratio 미만 경고, hold_ratio 미만 보류(hold)
// date 필드는 필수로 요구하지 않는다. 날짜 없는 상시 항목이 정상이기 때문이다.
//
// shadow 모드에서는 판정과 무관하게 절대 차단하지 않는다. 항상 종료 코드 0으로
// 끝나고 상태 파일(public/data/collection-contract-status.json)만 기록한다.
// 의존성이 없어 npm install이 실패한 사이클에서도 실행할 수 있다.
//
// 사용법: node scripts/validate-collection-contract.mjs [--status <path>]
import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const ROOT = process.cwd();
const CONTRACT_PATH = 'scripts/collection-contract.json';
const DEFAULT_STATUS_PATH = 'public/data/collection-contract-status.json';

function parseArgs(argv) {
  const args = { status: null };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--status') args.status = argv[i + 1] || null;
  }
  return args;
}

function countOf(value) {
  if (Array.isArray(value)) return value.length;
  if (value && typeof value === 'object') {
    for (const key of ['items', 'records', 'data', 'results']) {
      if (Array.isArray(value[key])) return value[key].length;
    }
  }
  return null;
}

function readCount(relPath) {
  try {
    const parsed = JSON.parse(readFileSync(join(ROOT, relPath), 'utf8'));
    return { count: countOf(parsed), error: null };
  } catch (error) {
    return { count: null, error: error && error.code === 'ENOENT' ? 'missing_file' : 'unparseable' };
  }
}

// 직전 커밋에 기록된 건수가 급감 판정의 기준선이다. 새 파일이면 기준선이 없다.
function baselineCount(relPath) {
  try {
    const raw = execFileSync('git', ['show', `HEAD:${relPath}`], {
      cwd: ROOT,
      encoding: 'utf8',
      maxBuffer: 128 * 1024 * 1024,
    });
    return countOf(JSON.parse(raw));
  } catch {
    return null;
  }
}

function registryEntries(relPath) {
  try {
    const text = readFileSync(join(ROOT, relPath), 'utf8');
    return [...text.matchAll(/\{ key: '([^']+)', file: '([^']+)'/g)].map((m) => ({
      key: m[1],
      file: m[2],
    }));
  } catch {
    return null;
  }
}

function contractIssues(contract) {
  const issues = [];
  if (contract.mode !== 'shadow') issues.push(`mode_not_shadow:${contract.mode}`);
  if (contract.date_required) issues.push('date_required_forbidden');
  const sources = Array.isArray(contract.sources) ? contract.sources : [];
  const seen = new Set();
  for (const source of sources) {
    if (seen.has(source.key)) issues.push(`duplicate_source:${source.key}`);
    seen.add(source.key);
  }
  const registry = registryEntries(contract.registry || 'src/lib/source-registry.ts');
  if (!registry) {
    issues.push('registry_unreadable');
    return issues;
  }
  const byKey = new Map(sources.map((s) => [s.key, s]));
  for (const entry of registry) {
    const source = byKey.get(entry.key);
    if (!source) issues.push(`missing_source:${entry.key}`);
    else if (source.file !== entry.file) issues.push(`file_mismatch:${entry.key}`);
  }
  const registryKeys = new Set(registry.map((e) => e.key));
  for (const source of sources) {
    if (!registryKeys.has(source.key)) issues.push(`unregistered_source:${source.key}`);
  }
  return issues;
}

function judgeSource(source, contract) {
  const drop = contract.drop || {};
  const warningRatio = drop.warning_ratio ?? 0.7;
  const holdRatio = drop.hold_ratio ?? 0.5;
  const minBaselineForWarning = drop.min_baseline_for_warning ?? 10;
  const minBaselineForHold = drop.min_baseline_for_hold ?? 20;
  const relPath = `${contract.data_dir || 'src/data'}/${source.file}`;
  const { count, error } = readCount(relPath);
  const baseline = baselineCount(relPath);
  const ratio = count !== null && baseline ? Math.round((count / baseline) * 10000) / 10000 : null;
  const reasons = [];
  let verdict = 'ok';

  if (count === null) {
    verdict = 'hold';
    reasons.push(error || 'unexpected_shape');
  } else {
    if (count === 0 && !source.allow_empty) {
      verdict = 'hold';
      reasons.push('empty_not_allowed');
    }
    if (count === 0 && source.allow_empty) reasons.push('empty_allowed');
    // allow_empty여도 큰 목록이 갑자기 사라지는 것은 급감으로 따로 판정한다.
    if (ratio !== null && baseline >= minBaselineForHold && ratio < holdRatio) {
      verdict = 'hold';
      reasons.push('sharp_drop_hold');
    } else if (ratio !== null && baseline >= minBaselineForWarning && ratio < warningRatio) {
      if (verdict !== 'hold') verdict = 'warning';
      reasons.push('sharp_drop_warning');
    }
  }

  return {
    key: source.key,
    file: source.file,
    allowEmpty: Boolean(source.allow_empty),
    count,
    baseline,
    ratio,
    verdict,
    reasons,
  };
}

function writeStatus(statusPath, status) {
  const absPath = resolve(ROOT, statusPath);
  mkdirSync(dirname(absPath), { recursive: true });
  const tmpPath = `${absPath}.tmp`;
  writeFileSync(tmpPath, `${JSON.stringify(status, null, 2)}\n`);
  renameSync(tmpPath, absPath);
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const contract = JSON.parse(readFileSync(join(ROOT, CONTRACT_PATH), 'utf8'));
  const statusPath = args.status || contract.status_file || DEFAULT_STATUS_PATH;
  const issues = contractIssues(contract);
  const sources = (Array.isArray(contract.sources) ? contract.sources : []).map((source) =>
    judgeSource(source, contract),
  );
  const summary = {
    sources: sources.length,
    ok: sources.filter((s) => s.verdict === 'ok').length,
    warning: sources.filter((s) => s.verdict === 'warning').length,
    hold: sources.filter((s) => s.verdict === 'hold').length,
    emptyAllowed: sources.filter((s) => s.reasons.includes('empty_allowed')).length,
  };
  const verdict =
    summary.hold > 0 || issues.length > 0 ? 'hold' : summary.warning > 0 ? 'warning' : 'ok';
  const status = {
    version: 1,
    mode: 'shadow',
    blocked: false,
    wouldBlock: verdict === 'hold',
    verdict,
    checkedAt: new Date().toISOString(),
    dateRequired: false,
    contract: CONTRACT_PATH,
    summary,
    contractIssues: issues,
    sources,
  };
  writeStatus(statusPath, status);

  console.log(
    `[collection-contract][shadow] verdict=${verdict} sources=${summary.sources} ` +
      `ok=${summary.ok} warning=${summary.warning} hold=${summary.hold} ` +
      `empty_allowed=${summary.emptyAllowed} blocked=false status=${statusPath}`,
  );
  for (const issue of issues) {
    console.log(`[collection-contract][shadow] contract_issue ${issue}`);
  }
  for (const source of sources) {
    if (source.verdict === 'ok' && !source.reasons.includes('empty_allowed')) continue;
    console.log(
      `[collection-contract][shadow] ${source.verdict} ${source.key} ` +
        `count=${source.count} baseline=${source.baseline} ratio=${source.ratio} ` +
        `allow_empty=${source.allowEmpty} reasons=${source.reasons.join(',')}`,
    );
  }
  if (process.env.GITHUB_STEP_SUMMARY) {
    try {
      appendFileSync(
        process.env.GITHUB_STEP_SUMMARY,
        `\n### Collection contract (shadow)\n\n` +
          `- verdict: **${verdict}** (blocked: false)\n` +
          `- sources: ${summary.sources}, ok: ${summary.ok}, warning: ${summary.warning}, ` +
          `hold: ${summary.hold}, empty allowed: ${summary.emptyAllowed}\n` +
          `- status file: \`${statusPath}\`\n`,
      );
    } catch {
      // 요약 기록 실패가 shadow 검증을 막으면 안 된다.
    }
  }
}

try {
  main();
} catch (error) {
  // shadow 모드: 검증 자체가 실패해도 수집을 차단하지 않고 상태 파일에 남긴다.
  const args = parseArgs(process.argv.slice(2));
  const statusPath = args.status || DEFAULT_STATUS_PATH;
  console.log(`[collection-contract][shadow] validator_error ${error && error.message}`);
  try {
    writeStatus(statusPath, {
      version: 1,
      mode: 'shadow',
      blocked: false,
      wouldBlock: true,
      verdict: 'hold',
      checkedAt: new Date().toISOString(),
      dateRequired: false,
      contract: CONTRACT_PATH,
      summary: { sources: 0, ok: 0, warning: 0, hold: 0, emptyAllowed: 0 },
      contractIssues: [`validator_error:${error && error.message}`],
      sources: [],
    });
    console.log(`[collection-contract][shadow] verdict=hold blocked=false status=${statusPath}`);
  } catch (writeError) {
    console.log(
      `[collection-contract][shadow] status_write_failed ${writeError && writeError.message}`,
    );
  }
}
process.exit(0);
