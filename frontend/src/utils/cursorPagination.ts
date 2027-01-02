import type { CursorPage } from '../types';

export interface CursorCollection<T> {
  items: T[];
  pagesLoaded: number;
  complete: boolean;
  error?: string;
}

const MAX_CURSOR_PAGES = 500;

export async function collectCursorPages<T extends { id: string }>(
  loadPage: (cursor?: string) => Promise<CursorPage<T>>,
): Promise<CursorCollection<T>> {
  const items = new Map<string, T>();
  const usedCursors = new Set<string>();
  let cursor: string | undefined;
  let pagesLoaded = 0;

  while (pagesLoaded < MAX_CURSOR_PAGES) {
    let page: CursorPage<T>;
    try {
      page = await loadPage(cursor);
    } catch (error) {
      return {
        items: [...items.values()],
        pagesLoaded,
        complete: false,
        error: error instanceof Error ? error.message : 'Gagal memuat halaman data berikutnya.',
      };
    }

    if (!Array.isArray(page.items) || typeof page.hasMore !== 'boolean') {
      return {
        items: [...items.values()],
        pagesLoaded,
        complete: false,
        error: 'Respons pagination server tidak valid.',
      };
    }

    pagesLoaded += 1;
    for (const item of page.items) {
      if (item && typeof item.id === 'string' && item.id) items.set(item.id, item);
    }

    if (!page.hasMore) {
      return { items: [...items.values()], pagesLoaded, complete: true };
    }

    if (!page.nextCursor || usedCursors.has(page.nextCursor)) {
      return {
        items: [...items.values()],
        pagesLoaded,
        complete: false,
        error: 'Pagination berhenti karena cursor berikutnya tidak tersedia atau berulang.',
      };
    }

    usedCursors.add(page.nextCursor);
    cursor = page.nextCursor;
  }

  return {
    items: [...items.values()],
    pagesLoaded,
    complete: false,
    error: `Batas aman ${MAX_CURSOR_PAGES} halaman tercapai; laporan mungkin belum lengkap.`,
  };
}
