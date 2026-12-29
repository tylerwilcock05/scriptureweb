import {
  countCooccurrences,
  getRelatedWords,
  resolveQueryWord,
  tokenizeCorpus,
  type ProximityIndex,
  type TokenizedCorpus,
} from '../analysis/proximityEngine';
import type { AnalysisSettings, CorpusSegment, RelatedWordItem } from '../types/corpus';

export interface AuthorBucketInput {
  id: string;
  segments: CorpusSegment[];
}

export interface AuthorCardStats {
  bucketId: string;
  resolvedFocalWord: string;
  wordCount: number;
  displayWord: string;
  perThousandWords: number;
  totalRawTokens: number;
  related: RelatedWordItem[];
}

export interface AuthorCompareQueryPayload {
  requestId: number;
  settings: AnalysisSettings;
  focalWord: string;
  diffPair?: [string, string] | null;
}

export interface AuthorDiffFullContext {
  bucketIdA: string;
  bucketIdB: string;
  fullRelatedA: RelatedWordItem[];
  fullRelatedB: RelatedWordItem[];
}

export type AuthorCompareWorkerRequest =
  | { type: 'SET_BUCKETS'; buckets: AuthorBucketInput[] }
  | ({ type: 'QUERY' } & AuthorCompareQueryPayload);

export interface AuthorCompareWorkerResult {
  type: 'RESULT';
  requestId: number;
  cards: AuthorCardStats[];
  diffContext: AuthorDiffFullContext | null;
}

export function createAuthorCompareWorkerState() {
  let buckets: AuthorBucketInput[] = [];
  let bucketsVersion = 0;
  let lastTokenKey = '';
  let lastMatrixKey = '';
  let lastCardsKey = '';
  let lastDiffKey = '';

  let tokenizedEntries: Array<{ id: string; tokenized: TokenizedCorpus }> = [];
  let indexEntries: Array<{ id: string; index: ProximityIndex }> = [];
  let cachedCards: AuthorCardStats[] = [];
  let cachedDiffContext: AuthorDiffFullContext | null = null;

  function buildTokenKey(ver: number, s: AnalysisSettings): string {
    return JSON.stringify([
      ver,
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

  function handleMessage(msg: AuthorCompareWorkerRequest): AuthorCompareWorkerResult | null {
    if (msg.type === 'SET_BUCKETS') {
      buckets = msg.buckets;
      bucketsVersion += 1;
      return null;
    }

    const { settings, focalWord } = msg;
    const tokenKey = buildTokenKey(bucketsVersion, settings);

    if (tokenKey !== lastTokenKey) {
      tokenizedEntries = buckets.map((b) => ({
        id: b.id,
        tokenized: tokenizeCorpus(b.segments, settings),
      }));
      lastTokenKey = tokenKey;
      lastMatrixKey = '';
    }

    const matrixKey = `${tokenKey}:${settings.windowSize}:${settings.respectBoundaries}`;
    if (matrixKey !== lastMatrixKey) {
      indexEntries = tokenizedEntries.map(({ id, tokenized }) => ({
        id,
        index: countCooccurrences(tokenized, settings.windowSize, settings.respectBoundaries, settings),
      }));
      lastMatrixKey = matrixKey;
      lastDiffKey = '';
      cachedDiffContext = null;
    } else {
      indexEntries = indexEntries.map(({ id, index }) => ({
        id,
        index: { ...index, settings },
      }));
    }

    const cardsKey = `${matrixKey}:${focalWord}:${settings.minWordFreq}:${settings.scoringMethod}`;
    if (cardsKey !== lastCardsKey) {
      const segmentCounts = new Map(buckets.map((b) => [b.id, b.segments.length]));

      cachedCards = indexEntries.map(({ id, index }) => {
        const resolvedFocal = resolveQueryWord(index, focalWord);
        const wordId = index.wordToId.get(resolvedFocal);
        const wordEntry = wordId !== undefined ? index.vocabulary[wordId] : undefined;
        const wordCount = wordEntry?.frequency ?? 0;
        const displayWord = wordEntry?.displayWord ?? focalWord;
        const perThousandWords =
          index.totalRawTokens > 0 ? (wordCount / index.totalRawTokens) * 1000 : 0;

        const segCount = segmentCounts.get(id) ?? 0;
        const perAuthorMinFreq = segCount < 260 ? 1 : Math.min(settings.minWordFreq, 2);
        const related = wordEntry
          ? getRelatedWords(index, resolvedFocal, 15, {
              minWordFreq: perAuthorMinFreq,
              scoringMethod: settings.scoringMethod,
            })
          : [];

        return {
          bucketId: id,
          resolvedFocalWord: resolvedFocal,
          wordCount,
          displayWord,
          perThousandWords,
          totalRawTokens: index.totalRawTokens,
          related,
        };
      });
      lastCardsKey = cardsKey;
    }

    const cards = cachedCards;

    let diffContext: AuthorDiffFullContext | null = null;
    if (msg.diffPair) {
      const [idA, idB] = msg.diffPair;
      const diffKey = `${matrixKey}:${focalWord}:${settings.scoringMethod}:${idA}:${idB}`;
      if (diffKey === lastDiffKey && cachedDiffContext) {
        diffContext = cachedDiffContext;
      } else {
        const entryA = indexEntries.find((e) => e.id === idA);
        const entryB = indexEntries.find((e) => e.id === idB);
        if (entryA && entryB) {
          const resA = resolveQueryWord(entryA.index, focalWord);
          const resB = resolveQueryWord(entryB.index, focalWord);
          diffContext = {
            bucketIdA: idA,
            bucketIdB: idB,
            fullRelatedA: entryA.index.wordToId.has(resA)
              ? getRelatedWords(entryA.index, resA, 2000, {
                  minWordFreq: 1,
                  scoringMethod: settings.scoringMethod,
                })
              : [],
            fullRelatedB: entryB.index.wordToId.has(resB)
              ? getRelatedWords(entryB.index, resB, 2000, {
                  minWordFreq: 1,
                  scoringMethod: settings.scoringMethod,
                })
              : [],
          };
          lastDiffKey = diffKey;
          cachedDiffContext = diffContext;
        }
      }
    }

    return {
      type: 'RESULT',
      requestId: msg.requestId,
      cards,
      diffContext,
    };
  }

  return { handleMessage };
}

if (
  typeof self !== 'undefined' &&
  typeof (self as unknown as { document?: unknown }).document === 'undefined'
) {
  const state = createAuthorCompareWorkerState();
  self.onmessage = (event: MessageEvent<AuthorCompareWorkerRequest>) => {
    const res = state.handleMessage(event.data);
    if (res) {
      self.postMessage(res);
    }
  };
}
