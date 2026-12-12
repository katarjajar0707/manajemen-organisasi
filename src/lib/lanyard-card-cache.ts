/**
 * Cache URL kartu lanyard per pengguna di localStorage, supaya beranda dapat
 * langsung memakai kartu profil tanpa menunggu pengecekan Storage.
 * Hanya menyimpan URL publik; kunci memakai UUID pengguna dari server.
 */
const PREFIX = 'lanyard-card:';
const TTL_MS = 24 * 60 * 60 * 1000;

interface CachedCard {
  url: string;
  ts: number;
}

export function readCachedCard(userId: string): string | null {
  try {
    const raw = window.localStorage.getItem(PREFIX + userId);
    if (!raw) return null;
    const entry = JSON.parse(raw) as CachedCard;
    if (typeof entry.url !== 'string' || Date.now() - entry.ts > TTL_MS) return null;
    return entry.url;
  } catch {
    return null;
  }
}

export function writeCachedCard(userId: string, url: string) {
  try {
    window.localStorage.setItem(PREFIX + userId, JSON.stringify({ url, ts: Date.now() } satisfies CachedCard));
  } catch {
    // Storage penuh/dinonaktifkan: cache hanyalah optimasi.
  }
}

export function clearCachedCards(userId?: string | null) {
  try {
    if (userId) {
      window.localStorage.removeItem(PREFIX + userId);
      return;
    }
    Object.keys(window.localStorage)
      .filter((key) => key.startsWith(PREFIX))
      .forEach((key) => window.localStorage.removeItem(key));
  } catch {
    // diabaikan
  }
}
