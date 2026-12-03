#!/usr/bin/env node
/**
 * Remove expired monthly calendar shards older than (current KST month - 1)
 * and keep public/data/calendar/manifest.json accurate.
 */
import fs from 'fs';
import path from 'path';

const calDir = path.resolve(process.cwd(), 'public/data/calendar');
if (!fs.existsSync(calDir)) {
  process.exit(0);
}

const nowKst = new Date(Date.now() + 9 * 3600 * 1000);
const curYear = nowKst.getUTCFullYear();
const curMonth = nowKst.getUTCMonth() + 1; // 1..12
const keepFromMonthIdx = curYear * 12 + curMonth - 1; // keep previous month and future

let removed = 0;
for (const name of fs.readdirSync(calDir)) {
  const m = /^(\d{4})-(\d{2})\.json$/.exec(name);
  if (!m) continue;
  const idx = Number(m[1]) * 12 + Number(m[2]);
  if (idx < keepFromMonthIdx) {
    fs.unlinkSync(path.join(calDir, name));
    removed++;
    console.log(`[calendar-ttl] Removed expired calendar shard: ${name}`);
  }
}

const manifestPath = path.join(calDir, 'manifest.json');
if (removed > 0 && fs.existsSync(manifestPath)) {
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));
  const months = {};
  let totalItems = 0;
  for (const name of fs.readdirSync(calDir).sort()) {
    const m = /^(\d{4}-\d{2})\.json$/.exec(name);
    if (!m) continue;
    const arr = JSON.parse(fs.readFileSync(path.join(calDir, name), 'utf-8'));
    const count = Array.isArray(arr) ? arr.length : 0;
    months[m[1]] = count;
    totalItems += count;
  }
  manifest.months = months;
  manifest.totalItems = totalItems;
  fs.writeFileSync(manifestPath, JSON.stringify(manifest));
}
console.log(`[calendar-ttl] Done (removed=${removed}).`);
