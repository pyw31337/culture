#!/usr/bin/env node
/**
 * 경기관광플랫폼(ggtour) 상세 주소 고치기.
 * 2026년 하반기 ggtour가 상세 주소를 숫자(/travel-info/tourism-info/1597)에서
 * 고유 ID(UUID, /travel-info/tourism-info/725e41fd-…)로 바꾸면서 숫자 주소는 오류(500)가 난다.
 * 우리 데이터의 id(ggt_<UUID>)에 이미 그 UUID가 있으므로, 공개 API로 살아 있는지 확인한 뒤 링크를 바꾼다.
 * 확인이 안 되는 항목은 그대로 두고(화면에서는 네이버 검색으로 대체됨) 건수만 알린다.
 *
 * 빈 칸 채우기(2026-12): tourism.json의 경기관광 항목 350곳은 설명·이용시간·휴무일·요금·주차·홈페이지가
 * 모두 비어 있었다(정기 수집 계획에 경기관광 상세 수집이 없음). 같은 공개 상세 API로 **빈 칸만** 채운다.
 * 이미 값이 있으면 덮어쓰지 않는다. 한 번에 GGTOUR_FILL_MAX(기본 400)곳까지.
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

const FILL_MAX = Number(process.env.GGTOUR_FILL_MAX || 400);

async function fetchDetail(uuid) {
  try {
    const res = await fetch(ORIGIN + '/api/v1/travel-info/tourism-info/' + uuid, { headers: { 'User-Agent': 'Mozilla/5.0 CultureFlowBot', Accept: 'application/json' } });
    if (!res.ok) return null;
    const body = await res.json();
    return body?.code === 0 && body?.data && body.data.isShow !== false ? body.data : null;
  } catch {
    return null;
  }
}

async function isLive(uuid) {
  return Boolean(await fetchDetail(uuid));
}

/** API 값의 <br>·태그·엔티티를 걷어 낸 한 줄(줄바꿈은 ' / '로). */
export function htmlText(value) {
  if (value === undefined || value === null) return '';
  return String(value)
    .replace(/<br\s*\/?>/gi, '\u0001') // 줄바꿈 표시(주소의 // 와 섞이지 않게 임시 문자로)
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&quot;/gi, '"').replace(/&#39;/gi, "'").replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .replace(/\s*\u0001[\s\u0001]*/g, '\u0001')
    .replace(/^\u0001|\u0001$/g, '')
    .replace(/\u0001/g, ' / ')
    .trim();
}

export function homepageFromHtml(value) {
  const raw = String(value ?? '');
  const href = raw.match(/href=["']([^"']+)["']/i)?.[1];
  return (href || htmlText(raw).match(/https?:\/\/\S+/)?.[0] || '').trim();
}

/** 상세 API 응답 → 우리 항목 칸. 값이 없는 칸은 빼서 돌려준다. */
export function detailFields(d) {
  const add = d?.additionalDetail || {};
  const fields = {
    description: htmlText(d?.overview),
    operatingHours: htmlText(add.useTime),
    closedDays: htmlText(add.restDate),
    priceDetail: htmlText(add.useFee),
    parking: htmlText(add.parkingInfo),
    parkingFee: htmlText(add.parkingFee),
    website: homepageFromHtml(d?.homepage),
    address: htmlText(d?.addr1),
    contact: htmlText(d?.tel),
  };
  return Object.fromEntries(Object.entries(fields).filter(([, v]) => v));
}

/** 빈 칸만 채운다. 바뀐 칸 이름 목록을 돌려준다. */
export function fillBlanks(item, fields) {
  const filled = [];
  for (const [key, value] of Object.entries(fields)) {
    const cur = item[key];
    if (cur === undefined || cur === null || String(cur).trim() === '') {
      item[key] = value;
      filled.push(key);
    }
  }
  return filled;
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

  // 빈 칸 채우기: 화면에 쓰는 tourism.json에서 설명이 빈 경기관광 항목만 상세 API로 채운다(함께 받은 다른 빈 칸도 채움).
  // 설명 기준으로만 고르므로, 요금처럼 원천에 원래 없는 칸 때문에 매번 다시 조회하지 않는다.
  for (const ds of datasets.filter((d) => d.rel === 'src/data/tourism.json')) {
    const targets = ds.data.filter((item) => uuidFromId(item?.id) && !String(item.description ?? '').trim()).slice(0, FILL_MAX);
    if (!targets.length) continue;
    let items = 0;
    const byField = {};
    for (let i = 0; i < targets.length; i += CONCURRENCY) {
      const chunk = targets.slice(i, i + CONCURRENCY);
      const details = await Promise.all(chunk.map((item) => fetchDetail(uuidFromId(item.id))));
      chunk.forEach((item, idx) => {
        if (!details[idx]) return;
        const filled = fillBlanks(item, detailFields(details[idx]));
        if (filled.length) items++;
        for (const k of filled) byField[k] = (byField[k] || 0) + 1;
      });
    }
    if (items > 0 && !dryRun) fs.writeFileSync(ds.abs, JSON.stringify(ds.data, null, 2) + '\n');
    console.log('[ggtour-fill] ' + ds.rel + ': checked ' + targets.length + ', filled ' + items + ' item(s) ' + JSON.stringify(byField) + (dryRun ? ' (dry-run)' : ''));
  }
}

if (process.argv[1] && /fix-ggtour-links\.mjs$/.test(process.argv[1])) {
  main().catch((e) => { console.error('[ggtour-links] failed (non-blocking): ' + e); process.exit(0); });
}
