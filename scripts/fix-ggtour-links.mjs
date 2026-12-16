#!/usr/bin/env node
/**
 * 경기관광플랫폼(ggtour) 상세 주소 고치기.
 * 2026년 하반기 ggtour가 상세 주소를 숫자(/travel-info/tourism-info/1597)에서
 * 고유 ID(UUID, /travel-info/tourism-info/725e41fd-…)로 바꾸면서 숫자 주소는 오류(500)가 난다.
 * 우리 데이터의 id(ggt_<UUID>)에 이미 그 UUID가 있으므로, 공개 API로 살아 있는지 확인한 뒤 링크를 바꾼다.
 * 확인이 안 되는 항목은 그대로 두고(화면에서는 네이버 검색으로 대체됨) 건수만 알린다.
 *
 * 사용: node scripts/fix-ggtour-links.mjs [--dry-run]
 */
import fs from 'fs';
import path from 'path';

const root = process.cwd();
const FILES = ['src/data/tourism.json', 'src/data/performances.json'];
const dryRun = process.argv.includes('--dry-run');
const CONCURRENCY = Number(process.env.GGTOUR_CONCURRENCY || 4);
const ORIGIN = 'https://ggtour.or.kr';
const NUMERIC = /ggtour\.or\.kr\/travel-info\/tourism-info\/\d+\/?$/i;
const UUID = /^ggt_([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

export function uuidFromId(id) {
  const m = String(id || '').match(UUID);
  return m ? m[1].toLowerCase() : null;
}

async function isLive(uuid) {
  try {
    const res = await fetch(ORIGIN + '/api/v1/travel-info/tourism-info/' + uuid, { headers: { 'User-Agent': 'Mozilla/5.0 CultureFlowBot', Accept: 'application/json' } });
    if (!res.ok) return false;
    const body = await res.json();
    return body?.code === 0 && body?.data && body.data.isShow !== false;
  } catch {
    return false;
  }
}

async function main() {
  const uuids = new Set();
  const datasets = [];
  for (const rel of FILES) {
    const abs = path.join(root, rel);
    if (!fs.existsSync(abs)) continue;
    const data = JSON.parse(fs.readFileSync(abs, 'utf8'));
    if (!Array.isArray(data)) continue;
    datasets.push({ rel, abs, data });
    for (const item of data) {
      const uuid = uuidFromId(item?.id);
      if (uuid && NUMERIC.test(String(item.link || ''))) uuids.add(uuid);
    }
  }
  const list = Array.from(uuids);
  const live = new Map();
  for (let i = 0; i < list.length; i += CONCURRENCY) {
    const chunk = list.slice(i, i + CONCURRENCY);
    const results = await Promise.all(chunk.map(isLive));
    chunk.forEach((uuid, idx) => live.set(uuid, results[idx]));
  }
  const liveCount = Array.from(live.values()).filter(Boolean).length;
  console.log('[ggtour-links] numeric links ' + list.length + ', live on new URL ' + liveCount + ', not confirmed ' + (list.length - liveCount));
  for (const ds of datasets) {
    let changed = 0;
    for (const item of ds.data) {
      const uuid = uuidFromId(item?.id);
      if (!uuid || !live.get(uuid) || !NUMERIC.test(String(item.link || ''))) continue;
      const url = ORIGIN + '/travel-info/tourism-info/' + uuid;
      item.link = url;
      if (item.website && NUMERIC.test(String(item.website))) item.website = url;
      changed++;
    }
    if (changed > 0 && !dryRun) fs.writeFileSync(ds.abs, JSON.stringify(ds.data, null, 2) + '\n');
    console.log('[ggtour-links] ' + ds.rel + ': ' + changed + ' link(s) ' + (dryRun ? 'would change' : 'changed'));
  }
}

if (process.argv[1] && /fix-ggtour-links\.mjs$/.test(process.argv[1])) {
  main().catch((e) => { console.error('[ggtour-links] failed (non-blocking): ' + e); process.exit(0); });
}
