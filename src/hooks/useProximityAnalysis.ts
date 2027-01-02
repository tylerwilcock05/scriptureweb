import { useEffect, useMemo, useRef, useState } from 'react';
import {
  createProximityWorkerState,
  type QueryPayload,
  type WorkerResult,
} from '../workers/proximityWorker';
import type {
  AnalysisSettings,
  CorpusSegment,
  PassageSortMode,
  ViewMode,
  WordEntry,
} from '../types/corpus';

interface UseProximityAnalysisParams {
  segments: CorpusSegment[];
  authorSegments: CorpusSegment[] | null;
  settings: AnalysisSettings;
  viewMode: ViewMode;
  focalWord: string;
  selectedWord: string | null;
  selectedPair: [string, string] | null;
  triadThirdWord?: string | null;
  bridgePair: [string, string];
  maxGraphNodesEgo: number;
  maxGraphNodesGlobal: number;
  includeCrossLinks: boolean;
  bookFilter: string | null;
  maxPassages: number;
  passageSort?: PassageSortMode;
  passageQuery?: string;
}

const EMPTY_RESULT: WorkerResult = {
  type: 'RESULT',
  requestId: 0,
  viewMode: 'ego',
  vocabVersion: 0,
  vocabulary: [],
  totalValidTokens: 0,
  totalRawTokens: 0,
  effectiveFocalWord: 'jesus',
  activeWord: 'jesus',
  activeWordEntry: null,
  centeredDisplay: 'jesus',
  selectedPairDisplays: null,
  triadWordDisplay: null,
  graphData: { nodes: [], links: [], clusterCount: 0 },
  relatedWords: [],
  evidenceResult: { matches: [], totalCount: 0, bookCounts: {} },
  bridges: [],
  bridgeDisplayA: 'grace',
  bridgeDisplayB: 'peace',
  bridgeHasA: false,
  bridgeHasB: false,
};

export function useProximityAnalysis(params: UseProximityAnalysisParams) {
  const supportsWorker = typeof Worker !== 'undefined';

  const workerRef = useRef<Worker | null>(null);
  const syncStateRef = useRef<ReturnType<typeof createProximityWorkerState> | null>(null);
  const requestIdRef = useRef(0);
  const minValidRequestIdRef = useRef(0);
  const vocabVersionRef = useRef(0);
  const vocabCacheRef = useRef<WordEntry[]>([]);
  const lastSegmentsRef = useRef<CorpusSegment[] | null>(null);
  const lastAuthorSegmentsRef = useRef<CorpusSegment[] | null>(null);
  const latestViewModeRef = useRef<ViewMode>(params.viewMode);
  latestViewModeRef.current = params.viewMode;
  const segmentsByReqRef = useRef<Map<number, CorpusSegment[]>>(new Map());

  const [result, setResult] = useState<WorkerResult>(EMPTY_RESULT);
  const [settledSegments, setSettledSegments] = useState<CorpusSegment[] | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);

  // Initialize Web Worker (real browsers) or synchronous runner (jsdom/tests)
  useEffect(() => {
    if (!supportsWorker) {
      syncStateRef.current = createProximityWorkerState();
      return;
    }

    lastSegmentsRef.current = null;
    lastAuthorSegmentsRef.current = null;
    segmentsByReqRef.current.clear();
    const worker = new Worker(new URL('../workers/proximityWorker.ts', import.meta.url), {
      type: 'module',
    });
    worker.onmessage = (event: MessageEvent<WorkerResult>) => {
      const data = event.data;
      const reqSegs = segmentsByReqRef.current.get(data.requestId) ?? null;
      for (const key of segmentsByReqRef.current.keys()) {
        if (key <= data.requestId) segmentsByReqRef.current.delete(key);
      }
      if (data.requestId < minValidRequestIdRef.current) return;
      if (data.vocabulary && data.vocabVersion >= vocabVersionRef.current) {
        vocabVersionRef.current = data.vocabVersion;
        vocabCacheRef.current = data.vocabulary;
      }
      if (data.requestId < requestIdRef.current) return;
      if (reqSegs) {
        setSettledSegments(reqSegs);
      }
      setResult({
        ...data,
        vocabulary: data.vocabulary ?? vocabCacheRef.current,
      });
      setIsAnalyzing(false);
    };
    worker.onerror = () => {
      segmentsByReqRef.current.clear();
      if (lastSegmentsRef.current) setSettledSegments(lastSegmentsRef.current);
      setResult((prev) => ({ ...prev, viewMode: latestViewModeRef.current }));
      setIsAnalyzing(false);
    };
    workerRef.current = worker;

    return () => {
      worker.terminate();
      workerRef.current = null;
      lastSegmentsRef.current = null;
      lastAuthorSegmentsRef.current = null;
      segmentsByReqRef.current.clear();
    };
  }, [supportsWorker]);

  // Synchronous fallback computation (only runs in non-Worker test environments)
  const syncResult = useMemo(() => {
    if (supportsWorker) return null;
    if (!syncStateRef.current) {
      syncStateRef.current = createProximityWorkerState();
    }
    const runner = syncStateRef.current;

    if (lastSegmentsRef.current !== params.segments) {
      runner.handleMessage({ type: 'SET_SEGMENTS', segments: params.segments });
      lastSegmentsRef.current = params.segments;
    }
    if (lastAuthorSegmentsRef.current !== params.authorSegments) {
      runner.handleMessage({ type: 'SET_AUTHOR_SEGMENTS', segments: params.authorSegments });
      lastAuthorSegmentsRef.current = params.authorSegments;
    }

    const payload: QueryPayload = {
      requestId: ++requestIdRef.current,
      settings: params.settings,
      viewMode: params.viewMode,
      focalWord: params.focalWord,
      selectedWord: params.selectedWord,
      selectedPair: params.selectedPair,
      triadThirdWord: params.triadThirdWord ?? null,
      bridgePair: params.bridgePair,
      maxGraphNodesEgo: params.maxGraphNodesEgo,
      maxGraphNodesGlobal: params.maxGraphNodesGlobal,
      includeCrossLinks: params.includeCrossLinks,
      bookFilter: params.bookFilter,
      maxPassages: params.maxPassages,
      passageSort: params.passageSort,
      passageQuery: params.passageQuery,
      useAuthorEvidence: params.authorSegments !== null,
    };

    const res = runner.handleMessage({ type: 'QUERY', ...payload });
    if (res?.vocabulary) {
      vocabCacheRef.current = res.vocabulary;
    }
    return res
      ? { ...res, vocabulary: res.vocabulary ?? vocabCacheRef.current }
      : EMPTY_RESULT;
  }, [supportsWorker, params]);

  const settingsKey = JSON.stringify(params.settings);
  const selectedPairKey = params.selectedPair ? params.selectedPair.join('::') : '';
  const bridgePairKey = params.bridgePair.join('::');

  // Push segment updates & dispatch background Worker queries in real browsers
  useEffect(() => {
    if (!supportsWorker || !workerRef.current) return;
    if (params.segments.length === 0) {
      minValidRequestIdRef.current = ++requestIdRef.current;
      segmentsByReqRef.current.clear();
      vocabVersionRef.current = 0;
      vocabCacheRef.current = [];
      lastSegmentsRef.current = null;
      lastAuthorSegmentsRef.current = null;
      setSettledSegments(null);
      setResult(EMPTY_RESULT);
      setIsAnalyzing(false);
      return;
    }

    if (lastSegmentsRef.current !== params.segments) {
      workerRef.current.postMessage({ type: 'SET_SEGMENTS', segments: params.segments });
      lastSegmentsRef.current = params.segments;
    }
    if (lastAuthorSegmentsRef.current !== params.authorSegments) {
      workerRef.current.postMessage({
        type: 'SET_AUTHOR_SEGMENTS',
        segments: params.authorSegments,
      });
      lastAuthorSegmentsRef.current = params.authorSegments;
    }

    const nextId = ++requestIdRef.current;
    segmentsByReqRef.current.set(nextId, params.segments);
    setIsAnalyzing(true);
    workerRef.current.postMessage({
      type: 'QUERY',
      requestId: nextId,
      settings: params.settings,
      viewMode: params.viewMode,
      focalWord: params.focalWord,
      selectedWord: params.selectedWord,
      selectedPair: params.selectedPair,
      triadThirdWord: params.triadThirdWord ?? null,
      bridgePair: params.bridgePair,
      maxGraphNodesEgo: params.maxGraphNodesEgo,
      maxGraphNodesGlobal: params.maxGraphNodesGlobal,
      includeCrossLinks: params.includeCrossLinks,
      bookFilter: params.bookFilter,
      maxPassages: params.maxPassages,
      passageSort: params.passageSort,
      passageQuery: params.passageQuery,
      useAuthorEvidence: params.authorSegments !== null,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    supportsWorker,
    params.segments,
    params.authorSegments,
    settingsKey,
    params.viewMode,
    params.focalWord,
    params.selectedWord,
    selectedPairKey,
    params.triadThirdWord,
    bridgePairKey,
    params.maxGraphNodesEgo,
    params.maxGraphNodesGlobal,
    params.includeCrossLinks,
    params.bookFilter,
    params.maxPassages,
    params.passageSort,
    params.passageQuery,
  ]);

  const activeResult = supportsWorker ? result : syncResult ?? EMPTY_RESULT;
  const hasPendingSegments =
    supportsWorker && params.segments.length > 0 && settledSegments !== params.segments;
  const hasPendingGraphMode =
    supportsWorker &&
    params.segments.length > 0 &&
    (params.viewMode === 'ego' || params.viewMode === 'global') &&
    activeResult.viewMode !== params.viewMode;

  return {
    ...activeResult,
    graphData: hasPendingGraphMode ? EMPTY_RESULT.graphData : activeResult.graphData,
    vocabulary: activeResult.vocabulary ?? vocabCacheRef.current,
    isAnalyzing: supportsWorker ? isAnalyzing || hasPendingSegments || hasPendingGraphMode : false,
  };
}
