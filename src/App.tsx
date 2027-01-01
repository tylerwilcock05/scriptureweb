import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Check,
  Columns3,
  Compass,
  FileText,
  GitMerge,
  HelpCircle,
  Network,
  PanelLeft,
  PanelRight,
  Search,
  Share2,
  Sparkles,
  X,
} from 'lucide-react';
import {
  attachAuthorsToSegments,
  BOM_BOOK_NAMES,
  buildAuthorBuckets,
  getActiveVolumeBooks,
  getSegmentsForScope,
  GUIDED_PASSAGE_LENSES,
  parseBooksScope,
  SUGGESTED_WORDS_BY_SCOPE,
  type AuthorBucket,
} from './analysis/corpusLoader';
import { resolveCanonicalWord } from './analysis/lemmatizer';
import { normalizeToken } from './analysis/proximityEngine';
import { ARCHAIC_STOPWORDS, STANDARD_STOPWORDS } from './analysis/stopwords';
import { rankVocabularySuggestions } from './analysis/vocabSearch';
import { ControlsSidebar } from './components/ControlsSidebar';
import { InspectorPanel } from './components/InspectorPanel';
import { NetworkGraph } from './components/NetworkGraph';
import { useCopyFeedback } from './hooks/useCopyFeedback';
import { useProximityAnalysis } from './hooks/useProximityAnalysis';
import { useScriptureData } from './hooks/useScriptureData';
import { useStudyJournal } from './hooks/useStudyJournal';
import {
  BASE_INITIAL_SETTINGS,
  DEFAULT_INCLUDE_CROSS_LINKS,
  DEFAULT_MAX_EGO_NODES,
  DEFAULT_MAX_GLOBAL_NODES,
  defaultMinFreqForScope,
  readInitialUrlState,
  saveCustomText,
  useUrlSync,
} from './hooks/useUrlSync';
import type {
  AnalysisSettings,
  AuthorSortMode,
  BomAuthorMode,
  CompareLayoutMode,
  PassageSortMode,
  ScopePreset,
  ViewMode,
  WordEntry,
} from './types/corpus';

const BridgeWordsView = lazy(() =>
  import('./components/BridgeWordsView').then((m) => ({ default: m.BridgeWordsView }))
);
const WritersComparisonView = lazy(() =>
  import('./components/WritersComparisonView').then((m) => ({
    default: m.WritersComparisonView,
  }))
);
const CustomTextModal = lazy(() =>
  import('./components/CustomTextModal').then((m) => ({ default: m.CustomTextModal }))
);

const BOM_BOOK_NAME_SET = new Set<string>(BOM_BOOK_NAMES);

export function App() {
  const initialUrl = useMemo(() => readInitialUrlState(), []);

  const [scope, setScope] = useState<ScopePreset>(initialUrl.scope);
  const [bomAuthorMode, setBomAuthorMode] = useState<BomAuthorMode>(initialUrl.bomAuthorMode);
  const [selectedAuthorId, setSelectedAuthorId] = useState<string | null>(initialUrl.authorId);
  const [customTitle, setCustomTitle] = useState(initialUrl.customTitle);
  const [customText, setCustomText] = useState(initialUrl.customText);
  const [isCustomModalOpen, setIsCustomModalOpen] = useState(false);

  const [settings, setSettings] = useState<AnalysisSettings>(() => initialUrl.settings);
  const [viewMode, setViewMode] = useState<ViewMode>(initialUrl.viewMode);
  const [focalWord, setFocalWord] = useState<string>(initialUrl.focalWord);
  const [wordHistory, setWordHistory] = useState<string[]>([]);
  const [bridgePair, setBridgePair] = useState<[string, string]>([
    initialUrl.bridgeA,
    initialUrl.bridgeB,
  ]);
  const [maxGraphNodesEgo, setMaxGraphNodesEgo] = useState(initialUrl.maxGraphNodesEgo);
  const [maxGraphNodesGlobal, setMaxGraphNodesGlobal] = useState(initialUrl.maxGraphNodesGlobal);
  const [includeCrossLinks, setIncludeCrossLinks] = useState(initialUrl.includeCrossLinks);
  const [compareMode, setCompareMode] = useState<CompareLayoutMode>(initialUrl.compareMode);
  const [minAuthorWords, setMinAuthorWords] = useState<number>(initialUrl.minAuthorWords);
  const [authorSort, setAuthorSort] = useState<AuthorSortMode>(initialUrl.authorSort);
  const [diffAuthorA, setDiffAuthorA] = useState<string>(initialUrl.diffAuthorA);
  const [diffAuthorB, setDiffAuthorB] = useState<string>(initialUrl.diffAuthorB);

  const [selectedWord, setSelectedWord] = useState<string | null>(initialUrl.focalWord);
  const [selectedPair, setSelectedPair] = useState<[string, string] | null>(
    initialUrl.selectedPair
  );
  const [triadWord, setTriadWord] = useState<string | null>(initialUrl.triadWord);
  const [bookFilter, setBookFilter] = useState<string | null>(null);
  const [authorBucketFilter, setAuthorBucketFilter] = useState<AuthorBucket | null>(null);
  const [maxPassages, setMaxPassages] = useState(50);
  const [passageSort, setPassageSort] = useState<PassageSortMode>('distance');
  const [passageQuery, setPassageQuery] = useState('');
  const [inspectorTab, setInspectorTab] = useState<'related' | 'passages' | 'journal'>(
    initialUrl.selectedPair ? 'passages' : 'related'
  );

  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchActiveIdx, setSearchActiveIdx] = useState(0);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const [showLeftDrawer, setShowLeftDrawer] = useState(false);
  const [showRightDrawer, setShowRightDrawer] = useState(false);
  const leftDrawerBtnRef = useRef<HTMLButtonElement>(null);
  const rightDrawerBtnRef = useRef<HTMLButtonElement>(null);
  const wordFocusBtnRef = useRef<HTMLButtonElement>(null);
  const thematicMapBtnRef = useRef<HTMLButtonElement>(null);
  const drawerOpenRef = useRef({ left: false, right: false });
  drawerOpenRef.current = { left: showLeftDrawer, right: showRightDrawer };
  const [showShortcuts, setShowShortcuts] = useState(false);
  const showShortcutsRef = useRef(false);
  showShortcutsRef.current = showShortcuts;
  const [copiedLink, triggerCopyLink] = useCopyFeedback<boolean>(1800);
  const searchBlurTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const shortcutsBlurTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (searchBlurTimerRef.current) clearTimeout(searchBlurTimerRef.current);
      if (shortcutsBlurTimerRef.current) clearTimeout(shortcutsBlurTimerRef.current);
    };
  }, []);

  const {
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
  } = useScriptureData(scope);

  const {
    journalEntries,
    toggleSaveVerse,
    toggleSavePair,
    addJournalNote,
    updateJournalNote,
    removeJournalEntry,
  } = useStudyJournal();

  useUrlSync({
    viewMode,
    focalWord,
    selectedPair,
    triadWord,
    scope,
    authorId: selectedAuthorId,
    bridgeA: bridgePair[0],
    bridgeB: bridgePair[1],
    bomAuthorMode,
    settings,
    maxGraphNodesEgo,
    maxGraphNodesGlobal,
    includeCrossLinks,
    compareMode,
    minAuthorWords,
    authorSort,
    diffAuthorA,
    diffAuthorB,
  });

  const dismissDrawersAndRestoreFocus = () => {
    const { left, right } = drawerOpenRef.current;
    setShowLeftDrawer(false);
    setShowRightDrawer(false);
    const targetBtn = left
      ? leftDrawerBtnRef.current
      : right
        ? rightDrawerBtnRef.current
        : null;
    if (targetBtn && window.getComputedStyle(targetBtn).display !== 'none') {
      targetBtn.focus();
    }
  };

  // Keyboard shortcut: '/' focuses word search, Escape closes popovers/drawers
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const activeEl = document.activeElement as HTMLElement | null;
      const isTypingTarget =
        activeEl?.tagName === 'INPUT' ||
        activeEl?.tagName === 'TEXTAREA' ||
        activeEl?.tagName === 'SELECT' ||
        Boolean(activeEl?.isContentEditable);
      const hasModifier = e.metaKey || e.ctrlKey || e.altKey;
      if (e.key === '/' && !hasModifier && !isTypingTarget) {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === '?' && !hasModifier && !isTypingTarget) {
        e.preventDefault();
        setShowShortcuts((v) => !v);
      } else if (e.key === 'Escape') {
        if (document.querySelector('[role="dialog"]')) return;
        setIsSearchOpen(false);
        if (showShortcutsRef.current) {
          e.preventDefault();
          e.stopPropagation();
          setShowShortcuts(false);
          return;
        }
        if (drawerOpenRef.current.left || drawerOpenRef.current.right) {
          dismissDrawersAndRestoreFocus();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Reset passage filter when switching active query or scope
  useEffect(() => {
    setPassageQuery('');
  }, [scope, selectedAuthorId, focalWord, selectedWord, selectedPair]);

  // Reset passage pagination whenever the active query or filter changes
  useEffect(() => {
    setMaxPassages(50);
  }, [
    scope,
    selectedAuthorId,
    focalWord,
    selectedWord,
    selectedPair,
    bookFilter,
    authorBucketFilter,
    settings.windowSize,
    passageSort,
    passageQuery,
  ]);

  const activeVolumeBooks = useMemo(
    () => getActiveVolumeBooks(ntBooks, otBooks, bomBooks, scope),
    [ntBooks, otBooks, bomBooks, scope]
  );

  // Author dropdown options for the active scope (>= 500 words to avoid clutter, always keeping active selection)
  const authorOptions = useMemo(() => {
    if (scope === 'custom') return [];
    const { buckets } = buildAuthorBuckets(
      activeVolumeBooks,
      scope,
      bibleAuthors,
      bomAuthors,
      bomAuthorMode
    );
    return buckets.filter((b) => b.wordCountEstimate >= 500 || b.id === selectedAuthorId);
  }, [activeVolumeBooks, scope, bibleAuthors, bomAuthors, bomAuthorMode, selectedAuthorId]);

  const activeAuthorOption = useMemo(
    () => authorOptions.find((a) => a.id === selectedAuthorId) ?? null,
    [authorOptions, selectedAuthorId]
  );

  const segments = useMemo(() => {
    if (scope !== 'custom' && activeAuthorOption && viewMode !== 'compare') {
      return activeAuthorOption.segments;
    }
    const raw = getSegmentsForScope(allLoadedBooks, scope, customText, customTitle);
    if (scope === 'custom') return raw;
    const withAuthors = attachAuthorsToSegments(raw, bibleAuthors, bomAuthors);
    if (scope === 'bible-bom' && settings.deduplicateBomIsaiah) {
      return withAuthors.filter(
        (seg) => !(BOM_BOOK_NAME_SET.has(seg.bookName) && seg.author === 'Isaiah')
      );
    }
    return withAuthors;
  }, [
    allLoadedBooks,
    scope,
    customText,
    customTitle,
    bibleAuthors,
    bomAuthors,
    activeAuthorOption,
    viewMode,
    settings.deduplicateBomIsaiah,
  ]);

  const {
    vocabulary,
    totalValidTokens,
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
    isAnalyzing,
  } = useProximityAnalysis({
    segments,
    authorSegments: authorBucketFilter?.segments ?? null,
    settings,
    viewMode,
    focalWord,
    selectedWord,
    selectedPair,
    triadThirdWord: triadWord,
    bridgePair,
    maxGraphNodesEgo,
    maxGraphNodesGlobal,
    includeCrossLinks,
    bookFilter,
    maxPassages,
    passageSort,
    passageQuery,
  });

  const vocabByWord = useMemo(() => {
    const map = new Map<string, WordEntry>();
    for (const entry of vocabulary) {
      map.set(entry.word, entry);
    }
    return map;
  }, [vocabulary]);

  const variantToWord = useMemo(() => {
    const map = new Map<string, string>();
    for (const entry of vocabulary) {
      if (entry.variants) {
        for (const vr of entry.variants) {
          if (!map.has(vr)) map.set(vr, entry.word);
        }
      }
    }
    return map;
  }, [vocabulary]);

  const suggestedWords: WordEntry[] = useMemo(() => {
    const presetList = SUGGESTED_WORDS_BY_SCOPE[scope] ?? [];
    const entries: WordEntry[] = [];
    for (const w of presetList) {
      const canonical = vocabByWord.has(w)
        ? w
        : variantToWord.get(w) ??
          resolveCanonicalWord(w, {
            groupWordForms: settings.groupWordForms,
            groupKjvConcepts: settings.groupKjvConcepts,
          });
      const entry = vocabByWord.get(canonical);
      if (entry) entries.push(entry);
    }
    if (entries.length >= 6) return entries;

    const topFreq = [...vocabulary].sort((a, b) => b.frequency - a.frequency).slice(0, 12);
    const seen = new Set(entries.map((e) => e.word));
    for (const item of topFreq) {
      if (!seen.has(item.word) && entries.length < 10) {
        entries.push(item);
        seen.add(item.word);
      }
    }
    return entries;
  }, [
    vocabulary,
    vocabByWord,
    variantToWord,
    scope,
    settings.groupWordForms,
    settings.groupKjvConcepts,
  ]);

  const searchSuggestions = useMemo(
    () => rankVocabularySuggestions(vocabulary, searchQuery, 10),
    [searchQuery, vocabulary]
  );

  const availableThemeWords = useMemo(() => {
    if (vocabulary.length === 0) return undefined;
    const set = new Set<string>();
    for (const key of vocabByWord.keys()) set.add(key);
    for (const key of variantToWord.keys()) set.add(key);
    return set;
  }, [vocabulary.length, vocabByWord, variantToWord]);

  const expectedDefaultMinFreq = defaultMinFreqForScope(scope, Boolean(selectedAuthorId));
  const hasCustomSettings =
    settings.windowSize !== BASE_INITIAL_SETTINGS.windowSize ||
    settings.respectBoundaries !== BASE_INITIAL_SETTINGS.respectBoundaries ||
    settings.excludeStopwords !== BASE_INITIAL_SETTINGS.excludeStopwords ||
    settings.excludeArchaicStopwords !== BASE_INITIAL_SETTINGS.excludeArchaicStopwords ||
    settings.excludeNarrativePass !== BASE_INITIAL_SETTINGS.excludeNarrativePass ||
    settings.deduplicateBomIsaiah !== BASE_INITIAL_SETTINGS.deduplicateBomIsaiah ||
    settings.groupWordForms !== BASE_INITIAL_SETTINGS.groupWordForms ||
    settings.groupKjvConcepts !== BASE_INITIAL_SETTINGS.groupKjvConcepts ||
    settings.groupKeyPhrases !== BASE_INITIAL_SETTINGS.groupKeyPhrases ||
    settings.minWordLength !== BASE_INITIAL_SETTINGS.minWordLength ||
    settings.minWordFreq !== expectedDefaultMinFreq ||
    settings.scoringMethod !== BASE_INITIAL_SETTINGS.scoringMethod ||
    settings.customStopwords.length > 0 ||
    maxGraphNodesEgo !== DEFAULT_MAX_EGO_NODES ||
    maxGraphNodesGlobal !== DEFAULT_MAX_GLOBAL_NODES ||
    includeCrossLinks !== DEFAULT_INCLUDE_CROSS_LINKS;

  const unwrapPhraseWord = (
    phrase: string,
    groupWordForms: boolean,
    groupKjvConcepts: boolean
  ): string => {
    const parts = phrase.split(' ').filter(Boolean);
    const base =
      parts.find((p) => !STANDARD_STOPWORDS.has(p) && !ARCHAIC_STOPWORDS.has(p)) ??
      parts[0] ??
      'jesus';
    return resolveCanonicalWord(base, {
      groupWordForms,
      groupKjvConcepts,
    });
  };

  const clearPhrasesOnDisable = (groupWordForms: boolean, groupKjvConcepts: boolean) => {
    const nextFocal = focalWord.includes(' ')
      ? unwrapPhraseWord(focalWord, groupWordForms, groupKjvConcepts)
      : focalWord;
    if (nextFocal !== focalWord) {
      setFocalWord(nextFocal);
    }
    if (selectedWord && selectedWord.includes(' ')) {
      setSelectedWord(
        selectedWord === focalWord
          ? nextFocal
          : unwrapPhraseWord(selectedWord, groupWordForms, groupKjvConcepts)
      );
    }
    if (selectedPair && (selectedPair[0].includes(' ') || selectedPair[1].includes(' '))) {
      setSelectedPair(null);
      setTriadWord(null);
    } else if (triadWord && triadWord.includes(' ')) {
      setTriadWord(null);
    }
    setWordHistory((prev) => prev.filter((w) => !w.includes(' ')));
  };

  const handleResetSettings = () => {
    if (settings.groupKeyPhrases && !BASE_INITIAL_SETTINGS.groupKeyPhrases) {
      clearPhrasesOnDisable(
        BASE_INITIAL_SETTINGS.groupWordForms,
        BASE_INITIAL_SETTINGS.groupKjvConcepts
      );
    }
    setSettings({
      ...BASE_INITIAL_SETTINGS,
      minWordFreq: expectedDefaultMinFreq,
    });
    setMaxGraphNodesEgo(DEFAULT_MAX_EGO_NODES);
    setMaxGraphNodesGlobal(DEFAULT_MAX_GLOBAL_NODES);
    setIncludeCrossLinks(DEFAULT_INCLUDE_CROSS_LINKS);
  };

  const pruneSelectionForStopwords = (stoppedWords: Set<string>) => {
    const filteredHistory = wordHistory.filter((w) => !stoppedWords.has(w));
    setWordHistory(filteredHistory);
    if (triadWord && stoppedWords.has(triadWord)) {
      setTriadWord(null);
    }
    if (selectedPair && (stoppedWords.has(selectedPair[0]) || stoppedWords.has(selectedPair[1]))) {
      setSelectedPair(null);
      setTriadWord(null);
    }
    const focalStopped = stoppedWords.has(focalWord) || stoppedWords.has(effectiveFocalWord);
    if (focalStopped) {
      const historyCandidate = [...filteredHistory].reverse().find((w) => vocabByWord.has(w));
      const topCandidate =
        historyCandidate ??
        [...vocabulary]
          .filter((v) => !stoppedWords.has(v.word))
          .sort((a, b) => b.frequency - a.frequency)[0]?.word;
      if (topCandidate) {
        setFocalWord(topCandidate);
        setSelectedWord(topCandidate);
        setBookFilter(null);
      }
      return;
    }
    if (selectedWord && stoppedWords.has(selectedWord) && selectedWord !== effectiveFocalWord) {
      setSelectedWord(effectiveFocalWord);
    }
  };

  const handleUpdateSettings = (patch: Partial<AnalysisSettings>) => {
    if (patch.groupKeyPhrases === false && settings.groupKeyPhrases) {
      clearPhrasesOnDisable(
        patch.groupWordForms ?? settings.groupWordForms,
        patch.groupKjvConcepts ?? settings.groupKjvConcepts
      );
    }
    if (patch.customStopwords && patch.customStopwords.length > 0) {
      pruneSelectionForStopwords(new Set(patch.customStopwords));
    }
    setSettings((prev) => ({ ...prev, ...patch }));
  };

  const handleChangeScope = (nextScope: ScopePreset, suggestedWord?: string) => {
    setScope(nextScope);
    setSelectedAuthorId(null);
    setBookFilter(null);
    setAuthorBucketFilter(null);
    setShowLeftDrawer(false);
    if (suggestedWord) {
      setFocalWord(suggestedWord);
      setSelectedWord(suggestedWord);
      setSelectedPair(null);
      setTriadWord(null);
    }
    setSettings((prev) => ({
      ...prev,
      minWordFreq: defaultMinFreqForScope(nextScope, false),
    }));
  };

  const handleChangeSelectedAuthor = (authorId: string | null) => {
    setSelectedAuthorId(authorId);
    setBookFilter(null);
    setAuthorBucketFilter(null);
    setShowLeftDrawer(false);
    setSettings((prev) => ({
      ...prev,
      minWordFreq: defaultMinFreqForScope(scope, Boolean(authorId)),
    }));
  };

  const handleApplyCustomText = (title: string, text: string) => {
    saveCustomText(title, text);
    setCustomTitle(title);
    setCustomText(text);
    setScope('custom');
    setSelectedAuthorId(null);
    setSelectedPair(null);
    setTriadWord(null);
    setBookFilter(null);
    setAuthorBucketFilter(null);
    setWordHistory([]);
    setShowLeftDrawer(false);
    setSettings((prev) => ({ ...prev, minWordFreq: 1 }));
    setViewMode('ego');
  };

  const handleFocusWord = (word: string, historyTargetLength?: number) => {
    const norm = normalizeToken(word);
    if (!norm) return;
    const resolved =
      vocabByWord.has(norm) || norm.includes(' ')
        ? norm
        : variantToWord.get(norm) ??
          resolveCanonicalWord(norm, {
            groupWordForms: settings.groupWordForms,
            groupKjvConcepts: settings.groupKjvConcepts,
          });
    if (!resolved) return;

    if (historyTargetLength !== undefined) {
      setWordHistory((prev) => prev.slice(0, historyTargetLength));
    } else if (effectiveFocalWord && resolved !== effectiveFocalWord) {
      setWordHistory((prev) => [...prev.slice(-7), effectiveFocalWord]);
    }

    setFocalWord(resolved);
    setSelectedWord(resolved);
    setSelectedPair(null);
    setTriadWord(null);
    setBookFilter(null);
    setAuthorBucketFilter(null);
    if (viewMode === 'global' || viewMode === 'bridge') {
      setViewMode('ego');
    }
    setInspectorTab('related');
    setSearchQuery('');
    setIsSearchOpen(false);
  };

  const handleGoBackToHistoryIndex = (idx: number) => {
    if (idx < 0 || idx >= wordHistory.length) return;
    handleFocusWord(wordHistory[idx], idx);
    requestAnimationFrame(() => {
      if (!document.activeElement || document.activeElement === document.body) {
        wordFocusBtnRef.current?.focus();
      }
    });
  };

  const handleSelectNode = (word: string) => {
    setSelectedWord(word);
    setSelectedPair(null);
    setTriadWord(null);
    setBookFilter(null);
    setAuthorBucketFilter(null);
    setInspectorTab('related');
    setShowRightDrawer(true);
  };

  const handleSelectLink = (wordA: string, wordB: string) => {
    setSelectedPair([wordA, wordB]);
    setTriadWord(null);
    setBookFilter(null);
    setAuthorBucketFilter(null);
    setInspectorTab('passages');
    setShowRightDrawer(true);
  };

  const handleInspectTriad = (wordA: string, wordB: string, bridgeWord: string) => {
    setSelectedPair([wordA, wordB]);
    setTriadWord(bridgeWord);
    setBookFilter(null);
    setAuthorBucketFilter(null);
    setInspectorTab('passages');
    setShowRightDrawer(true);
  };

  const handleInspectAuthorPair = (
    bucket: AuthorBucket,
    wordA: string,
    wordB: string
  ) => {
    setSelectedWord(wordA);
    setSelectedPair([wordA, wordB]);
    setTriadWord(null);
    setBookFilter(null);
    setAuthorBucketFilter(bucket);
    setInspectorTab('passages');
    setShowRightDrawer(true);
  };

  const handleExploreAuthorGraph = (bucket: AuthorBucket) => {
    setSelectedAuthorId(bucket.id);
    setAuthorBucketFilter(null);
    setSelectedPair(null);
    setTriadWord(null);
    setBookFilter(null);
    setSettings((prev) => ({
      ...prev,
      minWordFreq: defaultMinFreqForScope(scope, true),
    }));
    setViewMode('ego');
  };

  const handleShareLink = () => triggerCopyLink(true, window.location.href);

  const handleExcludeWord = (word: string) => {
    const norm = normalizeToken(word);
    if (!norm) return;
    setSettings((prev) =>
      prev.customStopwords.includes(norm)
        ? prev
        : { ...prev, customStopwords: [...prev.customStopwords, norm] }
    );
    pruneSelectionForStopwords(new Set([norm]));
  };

  const boundedSearchIdx =
    searchSuggestions.length > 0 ? Math.min(searchActiveIdx, searchSuggestions.length - 1) : -1;

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchSuggestions.length > 0) {
      const chosen = searchSuggestions[Math.max(0, boundedSearchIdx)] ?? searchSuggestions[0];
      handleFocusWord(chosen.item.word);
    }
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      if (isSearchOpen) {
        e.preventDefault();
        e.stopPropagation();
        setIsSearchOpen(false);
        return;
      }
      if (searchQuery) {
        e.preventDefault();
        e.stopPropagation();
        setSearchQuery('');
        setSearchActiveIdx(0);
        return;
      }
      searchInputRef.current?.blur();
      return;
    }
    if (!isSearchOpen || searchSuggestions.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSearchActiveIdx((prev) => (prev + 1) % searchSuggestions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSearchActiveIdx((prev) =>
        (prev - 1 + searchSuggestions.length) % searchSuggestions.length
      );
    }
  };

  const activeScopeSubtitle = useMemo(() => {
    if (scope === 'custom') return `Custom Text · ${customTitle}`;
    if (activeAuthorOption && viewMode !== 'compare') {
      return `Author: ${activeAuthorOption.name} (${activeAuthorOption.subtitle})`;
    }
    if (scope === 'bible') return 'Entire King James Bible (66 Books)';
    if (scope === 'ot') return 'King James Old Testament (39 Books)';
    if (scope === 'bom') return 'The Book of Mormon (15 Books)';
    if (scope === 'bible-bom') return 'Bible & Book of Mormon (81 Books)';
    if (scope.startsWith('book:')) return `${scope.slice(5)} · Scripture Study`;
    if (scope.startsWith('books:')) {
      const names = parseBooksScope(scope);
      return names.length <= 3
        ? names.join(' + ')
        : `${names[0]} + ${names.length - 1} more books`;
    }
    if (scope.startsWith('lens:')) {
      const lens = GUIDED_PASSAGE_LENSES.find((l) => l.id === scope.slice(5));
      return lens ? `Study Lens · ${lens.label}` : 'King James New Testament';
    }
    return 'King James New Testament (27 Books)';
  }, [scope, customTitle, activeAuthorOption, viewMode]);

  useEffect(() => {
    document.title = `${activeScopeSubtitle} — Scripture Web`;
  }, [activeScopeSubtitle]);

  if (loading) {
    return (
      <div className="flex h-screen flex-col items-center justify-center bg-[#FAF7F2] text-[#1F1C18]">
        <div className="flex h-12 w-12 animate-pulse items-center justify-center rounded-2xl bg-[#FEF3C7] text-[#B45309]">
          <BookOpen className="h-6 w-6" />
        </div>
        <p className="mt-4 font-serif-editorial text-xl font-medium">
          Preparing the scripture text…
        </p>
        <p className="mt-1 text-xs text-[#7A6F61]">Loading verses and authorship metadata</p>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="flex h-screen items-center justify-center bg-[#FAF7F2] p-6">
        <div className="max-w-md rounded-2xl border border-[#E5DDD0] bg-white p-6 text-center shadow-sm">
          <h1 className="font-serif-editorial text-xl font-semibold text-[#B84A39]">
            Unable to Load Scripture Text
          </h1>
          <p className="mt-2 text-sm text-[#6E655A]">{loadError}</p>
          <button
            type="button"
            onClick={retryLoad}
            className="mt-4 rounded-xl bg-[#B45309] px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-[#92400E]"
          >
            Try Again
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[#FAF7F2] text-[#1F1C18]">
      {/* Top Header */}
      <header className="z-30 flex h-[60px] shrink-0 items-center justify-between gap-2.5 border-b border-[#E6DEC8] bg-white/90 px-3 backdrop-blur-md sm:px-5">
        {/* Brand + Mobile Controls Toggle */}
        <div className="flex items-center gap-2.5">
          <button
            ref={leftDrawerBtnRef}
            type="button"
            onClick={() => {
              setShowRightDrawer(false);
              setShowLeftDrawer((v) => !v);
            }}
            className="rounded-lg border border-[#E5DDD0] p-2 text-[#5C5347] hover:bg-[#F3ECE0] lg:hidden"
            title="Toggle Settings"
            aria-label="Toggle Settings"
            aria-expanded={showLeftDrawer}
          >
            <PanelLeft className="h-4 w-4" />
          </button>

          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#D97706] to-[#92400E] text-white shadow-xs">
              <Sparkles className="h-4 w-4" />
            </div>
            <div className="hidden sm:block">
              <h1 className="font-serif-editorial text-lg font-semibold leading-tight text-[#1F1C18]">
                Scripture Web
              </h1>
              <p className="max-w-[260px] truncate text-[11px] text-[#7A6F61]">
                {activeScopeSubtitle}
              </p>
            </div>
          </div>
        </div>

        {/* Center: Search Word Bar */}
        <div className="relative min-w-[100px] max-w-sm flex-1">
          <form onSubmit={handleSearchSubmit} className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#9E9384]" />
            <input
              ref={searchInputRef}
              type="text"
              role="combobox"
              aria-label="Search word to focus or compare"
              aria-expanded={isSearchOpen && searchSuggestions.length > 0}
              aria-controls="word-search-listbox"
              aria-activedescendant={
                isSearchOpen && boundedSearchIdx >= 0
                  ? `word-search-option-${boundedSearchIdx}`
                  : undefined
              }
              value={searchQuery}
              onFocus={() => {
                if (searchBlurTimerRef.current) clearTimeout(searchBlurTimerRef.current);
                setIsSearchOpen(true);
              }}
              onBlur={() => {
                if (searchBlurTimerRef.current) clearTimeout(searchBlurTimerRef.current);
                searchBlurTimerRef.current = setTimeout(() => setIsSearchOpen(false), 160);
              }}
              onKeyDown={handleSearchKeyDown}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setSearchActiveIdx(0);
                setIsSearchOpen(true);
              }}
              placeholder="Search word to focus (or compare)..."
              className="w-full rounded-xl border border-[#DFD6C7] bg-[#FAF7F2] py-2 pr-9 pl-9 text-sm text-[#1F1C18] placeholder-[#9E9384] transition focus:border-[#B45309] focus:bg-white focus:outline-none"
            />
            {searchQuery ? (
              <button
                type="button"
                aria-label="Clear word search"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setSearchQuery('');
                  setSearchActiveIdx(0);
                  setIsSearchOpen(true);
                  searchInputRef.current?.focus();
                }}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-full p-0.5 text-[#8E8273] transition hover:text-[#1F1C18]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : (
              <kbd className="pointer-events-none absolute top-1/2 right-2.5 hidden -translate-y-1/2 rounded border border-[#DFD6C7] bg-white px-1.5 py-0.5 text-[10px] font-medium text-[#9E9384] sm:inline">
                /
              </kbd>
            )}
          </form>

          {isSearchOpen && searchQuery.trim().length > 0 && searchSuggestions.length === 0 && (
            <div
              role="status"
              className="absolute right-0 left-0 z-50 mt-1.5 rounded-xl border border-[#E5DDD0] bg-white px-3.5 py-2.5 text-xs text-[#6E655A] shadow-xl"
            >
              <p className="font-semibold text-[#1F1C18]">
                No active words match &ldquo;{searchQuery.trim()}&rdquo;.
              </p>
              <p className="mt-0.5 text-[11px] text-[#8E8273]">
                Try another word, enable all forms, or lower Min. Word Appearances.
              </p>
            </div>
          )}

          {isSearchOpen && searchSuggestions.length > 0 && (
            <div
              id="word-search-listbox"
              role="listbox"
              aria-label="Word search suggestions"
              className="absolute right-0 left-0 z-50 mt-1.5 max-h-72 overflow-y-auto rounded-xl border border-[#E5DDD0] bg-white p-1.5 shadow-xl"
            >
              {searchSuggestions.map(({ item, matchedVariant }, idx) => {
                const isActive = idx === boundedSearchIdx;
                return (
                  <button
                    key={item.word}
                    id={`word-search-option-${idx}`}
                    role="option"
                    aria-selected={isActive}
                    type="button"
                    onMouseEnter={() => setSearchActiveIdx(idx)}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      handleFocusWord(item.word);
                    }}
                    className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm transition ${
                      isActive ? 'bg-[#FEF3C7]/75' : 'hover:bg-[#FEF3C7]/50'
                    }`}
                  >
                    <span className="flex items-center gap-1.5 font-medium text-[#1F1C18]">
                      {item.displayWord}
                      {matchedVariant && (
                        <span className="rounded bg-[#F5EFE4] px-1.5 py-0.2 text-[10px] font-medium text-[#7A6F61]">
                          via {matchedVariant}
                        </span>
                      )}
                    </span>
                    <span className="text-xs text-[#8E8273]">
                      {item.frequency.toLocaleString()}×
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Mode Toggle + Custom Text + Mobile Inspector Toggle */}
        <div className="flex items-center gap-2">
          <div className="flex rounded-xl border border-[#DFD6C7] bg-[#F5EFE4] p-0.5">
            <button
              ref={wordFocusBtnRef}
              type="button"
              onClick={() => {
                setAuthorBucketFilter(null);
                setViewMode('ego');
              }}
              aria-label="Word Focus"
              aria-pressed={viewMode === 'ego'}
              title="Word Focus"
              className={`flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold transition ${
                viewMode === 'ego'
                  ? 'bg-white text-[#92400E] shadow-2xs'
                  : 'text-[#6E655A] hover:text-[#1F1C18]'
              }`}
            >
              <Compass className="h-3.5 w-3.5" />
              <span className="hidden lg:inline">Word Focus</span>
            </button>
            <button
              ref={thematicMapBtnRef}
              type="button"
              onClick={() => {
                setAuthorBucketFilter(null);
                setViewMode('global');
              }}
              aria-label="Thematic Map"
              aria-pressed={viewMode === 'global'}
              title="Thematic Map"
              className={`flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold transition ${
                viewMode === 'global'
                  ? 'bg-white text-[#92400E] shadow-2xs'
                  : 'text-[#6E655A] hover:text-[#1F1C18]'
              }`}
            >
              <Network className="h-3.5 w-3.5" />
              <span className="hidden lg:inline">Thematic Map</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthorBucketFilter(null);
                setViewMode('compare');
              }}
              aria-label="Compare Writers"
              aria-pressed={viewMode === 'compare'}
              title="Compare Writers"
              className={`flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold transition ${
                viewMode === 'compare'
                  ? 'bg-white text-[#92400E] shadow-2xs'
                  : 'text-[#6E655A] hover:text-[#1F1C18]'
              }`}
            >
              <Columns3 className="h-3.5 w-3.5" />
              <span className="hidden lg:inline">Compare Writers</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthorBucketFilter(null);
                setViewMode('bridge');
              }}
              aria-label="Bridge Words"
              aria-pressed={viewMode === 'bridge'}
              title="Bridge Words"
              className={`flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold transition ${
                viewMode === 'bridge'
                  ? 'bg-white text-[#92400E] shadow-2xs'
                  : 'text-[#6E655A] hover:text-[#1F1C18]'
              }`}
            >
              <GitMerge className="h-3.5 w-3.5" />
              <span className="hidden lg:inline">Bridge Words</span>
            </button>
          </div>

          <button
            type="button"
            onClick={handleShareLink}
            title="Copy shareable study link"
            aria-label="Copy shareable study link"
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#DFD6C7] bg-white p-1.5 text-xs font-semibold text-[#4A4238] transition hover:border-[#B45309] hover:text-[#92400E] sm:px-2.5 sm:py-1.5"
          >
            {copiedLink ? (
              <Check className="h-3.5 w-3.5 text-[#2E7D6B]" />
            ) : (
              <Share2 className="h-3.5 w-3.5" />
            )}
            <span className="hidden 2xl:inline">{copiedLink ? 'Copied!' : 'Share'}</span>
          </button>

          <button
            type="button"
            onClick={() => setIsCustomModalOpen(true)}
            title="Paste or upload custom text"
            aria-label="Custom Text"
            className="hidden items-center gap-1.5 rounded-xl border border-[#DFD6C7] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#4A4238] transition hover:border-[#B45309] hover:text-[#92400E] sm:inline-flex"
          >
            <FileText className="h-3.5 w-3.5" />
            <span className="hidden 2xl:inline">Custom Text</span>
          </button>

          <div className="relative hidden sm:block">
            <button
              type="button"
              onClick={() => setShowShortcuts((v) => !v)}
              onBlur={() => {
                if (shortcutsBlurTimerRef.current) clearTimeout(shortcutsBlurTimerRef.current);
                shortcutsBlurTimerRef.current = setTimeout(() => setShowShortcuts(false), 160);
              }}
              title="Keyboard shortcuts"
              aria-label="Keyboard shortcuts"
              aria-expanded={showShortcuts}
              className="rounded-xl border border-[#DFD6C7] bg-white p-1.5 text-[#5C5347] transition hover:border-[#B45309] hover:text-[#92400E]"
            >
              <HelpCircle className="h-4 w-4" />
            </button>
            {showShortcuts && (
              <div
                role="region"
                aria-label="Keyboard shortcuts reference"
                className="absolute right-0 z-50 mt-1.5 w-64 rounded-2xl border border-[#E5DDD0] bg-white p-3.5 shadow-xl"
              >
                <div className="mb-2 text-[10px] font-bold uppercase tracking-wider text-[#7A6F61]">
                  Keyboard Shortcuts
                </div>
                <dl className="space-y-1.5 text-xs text-[#3B342C]">
                  <div className="flex items-center justify-between gap-2">
                    <dt>Focus search</dt>
                    <dd className="rounded border border-[#DFD6C7] bg-[#FAF7F2] px-1.5 py-0.5 font-mono text-[10px]">
                      /
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt>Zoom graph in / out</dt>
                    <dd className="rounded border border-[#DFD6C7] bg-[#FAF7F2] px-1.5 py-0.5 font-mono text-[10px]">
                      + / -
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt>Fit graph to view</dt>
                    <dd className="rounded border border-[#DFD6C7] bg-[#FAF7F2] px-1.5 py-0.5 font-mono text-[10px]">
                      0
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt>Inspect / re-center node</dt>
                    <dd className="rounded border border-[#DFD6C7] bg-[#FAF7F2] px-1.5 py-0.5 font-mono text-[10px]">
                      Enter / ⇧Enter
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt>Step / close reader</dt>
                    <dd className="rounded border border-[#DFD6C7] bg-[#FAF7F2] px-1.5 py-0.5 font-mono text-[10px]">
                      ← → / Esc
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt>Toggle shortcuts</dt>
                    <dd className="rounded border border-[#DFD6C7] bg-[#FAF7F2] px-1.5 py-0.5 font-mono text-[10px]">
                      ?
                    </dd>
                  </div>
                </dl>
              </div>
            )}
          </div>

          <button
            ref={rightDrawerBtnRef}
            type="button"
            onClick={() => {
              setShowLeftDrawer(false);
              setShowRightDrawer((v) => !v);
            }}
            className="rounded-lg border border-[#E5DDD0] p-2 text-[#5C5347] hover:bg-[#F3ECE0] lg:hidden"
            title="Toggle Inspector"
            aria-label="Toggle Inspector"
            aria-expanded={showRightDrawer}
          >
            <PanelRight className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Main 3-Column Workspace */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {(showLeftDrawer || showRightDrawer) && (
          <div
            data-testid="drawer-backdrop"
            aria-hidden="true"
            onClick={dismissDrawersAndRestoreFocus}
            className="fixed inset-x-0 top-[60px] bottom-0 z-30 bg-black/25 backdrop-blur-[1px] lg:hidden"
          />
        )}

        {/* Left Controls Sidebar */}
        <div
          className={`${
            showLeftDrawer
              ? 'fixed top-[60px] bottom-0 left-0 z-40 flex w-72 shadow-2xl'
              : 'hidden'
          } lg:static lg:z-auto lg:flex lg:w-72 lg:shrink-0 lg:shadow-none`}
        >
          <ControlsSidebar
            scope={scope}
            customTitle={customTitle}
            isLoadingVolume={loadingVolume}
            authorOptions={authorOptions}
            selectedAuthorId={selectedAuthorId}
            onChangeSelectedAuthor={handleChangeSelectedAuthor}
            onChangeScope={handleChangeScope}
            onOpenCustomModal={() => {
              setShowLeftDrawer(false);
              setIsCustomModalOpen(true);
            }}
            settings={settings}
            onUpdateSettings={handleUpdateSettings}
            hasCustomSettings={hasCustomSettings}
            onResetSettings={handleResetSettings}
            viewMode={viewMode}
            maxGraphNodes={viewMode === 'ego' ? maxGraphNodesEgo : maxGraphNodesGlobal}
            onChangeMaxGraphNodes={(val) =>
              viewMode === 'ego' ? setMaxGraphNodesEgo(val) : setMaxGraphNodesGlobal(val)
            }
            includeCrossLinks={includeCrossLinks}
            onToggleCrossLinks={setIncludeCrossLinks}
            suggestedWords={suggestedWords}
            availableWords={availableThemeWords}
            focalWord={effectiveFocalWord}
            onSelectSuggestedWord={(word) => {
              handleFocusWord(word);
              setShowLeftDrawer(false);
            }}
            corpusStats={{
              segmentCount: segments.length,
              vocabCount: vocabulary.length,
              totalTokens: totalValidTokens,
            }}
          />
        </div>

        {/* Center Workspace */}
        <main className="relative min-w-0 flex-1">
          {loadingVolume && (
            <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#FAF7F2]/75 backdrop-blur-xs">
              <div className="flex items-center gap-3 rounded-2xl border border-[#E5DDD0] bg-white px-5 py-3 shadow-md">
                <BookOpen className="h-5 w-5 animate-pulse text-[#B45309]" />
                <span className="font-serif-editorial text-base font-medium text-[#1F1C18]">
                  Loading scripture volume…
                </span>
              </div>
            </div>
          )}

          {isAnalyzing &&
            !loadingVolume &&
            (viewMode === 'bridge' || graphData.nodes.length > 0) && (
            <div className="pointer-events-none absolute top-3 left-1/2 z-20 -translate-x-1/2">
              <div className="flex items-center gap-2 rounded-full border border-[#E5DDD0] bg-white/95 px-3.5 py-1 text-xs font-medium text-[#78350F] shadow-sm backdrop-blur-sm">
                <span className="h-2 w-2 animate-ping rounded-full bg-[#B45309]" />
                Updating index…
              </div>
            </div>
          )}

          {viewMode === 'compare' ? (
            <Suspense
              fallback={
                <div className="flex h-full items-center justify-center text-sm text-[#7A6F61]">
                  Loading author comparison…
                </div>
              }
            >
              <WritersComparisonView
                books={activeVolumeBooks}
                scope={scope}
                settings={settings}
                focalWord={effectiveFocalWord}
                bibleAuthors={bibleAuthors}
                bomAuthors={bomAuthors}
                bomAuthorMode={bomAuthorMode}
                onChangeBomAuthorMode={setBomAuthorMode}
                onSelectWord={(word) => handleFocusWord(word)}
                onInspectAuthorPair={handleInspectAuthorPair}
                onExploreAuthorGraph={handleExploreAuthorGraph}
                onSwitchToScripture={() => handleChangeScope('all', 'jesus')}
                compareMode={compareMode}
                onChangeCompareMode={setCompareMode}
                minAuthorWords={minAuthorWords}
                onChangeMinAuthorWords={setMinAuthorWords}
                sortMode={authorSort}
                onChangeSortMode={setAuthorSort}
                diffAuthorAId={diffAuthorA}
                diffAuthorBId={diffAuthorB}
                onChangeDiffAuthors={(a, b) => {
                  setDiffAuthorA(a);
                  setDiffAuthorB(b);
                }}
              />
            </Suspense>
          ) : viewMode === 'bridge' ? (
            <Suspense
              fallback={
                <div className="flex h-full items-center justify-center text-sm text-[#7A6F61]">
                  Loading bridge words…
                </div>
              }
            >
              <BridgeWordsView
                vocabulary={vocabulary}
                bridges={bridges}
                isLoading={isAnalyzing || loadingVolume}
                scope={scope}
                wordA={bridgePair[0]}
                wordB={bridgePair[1]}
                displayA={bridgeDisplayA}
                displayB={bridgeDisplayB}
                hasA={bridgeHasA}
                hasB={bridgeHasB}
                onChangePair={(a, b) => setBridgePair([a, b])}
                onInspectBridgeLink={handleSelectLink}
                onInspectTriad={handleInspectTriad}
                onFocusWordInGraph={(word) => handleFocusWord(word)}
              />
            </Suspense>
          ) : (
              <NetworkGraph
              graphData={graphData}
              viewMode={viewMode}
              isLoading={isAnalyzing || loadingVolume}
              selectedWord={activeWord}
              selectedPair={selectedPair}
              minWordFreq={settings.minWordFreq}
              onLowerMinFreq={() => handleUpdateSettings({ minWordFreq: 1 })}
              onExcludeWord={handleExcludeWord}
              topLeftOverlay={
                viewMode === 'ego' || activeAuthorOption ? (
                  <div className="flex flex-wrap items-center gap-1.5 rounded-full border border-[#E5DDD0] bg-white/92 px-3.5 py-1.5 text-xs shadow-sm backdrop-blur-sm">
                    {viewMode === 'ego' && (() => {
                      const validHistory = wordHistory
                        .map((histWord, absIdx) => ({ histWord, absIdx }))
                        .filter(
                          ({ histWord }) =>
                            histWord !== effectiveFocalWord &&
                            (vocabByWord.size === 0 || vocabByWord.has(histWord))
                        );
                      if (validHistory.length === 0) return null;
                      return (
                        <>
                          {validHistory.length > 3 && (
                            <span className="text-[11px] text-[#A49888]">…</span>
                          )}
                          {validHistory.slice(-3).map(({ histWord, absIdx }, relIdx) => {
                            const displayHist = vocabByWord.get(histWord)?.displayWord ?? histWord;
                            return (
                              <React.Fragment key={`${absIdx}-${histWord}`}>
                                <button
                                  type="button"
                                  onClick={() => handleGoBackToHistoryIndex(absIdx)}
                                  title={`Back to ${displayHist}`}
                                  className="inline-flex items-center gap-1 rounded-full bg-[#F5EFE4] px-2 py-0.5 text-[11px] font-semibold text-[#5C5347] transition hover:bg-[#FEF3C7] hover:text-[#92400E]"
                                >
                                  {relIdx === 0 && <ArrowLeft className="h-3 w-3" />}
                                  {displayHist}
                                </button>
                                <span className="text-[#D4CBB8]">→</span>
                              </React.Fragment>
                            );
                          })}
                        </>
                      );
                    })()}
                    {viewMode === 'ego' && effectiveFocalWord && (
                      <>
                        <span className="text-[#8E8273]">Centered on</span>
                        <span className="font-serif-editorial text-sm font-semibold text-[#B45309]">
                          {centeredDisplay}
                        </span>
                      </>
                    )}
                    {activeAuthorOption && (
                      <button
                        type="button"
                        onClick={() => {
                          handleChangeSelectedAuthor(null);
                          (viewMode === 'global'
                            ? thematicMapBtnRef.current
                            : wordFocusBtnRef.current
                          )?.focus();
                        }}
                        title="Clear author filter"
                        className="inline-flex items-center gap-1 rounded-full bg-[#FEF3C7] px-2 py-0.5 text-[11px] font-semibold text-[#92400E] hover:bg-[#FDE68A]"
                      >
                        Author: {activeAuthorOption.name}
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                ) : undefined
              }
              onSelectNode={handleSelectNode}
              onFocusNode={(word) => handleFocusWord(word)}
              onSelectLink={handleSelectLink}
            />
          )}
        </main>

        {/* Right Inspector Panel */}
        <div
          className={`${
            showRightDrawer
              ? 'fixed top-[60px] right-0 bottom-0 z-40 flex w-80 sm:w-96 shadow-2xl'
              : 'hidden'
          } lg:static lg:z-auto lg:flex lg:w-88 lg:shrink-0 lg:shadow-none`}
        >
          <InspectorPanel
            activeTab={inspectorTab}
            onChangeTab={setInspectorTab}
            allBooks={activeVolumeBooks}
            isCustomScope={scope === 'custom'}
            isLoading={isAnalyzing || loadingVolume}
            selectedWord={activeWord}
            selectedWordDisplay={activeWordEntry?.displayWord ?? activeWord}
            selectedWordFreq={activeWordEntry?.frequency ?? 0}
            focalWord={effectiveFocalWord}
            isFocalWord={viewMode === 'ego' && activeWord === effectiveFocalWord}
            relatedWords={relatedWords}
            selectedPair={selectedPair}
            selectedPairDisplays={selectedPairDisplays}
            triadWord={triadWord}
            triadWordDisplay={triadWordDisplay}
            vocabulary={vocabulary}
            evidenceResult={evidenceResult}
            bookFilter={bookFilter}
            activeAuthorName={authorBucketFilter?.name ?? activeAuthorOption?.name ?? null}
            onClearAuthorFilter={() => {
              setAuthorBucketFilter(null);
              if (activeAuthorOption) handleChangeSelectedAuthor(null);
            }}
            onChangeBookFilter={(b) => setBookFilter(b)}
            onCenterOnWord={(word) => handleFocusWord(word)}
            onSelectPair={handleSelectLink}
            onClearPair={() => {
              setSelectedPair(null);
              setTriadWord(null);
              setBookFilter(null);
              setAuthorBucketFilter(null);
            }}
            journalEntries={journalEntries}
            onToggleSaveVerse={toggleSaveVerse}
            onToggleSavePair={toggleSavePair}
            onAddJournalNote={addJournalNote}
            onUpdateJournalNote={updateJournalNote}
            onRemoveJournalEntry={removeJournalEntry}
            onLoadMorePassages={() => setMaxPassages((prev) => prev + 50)}
            passageSort={passageSort}
            onChangePassageSort={setPassageSort}
            passageQuery={passageQuery}
            onChangePassageQuery={setPassageQuery}
            minWordFreq={settings.minWordFreq}
            onLowerMinFreq={() => handleUpdateSettings({ minWordFreq: 1 })}
            onExcludeWord={handleExcludeWord}
          />
        </div>
      </div>

      <Suspense fallback={null}>
        <CustomTextModal
          isOpen={isCustomModalOpen}
          initialTitle={customTitle}
          initialText={customText}
          onClose={() => setIsCustomModalOpen(false)}
          onApply={handleApplyCustomText}
        />
      </Suspense>
    </div>
  );
}

export default App;
