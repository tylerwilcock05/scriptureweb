import { useEffect, useMemo, useRef, useState } from 'react';
import { scopeRequiresVolumes } from '../analysis/corpusLoader';
import type {
  BibleAuthorsData,
  BibleBook,
  BomAuthorsData,
  ScopePreset,
} from '../types/corpus';

const DATA_CACHE_NAME = 'scripture-corpus-v1';

async function fetchJsonWithCache<T>(
  url: string,
  optional = false,
  signal?: AbortSignal
): Promise<T | null> {
  let cache: Cache | null = null;
  try {
    if (typeof caches !== 'undefined') {
      cache = await caches.open(DATA_CACHE_NAME);
      const cached = await cache.match(url);
      if (cached && cached.ok) {
        try {
          return (await cached.json()) as T;
        } catch {
          await cache.delete(url).catch(() => {});
        }
      }
    }
  } catch {
    cache = null;
  }

  const res = await fetch(url, signal ? { signal } : undefined);
  if (!res.ok) {
    if (optional) return null;
    throw new Error(`HTTP ${res.status}`);
  }
  if (cache && typeof res.clone === 'function') {
    try {
      await cache.put(url, res.clone());
    } catch {
      // Ignore cache quota / write errors
    }
  }
  return (await res.json()) as T;
}

export function useScriptureData(scope: ScopePreset) {
  const [ntBooks, setNtBooks] = useState<BibleBook[]>([]);
  const [otBooks, setOtBooks] = useState<BibleBook[] | null>(null);
  const [bomBooks, setBomBooks] = useState<BibleBook[] | null>(null);
  const [bibleAuthors, setBibleAuthors] = useState<BibleAuthorsData | null>(null);
  const [bomAuthors, setBomAuthors] = useState<BomAuthorsData | null>(null);

  const [loading, setLoading] = useState(true);
  const [loadingVolume, setLoadingVolume] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);
  const bomAuthorsAttemptedRef = useRef(false);

  const retryLoad = () => {
    setLoadError(null);
    bomAuthorsAttemptedRef.current = false;
    if (ntBooks.length === 0) {
      setLoading(true);
    }
    setRetryKey((k) => k + 1);
  };

  // Initial startup load: New Testament + lightweight Bible authorship map
  useEffect(() => {
    if (ntBooks.length > 0) return;
    let active = true;
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    Promise.all([
      fetchJsonWithCache<BibleBook[]>('/data/kjv-new-testament.json', false, controller?.signal).then(
        (data) => {
          if (!data) throw new Error('Empty New Testament response');
          return data;
        }
      ),
      fetchJsonWithCache<BibleAuthorsData>(
        '/data/bible-authors.json',
        true,
        controller?.signal
      ).catch(() => null),
    ])
      .then(([ntData, authorsData]) => {
        if (!active) return;
        setNtBooks(ntData);
        if (authorsData) setBibleAuthors(authorsData);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err instanceof Error ? err.message : 'Failed to load scripture text.');
        setLoading(false);
      });
    return () => {
      active = false;
      controller?.abort();
    };
  }, [ntBooks.length, retryKey]);

  // Lazy-load Old Testament & Book of Mormon volumes + BoM authorship map on demand
  useEffect(() => {
    const { needsOt, needsBom } = scopeRequiresVolumes(scope);
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const fetches: Array<Promise<void>> = [];
    let nextOt: BibleBook[] | undefined;
    let nextBom: BibleBook[] | undefined;
    let nextBomAuthors: BomAuthorsData | null | undefined;

    if (needsOt && otBooks === null) {
      fetches.push(
        fetchJsonWithCache<BibleBook[]>(
          '/data/kjv-old-testament.json',
          false,
          controller?.signal
        ).then((data) => {
          if (data) nextOt = data;
        })
      );
    }
    if (needsBom && bomBooks === null) {
      fetches.push(
        fetchJsonWithCache<BibleBook[]>(
          '/data/book-of-mormon.json',
          false,
          controller?.signal
        ).then((data) => {
          if (data) nextBom = data;
        })
      );
    }
    if (needsBom && bomAuthors === null && !bomAuthorsAttemptedRef.current) {
      fetches.push(
        fetchJsonWithCache<BomAuthorsData>('/data/bom-authors.json', true, controller?.signal)
          .then((data) => {
            if (!controller?.signal.aborted) {
              bomAuthorsAttemptedRef.current = true;
            }
            if (data) nextBomAuthors = data;
          })
          .catch(() => {
            if (!controller?.signal.aborted) {
              bomAuthorsAttemptedRef.current = true;
            }
          })
      );
    }

    if (fetches.length === 0) {
      setLoadingVolume(false);
      return;
    }

    let active = true;
    setLoadingVolume(true);
    Promise.all(fetches)
      .then(() => {
        if (!active) return;
        if (nextOt) setOtBooks(nextOt);
        if (nextBom) setBomBooks(nextBom);
        if (nextBomAuthors) setBomAuthors(nextBomAuthors);
      })
      .catch((err) => {
        if (active) {
          setLoadError(err instanceof Error ? err.message : 'Failed to load scripture volume.');
        }
      })
      .finally(() => {
        if (active) setLoadingVolume(false);
      });

    return () => {
      active = false;
      controller?.abort();
    };
  }, [scope, otBooks, bomBooks, bomAuthors, retryKey]);

  const allLoadedBooks = useMemo(
    () => [...(otBooks ?? []), ...ntBooks, ...(bomBooks ?? [])],
    [otBooks, ntBooks, bomBooks]
  );

  return {
    ntBooks,
    otBooks,
    bomBooks,
    bibleAuthors,
    bomAuthors,
    allLoadedBooks,
    loading,
    loadingVolume,
    loadError,
    retryLoad,
  };
}
