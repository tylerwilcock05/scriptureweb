import {
  buildEgoGraph,
  buildGlobalGraph,
  buildProximityIndex,
  countCooccurrences,
  findBridgeWords,
  getRelatedWords,
  resolveQueryWord,
  searchEvidencePassages,
  tokenizeCorpus,
  type ProximityIndex,
  type TokenizedCorpus,
} from '../analysis/proximityEngine';
import type {
  AnalysisSettings,
  BridgeWordItem,
  CorpusSegment,
  EvidenceSearchResult,
  GraphData,
  PassageSortMode,
  RelatedWordItem,
  ViewMode,
  WordEntry,
} from '../types/corpus';

export interface QueryPayload {
  requestId: number;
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
  useAuthorEvidence: boolean;
}

export type WorkerRequest =
  | { type: 'SET_SEGMENTS'; segments: CorpusSegment[] }
  | { type: 'SET_AUTHOR_SEGMENTS'; segments: CorpusSegment[] | null }
  | ({ type: 'QUERY' } & QueryPayload);

export interface WorkerResult {
  type: 'RESULT';
  requestId: number;
  viewMode: ViewMode;
  vocabVersion: number;
  vocabulary?: WordEntry[];
  totalValidTokens: number;
  totalRawTokens: number;
  effectiveFocalWord: string;
  activeWord: string | null;
  activeWordEntry: WordEntry | null;
  centeredDisplay: string;
  selectedPairDisplays: [string, string] | null;
  triadWordDisplay: string | null;
  graphData: GraphData;
  relatedWords: RelatedWordItem[];
  evidenceResult: EvidenceSearchResult;
  bridges: BridgeWordItem[];
  bridgeDisplayA: string;
  bridgeDisplayB: string;
  bridgeHasA: boolean;
  bridgeHasB: boolean;
}

export function createProximityWorkerState() {
  let segments: CorpusSegment[] = [];
  let segmentsVersion = 0;
  let lastTokenKey = '';
  let lastMatrixKey = '';
  let vocabVersion = 0;
  let lastSentVocabVersion = 0;

  let tokenized: TokenizedCorpus | null = null;
  let index: ProximityIndex | null = null;

  let authorSegments: CorpusSegment[] | null = null;
  let lastAuthorKey = '';
  let authorIndex: ProximityIndex | null = null;

  function buildTokenKey(segVer: number, s: AnalysisSettings): string {
    return JSON.stringify([
      segVer,
      s.excludeStopwords,
      s.excludeArchaicStopwords,
      s.excludeNarrativePass,
      s.groupWordForms,
      s.groupKjvConcepts,
      s.groupKeyPhrases,
      s.customStopwords,
      s.minWordLength,
    ]);
  }

  function handleMessage(msg: WorkerRequest): WorkerResult | null {
    if (msg.type === 'SET_SEGMENTS') {
      segments = msg.segments;
      segmentsVersion += 1;
      return null;
    }

    if (msg.type === 'SET_AUTHOR_SEGMENTS') {
      authorSegments = msg.segments;
      lastAuthorKey = '';
      authorIndex = null;
      return null;
    }

    const { settings } = msg;
    const tokenKey = buildTokenKey(segmentsVersion, settings);

    if (!tokenized || tokenKey !== lastTokenKey) {
      tokenized = tokenizeCorpus(segments, settings);
      lastTokenKey = tokenKey;
      lastMatrixKey = '';
      vocabVersion += 1;
    }

    const matrixKey = `${tokenKey}:${settings.windowSize}:${settings.respectBoundaries}`;
    if (!index || matrixKey !== lastMatrixKey) {
      index = countCooccurrences(tokenized, settings.windowSize, settings.respectBoundaries, settings);
      lastMatrixKey = matrixKey;
    } else {
      index = { ...index, settings };
    }

    // Resolve effective focal word
    const resolvedFocal = resolveQueryWord(index, msg.focalWord);
    let effectiveFocalWord = msg.focalWord;
    if (resolvedFocal && index.wordToId.has(resolvedFocal)) {
      effectiveFocalWord = resolvedFocal;
    } else if (index.vocabulary.length > 0) {
      let best = index.vocabulary[0];
      for (let i = 1; i < index.vocabulary.length; i++) {
        if (index.vocabulary[i].frequency > best.frequency) best = index.vocabulary[i];
      }
      effectiveFocalWord = best.word;
    }

    // Resolve activeWord cleanly
    let activeWord: string | null = msg.selectedWord ?? effectiveFocalWord ?? null;
    if (activeWord) {
      const rActive = resolveQueryWord(index, activeWord);
      if (index.wordToId.has(rActive)) activeWord = rActive;
      else activeWord = effectiveFocalWord || null;
    }

    const activeId = activeWord ? index.wordToId.get(activeWord) : undefined;
    const activeWordEntry = activeId !== undefined ? index.vocabulary[activeId] : null;
    const centeredId = index.wordToId.get(effectiveFocalWord);
    const centeredDisplay =
      centeredId !== undefined ? index.vocabulary[centeredId].displayWord : effectiveFocalWord;

    // Graph data
    let graphData: GraphData = { nodes: [], links: [], clusterCount: 0 };
    if (msg.viewMode === 'ego') {
      graphData = buildEgoGraph(index, effectiveFocalWord, {
        maxNeighbors: msg.maxGraphNodesEgo,
        includeCrossLinks: msg.includeCrossLinks,
        minWordFreq: settings.minWordFreq,
        scoringMethod: settings.scoringMethod,
      });
    } else if (msg.viewMode === 'global') {
      graphData = buildGlobalGraph(index, {
        maxNodes: msg.maxGraphNodesGlobal,
        maxEdges: Math.round(msg.maxGraphNodesGlobal * 2.4),
        minWordFreq: settings.minWordFreq,
        scoringMethod: settings.scoringMethod,
      });
    }

    // Related words
    const relatedWords = activeWord
      ? getRelatedWords(index, activeWord, 35, {
          minWordFreq: settings.minWordFreq,
          scoringMethod: settings.scoringMethod,
        })
      : [];

    // Evidence passages (either from author bucket or main index)
    let evidenceIdx = index;
    if (msg.useAuthorEvidence && authorSegments) {
      const aKey = JSON.stringify([
        authorSegments.length,
        authorSegments[0]?.id,
        authorSegments[authorSegments.length - 1]?.id,
        settings.windowSize,
        settings.respectBoundaries,
        settings.excludeStopwords,
        settings.excludeArchaicStopwords,
        settings.excludeNarrativePass,
        settings.groupWordForms,
        settings.groupKjvConcepts,
        settings.groupKeyPhrases,
        settings.minWordLength,
        settings.customStopwords,
      ]);
      if (!authorIndex || aKey !== lastAuthorKey) {
        authorIndex = buildProximityIndex(authorSegments, settings);
        lastAuthorKey = aKey;
      } else {
        authorIndex = { ...authorIndex, settings };
      }
      evidenceIdx = authorIndex;
    }

    let evidenceResult: EvidenceSearchResult = { matches: [], totalCount: 0, bookCounts: {} };
    if (msg.selectedPair) {
      evidenceResult = searchEvidencePassages(
        evidenceIdx,
        msg.selectedPair[0],
        msg.selectedPair[1],
        {
          maxResults: msg.maxPassages,
          bookFilter: msg.bookFilter,
          windowSize: settings.windowSize,
          sortMode: msg.passageSort,
          queryFilter: msg.passageQuery,
          requiredThirdWord: msg.triadThirdWord ?? undefined,
        }
      );
    } else if (activeWord) {
      evidenceResult = searchEvidencePassages(evidenceIdx, activeWord, undefined, {
        maxResults: msg.maxPassages,
        bookFilter: msg.bookFilter,
        windowSize: settings.windowSize,
        sortMode: msg.passageSort,
        queryFilter: msg.passageQuery,
      });
    }

    let selectedPairDisplays: [string, string] | null = null;
    if (msg.selectedPair) {
      const rA = resolveQueryWord(evidenceIdx, msg.selectedPair[0]);
      const rB = resolveQueryWord(evidenceIdx, msg.selectedPair[1]);
      const idA = evidenceIdx.wordToId.get(rA);
      const idB = evidenceIdx.wordToId.get(rB);
      selectedPairDisplays = [
        idA !== undefined ? evidenceIdx.vocabulary[idA].displayWord : msg.selectedPair[0],
        idB !== undefined ? evidenceIdx.vocabulary[idB].displayWord : msg.selectedPair[1],
      ];
    }

    let triadWordDisplay: string | null = null;
    if (msg.selectedPair && msg.triadThirdWord) {
      const rC = resolveQueryWord(evidenceIdx, msg.triadThirdWord);
      const idC = evidenceIdx.wordToId.get(rC);
      triadWordDisplay =
        idC !== undefined ? evidenceIdx.vocabulary[idC].displayWord : msg.triadThirdWord;
    }

    // Bridge words
    const bA = resolveQueryWord(index, msg.bridgePair[0]);
    const bB = resolveQueryWord(index, msg.bridgePair[1]);
    const bIdA = index.wordToId.get(bA);
    const bIdB = index.wordToId.get(bB);
    const bridgeHasA = bIdA !== undefined;
    const bridgeHasB = bIdB !== undefined;
    const bridgeDisplayA = bridgeHasA ? index.vocabulary[bIdA!].displayWord : msg.bridgePair[0];
    const bridgeDisplayB = bridgeHasB ? index.vocabulary[bIdB!].displayWord : msg.bridgePair[1];
    const bridges =
      msg.viewMode === 'bridge'
        ? findBridgeWords(index, bA, bB, 14, {
            minWordFreq: settings.minWordFreq,
            scoringMethod: settings.scoringMethod,
          })
        : [];

    const includeVocab = vocabVersion !== lastSentVocabVersion;
    lastSentVocabVersion = vocabVersion;

    return {
      type: 'RESULT',
      requestId: msg.requestId,
      viewMode: msg.viewMode,
      vocabVersion,
      vocabulary: includeVocab ? index.vocabulary : undefined,
      totalValidTokens: index.totalValidTokens,
      totalRawTokens: index.totalRawTokens,
      effectiveFocalWord,
      activeWord,
      activeWordEntry,
      centeredDisplay,
      selectedPairDisplays,
      triadWordDisplay,
      graphData,
      relatedWords,
      evidenceResult,
      bridges,
      bridgeDisplayA,
      bridgeDisplayB,
      bridgeHasA,
      bridgeHasB,
    };
  }

  return { handleMessage };
}

// Worker entrypoint when executed inside a Web Worker context
if (typeof self !== 'undefined' && typeof (self as unknown as { document?: unknown }).document === 'undefined') {
  const state = createProximityWorkerState();
  self.onmessage = (event: MessageEvent<WorkerRequest>) => {
    const res = state.handleMessage(event.data);
    if (res) {
      self.postMessage(res);
    }
  };
}
