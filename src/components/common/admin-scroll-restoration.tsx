'use client';

import { useEffect, useLayoutEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';

const STORAGE_KEY = 'admin-scroll-positions';
const CONTAINER_SELECTOR = '.app-scroll-container';
const RESTORE_TIMEOUT_MS = 1500;
const PERSIST_DEBOUNCE_MS = 150;
const USER_SCROLL_EVENTS = ['wheel', 'touchstart', 'keydown', 'mousedown'] as const;

type ScrollPositions = Record<string, number>;

function readStoredPositions(): ScrollPositions {
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as ScrollPositions) : {};
  } catch {
    return {};
  }
}

function writeStoredPositions(positions: ScrollPositions) {
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(positions));
  } catch {
    // sessionStorage penuh/tidak tersedia: posisi scroll hanya tidak tersimpan.
  }
}

/**
 * Area scroll halaman admin adalah <main class="app-scroll-container">, bukan window,
 * sehingga pemulihan scroll bawaan Next tidak berlaku. Komponen ini menyimpan posisi
 * scroll per halaman dan memulihkannya saat halaman dikunjungi lagi.
 */
export function AdminScrollRestoration() {
  const pathname = usePathname();
  const positionsRef = useRef<ScrollPositions | null>(null);
  const pathnameRef = useRef(pathname);
  const isRestoringRef = useRef(false);

  const getPositions = () => {
    if (!positionsRef.current) positionsRef.current = readStoredPositions();
    return positionsRef.current;
  };

  // Simpan posisi scroll halaman aktif.
  useEffect(() => {
    const container = document.querySelector<HTMLElement>(CONTAINER_SELECTOR);
    if (!container) return;

    let frame = 0;
    let persistTimer: number | undefined;

    const persist = () => writeStoredPositions(getPositions());

    const handleScroll = () => {
      if (isRestoringRef.current || frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        getPositions()[pathnameRef.current] = container.scrollTop;
        window.clearTimeout(persistTimer);
        persistTimer = window.setTimeout(persist, PERSIST_DEBOUNCE_MS);
      });
    };

    container.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('pagehide', persist);
    return () => {
      container.removeEventListener('scroll', handleScroll);
      window.removeEventListener('pagehide', persist);
      window.cancelAnimationFrame(frame);
      window.clearTimeout(persistTimer);
      persist();
    };
  }, []);

  // Pulihkan posisi (atau mulai dari atas) setiap pindah halaman.
  useLayoutEffect(() => {
    pathnameRef.current = pathname;
    const container = document.querySelector<HTMLElement>(CONTAINER_SELECTOR);
    if (!container) return;

    const target = getPositions()[pathname] ?? 0;
    const startedAt = performance.now();
    let frame = 0;
    isRestoringRef.current = true;

    const stop = () => {
      isRestoringRef.current = false;
      window.cancelAnimationFrame(frame);
      USER_SCROLL_EVENTS.forEach((type) => container.removeEventListener(type, stop));
    };

    // Konten halaman mengalir bertahap (Suspense), jadi ulangi sampai cukup tinggi.
    const tick = () => {
      container.scrollTop = target;
      if (Math.abs(container.scrollTop - target) < 1 || performance.now() - startedAt > RESTORE_TIMEOUT_MS) {
        stop();
        return;
      }
      frame = window.requestAnimationFrame(tick);
    };

    USER_SCROLL_EVENTS.forEach((type) => container.addEventListener(type, stop, { passive: true }));
    tick();
    return stop;
  }, [pathname]);

  return null;
}
