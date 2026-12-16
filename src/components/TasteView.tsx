'use client';

/**
 * 렛츠 컬처 — 내 취향 & 맞춤 추천 (TasteView)
 *
 * 좋아요(♥)한 전시·공연·축제·행사의 공통점을 겹쳐 취향을 읽고, 그 결에 맞는 콘텐츠를
 * "왜 골랐는지"와 함께 보여줍니다. 계산은 브라우저에서 하고 서버에는 좋아요만 저장합니다.
 *   · 재료: 장르 · 지역 · 요금대 · 실내/야외 · 평일/주말 · 관람연령
 *   · 후보: /data/taste-index.json (scripts/build-taste-index.mjs 가 빌드 때 만든다)
 *   · 좋아요가 없으면 인기·입문 콘텐츠와 안내를 먼저 보여줍니다.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

type Index = {
  genres: string[]; regions: string[]; prices: string[]; indoor: string[]; time: string[]; age: string[];
  items: (string | number | number[])[][];
};
type LetsAuth = {
  token: string | null; reactions: Record<string, { value: number }>; init(): Promise<unknown>;
  on(ev: string, fn: () => void): void; setReaction(item: string, value: number, meta?: Record<string, string>): Promise<number | null>;
  myViews?(opts?: { limit?: number }): Promise<{ item: string }[]>;
};

const W = { g: 1.0, r: 0.6, p: 0.55, i: 0.7, t: 0.5, a: 0.45 } as const;
const BASE = process.env.NEXT_PUBLIC_BASE_PATH || '';
const LIKES_KEY = 'culture_likes';


const heartSvg = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 20s-7-4.4-9-9.2C1.7 7.5 4 4.5 7.2 4.5c2 0 3.5 1.1 4.8 2.8 1.3-1.7 2.8-2.8 4.8-2.8 3.2 0 5.5 3 4.2 6.3C19 15.6 12 20 12 20z" />
  </svg>
);

const esc = (s: string) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
const readLikes = (): string[] => {
  try { const v = JSON.parse(localStorage.getItem(LIKES_KEY) || '[]'); return Array.isArray(v) ? v.map(String) : []; } catch { return []; }
};
const writeLikes = (ids: string[]) => {
  try { localStorage.setItem(LIKES_KEY, JSON.stringify(ids)); } catch { /* 저장 불가 */ }
};

export default function TasteView({ embedded = false }: { embedded?: boolean } = {}) {
  const [idx, setIdx] = useState<Index | null>(null);
  const [likes, setLikes] = useState<string[]>([]);
  const [authReady, setAuthReady] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  const auth = useCallback((): LetsAuth | null => (window as unknown as { LetsAuth?: LetsAuth }).LetsAuth || null, []);

  // 사이트와 같은 테마로 (홈은 저장값이 없으면 라이트 테마를 쓴다)
  useEffect(() => {
    try {
      const stored = localStorage.getItem('theme');
      document.documentElement.classList.toggle('dark', stored === 'dark');
    } catch { /* 무시 */ }
  }, []);

  // 1) 색인과 좋아요(이 기기 + 렛츠 계정)를 읽는다
  useEffect(() => {
    let alive = true;
    (async () => {
      let data: Index | null = null;
      try {
        const r = await fetch(`${BASE}/data/taste-index.json`, { cache: 'force-cache' });
        if (r.ok) data = (await r.json()) as Index;
      } catch { data = null; }
      if (!alive) return;
      setIdx(data || { genres: [], regions: [], prices: [], indoor: [], time: [], age: [], items: [] });
      let ids = readLikes();
      for (let i = 0; i < 40; i++) {
        const A = auth();
        if (A) {
          try { await A.init(); } catch { /* 로그인 전 */ }
          Object.keys(A.reactions || {}).forEach((k) => {
            if (k.startsWith('culture:') && A.reactions[k].value === 1) {
              const id = k.slice('culture:'.length);
              if (!ids.includes(id)) ids = [...ids, id];
            }
          });
          break;
        }
        await new Promise((r) => setTimeout(r, 150));
      }
      if (!alive) return;
      setLikes(ids);
      setAuthReady(true);
    })();
    return () => { alive = false; };
  }, [auth]);

  const toggle = useCallback(async (id: string, meta: { title: string; thumb: string; venue: string }) => {
    const has = likes.includes(id);
    const next = has ? likes.filter((x) => x !== id) : [...likes, id];
    setLikes(next);
    writeLikes(next);
    const A = auth();
    if (A && A.token) {
      try {
        await A.setReaction(id, has ? 0 : 1, {
          title: meta.title,
          subtitle: meta.venue,
          target_url: `${location.origin}${BASE}/#p=${encodeURIComponent(id)}`,
          image_url: meta.thumb ? `${location.origin}${meta.thumb.startsWith('http') ? '' : BASE}${meta.thumb}` : '',
        });
      } catch { /* 서버 저장 실패 — 기기에는 남아 있다 */ }
    }
  }, [likes, auth]);

  const model = useMemo(() => {
    if (!idx || !authReady) return null;
    const facets = (item: (string | number | number[])[]) => {
      const out: string[] = [];
      const g = Number(item[2]), r = Number(item[3]), p = Number(item[4]), ind = Number(item[5]), t = Number(item[6]), a = Number(item[7]);
      if (g < idx.genres.length) out.push(`g:${g}`);
      if (r < idx.regions.length) out.push(`r:${r}`);
      out.push(`p:${p}`);
      if (ind < 2) out.push(`i:${ind}`);
      if (t < 3) out.push(`t:${t}`);
      if (a < 5) out.push(`a:${a}`);
      return out;
    };
    const labelOf = (f: string) => {
      const [k, v] = f.split(':');
      if (k === 'g') return idx.genres[+v] || '';
      if (k === 'r') return idx.regions[+v] ? `${idx.regions[+v]}` : '';
      if (k === 'p') return idx.prices[+v] || '';
      if (k === 'i') return idx.indoor[+v] || '';
      if (k === 't') return idx.time[+v] || '';
      if (k === 'a') return idx.age[+v] || '';
      return v;
    };
    const byId = new Map<string, (string | number | number[])[]>();
    idx.items.forEach((it) => byId.set(String(it[0]), it));

    const counts = new Map<string, { like: number }>();
    const liked = likes.map((id) => byId.get(id)).filter(Boolean) as (string | number | number[])[][];
    liked.forEach((it) => facets(it).forEach((f) => {
      const c = counts.get(f) || { like: 0 };
      c.like += 1;
      counts.set(f, c);
    }));
    const n = liked.length || 1;
    const weights = [...counts.entries()].map(([f, c]) => {
      const kind = f.split(':')[0] as keyof typeof W;
      return { f, w: (c.like / n) * (W[kind] || 0.4), like: c.like, label: labelOf(f) };
    }).filter((x) => x.w > 0.004).sort((a, b) => b.w - a.w);
    const wmap = new Map(weights.map((x) => [x.f, x.w]));

    const likedSet = new Set(likes);
    const scored: { it: (string | number | number[])[]; score: number; reasons: { f: string; w: number; label: string }[] }[] = [];
    idx.items.forEach((it, order) => {
      const id = String(it[0]);
      if (likedSet.has(id)) return;
      let score = 0;
      const reasons: { f: string; w: number; label: string }[] = [];
      const seen = new Set<string>();
      let matched = 0;
      facets(it).forEach((f) => {
        const w = wmap.get(f);
        if (!w) return;
        score += w;
        matched += 1;
        const lb = labelOf(f);
        if (w > 0.05 && !seen.has(lb)) { seen.add(lb); reasons.push({ f, w, label: lb }); }
      });
      if (score <= 0) return;
      score = score / (1 + 0.12 * matched);
      score += Math.max(0, 1 - order / 600) * 0.08;   // 같은 점수면 앞쪽(곧 열리는) 콘텐츠
      reasons.sort((a, b) => b.w - a.w);
      scored.push({ it, score, reasons: reasons.slice(0, 3) });
    });
    scored.sort((a, b) => b.score - a.score);
    const recs: typeof scored = [];
    const perGenre: Record<number, number> = {};
    const perRegion: Record<number, number> = {};
    for (const x of scored) {
      const g = Number(x.it[2]);
      const r = Number(x.it[3]);
      if ((perGenre[g] || 0) >= 4) continue;
      if ((perRegion[r] || 0) >= 3) continue;
      perGenre[g] = (perGenre[g] || 0) + 1;
      perRegion[r] = (perRegion[r] || 0) + 1;
      recs.push(x);
      if (recs.length >= 20) break;
    }

    // 좋아요가 없을 때: 장르·지역이 고루 섞인 입문 목록
    const starters: typeof scored = [];
    const pg: Record<number, number> = {};
    const pr: Record<number, number> = {};
    for (const it of idx.items) {
      const g = Number(it[2]);
      const r = Number(it[3]);
      if ((pg[g] || 0) >= 2 || (pr[r] || 0) >= 1) continue;
      pg[g] = (pg[g] || 0) + 1;
      pr[r] = (pr[r] || 0) + 1;
      starters.push({ it, score: 0, reasons: [] });
      if (starters.length >= 12) break;
    }
    return { liked, weights, wmap, recs, starters, labelOf, byId };
  }, [idx, likes, authReady]);

  const sentence = useMemo(() => {
    if (!model) return '';
    const picks: string[] = [];
    ['g', 'i', 't', 'p', 'r'].forEach((k) => {
      const top = model.weights.find((x) => x.f.startsWith(k + ':') && x.label);
      if (top && picks.length < 4 && !picks.includes(top.label)) picks.push(top.label);
    });
    return picks.join(' · ');
  }, [model]);

  const groups = useCallback((kind: string, n: number) => (model ? model.weights.filter((x) => x.f.startsWith(kind + ':')).slice(0, n) : []), [model]);

  const Bars = ({ items }: { items: { w: number; label: string }[] }) => {
    if (!items.length) return <p className="mut">—</p>;
    const max = Math.max(...items.map((x) => x.w), 0.001);
    return (
      <>
        {items.map((x, i) => (
          <div className="bar" key={`${x.label}-${i}`}>
            <span className="l">{x.label}</span>
            <span className="t"><i style={{ width: `${Math.max(5, (x.w / max) * 100).toFixed(1)}%` }} /></span>
            <b className="v">{Math.round(x.w * 100)}</b>
          </div>
        ))}
      </>
    );
  };

  const rowHtml = (x: { it: (string | number | number[])[]; reasons?: { label: string }[] }) => {
    const id = String(x.it[0]);
    const title = String(x.it[1]);
    const thumb = String(x.it[8] || '');
    const venue = String(x.it[9] || '');
    const meta = [model?.labelOf(`g:${x.it[2]}`), model?.labelOf(`r:${x.it[3]}`), model?.labelOf(`i:${x.it[5]}`), model?.labelOf(`p:${x.it[4]}`)].filter(Boolean).join(' · ');
    const why = (x.reasons || []).map((r) => `<span>${esc(r.label)}</span>`).join('');
    const on = likes.includes(id);
    return `<article class="row" data-id="${esc(id)}">
      <a class="thumb" href="${BASE}/#p=${encodeURIComponent(id)}" aria-label="${esc(title)} 보기">${thumb ? `<img src="${esc(/^https?:\/\//.test(thumb) ? thumb : BASE + thumb)}" alt="" loading="lazy">` : ''}</a>
      <div>
        <a class="name" href="${BASE}/#p=${encodeURIComponent(id)}">${esc(title)}</a>
        <p class="meta">${esc(meta)}${venue ? ' · ' + esc(venue) : ''}</p>
        ${why ? `<p class="why">${why}</p>` : ''}
      </div>
      <div class="acts">
        <button type="button" class="heart${on ? ' on' : ''}" data-like="${esc(id)}" data-title="${esc(title)}" data-thumb="${esc(thumb)}" data-venue="${esc(venue)}" aria-pressed="${on}" aria-label="${esc(title)} 좋아요"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M12 20s-7-4.4-9-9.2C1.7 7.5 4 4.5 7.2 4.5c2 0 3.5 1.1 4.8 2.8 1.3-1.7 2.8-2.8 4.8-2.8 3.2 0 5.5 3 4.2 6.3C19 15.6 12 20 12 20z"/></svg></button>
      </div>
    </article>`;
  };

  // 하트 클릭 — 문서 단위 위임
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const onClick = (e: MouseEvent) => {
      const b = (e.target as HTMLElement)?.closest?.('[data-like]') as HTMLElement | null;
      if (!b) return;
      e.preventDefault();
      const id = b.dataset.like || '';
      const meta = { title: b.dataset.title || '', thumb: b.dataset.thumb || '', venue: b.dataset.venue || '' };
      const on = likes.includes(id);
      document.querySelectorAll(`[data-like="${CSS.escape(id)}"]`).forEach((x) => {
        x.classList.toggle('on', !on);
        x.setAttribute('aria-pressed', String(!on));
      });
      toggle(id, meta);
    };
    el.addEventListener('click', onClick);
    return () => el.removeEventListener('click', onClick);
  }, [likes, toggle]);

  const nLike = model?.liked.length || 0;
  const body = !idx || !model ? (
    <p className="mut" style={{ padding: '40px 0' }}>불러오는 중…</p>
  ) : nLike === 0 ? (
    <>
      <section className="state">
        <h2>아직 좋아요한 콘텐츠가 없습니다</h2>
        <p>전시·공연·축제 카드의 <b>♥</b>를 누르면 그 콘텐츠들의 공통점(장르·지역·요금대·실내/야외·평일/주말·관람연령)을 모아
          취향을 읽고 <b>취향 맞춤 추천</b>을 만들어 드립니다. 좋아요는 렛츠 계정에도 저장되어 다른 기기에서 이어집니다.</p>
        <div className="btns"><a className="btn" href={`${BASE}/`}>콘텐츠 둘러보기</a></div>
      </section>
      <section className="sec">
        <h2>입문 추천 — 지금 볼 만한 콘텐츠</h2>
        <p className="desc">좋아요를 누르면 이 자리가 나만을 위한 추천으로 바뀝니다.</p>
        <div className="list" dangerouslySetInnerHTML={{ __html: model.starters.map(rowHtml).join('') }} />
      </section>
    </>
  ) : (
    <>
      <section className="prof">
        <h2>{sentence || '취향을 모으는 중'}</h2>
        <p className="sub">좋아요 <b>{nLike}</b>개의 공통점에서 뽑았습니다.</p>
        <div className="cloud">{groups('g', 6).concat(groups('i', 2)).map((x, i) => <span className="kw" key={`${x.label}-${i}`}>{x.label}</span>)}</div>
        {nLike < 3 && <p className="hint">3개만 더 좋아요를 누르면 취향이 더 또렷해집니다.</p>}
      </section>
      <div className="grid2">
        <div className="col"><h3>장르</h3><Bars items={groups('g', 5)} /></div>
        <div className="col"><h3>지역</h3><Bars items={groups('r', 4)} /></div>
        <div className="col"><h3>실내 · 야외</h3><Bars items={groups('i', 2)} /></div>
        <div className="col"><h3>요금대</h3><Bars items={groups('p', 5)} /></div>
        <div className="col"><h3>평일 · 주말</h3><Bars items={groups('t', 3)} /></div>
        <div className="col"><h3>관람 연령</h3><Bars items={groups('a', 5)} /></div>
      </div>
      <section className="sec">
        <h2>취향 맞춤 추천</h2>
        <p className="desc">좋아요한 콘텐츠의 결에 가까운 <b>{model.recs.length}개</b>입니다. 왜 골랐는지 함께 붙였습니다.</p>
        <div className="list" dangerouslySetInnerHTML={{ __html: model.recs.map(rowHtml).join('') || '<p class="mut">추천할 콘텐츠를 찾지 못했습니다.</p>' }} />
      </section>
    </>
  );

  const Shell = (embedded ? 'section' : 'main') as 'section' | 'main';

  return (
    <Shell className={embedded ? 'ctv is-emb' : 'ctv'}>
      <div className="ctv-in" ref={boxRef}>
        <div className="top">
          <div>
            <p className="ey">My Taste</p>
            {embedded ? <h2 className="emb-h">내 취향 분석</h2> : <h1>내 취향</h1>}
            {!embedded && (
              <p className="lead">좋아요(♥)를 누른 전시·공연·축제의 장르 · 지역 · 요금대 · 실내/야외 · 평일/주말 · 관람연령을
              겹쳐 보여줍니다. 좋아하는 결이 쌓일수록 추천이 정확해집니다.</p>
            )}
          </div>
          <span className="sum">{model ? <>좋아요 <b>{nLike}</b>개</> : '불러오는 중'}</span>
        </div>
        {body}
      </div>
    </Shell>
  );
}
