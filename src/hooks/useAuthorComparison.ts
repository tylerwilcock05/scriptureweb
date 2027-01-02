import { useEffect, useMemo, useRef, useState } from 'react';
import type { AuthorBucket } from '../analysis/corpusLoader';
import type { AnalysisSettings } from '../types/corpus';
import {
  createAuthorCompareWorkerState,
  type AuthorCardStats,
  type AuthorCompareWorkerResult,
  type AuthorDiffFullContext,
} from '../workers/authorCompareWorker';

export function useAuthorComparison(
  buckets: AuthorBucket[],
  settings: AnalysisSettings,
  focalWord: string,
  diffPair: [string, string] | null = null
): {
  cardStats: AuthorCardStats[];
  diffContext: AuthorDiffFullContext | null;
  isComparing: boolean;
} {
  const supportsWorker = typeof Worker !== 'undefined';

  const workerRef = useRef<Worker | null>(null);
  const syncStateRef = useRef<ReturnType<typeof createAuthorCompareWorkerState> | null>(null);
  const requestIdRef = useRef(0);
  const lastBucketsRef = useRef<AuthorBucket[] | null>(null);
  const bucketsByReqRef = useRef<Map<number, AuthorBucket[]>>(new Map());

  const [cards, setCards] = useState<AuthorCardStats[]>([]);
  const [settledBuckets, setSettledBuckets] = useState<AuthorBucket[] | null>(null);
  const [diffContext, setDiffContext] = useState<AuthorDiffFullContext | null>(null);
  const [isComparing, setIsComparing] = useState(false);

  useEffect(() => {
    if (!supportsWorker) {
      syncStateRef.current = createAuthorCompareWorkerState();
      return;
    }

    lastBucketsRef.current = null;
    bucketsByReqRef.current.clear();
    const worker = new Worker(
      new URL('../workers/authorCompareWorker.ts', import.meta.url),
      { type: 'module' }
    );
    worker.onmessage = (event: MessageEvent<AuthorCompareWorkerResult>) => {
      const data = event.data;
      const reqBuckets = bucketsByReqRef.current.get(data.requestId) ?? null;
      for (const key of bucketsByReqRef.current.keys()) {
        if (key <= data.requestId) bucketsByReqRef.current.delete(key);
      }
      if (data.requestId < requestIdRef.current) return;
      if (reqBuckets) setSettledBuckets(reqBuckets);
      setCards(data.cards);
      setDiffContext(data.diffContext);
      setIsComparing(false);
    };
    worker.onerror = () => {
      bucketsByReqRef.current.clear();
      if (lastBucketsRef.current) setSettledBuckets(lastBucketsRef.current);
      setIsComparing(false);
    };
    workerRef.current = worker;

    return () => {
      worker.terminate();
      workerRef.current = null;
      lastBucketsRef.current = null;
      bucketsByReqRef.current.clear();
    };
  }, [supportsWorker]);

  const syncResult = useMemo(() => {
    if (supportsWorker) return null;
    if (!syncStateRef.current) {
      syncStateRef.current = createAuthorCompareWorkerState();
    }
    const runner = syncStateRef.current;
    if (lastBucketsRef.current !== buckets) {
      runner.handleMessage({
        type: 'SET_BUCKETS',
        buckets: buckets.map((b) => ({ id: b.id, segments: b.segments })),
      });
      lastBucketsRef.current = buckets;
    }
    return runner.handleMessage({
      type: 'QUERY',
      requestId: ++requestIdRef.current,
      settings,
      focalWord,
      diffPair,
    });
  }, [supportsWorker, buckets, settings, focalWord, diffPair]);

  const diffPairKey = diffPair ? `${diffPair[0]}::${diffPair[1]}` : '';
  const settingsKey = JSON.stringify(settings);

  useEffect(() => {
    if (!supportsWorker || !workerRef.current) return;
    if (buckets.length === 0) {
      requestIdRef.current += 1;
      bucketsByReqRef.current.clear();
      lastBucketsRef.current = null;
      setSettledBuckets(null);
      setCards([]);
      setDiffContext(null);
      setIsComparing(false);
      return;
    }

    if (lastBucketsRef.current !== buckets) {
      workerRef.current.postMessage({
        type: 'SET_BUCKETS',
        buckets: buckets.map((b) => ({ id: b.id, segments: b.segments })),
      });
      lastBucketsRef.current = buckets;
    }

    const nextId = ++requestIdRef.current;
    bucketsByReqRef.current.set(nextId, buckets);
    setIsComparing(true);
    workerRef.current.postMessage({
      type: 'QUERY',
      requestId: nextId,
      settings,
      focalWord,
      diffPair,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supportsWorker, buckets, settingsKey, focalWord, diffPairKey]);

  const hasPendingBuckets =
    supportsWorker && buckets.length > 0 && settledBuckets !== buckets;

  return {
    cardStats: supportsWorker ? cards : syncResult?.cards ?? [],
    diffContext: supportsWorker ? diffContext : syncResult?.diffContext ?? null,
    isComparing: supportsWorker ? isComparing || hasPendingBuckets : false,
  };
}
