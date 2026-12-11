export interface BibleBook {
  name: string;
  abbrev: string;
  chapters: string[][];
}

export interface CorpusSegment {
  id: string;
  reference: string;
  bookName: string;
  chapter?: number;
  verse?: number;
  endChapter?: number;
  endVerse?: number;
  author?: string;
  text: string;
  contextPrefix?: string;
  contextSuffix?: string;
}

export interface BibleAuthorsData {
  writers: string[];
  chapters: Record<string, string[]>;
}

export type BomVerseAuthorship = string | [string, string] | [string, Array<[string, string]>];

export interface BomAuthorsData {
  plateWriters: string[];
  speakers: string[];
  speakerWordCounts: Record<string, number>;
  books: Record<string, BomVerseAuthorship[][]>;
}

export type BomAuthorMode = 'speakers' | 'plateWriters';

export type ScoringMethod = 'distance-weighted' | 'pmi' | 'cooccurrence';

export type ViewMode = 'ego' | 'global' | 'compare' | 'bridge';

export type CompareLayoutMode = 'grid' | 'divisions' | 'diff';

export type AuthorSortMode = 'canonical' | 'count' | 'rate';

export interface AnalysisSettings {
  windowSize: number;
  respectBoundaries: boolean;
  excludeStopwords: boolean;
  excludeArchaicStopwords: boolean;
  excludeNarrativePass: boolean;
  deduplicateBomIsaiah: boolean;
  groupWordForms: boolean;
  groupKjvConcepts: boolean;
  groupKeyPhrases: boolean;
  customStopwords: string[];
  minWordLength: number;
  minWordFreq: number;
  scoringMethod: ScoringMethod;
}

export interface WordEntry {
  id: number;
  word: string;
  displayWord: string;
  frequency: number;
  variants?: string[];
}

export type PassageSortMode = 'distance' | 'canonical';

export interface RelatedWordItem {
  word: string;
  displayWord: string;
  frequency: number;
  cooccurrenceCount: number;
  distanceWeightedScore: number;
  pmiScore: number;
  score: number;
  avgDistance: number;
}

export interface GraphNode {
  id: string;
  label: string;
  frequency: number;
  degree: number;
  totalStrength: number;
  cluster: number;
  isFocal?: boolean;
  scoreToFocal?: number;
  avgDistToFocal?: number;
  x?: number;
  y?: number;
  vx?: number;
  vy?: number;
  fx?: number | null;
  fy?: number | null;
}

export interface GraphLink {
  id: string;
  source: string | GraphNode;
  target: string | GraphNode;
  cooccurrenceCount: number;
  distanceWeightedScore: number;
  pmiScore: number;
  score: number;
  normalizedWeight: number;
  avgDistance: number;
  isFocalLink?: boolean;
}

export interface GraphData {
  nodes: GraphNode[];
  links: GraphLink[];
  clusterCount: number;
}

export interface EvidenceMatch {
  segmentId: string;
  reference: string;
  bookName: string;
  chapter?: number;
  verse?: number;
  endChapter?: number;
  endVerse?: number;
  author?: string;
  text: string;
  contextPrefix?: string;
  contextSuffix?: string;
  minDistance: number;
  occurrences: Array<{
    wordAStart: number;
    wordAEnd: number;
    wordBStart: number;
    wordBEnd: number;
    distance: number;
  }>;
  highlights: Array<{
    start: number;
    end: number;
    role: 'a' | 'b' | 'c';
  }>;
}

export interface EvidenceSearchResult {
  matches: EvidenceMatch[];
  totalCount: number;
  bookCounts: Record<string, number>;
}

export interface BridgeWordItem {
  word: string;
  displayWord: string;
  frequency: number;
  scoreToA: number;
  scoreToB: number;
  bridgeScore: number;
  countWithA: number;
  countWithB: number;
  avgDistToA: number;
  avgDistToB: number;
  sharedVerseCount: number;
}

export interface JournalEntry {
  id: string;
  kind: 'verse' | 'pair' | 'note';
  reference: string;
  text?: string;
  wordA?: string;
  wordB?: string;
  note: string;
  createdAt: string;
}

export type ScopePreset =
  | 'all'
  | 'bible'
  | 'ot'
  | 'bom'
  | 'bible-bom'
  | 'gospels'
  | 'acts'
  | 'pauline'
  | 'general'
  | 'custom'
  | `lens:${string}`
  | `book:${string}`
  | `books:${string}`;
