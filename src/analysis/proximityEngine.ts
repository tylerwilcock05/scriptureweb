import { resolveCanonicalWord } from './lemmatizer';
import {
  ARCHAIC_STOPWORDS,
  KEY_PHRASES,
  NARRATIVE_BOILERPLATE_PHRASES,
  STANDARD_STOPWORDS,
} from './stopwords';
import type {
  AnalysisSettings,
  BridgeWordItem,
  CorpusSegment,
  EvidenceMatch,
  EvidenceSearchResult,
  GraphData,
  GraphLink,
  GraphNode,
  PassageSortMode,
  RelatedWordItem,
  ScoringMethod,
  WordEntry,
} from '../types/corpus';

const PAIR_STRIDE = 1048576; // 2^20, safely supports up to 1M unique words within JS safe integers

export interface RawToken {
  normalized: string;
  raw: string;
  start: number;
  end: number;
  isMidSentenceCap: boolean;
}

interface PairStats {
  count: number;
  weightedSum: number;
  distanceSum: number;
}

export interface TokenizedCorpus {
  segments: CorpusSegment[];
  vocabulary: WordEntry[];
  wordToId: Map<string, number>;
  knownRawVocab: Set<string>;
  segmentWordIds: Int32Array[];
  /** Parallel to segmentWordIds: length in rawTokens of matched token (1 for words, 2-4 for phrases) */
  segmentSpanLens: Uint8Array[];
  totalValidTokens: number;
  totalRawTokens: number;
  settings: AnalysisSettings;
}

export interface ProximityIndex {
  segments: CorpusSegment[];
  vocabulary: WordEntry[];
  wordToId: Map<string, number>;
  knownRawVocab: Set<string>;
  /** For each segment, parallel array of wordIds (-1 for filtered/stopword tokens) */
  segmentWordIds: Int32Array[];
  /** Length in raw tokens for each slot in segmentWordIds */
  segmentSpanLens: Uint8Array[];
  /** Total non-stopword valid tokens */
  totalValidTokens: number;
  /** Total raw tokens before filtering */
  totalRawTokens: number;
  /** Encoded pairKey -> stats */
  pairs: Map<number, PairStats>;
  /** Adjacency list: wordId -> array of { otherId, pairKey } */
  adjacency: Map<number, Array<{ otherId: number; pairKey: number }>>;
  /** Sum of co-occurrence counts per wordId (for PMI calculation) */
  wordCooccurDegree: Float64Array;
  totalPairCountSum: number;
  settings: AnalysisSettings;
}

// Fast lookup table for multi-word phrase starts
const PHRASES_BY_FIRST_TOKEN = new Map<
  string,
  Array<{ tokens: string[]; canonical: string; display: string }>
>();
const PHRASE_DISPLAY_BY_CANONICAL = new Map<string, string>();
const PHRASE_CANONICAL_BY_SURFACE = new Map<string, string>();
for (const entry of KEY_PHRASES) {
  const first = entry.tokens[0];
  const bucket = PHRASES_BY_FIRST_TOKEN.get(first) ?? [];
  bucket.push(entry);
  bucket.sort((a, b) => b.tokens.length - a.tokens.length);
  PHRASES_BY_FIRST_TOKEN.set(first, bucket);
  PHRASE_DISPLAY_BY_CANONICAL.set(entry.canonical, entry.display);
  const surface = entry.tokens.join(' ');
  if (surface !== entry.canonical) {
    PHRASE_CANONICAL_BY_SURFACE.set(surface, entry.canonical);
  }
}

function normalizeSingleWord(raw: string): string {
  let clean = raw.toLowerCase();
  clean = clean.replace(/['’]s$/i, '').replace(/['’]$/i, '');
  clean = clean.replace(/[^a-z]/g, '');
  return clean;
}

export function normalizeToken(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (!/\s/.test(trimmed)) {
    return normalizeSingleWord(trimmed);
  }
  return trimmed
    .split(/\s+/)
    .map(normalizeSingleWord)
    .filter(Boolean)
    .join(' ');
}

export function tokenizeSegmentText(text: string): RawToken[] {
  const tokens: RawToken[] = [];
  const regex = /[A-Za-z]+(?:['’][A-Za-z]+)?['’]?/g;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    const raw = match[0];
    const start = match.index;
    const end = start + raw.length;
    const normalized = normalizeSingleWord(raw);
    if (!normalized) continue;

    let isMidSentenceCap = false;
    if (/^[A-Z]/.test(raw) && tokens.length > 0) {
      const between = text.slice(tokens[tokens.length - 1].end, start);
      if (!/[.!?]/.test(between)) {
        isMidSentenceCap = true;
      }
    }

    tokens.push({ normalized, raw, start, end, isMidSentenceCap });
  }

  return tokens;
}

export function buildStopwordSet(settings: AnalysisSettings): Set<string> {
  const set = new Set<string>();
  if (settings.excludeStopwords) {
    for (const w of STANDARD_STOPWORDS) set.add(w);
  }
  if (settings.excludeArchaicStopwords) {
    for (const w of ARCHAIC_STOPWORDS) set.add(w);
  }
  for (const custom of settings.customStopwords) {
    const norm = normalizeToken(custom);
    if (norm) set.add(norm);
  }
  return set;
}

function matchPhraseAt(
  rawTokens: RawToken[],
  tIdx: number
): { canonical: string; display: string; length: number } | null {
  const candidates = PHRASES_BY_FIRST_TOKEN.get(rawTokens[tIdx].normalized);
  if (!candidates) return null;

  for (const phrase of candidates) {
    const len = phrase.tokens.length;
    if (tIdx + len > rawTokens.length) continue;
    let matches = true;
    for (let k = 1; k < len; k++) {
      if (rawTokens[tIdx + k].normalized !== phrase.tokens[k]) {
        matches = false;
        break;
      }
    }
    if (matches) {
      return { canonical: phrase.canonical, display: phrase.display, length: len };
    }
  }
  return null;
}

function encodePair(idA: number, idB: number): number {
  return idA < idB ? idA * PAIR_STRIDE + idB : idB * PAIR_STRIDE + idA;
}

function computePmiScore(
  count: number,
  degA: number,
  degB: number,
  totalPairCountSum: number
): number {
  if (count <= 0 || degA <= 0 || degB <= 0 || totalPairCountSum <= 0) return 0;
  const expected = (degA * degB) / (2 * totalPairCountSum);
  if (expected <= 0) return 0;
  const pmi = Math.log2(count / expected);
  if (pmi <= 0) return 0;
  return pmi * Math.log2(count + 1);
}

function selectScore(
  method: ScoringMethod,
  stats: PairStats,
  pmiScore: number
): number {
  if (method === 'distance-weighted') return stats.weightedSum;
  if (method === 'pmi') return pmiScore;
  return stats.count;
}

export function resolveQueryWord(
  index: Pick<ProximityIndex, 'wordToId' | 'knownRawVocab' | 'settings'>,
  rawWord: string
): string {
  const norm = normalizeToken(rawWord);
  if (!norm) return '';
  if (index.wordToId.has(norm)) return norm;
  if (norm.includes(' ')) {
    return index.settings.groupKeyPhrases
      ? (PHRASE_CANONICAL_BY_SURFACE.get(norm) ?? norm)
      : norm;
  }
  return resolveCanonicalWord(norm, {
    groupWordForms: index.settings.groupWordForms,
    groupKjvConcepts: index.settings.groupKjvConcepts,
    knownVocab: index.knownRawVocab,
  });
}

/**
 * Stage 1: Tokenizes segments, detects key phrases (if enabled), and builds vocabulary.
 * Independent of windowSize, respectBoundaries, minWordFreq, and scoringMethod.
 */
export function tokenizeCorpus(
  segments: CorpusSegment[],
  settings: AnalysisSettings
): TokenizedCorpus {
  const stopSet = buildStopwordSet(settings);
  const tokenizedSegments: RawToken[][] = new Array(segments.length);
  const knownRawVocab = new Set<string>();
  let totalRawTokens = 0;

  for (let sIdx = 0; sIdx < segments.length; sIdx++) {
    const rawTokens = tokenizeSegmentText(segments[sIdx].text);
    tokenizedSegments[sIdx] = rawTokens;
    totalRawTokens += rawTokens.length;
    for (let tIdx = 0; tIdx < rawTokens.length; tIdx++) {
      knownRawVocab.add(rawTokens[tIdx].normalized);
    }
  }

  const wordToId = new Map<string, number>();
  const words: string[] = [];
  const freqs: number[] = [];
  const capVotes: number[] = [];
  const midSentenceVotes: number[] = [];
  const variantSets: Array<Set<string>> = [];

  const segmentWordIds: Int32Array[] = new Array(segments.length);
  const segmentSpanLens: Uint8Array[] = new Array(segments.length);
  let totalValidTokens = 0;

  const matchNarrativeBoilerplateLen = (rawTokens: RawToken[], tIdx: number): number => {
    for (const tokens of NARRATIVE_BOILERPLATE_PHRASES) {
      if (tIdx + tokens.length > rawTokens.length) continue;
      let ok = true;
      for (let i = 0; i < tokens.length; i++) {
        if (rawTokens[tIdx + i].normalized !== tokens[i]) {
          ok = false;
          break;
        }
      }
      if (ok) return tokens.length;
    }
    return 0;
  };

  for (let sIdx = 0; sIdx < segments.length; sIdx++) {
    const rawTokens = tokenizedSegments[sIdx];
    const ids = new Int32Array(rawTokens.length);
    const spanLens = new Uint8Array(rawTokens.length);
    spanLens.fill(1);

    let tIdx = 0;
    while (tIdx < rawTokens.length) {
      if (settings.excludeNarrativePass) {
        const boilerLen = matchNarrativeBoilerplateLen(rawTokens, tIdx);
        if (boilerLen > 0) {
          for (let k = 0; k < boilerLen; k++) {
            ids[tIdx + k] = -1;
          }
          tIdx += boilerLen;
          continue;
        }
      }

      if (settings.groupKeyPhrases) {
        const phraseMatch = matchPhraseAt(rawTokens, tIdx);
        const rawSurface = phraseMatch
          ? rawTokens
              .slice(tIdx, tIdx + phraseMatch.length)
              .map((t) => t.normalized)
              .join(' ')
          : '';
        if (
          phraseMatch &&
          !stopSet.has(phraseMatch.canonical) &&
          !stopSet.has(rawSurface)
        ) {
          let id = wordToId.get(phraseMatch.canonical);
          if (id === undefined) {
            id = words.length;
            wordToId.set(phraseMatch.canonical, id);
            words.push(phraseMatch.canonical);
            freqs.push(0);
            capVotes.push(0);
            midSentenceVotes.push(0);
            variantSets.push(new Set());
          }
          if (rawSurface !== phraseMatch.canonical && variantSets[id].size < 12) {
            variantSets[id].add(rawSurface);
          }
          freqs[id] += 1;
          ids[tIdx] = id;
          spanLens[tIdx] = phraseMatch.length;
          for (let k = 1; k < phraseMatch.length; k++) {
            ids[tIdx + k] = -1;
            spanLens[tIdx + k] = 0;
          }
          totalValidTokens += 1;
          tIdx += phraseMatch.length;
          continue;
        }
      }

      const tok = rawTokens[tIdx];
      const rawNorm = tok.normalized;

      const canonical = resolveCanonicalWord(rawNorm, {
        groupWordForms: settings.groupWordForms,
        groupKjvConcepts: settings.groupKjvConcepts,
        knownVocab: knownRawVocab,
      });

      if (
        canonical.length < settings.minWordLength ||
        stopSet.has(rawNorm) ||
        stopSet.has(canonical)
      ) {
        ids[tIdx] = -1;
        tIdx += 1;
        continue;
      }

      let id = wordToId.get(canonical);
      if (id === undefined) {
        id = words.length;
        wordToId.set(canonical, id);
        words.push(canonical);
        freqs.push(0);
        capVotes.push(0);
        midSentenceVotes.push(0);
        variantSets.push(new Set());
      }

      if (rawNorm !== canonical && variantSets[id].size < 12) {
        variantSets[id].add(rawNorm);
      }

      freqs[id] += 1;
      if (tIdx > 0) {
        midSentenceVotes[id] += 1;
        if (tok.isMidSentenceCap) {
          capVotes[id] += 1;
        }
      }

      ids[tIdx] = id;
      totalValidTokens += 1;
      tIdx += 1;
    }

    segmentWordIds[sIdx] = ids;
    segmentSpanLens[sIdx] = spanLens;
  }

  const vocabulary: WordEntry[] = words.map((word, id) => {
    const variants = variantSets[id].size > 0 ? [...variantSets[id]].sort() : undefined;
    const phraseDisplay = PHRASE_DISPLAY_BY_CANONICAL.get(word);
    if (phraseDisplay) {
      return { id, word, displayWord: phraseDisplay, frequency: freqs[id], variants };
    }
    const midCount = midSentenceVotes[id];
    const isProperNoun = midCount >= 2 && capVotes[id] / midCount >= 0.55;
    const displayWord = isProperNoun
      ? word.charAt(0).toUpperCase() + word.slice(1)
      : word;
    return {
      id,
      word,
      displayWord,
      frequency: freqs[id],
      variants,
    };
  });

  return {
    segments,
    vocabulary,
    wordToId,
    knownRawVocab,
    segmentWordIds,
    segmentSpanLens,
    totalValidTokens,
    totalRawTokens,
    settings,
  };
}

/** Returns true only when `next` immediately follows `prev` without skipped chapters or verses. */
function areAdjacentSegments(prev: CorpusSegment, next: CorpusSegment): boolean {
  if (prev.bookName !== next.bookName) return false;
  if (prev.chapter === undefined || next.chapter === undefined) return true;
  if (next.chapter === prev.chapter) {
    if (prev.verse === undefined || next.verse === undefined) return true;
    return next.verse >= prev.verse && next.verse - prev.verse <= 1;
  }
  return next.chapter === prev.chapter + 1 && (next.verse === undefined || next.verse === 1);
}

/**
 * Stage 2: Runs the sliding proximity window across tokenized word IDs.
 * Independent of minWordFreq and scoringMethod.
 */
export function countCooccurrences(
  tokenized: TokenizedCorpus,
  windowSizeInput: number,
  respectBoundaries: boolean,
  settingsOverride?: AnalysisSettings
): ProximityIndex {
  const {
    segments,
    vocabulary,
    wordToId,
    knownRawVocab,
    segmentWordIds,
    segmentSpanLens,
    totalValidTokens,
    totalRawTokens,
  } = tokenized;

  const pairs = new Map<number, PairStats>();
  const windowSize = Math.max(1, Math.floor(windowSizeInput));

  const processWindowSequence = (seq: Int32Array) => {
    const len = seq.length;
    for (let i = 0; i < len; i++) {
      const idA = seq[i];
      if (idA === -1) continue;

      const maxJ = Math.min(len - 1, i + windowSize);
      for (let j = i + 1; j <= maxJ; j++) {
        const idB = seq[j];
        if (idB === -1 || idB === idA) continue;

        const dist = j - i;
        const key = encodePair(idA, idB);
        let stats = pairs.get(key);
        if (!stats) {
          stats = { count: 0, weightedSum: 0, distanceSum: 0 };
          pairs.set(key, stats);
        }
        stats.count += 1;
        stats.weightedSum += 1 / dist;
        stats.distanceSum += dist;
      }
    }
  };

  if (respectBoundaries) {
    for (let sIdx = 0; sIdx < segmentWordIds.length; sIdx++) {
      processWindowSequence(segmentWordIds[sIdx]);
    }
  } else {
    let i = 0;
    while (i < segments.length) {
      let totalLen = segmentWordIds[i].length;
      let end = i + 1;
      while (end < segments.length && areAdjacentSegments(segments[end - 1], segments[end])) {
        totalLen += segmentWordIds[end].length;
        end++;
      }
      const combined = new Int32Array(totalLen);
      let offset = 0;
      for (let k = i; k < end; k++) {
        combined.set(segmentWordIds[k], offset);
        offset += segmentWordIds[k].length;
      }
      processWindowSequence(combined);
      i = end;
    }
  }

  const wordCooccurDegree = new Float64Array(vocabulary.length);
  const adjacency = new Map<number, Array<{ otherId: number; pairKey: number }>>();
  let totalPairCountSum = 0;

  for (const [key, stats] of pairs.entries()) {
    const idA = Math.floor(key / PAIR_STRIDE);
    const idB = key % PAIR_STRIDE;

    wordCooccurDegree[idA] += stats.count;
    wordCooccurDegree[idB] += stats.count;
    totalPairCountSum += stats.count;

    let adjA = adjacency.get(idA);
    if (!adjA) {
      adjA = [];
      adjacency.set(idA, adjA);
    }
    adjA.push({ otherId: idB, pairKey: key });

    let adjB = adjacency.get(idB);
    if (!adjB) {
      adjB = [];
      adjacency.set(idB, adjB);
    }
    adjB.push({ otherId: idA, pairKey: key });
  }

  return {
    segments,
    vocabulary,
    wordToId,
    knownRawVocab,
    segmentWordIds,
    segmentSpanLens,
    totalValidTokens,
    totalRawTokens,
    pairs,
    adjacency,
    wordCooccurDegree,
    totalPairCountSum,
    settings: settingsOverride ?? tokenized.settings,
  };
}

export function buildProximityIndex(
  segments: CorpusSegment[],
  settings: AnalysisSettings
): ProximityIndex {
  const tokenized = tokenizeCorpus(segments, settings);
  return countCooccurrences(
    tokenized,
    settings.windowSize,
    settings.respectBoundaries,
    settings
  );
}

export interface QueryOverrides {
  minWordFreq?: number;
  scoringMethod?: ScoringMethod;
}

export function getRelatedWords(
  index: ProximityIndex,
  targetWord: string,
  limit = 30,
  overrides?: QueryOverrides
): RelatedWordItem[] {
  const canonical = resolveQueryWord(index, targetWord);
  const targetId = index.wordToId.get(canonical);
  if (targetId === undefined) return [];

  const neighbors = index.adjacency.get(targetId);
  if (!neighbors || neighbors.length === 0) return [];

  const minFreq = overrides?.minWordFreq ?? index.settings.minWordFreq;
  const method = overrides?.scoringMethod ?? index.settings.scoringMethod;
  const items: RelatedWordItem[] = [];

  for (const { otherId, pairKey } of neighbors) {
    const entry = index.vocabulary[otherId];
    if (entry.frequency < minFreq) continue;

    const stats = index.pairs.get(pairKey);
    if (!stats) continue;

    const pmiScore = computePmiScore(
      stats.count,
      index.wordCooccurDegree[targetId],
      index.wordCooccurDegree[otherId],
      index.totalPairCountSum
    );
    const score = selectScore(method, stats, pmiScore);
    if (score <= 0) continue;

    items.push({
      word: entry.word,
      displayWord: entry.displayWord,
      frequency: entry.frequency,
      cooccurrenceCount: stats.count,
      distanceWeightedScore: stats.weightedSum,
      pmiScore,
      score,
      avgDistance: stats.distanceSum / stats.count,
    });
  }

  items.sort((a, b) => b.score - a.score || b.cooccurrenceCount - a.cooccurrenceCount);
  return items.slice(0, limit);
}

export function findBridgeWords(
  index: ProximityIndex,
  wordA: string,
  wordB: string,
  limit = 16,
  overrides?: QueryOverrides
): BridgeWordItem[] {
  const normA = resolveQueryWord(index, wordA);
  const normB = resolveQueryWord(index, wordB);
  const idA = index.wordToId.get(normA);
  const idB = index.wordToId.get(normB);
  if (idA === undefined || idB === undefined || idA === idB) return [];

  const relA = new Map(getRelatedWords(index, normA, 500, overrides).map((r) => [r.word, r]));
  const relB = new Map(getRelatedWords(index, normB, 500, overrides).map((r) => [r.word, r]));

  // Collect shared-verse counts across all candidate bridge words in a single pass
  // instead of re-scanning the entire corpus per candidate.
  const sharedVerseCounts = new Map<number, number>();
  const candidateIds = new Set<number>();
  for (const [word] of relA.entries()) {
    if (word === normB || !relB.has(word)) continue;
    const idM = index.wordToId.get(word);
    if (idM !== undefined) candidateIds.add(idM);
  }

  if (candidateIds.size > 0) {
    const seenCandidates = new Set<number>();
    for (let sIdx = 0; sIdx < index.segmentWordIds.length; sIdx++) {
      const ids = index.segmentWordIds[sIdx];
      let hasA = false;
      let hasB = false;
      for (let i = 0; i < ids.length; i++) {
        if (ids[i] === idA) hasA = true;
        else if (ids[i] === idB) hasB = true;
        if (hasA && hasB) break;
      }
      if (!hasA || !hasB) continue;

      seenCandidates.clear();
      for (let i = 0; i < ids.length; i++) {
        const wId = ids[i];
        if (candidateIds.has(wId) && !seenCandidates.has(wId)) {
          seenCandidates.add(wId);
          sharedVerseCounts.set(wId, (sharedVerseCounts.get(wId) ?? 0) + 1);
        }
      }
    }
  }

  const bridges: BridgeWordItem[] = [];
  for (const [word, itemA] of relA.entries()) {
    if (word === normB) continue;
    const itemB = relB.get(word);
    if (!itemB) continue;

    const idM = index.wordToId.get(word);
    if (idM === undefined) continue;

    const sharedVerseCount = sharedVerseCounts.get(idM) ?? 0;

    const bridgeScore = Math.sqrt(itemA.score * itemB.score);
    bridges.push({
      word: itemA.word,
      displayWord: itemA.displayWord,
      frequency: itemA.frequency,
      scoreToA: itemA.score,
      scoreToB: itemB.score,
      bridgeScore,
      countWithA: itemA.cooccurrenceCount,
      countWithB: itemB.cooccurrenceCount,
      avgDistToA: itemA.avgDistance,
      avgDistToB: itemB.avgDistance,
      sharedVerseCount,
    });
  }

  bridges.sort((x, y) => y.bridgeScore - x.bridgeScore || y.sharedVerseCount - x.sharedVerseCount);
  return bridges.slice(0, limit);
}

/**
 * Deterministic label-propagation community detection for coloring thematic clusters.
 */
function assignCommunities(nodes: GraphNode[], links: GraphLink[]): number {
  if (nodes.length === 0) return 0;

  const nodeIdxById = new Map<string, number>();
  nodes.forEach((n, idx) => nodeIdxById.set(n.id, idx));

  const adj: Array<Array<{ neighbor: number; weight: number }>> = nodes.map(() => []);
  for (const link of links) {
    const sId = typeof link.source === 'string' ? link.source : link.source.id;
    const tId = typeof link.target === 'string' ? link.target : link.target.id;
    const u = nodeIdxById.get(sId);
    const v = nodeIdxById.get(tId);
    if (u === undefined || v === undefined) continue;
    adj[u].push({ neighbor: v, weight: link.normalizedWeight });
    adj[v].push({ neighbor: u, weight: link.normalizedWeight });
  }

  const labels = nodes.map((_, idx) => idx);
  const order = nodes
    .map((n, idx) => ({ idx, strength: n.totalStrength }))
    .sort((a, b) => b.strength - a.strength)
    .map((item) => item.idx);

  for (let iter = 0; iter < 15; iter++) {
    let changed = false;
    for (const u of order) {
      const neighbors = adj[u];
      if (neighbors.length === 0) continue;

      const labelWeights = new Map<number, number>();
      for (const { neighbor, weight } of neighbors) {
        const lbl = labels[neighbor];
        labelWeights.set(lbl, (labelWeights.get(lbl) ?? 0) + weight);
      }

      let bestLabel = labels[u];
      let bestWeight = -1;
      for (const [lbl, w] of labelWeights.entries()) {
        if (w > bestWeight || (w === bestWeight && lbl < bestLabel)) {
          bestWeight = w;
          bestLabel = lbl;
        }
      }

      if (bestLabel !== labels[u]) {
        labels[u] = bestLabel;
        changed = true;
      }
    }
    if (!changed) break;
  }

  const clusterSizes = new Map<number, number>();
  for (const lbl of labels) {
    clusterSizes.set(lbl, (clusterSizes.get(lbl) ?? 0) + 1);
  }
  const sortedLabels = [...clusterSizes.entries()]
    .sort((a, b) => b[1] - a[1] || a[0] - b[0])
    .map(([lbl]) => lbl);

  const remap = new Map<number, number>();
  sortedLabels.forEach((lbl, compactIdx) => {
    remap.set(lbl, compactIdx % 7);
  });

  nodes.forEach((n, idx) => {
    n.cluster = remap.get(labels[idx]) ?? 0;
  });

  return Math.min(7, sortedLabels.length);
}

export function buildEgoGraph(
  index: ProximityIndex,
  targetWord: string,
  options: {
    maxNeighbors?: number;
    includeCrossLinks?: boolean;
    minWordFreq?: number;
    scoringMethod?: ScoringMethod;
  } = {}
): GraphData {
  const maxNeighbors = options.maxNeighbors ?? 22;
  const includeCrossLinks = options.includeCrossLinks ?? true;
  const method = options.scoringMethod ?? index.settings.scoringMethod;

  const norm = resolveQueryWord(index, targetWord);
  const focalId = index.wordToId.get(norm);
  if (focalId === undefined) {
    return { nodes: [], links: [], clusterCount: 0 };
  }

  const focalEntry = index.vocabulary[focalId];
  const related = getRelatedWords(index, norm, maxNeighbors, {
    minWordFreq: options.minWordFreq,
    scoringMethod: method,
  });

  const focalNode: GraphNode = {
    id: focalEntry.word,
    label: focalEntry.displayWord,
    frequency: focalEntry.frequency,
    degree: related.length,
    totalStrength: related.reduce((sum, r) => sum + r.score, 0),
    cluster: 0,
    isFocal: true,
  };

  const nodes: GraphNode[] = [focalNode];
  const nodeMap = new Map<string, GraphNode>();
  nodeMap.set(focalNode.id, focalNode);

  const maxScore = related.length > 0 ? related[0].score : 1;
  const rawLinks: GraphLink[] = [];

  for (const item of related) {
    const node: GraphNode = {
      id: item.word,
      label: item.displayWord,
      frequency: item.frequency,
      degree: 1,
      totalStrength: item.score,
      cluster: 1,
      isFocal: false,
      scoreToFocal: item.score,
      avgDistToFocal: item.avgDistance,
    };
    nodes.push(node);
    nodeMap.set(node.id, node);

    const pairId = [focalEntry.word, item.word].sort().join('::');
    rawLinks.push({
      id: pairId,
      source: focalEntry.word,
      target: item.word,
      cooccurrenceCount: item.cooccurrenceCount,
      distanceWeightedScore: item.distanceWeightedScore,
      pmiScore: item.pmiScore,
      score: item.score,
      normalizedWeight: Math.max(0.12, item.score / maxScore),
      avgDistance: item.avgDistance,
      isFocalLink: true,
    });
  }

  if (includeCrossLinks && related.length > 1) {
    const neighborIds = related
      .map((r) => index.wordToId.get(r.word))
      .filter((id): id is number => id !== undefined);

    for (let i = 0; i < neighborIds.length; i++) {
      for (let j = i + 1; j < neighborIds.length; j++) {
        const idA = neighborIds[i];
        const idB = neighborIds[j];
        const key = encodePair(idA, idB);
        const stats = index.pairs.get(key);
        if (!stats || stats.count < 1) continue;

        const pmiScore = computePmiScore(
          stats.count,
          index.wordCooccurDegree[idA],
          index.wordCooccurDegree[idB],
          index.totalPairCountSum
        );
        const score = selectScore(method, stats, pmiScore);
        if (score <= 0) continue;

        const wordA = index.vocabulary[idA].word;
        const wordB = index.vocabulary[idB].word;
        const normWeight = Math.min(1, score / maxScore);
        if (normWeight < 0.14 && stats.count < 2) continue;

        const nodeA = nodeMap.get(wordA)!;
        const nodeB = nodeMap.get(wordB)!;
        nodeA.degree += 1;
        nodeB.degree += 1;
        nodeA.totalStrength += score * 0.4;
        nodeB.totalStrength += score * 0.4;

        rawLinks.push({
          id: [wordA, wordB].sort().join('::'),
          source: wordA,
          target: wordB,
          cooccurrenceCount: stats.count,
          distanceWeightedScore: stats.weightedSum,
          pmiScore,
          score,
          normalizedWeight: Math.max(0.08, normWeight * 0.75),
          avgDistance: stats.distanceSum / stats.count,
          isFocalLink: false,
        });
      }
    }
  }

  const neighborNodes = nodes.filter((n) => !n.isFocal);
  const crossLinks = rawLinks.filter((l) => !l.isFocalLink);
  const clusterCount = assignCommunities(neighborNodes, crossLinks);
  for (const n of neighborNodes) {
    n.cluster = (n.cluster % 6) + 1;
  }
  focalNode.cluster = 0;

  return { nodes, links: rawLinks, clusterCount: clusterCount + 1 };
}

export function buildGlobalGraph(
  index: ProximityIndex,
  options: {
    maxNodes?: number;
    maxEdges?: number;
    minWordFreq?: number;
    scoringMethod?: ScoringMethod;
  } = {}
): GraphData {
  const maxNodes = options.maxNodes ?? 55;
  const maxEdges = options.maxEdges ?? 130;
  const minFreq = options.minWordFreq ?? index.settings.minWordFreq;
  const method = options.scoringMethod ?? index.settings.scoringMethod;

  const candidateEdges: Array<{
    idA: number;
    idB: number;
    stats: PairStats;
    pmiScore: number;
    score: number;
  }> = [];

  for (const [key, stats] of index.pairs.entries()) {
    const idA = Math.floor(key / PAIR_STRIDE);
    const idB = key % PAIR_STRIDE;

    if (
      index.vocabulary[idA].frequency < minFreq ||
      index.vocabulary[idB].frequency < minFreq
    ) {
      continue;
    }

    const pmiScore = computePmiScore(
      stats.count,
      index.wordCooccurDegree[idA],
      index.wordCooccurDegree[idB],
      index.totalPairCountSum
    );
    const score = selectScore(method, stats, pmiScore);
    if (score <= 0) continue;

    candidateEdges.push({ idA, idB, stats, pmiScore, score });
  }

  candidateEdges.sort((a, b) => b.score - a.score || b.stats.count - a.stats.count);

  const selectedNodeIds = new Set<number>();
  const selectedEdges: typeof candidateEdges = [];

  for (const edge of candidateEdges) {
    if (selectedEdges.length >= maxEdges) break;

    const hasA = selectedNodeIds.has(edge.idA);
    const hasB = selectedNodeIds.has(edge.idB);
    const neededNewNodes = (hasA ? 0 : 1) + (hasB ? 0 : 1);

    if (selectedNodeIds.size + neededNewNodes <= maxNodes) {
      selectedNodeIds.add(edge.idA);
      selectedNodeIds.add(edge.idB);
      selectedEdges.push(edge);
    }
  }

  if (selectedEdges.length === 0) {
    return { nodes: [], links: [], clusterCount: 0 };
  }

  const maxScore = selectedEdges[0].score || 1;
  const nodeMap = new Map<string, GraphNode>();

  for (const id of selectedNodeIds) {
    const entry = index.vocabulary[id];
    nodeMap.set(entry.word, {
      id: entry.word,
      label: entry.displayWord,
      frequency: entry.frequency,
      degree: 0,
      totalStrength: 0,
      cluster: 0,
    });
  }

  const links: GraphLink[] = selectedEdges.map((edge) => {
    const wordA = index.vocabulary[edge.idA].word;
    const wordB = index.vocabulary[edge.idB].word;
    const nodeA = nodeMap.get(wordA)!;
    const nodeB = nodeMap.get(wordB)!;

    nodeA.degree += 1;
    nodeB.degree += 1;
    nodeA.totalStrength += edge.score;
    nodeB.totalStrength += edge.score;

    return {
      id: [wordA, wordB].sort().join('::'),
      source: wordA,
      target: wordB,
      cooccurrenceCount: edge.stats.count,
      distanceWeightedScore: edge.stats.weightedSum,
      pmiScore: edge.pmiScore,
      score: edge.score,
      normalizedWeight: Math.max(0.1, edge.score / maxScore),
      avgDistance: edge.stats.distanceSum / edge.stats.count,
    };
  });

  const nodes = [...nodeMap.values()];
  const clusterCount = assignCommunities(nodes, links);

  return { nodes, links, clusterCount };
}

function getTokenCharSpan(
  rawTokens: RawToken[],
  spanLens: Uint8Array | undefined,
  pos: number
): { start: number; end: number } {
  const len = Math.max(1, spanLens?.[pos] ?? 1);
  const endIdx = Math.min(rawTokens.length - 1, pos + len - 1);
  return {
    start: rawTokens[pos].start,
    end: rawTokens[endIdx].end,
  };
}

function formatCrossSegmentReference(segA: CorpusSegment, segB: CorpusSegment): string {
  if (
    segA.chapter !== undefined &&
    segB.chapter !== undefined &&
    segA.verse !== undefined &&
    segB.verse !== undefined
  ) {
    if (segA.bookName === segB.bookName && segA.chapter === segB.chapter) {
      return `${segA.bookName} ${segA.chapter}:${segA.verse}–${segB.verse}`;
    }
    return `${segA.reference} – ${segB.chapter}:${segB.verse}`;
  }
  return `${segA.reference} – ${segB.reference}`;
}

export function searchEvidencePassages(
  index: ProximityIndex,
  wordA: string,
  wordB?: string,
  options: {
    maxResults?: number;
    bookFilter?: string | null;
    windowSize?: number;
    sortMode?: PassageSortMode;
    queryFilter?: string;
    requiredThirdWord?: string;
  } = {}
): EvidenceSearchResult {
  const maxResults = options.maxResults ?? 60;
  const bookFilter = options.bookFilter ?? null;
  const sortMode = options.sortMode ?? 'distance';
  const queryNorm = (options.queryFilter ?? '').trim().toLowerCase();

  const matchesQuery = (
    seg: CorpusSegment,
    overrideText?: string,
    extraRef?: string,
    extraSegs?: CorpusSegment[]
  ): boolean => {
    if (!queryNorm) return true;
    const text = overrideText ?? seg.text;
    if (
      text.toLowerCase().includes(queryNorm) ||
      seg.reference.toLowerCase().includes(queryNorm) ||
      (seg.author?.toLowerCase().includes(queryNorm) ?? false) ||
      (extraRef?.toLowerCase().includes(queryNorm) ?? false)
    ) {
      return true;
    }
    return (
      extraSegs?.some(
        (s) =>
          s.reference.toLowerCase().includes(queryNorm) ||
          (s.author?.toLowerCase().includes(queryNorm) ?? false)
      ) ?? false
    );
  };

  const normA = resolveQueryWord(index, wordA);
  const idA = index.wordToId.get(normA);
  if (idA === undefined) return { matches: [], totalCount: 0, bookCounts: {} };

  const normB = wordB ? resolveQueryWord(index, wordB) : undefined;
  const idB = normB ? index.wordToId.get(normB) : undefined;
  if (wordB && idB === undefined) return { matches: [], totalCount: 0, bookCounts: {} };

  const normC = options.requiredThirdWord ? resolveQueryWord(index, options.requiredThirdWord) : undefined;
  const idC = normC ? index.wordToId.get(normC) : undefined;
  if (options.requiredThirdWord && idC === undefined) {
    return { matches: [], totalCount: 0, bookCounts: {} };
  }

  const windowSize = Math.max(
    1,
    Math.floor(options.windowSize ?? index.settings.windowSize)
  );
  const allMatches: EvidenceMatch[] = [];
  const bookCounts: Record<string, number> = {};

  for (let sIdx = 0; sIdx < index.segments.length; sIdx++) {
    const ids = index.segmentWordIds[sIdx];
    const spans = index.segmentSpanLens[sIdx];
    const positionsA: number[] = [];
    const positionsB: number[] = [];
    const positionsC: number[] = [];

    for (let i = 0; i < ids.length; i++) {
      if (ids[i] === idA) positionsA.push(i);
      else if (idB !== undefined && ids[i] === idB) positionsB.push(i);
      else if (idC !== undefined && ids[i] === idC) positionsC.push(i);
    }

    const segment = index.segments[sIdx];

    if (idC !== undefined && idB !== undefined) {
      if (positionsA.length === 0 || positionsB.length === 0 || positionsC.length === 0) {
        continue;
      }
      if (!matchesQuery(segment)) continue;
      bookCounts[segment.bookName] = (bookCounts[segment.bookName] ?? 0) + 1;
      if (bookFilter && segment.bookName !== bookFilter) continue;

      let minTriadSpan = Infinity;
      for (const posA of positionsA) {
        for (const posB of positionsB) {
          for (const posC of positionsC) {
            const span = Math.max(posA, posB, posC) - Math.min(posA, posB, posC);
            if (span < minTriadSpan) minTriadSpan = span;
          }
        }
      }

      const rawTokens = tokenizeSegmentText(segment.text);
      const highlights: EvidenceMatch['highlights'] = [];
      for (const pos of positionsA) {
        const sp = getTokenCharSpan(rawTokens, spans, pos);
        highlights.push({ start: sp.start, end: sp.end, role: 'a' });
      }
      for (const pos of positionsB) {
        const sp = getTokenCharSpan(rawTokens, spans, pos);
        highlights.push({ start: sp.start, end: sp.end, role: 'b' });
      }
      for (const pos of positionsC) {
        const sp = getTokenCharSpan(rawTokens, spans, pos);
        highlights.push({ start: sp.start, end: sp.end, role: 'c' });
      }
      highlights.sort((x, y) => x.start - y.start);

      allMatches.push({
        segmentId: segment.id,
        reference: segment.reference,
        bookName: segment.bookName,
        chapter: segment.chapter,
        verse: segment.verse,
        author: segment.author,
        text: segment.text,
        contextPrefix: segment.contextPrefix,
        contextSuffix: segment.contextSuffix,
        minDistance: Number.isFinite(minTriadSpan) ? minTriadSpan : 0,
        occurrences: [],
        highlights,
      });
      continue;
    }

    if (idB === undefined) {
      if (positionsA.length === 0) continue;
      if (!matchesQuery(segment)) continue;
      bookCounts[segment.bookName] = (bookCounts[segment.bookName] ?? 0) + 1;
      if (bookFilter && segment.bookName !== bookFilter) continue;

      const rawTokens = tokenizeSegmentText(segment.text);
      const highlights = positionsA.map((pos) => {
        const sp = getTokenCharSpan(rawTokens, spans, pos);
        return { start: sp.start, end: sp.end, role: 'a' as const };
      });
      allMatches.push({
        segmentId: segment.id,
        reference: segment.reference,
        bookName: segment.bookName,
        chapter: segment.chapter,
        verse: segment.verse,
        author: segment.author,
        text: segment.text,
        contextPrefix: segment.contextPrefix,
        contextSuffix: segment.contextSuffix,
        minDistance: 0,
        occurrences: [],
        highlights,
      });
      continue;
    }

    if (positionsA.length > 0 && positionsB.length > 0) {
      let minDist = Infinity;
      const matchedIndicesA = new Set<number>();
      const matchedIndicesB = new Set<number>();
      const occurrences: EvidenceMatch['occurrences'] = [];

      for (const posA of positionsA) {
        for (const posB of positionsB) {
          const dist = Math.abs(posA - posB);
          if (dist > 0 && dist <= windowSize) {
            if (dist < minDist) minDist = dist;
            matchedIndicesA.add(posA);
            matchedIndicesB.add(posB);
            occurrences.push({
              wordAStart: posA,
              wordAEnd: posA,
              wordBStart: posB,
              wordBEnd: posB,
              distance: dist,
            });
          }
        }
      }

      if (occurrences.length > 0 && matchesQuery(segment)) {
        bookCounts[segment.bookName] = (bookCounts[segment.bookName] ?? 0) + 1;
        if (!bookFilter || segment.bookName === bookFilter) {
          const rawTokens = tokenizeSegmentText(segment.text);
          const highlights: EvidenceMatch['highlights'] = [];
          for (const pos of matchedIndicesA) {
            const sp = getTokenCharSpan(rawTokens, spans, pos);
            highlights.push({ start: sp.start, end: sp.end, role: 'a' });
          }
          for (const pos of matchedIndicesB) {
            const sp = getTokenCharSpan(rawTokens, spans, pos);
            highlights.push({ start: sp.start, end: sp.end, role: 'b' });
          }
          highlights.sort((x, y) => x.start - y.start);

          allMatches.push({
            segmentId: segment.id,
            reference: segment.reference,
            bookName: segment.bookName,
            chapter: segment.chapter,
            verse: segment.verse,
            author: segment.author,
            text: segment.text,
            contextPrefix: segment.contextPrefix,
            contextSuffix: segment.contextSuffix,
            minDistance: minDist,
            occurrences: occurrences.map((occ) => {
              const spA = getTokenCharSpan(rawTokens, spans, occ.wordAStart);
              const spB = getTokenCharSpan(rawTokens, spans, occ.wordBStart);
              return {
                wordAStart: spA.start,
                wordAEnd: spA.end,
                wordBStart: spB.start,
                wordBEnd: spB.end,
                distance: occ.distance,
              };
            }),
            highlights,
          });
        }
      }
    }

    if (!index.settings.respectBoundaries && sIdx + 1 < index.segments.length) {
      const len1 = ids.length;
      const tailStart = Math.max(0, len1 - windowSize);
      const hasTailA = positionsA.some((p) => p >= tailStart);
      const hasTailB = positionsB.some((p) => p >= tailStart);

      if (hasTailA || hasTailB) {
        let accumTokens = 0;
        let endIdx = sIdx + 1;

        while (
          endIdx < index.segments.length &&
          areAdjacentSegments(index.segments[endIdx - 1], index.segments[endIdx]) &&
          accumTokens < windowSize
        ) {
          const targetSeg = index.segments[endIdx];
          const targetIds = index.segmentWordIds[endIdx];
          const targetSpans = index.segmentSpanLens[endIdx];
          const maxTargetPos = Math.min(targetIds.length, windowSize - accumTokens);

          const targetPosA: number[] = [];
          const targetPosB: number[] = [];
          for (let j = 0; j < maxTargetPos; j++) {
            if (targetIds[j] === idA) targetPosA.push(j);
            else if (targetIds[j] === idB) targetPosB.push(j);
          }

          const crossPairs: Array<{
            pos1: number;
            role1: 'a' | 'b';
            pos2: number;
            role2: 'a' | 'b';
            dist: number;
          }> = [];

          for (const pA of positionsA) {
            if (pA < tailStart) continue;
            for (const pB of targetPosB) {
              const dist = len1 - pA + accumTokens + pB;
              if (dist > 0 && dist <= windowSize) {
                crossPairs.push({ pos1: pA, role1: 'a', pos2: pB, role2: 'b', dist });
              }
            }
          }
          for (const pB of positionsB) {
            if (pB < tailStart) continue;
            for (const pA of targetPosA) {
              const dist = len1 - pB + accumTokens + pA;
              if (dist > 0 && dist <= windowSize) {
                crossPairs.push({ pos1: pB, role1: 'b', pos2: pA, role2: 'a', dist });
              }
            }
          }

          if (crossPairs.length > 0) {
            const sliceSegs = index.segments.slice(sIdx, endIdx + 1);
            const combinedText = sliceSegs.map((s) => s.text).join(' ');
            const crossRef = formatCrossSegmentReference(segment, targetSeg);
            if (!matchesQuery(segment, combinedText, crossRef, sliceSegs.slice(1))) {
              accumTokens += targetIds.length;
              endIdx += 1;
              continue;
            }
            bookCounts[segment.bookName] = (bookCounts[segment.bookName] ?? 0) + 1;
            if (!bookFilter || segment.bookName === bookFilter) {
              const offsetEnd = combinedText.length - targetSeg.text.length;

              const raw1 = tokenizeSegmentText(segment.text);
              const raw2 = tokenizeSegmentText(targetSeg.text);

              let minDist = Infinity;
              const seenHighlight = new Set<string>();
              const highlights: EvidenceMatch['highlights'] = [];
              const occurrences: EvidenceMatch['occurrences'] = [];

              for (const cp of crossPairs) {
                if (cp.dist < minDist) minDist = cp.dist;
                const sp1 = getTokenCharSpan(raw1, spans, cp.pos1);
                const sp2 = getTokenCharSpan(raw2, targetSpans, cp.pos2);
                const k1 = `1:${cp.pos1}:${cp.role1}`;
                const k2 = `2:${cp.pos2}:${cp.role2}`;

                if (!seenHighlight.has(k1)) {
                  seenHighlight.add(k1);
                  highlights.push({ start: sp1.start, end: sp1.end, role: cp.role1 });
                }
                if (!seenHighlight.has(k2)) {
                  seenHighlight.add(k2);
                  highlights.push({
                    start: offsetEnd + sp2.start,
                    end: offsetEnd + sp2.end,
                    role: cp.role2,
                  });
                }

                occurrences.push({
                  wordAStart: cp.role1 === 'a' ? sp1.start : offsetEnd + sp2.start,
                  wordAEnd: cp.role1 === 'a' ? sp1.end : offsetEnd + sp2.end,
                  wordBStart: cp.role1 === 'b' ? sp1.start : offsetEnd + sp2.start,
                  wordBEnd: cp.role1 === 'b' ? sp1.end : offsetEnd + sp2.end,
                  distance: cp.dist,
                });
              }

              const combinedAuthors = Array.from(
                new Set(
                  sliceSegs.map((s) => s.author).filter((a): a is string => Boolean(a))
                )
              );
              highlights.sort((x, y) => x.start - y.start);
              allMatches.push({
                segmentId: `${segment.id}..${targetSeg.id}`,
                reference: crossRef,
                bookName: segment.bookName,
                chapter: segment.chapter,
                verse: segment.verse,
                endChapter: targetSeg.chapter,
                endVerse: targetSeg.verse,
                author: combinedAuthors.length > 0 ? combinedAuthors.join(' · ') : undefined,
                text: combinedText,
                contextPrefix: segment.contextPrefix,
                contextSuffix: targetSeg.contextSuffix,
                minDistance: minDist,
                occurrences,
                highlights,
              });
            }
          }

          accumTokens += targetIds.length;
          endIdx += 1;
        }
      }
    }
  }

  if (idB !== undefined && sortMode !== 'canonical') {
    allMatches.sort((a, b) => a.minDistance - b.minDistance);
  }

  const totalCount = Object.values(bookCounts).reduce((sum, n) => sum + n, 0);
  return {
    matches: allMatches.slice(0, maxResults),
    totalCount,
    bookCounts,
  };
}

export function findEvidencePassages(
  index: ProximityIndex,
  wordA: string,
  wordB?: string,
  maxResults = 60
): EvidenceMatch[] {
  return searchEvidencePassages(index, wordA, wordB, { maxResults }).matches;
}
