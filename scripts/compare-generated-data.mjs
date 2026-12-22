#!/usr/bin/env node
// Compare two public/data trees ignoring fields that legitimately change on every run
// (timestamps). Prints a Markdown report: which files differ and which keys differ, so the
// "generate in CI instead of committing" check shows real gaps rather than timestamp noise.
//   node scripts/compare-generated-data.mjs <committedDir> <regeneratedDir>
import fs from 'node:fs';
import path from 'node:path';

const [committedDir, regeneratedDir] = process.argv.slice(2);
if (!committedDir || !regeneratedDir) {
  console.error('usage: compare-generated-data.mjs <committedDir> <regeneratedDir>');
  process.exit(2);
}

// Keys whose value is a run timestamp / run id; they differ on every generation.
const VOLATILE = new Set(['posterCheckedAt', 'generatedAt', 'checkedAt', 'updatedAt', 'lastUpdated', 'buildTime', 'builtAt']);
const NOTED = new Set(['dataCollectedAt']); // collection time: counted but not treated as a real difference
const SKIP_FILES = /(^|\/)(build-info|operations-summary)\.json$/;

function list(dir) {
  const out = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, e.name);
      if (e.isDirectory()) walk(full);
      else if (e.name.endsWith('.json')) out.push(path.relative(dir, full).replace(/\\/g, '/'));
    }
  };
  walk(dir);
  return out.sort();
}

const keyCounts = new Map();
const samples = new Map(); // key -> up to 3 { file, id, a, b }
let currentFile = '';
function sample(key, id, a, b) {
  const list = samples.get(key) || [];
  if (list.length < 3) { list.push({ file: currentFile, id, a, b }); samples.set(key, list); }
}
const short = (v) => { const t = typeof v === 'string' ? v : JSON.stringify(v); return t === undefined ? 'undefined' : (t.length > 110 ? t.slice(0, 107) + '...' : t); };
function diff(a, b, key, id) {
  if (typeof a !== typeof b || Array.isArray(a) !== Array.isArray(b) || (a === null) !== (b === null)) {
    keyCounts.set(key, (keyCounts.get(key) || 0) + 1);
    sample(key, id, a, b);
    return 1;
  }
  if (a && typeof a === 'object') {
    let n = 0;
    if (Array.isArray(a)) {
      if (a.length !== b.length) {
        keyCounts.set(`${key}[] length`, (keyCounts.get(`${key}[] length`) || 0) + 1);
        n++;
      }
      for (let i = 0; i < Math.min(a.length, b.length); i++) n += diff(a[i], b[i], key, id);
      return n;
    }
    const rid = typeof a.id === 'string' ? a.id : id;
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if (VOLATILE.has(k)) continue;
      if (!(k in a)) { keyCounts.set(`${k} (only regenerated)`, (keyCounts.get(`${k} (only regenerated)`) || 0) + 1); n++; continue; }
      if (!(k in b)) { keyCounts.set(`${k} (only committed)`, (keyCounts.get(`${k} (only committed)`) || 0) + 1); n++; continue; }
      n += diff(a[k], b[k], k, rid);
    }
    return n;
  }
  if (a !== b) { keyCounts.set(key, (keyCounts.get(key) || 0) + 1); sample(key, id, a, b); return 1; }
  return 0;
}

const committed = new Set(list(committedDir));
const regenerated = new Set(list(regeneratedDir));
const onlyCommitted = [...committed].filter((f) => !regenerated.has(f) && !SKIP_FILES.test(f));
const onlyRegenerated = [...regenerated].filter((f) => !committed.has(f));
const differing = [];
for (const f of committed) {
  if (!regenerated.has(f) || SKIP_FILES.test(f)) continue;
  let a; let b;
  try {
    a = JSON.parse(fs.readFileSync(path.join(committedDir, f), 'utf8'));
    b = JSON.parse(fs.readFileSync(path.join(regeneratedDir, f), 'utf8'));
  } catch { differing.push([f, -1]); continue; }
  currentFile = f;
  const n = diff(a, b, '', '');
  if (n) differing.push([f, n]);
}

const lines = [];
lines.push('## Normalized comparison (timestamps ignored)', '');
lines.push(`- JSON files compared: ${[...committed].filter((f) => regenerated.has(f)).length}`);
lines.push(`- only in committed: ${onlyCommitted.length}`);
lines.push(`- only in regenerated: ${onlyRegenerated.length}`);
lines.push(`- files with real differences: ${differing.length}`, '');
if (onlyCommitted.length) lines.push('### only in committed', '', ...onlyCommitted.map((f) => `- ${f}`), '');
if (keyCounts.size) {
  lines.push('### differing keys (count of values)', '');
  for (const [k, v] of [...keyCounts.entries()].sort((x, y) => y[1] - x[1]).slice(0, 25)) lines.push(`- \`${k || '(root)'}\`: ${v}`);
  lines.push('');
}
lines.push('### examples (committed -> regenerated)', '');
for (const k of ['poster', 'image', 'posterStatus', 'poster_remote', 'id', 'source', 'title', 'dataCollectedAt']) {
  for (const e of samples.get(k) || []) lines.push(`- \`${k}\` ${e.file} id=${e.id || '-'}: ${short(e.a)} -> ${short(e.b)}`);
}
lines.push('');
if (differing.length) {
  lines.push('### files with most differences', '');
  for (const [f, n] of differing.sort((x, y) => y[1] - x[1]).slice(0, 15)) lines.push(`- ${f}: ${n}`);
}
console.log(lines.join('\n'));
