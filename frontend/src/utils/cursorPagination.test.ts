import { describe, expect, it, vi } from 'vitest';
import { collectCursorPages } from './cursorPagination';

describe('collectCursorPages', () => {
  it('loads all pages and deduplicates entries by id', async () => {
    const loadPage = vi.fn()
      .mockResolvedValueOnce({
        items: [{ id: 'one' }, { id: 'two' }],
        nextCursor: 'page-2',
        hasMore: true,
      })
      .mockResolvedValueOnce({
        items: [{ id: 'two' }, { id: 'three' }],
        nextCursor: null,
        hasMore: false,
      });

    await expect(collectCursorPages(loadPage)).resolves.toEqual({
      items: [{ id: 'one' }, { id: 'two' }, { id: 'three' }],
      pagesLoaded: 2,
      complete: true,
    });
    expect(loadPage).toHaveBeenNthCalledWith(1, undefined);
    expect(loadPage).toHaveBeenNthCalledWith(2, 'page-2');
  });

  it('reports an incomplete collection when a later page fails', async () => {
    const loadPage = vi.fn()
      .mockResolvedValueOnce({
        items: [{ id: 'one' }],
        nextCursor: 'page-2',
        hasMore: true,
      })
      .mockRejectedValueOnce(new Error('Network unavailable'));

    await expect(collectCursorPages(loadPage)).resolves.toMatchObject({
      items: [{ id: 'one' }],
      pagesLoaded: 1,
      complete: false,
      error: 'Network unavailable',
    });
  });

  it('does not continue when the server repeats a cursor', async () => {
    const loadPage = vi.fn().mockResolvedValue({
      items: [{ id: 'one' }],
      nextCursor: 'same-cursor',
      hasMore: true,
    });

    const result = await collectCursorPages(loadPage);
    expect(result.complete).toBe(false);
    expect(result.error).toContain('berulang');
    expect(loadPage).toHaveBeenCalledTimes(2);
  });
});
