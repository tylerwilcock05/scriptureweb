import { useEffect } from 'react';
import {
  BOM_BOOK_NAMES,
  GUIDED_PASSAGE_LENSES,
  NT_BOOK_NAMES,
  OT_BOOK_NAMES,
  parseBooksScope,
} from '../analysis/corpusLoader';
import { normalizeToken } from '../analysis/proximityEngine';
import type {
  AnalysisSettings,
  AuthorSortMode,
  BomAuthorMode,
  CompareLayoutMode,
  ScopePreset,
  ScoringMethod,
  ViewMode,
} from '../types/corpus';

const SETTINGS_STORAGE_KEY = 'nt-proximity-settings-v1';
const UI_PREFS_STORAGE_KEY = 'nt-proximity-ui-v1';
const CUSTOM_TEXT_STORAGE_KEY = 'nt-proximity-custom-text-v1';
const CUSTOM_LIBRARY_STORAGE_KEY = 'nt-proximity-custom-library-v1';

export const DEFAULT_MAX_EGO_NODES = 22;
export const DEFAULT_MAX_GLOBAL_NODES = 52;
export const DEFAULT_INCLUDE_CROSS_LINKS = true;
export const DEFAULT_COMPARE_MODE: CompareLayoutMode = 'grid';
export const DEFAULT_MIN_AUTHOR_WORDS = 1000;
export const DEFAULT_AUTHOR_SORT: AuthorSortMode = 'canonical';

export const BASE_INITIAL_SETTINGS: AnalysisSettings = {
  windowSize: 6,
  respectBoundaries: true,
  excludeStopwords: true,
  excludeArchaicStopwords: true,
  excludeNarrativePass: true,
  deduplicateBomIsaiah: true,
  groupWordForms: true,
  groupKjvConcepts: false,
  groupKeyPhrases: false,
  customStopwords: [],
  minWordLength: 3,
  minWordFreq: 3,
  scoringMethod: 'distance-weighted',
};

export function defaultMinFreqForScope(scope: ScopePreset, hasAuthorFilter = false): number {
  if (hasAuthorFilter) return 1;
  if (scope === 'custom' || scope.startsWith('book:') || scope.startsWith('lens:')) return 1;
  if (scope.startsWith('books:')) return 2;
  if (scope === 'acts') return 2;
  if (scope === 'ot') return 6;
  if (scope === 'bible') return 8;
  if (scope === 'bible-bom') return 10;
  return 3;
}

export interface SavedCustomText {
  title: string;
  text: string;
}

export interface SavedCustomDocument extends SavedCustomText {
  id: string;
  updatedAt: string;
}

export function loadSavedCustomText(): SavedCustomText {
  try {
    const raw = window.localStorage.getItem(CUSTOM_TEXT_STORAGE_KEY);
    if (!raw) return { title: 'Custom Text', text: '' };
    const parsed = JSON.parse(raw) as Partial<SavedCustomText>;
    return {
      title: typeof parsed.title === 'string' && parsed.title ? parsed.title : 'Custom Text',
      text: typeof parsed.text === 'string' ? parsed.text : '',
    };
  } catch {
    return { title: 'Custom Text', text: '' };
  }
}

export function loadCustomLibrary(): SavedCustomDocument[] {
  try {
    const raw = window.localStorage.getItem(CUSTOM_LIBRARY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is SavedCustomDocument =>
        typeof item === 'object' &&
        item !== null &&
        typeof item.id === 'string' &&
        typeof item.title === 'string' &&
        typeof item.text === 'string'
    );
  } catch {
    return [];
  }
}

export function removeCustomDocument(id: string): SavedCustomDocument[] {
  const next = loadCustomLibrary().filter((item) => item.id !== id);
  try {
    window.localStorage.setItem(CUSTOM_LIBRARY_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

export function saveCustomText(title: string, text: string) {
  try {
    if (!text.trim()) {
      window.localStorage.removeItem(CUSTOM_TEXT_STORAGE_KEY);
      return;
    }
    window.localStorage.setItem(CUSTOM_TEXT_STORAGE_KEY, JSON.stringify({ title, text }));

    const normalizedTitle = title.trim() || 'Custom Text';
    const existing = loadCustomLibrary().filter((d) => d.title !== normalizedTitle);
    const updated: SavedCustomDocument[] = [
      {
        id: `${normalizedTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now()}`,
        title: normalizedTitle,
        text,
        updatedAt: new Date().toISOString(),
      },
      ...existing,
    ].slice(0, 8);
    window.localStorage.setItem(CUSTOM_LIBRARY_STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage quota errors
  }
}

function clampBoundedInt(val: unknown, min: number, max: number, fallback: number): number {
  if (val === null || val === undefined || (typeof val === 'string' && val.trim() === '')) {
    return fallback;
  }
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  const rounded = Math.round(num);
  return rounded >= min && rounded <= max ? rounded : fallback;
}

function parseScoringMethod(val: unknown): ScoringMethod | undefined {
  return val === 'distance-weighted' || val === 'pmi' || val === 'cooccurrence' ? val : undefined;
}

function loadSavedSettings(): Partial<AnalysisSettings> {
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return {};
    const p = parsed as Record<string, unknown>;
    const out: Partial<AnalysisSettings> = {};
    if (p.windowSize !== undefined) {
      out.windowSize = clampBoundedInt(p.windowSize, 1, 20, BASE_INITIAL_SETTINGS.windowSize);
    }
    if (p.minWordFreq !== undefined) {
      out.minWordFreq = clampBoundedInt(p.minWordFreq, 1, 25, BASE_INITIAL_SETTINGS.minWordFreq);
    }
    if (p.minWordLength !== undefined) {
      out.minWordLength = clampBoundedInt(p.minWordLength, 1, 8, BASE_INITIAL_SETTINGS.minWordLength);
    }
    const scoringMethod = parseScoringMethod(p.scoringMethod);
    if (scoringMethod) out.scoringMethod = scoringMethod;
    const boolKeys = [
      'respectBoundaries',
      'excludeStopwords',
      'excludeArchaicStopwords',
      'excludeNarrativePass',
      'deduplicateBomIsaiah',
      'groupWordForms',
      'groupKjvConcepts',
      'groupKeyPhrases',
    ] as const;
    for (const key of boolKeys) {
      if (typeof p[key] === 'boolean') out[key] = p[key] as boolean;
    }
    if (Array.isArray(p.customStopwords)) {
      out.customStopwords = Array.from(
        new Set(
          p.customStopwords
            .filter((item): item is string => typeof item === 'string')
            .map((item) => normalizeToken(item))
            .filter(Boolean)
        )
      );
    }
    return out;
  } catch {
    return {};
  }
}

interface SavedUiPrefs {
  maxGraphNodesEgo?: number;
  maxGraphNodesGlobal?: number;
  includeCrossLinks?: boolean;
  compareMode?: CompareLayoutMode;
  minAuthorWords?: number;
  authorSort?: AuthorSortMode;
  diffAuthorA?: string;
  diffAuthorB?: string;
}

function loadSavedUiPrefs(): SavedUiPrefs {
  try {
    const raw = window.localStorage.getItem(UI_PREFS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return typeof parsed === 'object' && parsed !== null ? (parsed as SavedUiPrefs) : {};
  } catch {
    return {};
  }
}

export interface InitialStudyState {
  viewMode: ViewMode;
  focalWord: string;
  selectedPair: [string, string] | null;
  triadWord: string | null;
  scope: ScopePreset;
  authorId: string | null;
  bridgeA: string;
  bridgeB: string;
  bomAuthorMode: BomAuthorMode;
  customTitle: string;
  customText: string;
  settings: AnalysisSettings;
  maxGraphNodesEgo: number;
  maxGraphNodesGlobal: number;
  includeCrossLinks: boolean;
  compareMode: CompareLayoutMode;
  minAuthorWords: number;
  authorSort: AuthorSortMode;
  diffAuthorA: string;
  diffAuthorB: string;
}

export interface UrlSyncState {
  viewMode: ViewMode;
  focalWord: string;
  selectedPair?: [string, string] | null;
  triadWord?: string | null;
  scope: ScopePreset;
  authorId: string | null;
  bridgeA: string;
  bridgeB: string;
  bomAuthorMode: BomAuthorMode;
  settings: AnalysisSettings;
  maxGraphNodesEgo?: number;
  maxGraphNodesGlobal?: number;
  includeCrossLinks?: boolean;
  compareMode?: CompareLayoutMode;
  minAuthorWords?: number;
  authorSort?: AuthorSortMode;
  diffAuthorA?: string;
  diffAuthorB?: string;
}

function parseCompareMode(val: unknown, fallback: CompareLayoutMode): CompareLayoutMode {
  return val === 'grid' || val === 'divisions' || val === 'diff' ? val : fallback;
}

function parseAuthorSort(val: unknown, fallback: AuthorSortMode): AuthorSortMode {
  return val === 'canonical' || val === 'count' || val === 'rate' ? val : fallback;
}

const KNOWN_BOOK_SET = new Set<string>([
  ...OT_BOOK_NAMES,
  ...NT_BOOK_NAMES,
  ...BOM_BOOK_NAMES,
]);

function normalizeUrlScope(rawScope: string, hasSavedCustomText: boolean): ScopePreset {
  if (
    rawScope === 'all' ||
    rawScope === 'bible' ||
    rawScope === 'ot' ||
    rawScope === 'bom' ||
    rawScope === 'bible-bom' ||
    rawScope === 'gospels' ||
    rawScope === 'acts' ||
    rawScope === 'pauline' ||
    rawScope === 'general'
  ) {
    return rawScope;
  }
  if (rawScope === 'custom') return hasSavedCustomText ? 'custom' : 'all';
  if (rawScope.startsWith('book:')) {
    return KNOWN_BOOK_SET.has(rawScope.slice(5)) ? (rawScope as ScopePreset) : 'all';
  }
  if (rawScope.startsWith('books:')) {
    const validBooks = Array.from(
      new Set(parseBooksScope(rawScope as ScopePreset).filter((name) => KNOWN_BOOK_SET.has(name)))
    );
    return validBooks.length > 0 ? (`books:${validBooks.join(',')}` as ScopePreset) : 'all';
  }
  if (rawScope.startsWith('lens:')) {
    const lensId = rawScope.slice(5);
    return GUIDED_PASSAGE_LENSES.some((l) => l.id === lensId)
      ? (rawScope as ScopePreset)
      : 'all';
  }
  return 'all';
}

export function readInitialUrlState(): InitialStudyState {
  const savedCustom = loadSavedCustomText();
  const savedSettings = loadSavedSettings();
  const savedUi = loadSavedUiPrefs();

  const defaultMaxEgo = clampBoundedInt(savedUi.maxGraphNodesEgo, 8, 38, DEFAULT_MAX_EGO_NODES);
  const defaultMaxGlobal = clampBoundedInt(
    savedUi.maxGraphNodesGlobal,
    20,
    85,
    DEFAULT_MAX_GLOBAL_NODES
  );
  const defaultCrossLinks =
    typeof savedUi.includeCrossLinks === 'boolean'
      ? savedUi.includeCrossLinks
      : DEFAULT_INCLUDE_CROSS_LINKS;
  const defaultCompareMode = parseCompareMode(savedUi.compareMode, DEFAULT_COMPARE_MODE);
  const defaultMinAuthorWords = clampBoundedInt(
    savedUi.minAuthorWords,
    0,
    10000,
    DEFAULT_MIN_AUTHOR_WORDS
  );
  const defaultAuthorSort = parseAuthorSort(savedUi.authorSort, DEFAULT_AUTHOR_SORT);
  const defaultDiffA = typeof savedUi.diffAuthorA === 'string' ? savedUi.diffAuthorA : '';
  const defaultDiffB = typeof savedUi.diffAuthorB === 'string' ? savedUi.diffAuthorB : '';

  try {
    const params = new URLSearchParams(window.location.search);
    const rawView = params.get('view');
    const viewMode: ViewMode =
      rawView === 'ego' ||
      rawView === 'global' ||
      rawView === 'compare' ||
      rawView === 'bridge'
        ? rawView
        : 'ego';

    const rawWord = normalizeToken(params.get('word') ?? '');
    const focalWord = rawWord || 'jesus';

    const rawScope = params.get('scope') ?? 'all';
    const scope: ScopePreset = normalizeUrlScope(rawScope, Boolean(savedCustom.text.trim()));

    const authorId = scope === 'custom' ? null : params.get('author') || null;
    const bridgeA = normalizeToken(params.get('bridgeA') ?? '') || 'grace';
    const bridgeB = normalizeToken(params.get('bridgeB') ?? '') || 'peace';

    const rawBomMode = params.get('bomMode');
    const bomAuthorMode: BomAuthorMode =
      rawBomMode === 'plateWriters' ? 'plateWriters' : 'speakers';

    const merged: AnalysisSettings = {
      ...BASE_INITIAL_SETTINGS,
      ...savedSettings,
      minWordFreq: defaultMinFreqForScope(scope, Boolean(authorId)),
    };

    const parseBoolParam = (key: string, fallback: boolean): boolean => {
      const val = params.get(key);
      if (val === '1' || val === 'true') return true;
      if (val === '0' || val === 'false') return false;
      return fallback;
    };

    const rawWin = Number(params.get('win'));
    if (Number.isFinite(rawWin) && rawWin >= 1 && rawWin <= 20) {
      merged.windowSize = Math.round(rawWin);
    }
    const rawMin = Number(params.get('min'));
    if (Number.isFinite(rawMin) && rawMin >= 1 && rawMin <= 25) {
      merged.minWordFreq = Math.round(rawMin);
    } else if (typeof savedSettings.minWordFreq === 'number' && !params.has('scope')) {
      merged.minWordFreq = savedSettings.minWordFreq;
    }

    const rawScore = params.get('score');
    if (
      rawScore === 'distance-weighted' ||
      rawScore === 'pmi' ||
      rawScore === 'cooccurrence'
    ) {
      merged.scoringMethod = rawScore as ScoringMethod;
    }

    merged.groupWordForms = parseBoolParam('forms', merged.groupWordForms);
    merged.groupKjvConcepts = parseBoolParam('kjv', merged.groupKjvConcepts);
    merged.groupKeyPhrases = parseBoolParam('phrases', merged.groupKeyPhrases);
    merged.deduplicateBomIsaiah = parseBoolParam('dedup', merged.deduplicateBomIsaiah);
    merged.respectBoundaries = parseBoolParam('bounds', merged.respectBoundaries);
    merged.excludeStopwords = parseBoolParam('stop', merged.excludeStopwords);
    merged.excludeArchaicStopwords = parseBoolParam('archaic', merged.excludeArchaicStopwords);
    merged.excludeNarrativePass = parseBoolParam('pass', merged.excludeNarrativePass);

    const rawExclude = params.get('exclude');
    if (rawExclude !== null) {
      merged.customStopwords = Array.from(
        new Set(
          rawExclude
            .split(',')
            .map((w) => normalizeToken(w))
            .filter(Boolean)
        )
      );
    }

    const maxGraphNodesEgo = clampBoundedInt(params.get('egoNodes'), 8, 38, defaultMaxEgo);
    const maxGraphNodesGlobal = clampBoundedInt(params.get('mapNodes'), 20, 85, defaultMaxGlobal);
    const includeCrossLinks = parseBoolParam('cross', defaultCrossLinks);
    const compareMode = parseCompareMode(params.get('cmpMode'), defaultCompareMode);
    const minAuthorWords = clampBoundedInt(
      params.get('minWords'),
      0,
      10000,
      defaultMinAuthorWords
    );
    const authorSort = parseAuthorSort(params.get('cmpSort'), defaultAuthorSort);
    const diffAuthorA = params.get('cmpA') ?? defaultDiffA;
    const diffAuthorB = params.get('cmpB') ?? defaultDiffB;

    const rawPair = params.get('pair');
    const pairParts = rawPair ? rawPair.split(',').map((w) => normalizeToken(w)).filter(Boolean) : [];
    const selectedPair: [string, string] | null =
      pairParts.length >= 2 && pairParts[0] !== pairParts[1]
        ? [pairParts[0], pairParts[1]]
        : null;
    const rawTriad = normalizeToken(params.get('triad') ?? '');
    const triadWord = selectedPair && rawTriad ? rawTriad : null;

    return {
      viewMode,
      focalWord,
      selectedPair,
      triadWord,
      scope,
      authorId,
      bridgeA,
      bridgeB,
      bomAuthorMode,
      customTitle: savedCustom.title,
      customText: savedCustom.text,
      settings: merged,
      maxGraphNodesEgo,
      maxGraphNodesGlobal,
      includeCrossLinks,
      compareMode,
      minAuthorWords,
      authorSort,
      diffAuthorA,
      diffAuthorB,
    };
  } catch {
    return {
      viewMode: 'ego',
      focalWord: 'jesus',
      selectedPair: null,
      triadWord: null,
      scope: 'all',
      authorId: null,
      bridgeA: 'grace',
      bridgeB: 'peace',
      bomAuthorMode: 'speakers',
      customTitle: savedCustom.title,
      customText: savedCustom.text,
      settings: {
        ...BASE_INITIAL_SETTINGS,
        ...savedSettings,
      },
      maxGraphNodesEgo: defaultMaxEgo,
      maxGraphNodesGlobal: defaultMaxGlobal,
      includeCrossLinks: defaultCrossLinks,
      compareMode: defaultCompareMode,
      minAuthorWords: defaultMinAuthorWords,
      authorSort: defaultAuthorSort,
      diffAuthorA: defaultDiffA,
      diffAuthorB: defaultDiffB,
    };
  }
}

export function useUrlSync(state: UrlSyncState) {
  const maxEgo = state.maxGraphNodesEgo ?? DEFAULT_MAX_EGO_NODES;
  const maxGlobal = state.maxGraphNodesGlobal ?? DEFAULT_MAX_GLOBAL_NODES;
  const crossLinks = state.includeCrossLinks ?? DEFAULT_INCLUDE_CROSS_LINKS;
  const compareMode = state.compareMode ?? DEFAULT_COMPARE_MODE;
  const minAuthorWords = state.minAuthorWords ?? DEFAULT_MIN_AUTHOR_WORDS;
  const authorSort = state.authorSort ?? DEFAULT_AUTHOR_SORT;
  const diffAuthorA = state.diffAuthorA ?? '';
  const diffAuthorB = state.diffAuthorB ?? '';
  const pairKey = state.selectedPair ? `${state.selectedPair[0]},${state.selectedPair[1]}` : '';
  const triadWord = state.selectedPair && state.triadWord ? state.triadWord : '';

  useEffect(() => {
    try {
      window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(state.settings));
      window.localStorage.setItem(
        UI_PREFS_STORAGE_KEY,
        JSON.stringify({
          maxGraphNodesEgo: maxEgo,
          maxGraphNodesGlobal: maxGlobal,
          includeCrossLinks: crossLinks,
          compareMode,
          minAuthorWords,
          authorSort,
          diffAuthorA,
          diffAuthorB,
        })
      );
    } catch {
      // Ignore storage quota errors
    }

    try {
      const params = new URLSearchParams(window.location.search);
      params.set('view', state.viewMode);
      params.set('word', state.focalWord);
      params.set('scope', state.scope);

      if (state.authorId && state.scope !== 'custom') {
        params.set('author', state.authorId);
      } else {
        params.delete('author');
      }

      if (state.viewMode === 'bridge') {
        params.set('bridgeA', state.bridgeA);
        params.set('bridgeB', state.bridgeB);
      } else {
        params.delete('bridgeA');
        params.delete('bridgeB');
      }

      const setOrDelete = (key: string, val: string, isDefault: boolean) => {
        if (isDefault) params.delete(key);
        else params.set(key, val);
      };

      const { settings } = state;
      setOrDelete(
        'win',
        String(settings.windowSize),
        settings.windowSize === BASE_INITIAL_SETTINGS.windowSize
      );
      setOrDelete(
        'score',
        settings.scoringMethod,
        settings.scoringMethod === BASE_INITIAL_SETTINGS.scoringMethod
      );
      setOrDelete(
        'min',
        String(settings.minWordFreq),
        settings.minWordFreq === defaultMinFreqForScope(state.scope, Boolean(state.authorId))
      );
      setOrDelete(
        'forms',
        settings.groupWordForms ? '1' : '0',
        settings.groupWordForms === BASE_INITIAL_SETTINGS.groupWordForms
      );
      setOrDelete(
        'kjv',
        settings.groupKjvConcepts ? '1' : '0',
        settings.groupKjvConcepts === BASE_INITIAL_SETTINGS.groupKjvConcepts
      );
      setOrDelete(
        'phrases',
        settings.groupKeyPhrases ? '1' : '0',
        settings.groupKeyPhrases === BASE_INITIAL_SETTINGS.groupKeyPhrases
      );
      setOrDelete(
        'dedup',
        settings.deduplicateBomIsaiah ? '1' : '0',
        settings.deduplicateBomIsaiah === BASE_INITIAL_SETTINGS.deduplicateBomIsaiah
      );
      setOrDelete(
        'bounds',
        settings.respectBoundaries ? '1' : '0',
        settings.respectBoundaries === BASE_INITIAL_SETTINGS.respectBoundaries
      );
      setOrDelete(
        'stop',
        settings.excludeStopwords ? '1' : '0',
        settings.excludeStopwords === BASE_INITIAL_SETTINGS.excludeStopwords
      );
      setOrDelete(
        'archaic',
        settings.excludeArchaicStopwords ? '1' : '0',
        settings.excludeArchaicStopwords === BASE_INITIAL_SETTINGS.excludeArchaicStopwords
      );
      setOrDelete(
        'pass',
        settings.excludeNarrativePass ? '1' : '0',
        settings.excludeNarrativePass === BASE_INITIAL_SETTINGS.excludeNarrativePass
      );
      setOrDelete(
        'exclude',
        settings.customStopwords.join(','),
        settings.customStopwords.length === 0
      );
      setOrDelete('bomMode', state.bomAuthorMode, state.bomAuthorMode === 'speakers');

      setOrDelete('egoNodes', String(maxEgo), maxEgo === DEFAULT_MAX_EGO_NODES);
      setOrDelete('mapNodes', String(maxGlobal), maxGlobal === DEFAULT_MAX_GLOBAL_NODES);
      setOrDelete('cross', crossLinks ? '1' : '0', crossLinks === DEFAULT_INCLUDE_CROSS_LINKS);

      if (state.viewMode === 'compare') {
        setOrDelete('cmpMode', compareMode, compareMode === DEFAULT_COMPARE_MODE);
        setOrDelete('minWords', String(minAuthorWords), minAuthorWords === DEFAULT_MIN_AUTHOR_WORDS);
        setOrDelete('cmpSort', authorSort, authorSort === DEFAULT_AUTHOR_SORT);
        setOrDelete('cmpA', diffAuthorA, compareMode !== 'diff' || !diffAuthorA);
        setOrDelete('cmpB', diffAuthorB, compareMode !== 'diff' || !diffAuthorB);
      } else {
        params.delete('cmpMode');
        params.delete('minWords');
        params.delete('cmpSort');
        params.delete('cmpA');
        params.delete('cmpB');
      }

      if (pairKey) {
        params.set('pair', pairKey);
      } else {
        params.delete('pair');
      }
      if (triadWord) {
        params.set('triad', triadWord);
      } else {
        params.delete('triad');
      }

      const nextUrl = `${window.location.pathname}?${params.toString()}`;
      window.history.replaceState(null, '', nextUrl);
    } catch {
      // Ignore history API restrictions
    }
  }, [
    state.viewMode,
    state.focalWord,
    pairKey,
    triadWord,
    state.scope,
    state.authorId,
    state.bridgeA,
    state.bridgeB,
    state.bomAuthorMode,
    state.settings,
    maxEgo,
    maxGlobal,
    crossLinks,
    compareMode,
    minAuthorWords,
    authorSort,
    diffAuthorA,
    diffAuthorB,
  ]);
}
