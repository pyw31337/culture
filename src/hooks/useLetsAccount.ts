'use client';

import { useEffect, useState } from 'react';

/**
 * 렛츠 통합 계정(lets-auth.js)의 로그인 상태를 화면에 연결한다.
 * SDK는 window.LetsAuth 로 올라오고, 로그인/로그아웃 때 'auth' 이벤트를 보낸다.
 * 이벤트마다 DOM CustomEvent로 한 번만 중계해 컴포넌트들이 같은 상태를 본다.
 */
export type LetsUser = { name?: string | null; email?: string | null } | null;

type LetsAuthLike = {
  user?: LetsUser;
  token?: string | null;
  on?: (ev: string, fn: (payload?: unknown) => void) => unknown;
  openPanel?: (view?: string) => void;
};

const EVENT = 'culture:lets-account';
let relayInstalled = false;

function letsAuth(): LetsAuthLike | null {
  if (typeof window === 'undefined') return null;
  return (window as unknown as { LetsAuth?: LetsAuthLike }).LetsAuth || null;
}

function installRelay() {
  const A = letsAuth();
  if (!A || relayInstalled) return;
  relayInstalled = true;
  const fire = () => window.dispatchEvent(new CustomEvent(EVENT));
  A.on?.('auth', fire);
  A.on?.('ready', fire);
}

export function useLetsAccount() {
  const [user, setUser] = useState<LetsUser>(null);
  const [token, setToken] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let alive = true;

    const sync = () => {
      if (!alive) return;
      const A = letsAuth();
      if (!A) return;
      setUser(A.user || null);
      setToken(A.token || null);
      setReady(true);
    };

    installRelay();
    sync();

    const onChange = () => sync();
    window.addEventListener(EVENT, onChange);

    // SDK가 늦게 올라오는 경우(캐시·차단) 몇 번 더 확인한다.
    let tries = 0;
    const timer = window.setInterval(() => {
      installRelay();
      sync();
      if (++tries > 20) window.clearInterval(timer);
    }, 150);

    return () => {
      alive = false;
      window.removeEventListener(EVENT, onChange);
      window.clearInterval(timer);
    };
  }, []);

  return { user, token, ready, loggedIn: Boolean(token) };
}

/** 렛츠 계정 패널을 연다 — 로그인 전에는 'login', 로그인 뒤에는 'activity'. */
export function openLetsPanel(view: 'login' | 'activity' | 'alerts' = 'login') {
  letsAuth()?.openPanel?.(view);
}

/** 렛츠 계정에서 로그아웃한다. */
export async function letsLogout() {
  const A = letsAuth() as (LetsAuthLike & { logout?: () => Promise<unknown> }) | null;
  await A?.logout?.();
}
