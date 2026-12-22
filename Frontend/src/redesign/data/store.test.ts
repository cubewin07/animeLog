import { beforeEach, describe, expect, it, vi } from 'vitest';
import { invalidate, load, peek, resetCache, setData, subscribe } from './store';

beforeEach(() => resetCache());

const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
};

describe('store', () => {
  it('loads once and shares the request', async () => {
    const fetcher = vi.fn().mockResolvedValue(['Frieren']);
    await Promise.all([load('/series/', fetcher), load('/series/', fetcher)]);
    await load('/series/', fetcher);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(peek('/series/')).toEqual({ data: ['Frieren'], error: undefined, loading: false });
  });

  it('keeps old data next to an error', async () => {
    await load('/x/', () => Promise.resolve(1));
    const error = new Error('down');
    await load('/x/', () => Promise.reject(error), true);
    expect(peek('/x/')).toEqual({ data: 1, error, loading: false });
  });

  it('refetches keys on screen when invalidated and marks the rest stale', async () => {
    const shown = vi.fn().mockResolvedValue('a');
    const hidden = vi.fn().mockResolvedValue('b');
    await load('/rankings/anime/', shown);
    await load('/rankings/line/', hidden);
    const stop = subscribe('/rankings/anime/', () => {});
    await invalidate('/rankings/');
    expect(shown).toHaveBeenCalledTimes(2);
    expect(hidden).toHaveBeenCalledTimes(1);
    await load('/rankings/line/');
    expect(hidden).toHaveBeenCalledTimes(2);
    stop();
  });

  it('refetches once more when invalidated mid-request', async () => {
    const first = deferred<string>();
    const fetcher = vi.fn().mockReturnValueOnce(first.promise).mockResolvedValue('new');
    const stop = subscribe('/k/', () => {});
    const loading = load('/k/', fetcher);
    void invalidate('/k/');
    first.resolve('old');
    await loading;
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(peek('/k/').data).toBe('new');
    stop();
  });

  it('stays stale when invalidated mid-request with nothing on screen', async () => {
    const first = deferred<string>();
    const fetcher = vi.fn().mockReturnValueOnce(first.promise).mockResolvedValue('new');
    const loading = load('/k/', fetcher);
    await invalidate('/k/');
    first.resolve('old');
    await loading;
    await load('/k/', fetcher);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(peek('/k/').data).toBe('new');
  });

  it('invalidate waits for the refetch, not only the request already under way', async () => {
    const first = deferred<string>();
    const stop = subscribe('/k/', () => {});
    void load('/k/', vi.fn().mockReturnValueOnce(first.promise).mockResolvedValue('new'));
    const refreshed = invalidate('/k/');
    first.resolve('old');
    await refreshed;
    expect(peek('/k/').data).toBe('new');
    stop();
  });

  it('an answer to an older request does not replace a value set since', async () => {
    const first = deferred<string>();
    const loading = load('/k/', () => first.promise);
    setData('/k/', 'moved');
    first.resolve('before the move');
    await loading;
    expect(peek('/k/')).toEqual({ data: 'moved', error: undefined, loading: false });
  });

  it('setData notifies listeners and counts as fresh', async () => {
    const listener = vi.fn();
    const stop = subscribe('/rankings/anime/', listener);
    setData('/rankings/anime/', { entries: [] });
    expect(listener).toHaveBeenCalled();
    const fetcher = vi.fn();
    await load('/rankings/anime/', fetcher);
    expect(fetcher).not.toHaveBeenCalled();
    stop();
  });
});
