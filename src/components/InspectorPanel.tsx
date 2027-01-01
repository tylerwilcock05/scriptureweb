import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BookMarked,
  BookOpen,
  Bookmark,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Compass,
  Copy,
  Crosshair,
  Download,
  EyeOff,
  Network,
  NotebookPen,
  Quote,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  BOM_BOOK_NAMES,
  getChapterVerses,
  getSurroundingVerses,
  NT_BOOK_NAMES,
  OT_BOOK_NAMES,
} from '../analysis/corpusLoader';
import { useCopyFeedback } from '../hooks/useCopyFeedback';
import { formatJournalMarkdown } from '../hooks/useStudyJournal';
import { downloadTextFile, slugifyFilename, trapFocusInDialog } from '../utils/browserActions';
import type {
  BibleBook,
  EvidenceMatch,
  EvidenceSearchResult,
  JournalEntry,
  PassageSortMode,
  RelatedWordItem,
  WordEntry,
} from '../types/corpus';

const OT_SET = new Set<string>(OT_BOOK_NAMES);
const NT_SET = new Set<string>(NT_BOOK_NAMES);
const BOM_SET = new Set<string>(BOM_BOOK_NAMES);

interface InspectorPanelProps {
  activeTab: 'related' | 'passages' | 'journal';
  onChangeTab: (tab: 'related' | 'passages' | 'journal') => void;
  allBooks: BibleBook[];
  isCustomScope: boolean;
  isLoading?: boolean;
  selectedWord: string | null;
  selectedWordDisplay: string | null;
  selectedWordFreq: number;
  focalWord: string;
  isFocalWord: boolean;
  relatedWords: RelatedWordItem[];
  selectedPair: [string, string] | null;
  selectedPairDisplays: [string, string] | null;
  triadWord?: string | null;
  triadWordDisplay?: string | null;
  vocabulary?: WordEntry[];
  evidenceResult: EvidenceSearchResult;
  bookFilter: string | null;
  activeAuthorName?: string | null;
  onClearAuthorFilter?: () => void;
  onChangeBookFilter: (book: string | null) => void;
  onCenterOnWord: (word: string) => void;
  onSelectPair: (wordA: string, wordB: string) => void;
  onClearPair: () => void;
  journalEntries: JournalEntry[];
  onToggleSaveVerse: (match: EvidenceMatch) => void;
  onToggleSavePair: (wordA: string, wordB: string, displayLabel: string) => void;
  onAddJournalNote?: (title: string, note: string) => void;
  onUpdateJournalNote: (id: string, note: string) => void;
  onRemoveJournalEntry: (id: string) => void;
  onLoadMorePassages?: () => void;
  passageSort?: PassageSortMode;
  onChangePassageSort?: (mode: PassageSortMode) => void;
  passageQuery?: string;
  onChangePassageQuery?: (q: string) => void;
  minWordFreq?: number;
  onLowerMinFreq?: () => void;
  onExcludeWord?: (word: string) => void;
}

/** Formats evidence passages as citation-ready Markdown for notes or essays. */
export function formatPassagesMarkdown(heading: string, matches: EvidenceMatch[]): string {
  const lines = [`# Scripture Passages: ${heading}`, ''];
  for (const match of matches) {
    const fullText = [match.contextPrefix, match.text, match.contextSuffix]
      .filter(Boolean)
      .join(' ');
    const meta = match.author ? ` (${match.author})` : '';
    lines.push(`## ${match.reference}${meta}`, `> ${fullText}`, '');
  }
  return lines.join('\n');
}

/** Formats a full chapter cleanly with verse numbers for clipboard export. */
function formatChapterClipboard(
  bookName: string,
  chapter: number,
  verses: Array<{ verse: number; text: string }>
): string {
  return [
    `${bookName} ${chapter}`,
    ...verses.map((v) => `${v.verse} ${v.text}`),
  ].join('\n');
}

/** Formats top co-occurring companion words as readable Markdown for clipboard copy. */
function formatRelatedWordsMarkdown(
  wordLabel: string,
  frequency: number,
  related: RelatedWordItem[]
): string {
  return [
    `# Closest Related Words: ${wordLabel} (${frequency.toLocaleString()}×)`,
    '',
    ...related.map(
      (item, idx) =>
        `${idx + 1}. **${item.displayWord}** — ${item.cooccurrenceCount}× (avg ${item.avgDistance.toFixed(1)} wds)`
    ),
    '',
  ].join('\n');
}

/** Formats a single Study Journal entry cleanly for clipboard copy. */
function formatJournalEntryClipboard(entry: JournalEntry): string {
  const parts = [entry.reference];
  if (entry.text) parts.push(`"${entry.text}"`);
  if (entry.note.trim()) parts.push(entry.note.trim());
  return parts.join('\n');
}

/** Resolves a saved verse reference (e.g., "1 Corinthians 13:4–7") against loaded books. */
function parseVerseChapterRef(
  reference: string,
  allBooks: BibleBook[]
): { bookName: string; chapter: number; startVerse: number; endVerse?: number } | null {
  const trimmed = reference.trim();
  const match = trimmed.match(/^(.+?)\s+(\d+):(\d+)(?:[–-](\d+))?(?:\s*[–-]\s*\d+:\d+)?$/);
  if (!match) return null;
  const [, bookName, chStr, vStartStr, vEndStr] = match;
  const foundBook = allBooks.find((b) => b.name === bookName);
  if (!foundBook) return null;
  const chapter = Number(chStr);
  const startVerse = Number(vStartStr);
  const endVerse = vEndStr ? Number(vEndStr) : undefined;
  if (
    !Number.isFinite(chapter) ||
    !Number.isFinite(startVerse) ||
    chapter < 1 ||
    chapter > foundBook.chapters.length ||
    startVerse < 1
  ) {
    return null;
  }
  return { bookName, chapter, startVerse, endVerse };
}

/** Format ISO timestamp into a compact localized date label (e.g., "Dec 22"). */
function formatEntryDate(iso: string): string {
  const time = Date.parse(iso);
  if (Number.isNaN(time)) return '';
  return new Date(time).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function highlightClassForRole(role: 'a' | 'b' | 'c'): string {
  if (role === 'a') return 'rounded bg-[#FDE68A] px-1 py-0.2 font-semibold text-[#78350F]';
  if (role === 'c') return 'rounded bg-[#DCFCE7] px-1 py-0.2 font-semibold text-[#166534]';
  return 'rounded bg-[#DBEAFE] px-1 py-0.2 font-semibold text-[#1E3A8A]';
}

function renderHighlightedText(match: EvidenceMatch): React.ReactNode {
  if (match.highlights.length === 0) return match.text;

  const sorted = [...match.highlights].sort((a, b) => a.start - b.start);
  const parts: React.ReactNode[] = [];
  let cursor = 0;

  sorted.forEach((hl, idx) => {
    if (hl.start < cursor) return;
    if (hl.start > cursor) {
      parts.push(match.text.slice(cursor, hl.start));
    }
    const wordText = match.text.slice(hl.start, hl.end);
    parts.push(
      <mark key={`${match.segmentId}-${idx}`} className={highlightClassForRole(hl.role)}>
        {wordText}
      </mark>
    );
    cursor = hl.end;
  });

  if (cursor < match.text.length) {
    parts.push(match.text.slice(cursor));
  }
  return parts;
}

function renderVerseWithTerms(
  text: string,
  terms: Array<{ term: string; role: 'a' | 'b' | 'c' }> | undefined
): React.ReactNode {
  if (!terms || terms.length === 0) return text;
  const seen = new Map<string, 'a' | 'b' | 'c'>();
  for (const item of terms) {
    const clean = item.term.trim().toLowerCase().replace(/['’]s?$/i, '');
    if (clean && !seen.has(clean)) {
      seen.set(clean, item.role);
    }
  }
  if (seen.size === 0) return text;

  const escaped = [...seen.keys()]
    .sort((a, b) => b.length - a.length)
    .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const regex = new RegExp(`\\b(${escaped.join('|')})\\b`, 'gi');

  const out: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;
  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      out.push(text.slice(lastIndex, match.index));
    }
    const role = seen.get(match[0].toLowerCase()) ?? 'a';
    out.push(
      <mark key={`ch-hl-${idx++}`} className={highlightClassForRole(role)}>
        {match[0]}
      </mark>
    );
    lastIndex = regex.lastIndex;
  }
  if (lastIndex < text.length) out.push(text.slice(lastIndex));
  return out.length > 0 ? out : text;
}

function collectChapterHighlightTerms(
  match: Pick<EvidenceMatch, 'highlights' | 'text'> | undefined,
  selectedWord: string | null,
  selectedPair: [string, string] | null,
  triadWord: string | null | undefined,
  vocabulary: WordEntry[] | undefined
): Array<{ term: string; role: 'a' | 'b' | 'c' }> {
  const result: Array<{ term: string; role: 'a' | 'b' | 'c' }> = match
    ? match.highlights.map((hl) => ({
        term: match.text.slice(hl.start, hl.end).toLowerCase(),
        role: hl.role,
      }))
    : [];

  const vocabByWord = new Map((vocabulary ?? []).map((v) => [v.word, v]));
  const addRoleTerms = (word: string | null | undefined, role: 'a' | 'b' | 'c') => {
    if (!word) return;
    const entry = vocabByWord.get(word);
    result.push({ term: word, role });
    if (entry?.variants) {
      for (const vr of entry.variants) result.push({ term: vr, role });
    }
  };

  if (selectedPair) {
    addRoleTerms(selectedPair[0], 'a');
    addRoleTerms(selectedPair[1], 'b');
    addRoleTerms(triadWord, 'c');
  } else {
    addRoleTerms(selectedWord, 'a');
  }
  return result;
}

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  activeTab,
  onChangeTab,
  allBooks,
  isCustomScope,
  isLoading = false,
  selectedWord,
  selectedWordDisplay,
  selectedWordFreq,
  focalWord,
  isFocalWord,
  relatedWords,
  selectedPair,
  selectedPairDisplays,
  triadWord = null,
  triadWordDisplay = null,
  vocabulary = [],
  evidenceResult,
  bookFilter,
  activeAuthorName = null,
  onClearAuthorFilter,
  onChangeBookFilter,
  onCenterOnWord,
  onSelectPair,
  onClearPair,
  journalEntries,
  onToggleSaveVerse,
  onToggleSavePair,
  onUpdateJournalNote,
  onRemoveJournalEntry,
  onAddJournalNote,
  onLoadMorePassages,
  passageSort = 'distance',
  onChangePassageSort,
  passageQuery = '',
  onChangePassageQuery,
  minWordFreq,
  onLowerMinFreq,
  onExcludeWord,
}) => {
  const [expandedContextIds, setExpandedContextIds] = useState<Set<string>>(new Set());
  const [hoveredBook, setHoveredBook] = useState<string | null>(null);
  const [copiedKey, copyWithFeedback] = useCopyFeedback<string>(1500);
  const [journalQuery, setJournalQuery] = useState('');
  const [journalKindFilter, setJournalKindFilter] = useState<'all' | 'verse' | 'pair' | 'note'>('all');
  const [isAddingNote, setIsAddingNote] = useState(false);
  const [newNoteTitle, setNewNoteTitle] = useState('');
  const [newNoteBody, setNewNoteBody] = useState('');
  const targetVerseRef = useRef<HTMLParagraphElement>(null);
  const chapterScrollRef = useRef<HTMLDivElement>(null);
  const chapterDialogRef = useRef<HTMLDivElement>(null);
  const prevChapterBtnRef = useRef<HTMLButtonElement>(null);
  const nextChapterBtnRef = useRef<HTMLButtonElement>(null);
  const chapterPrevFocusRef = useRef<HTMLElement | null>(null);
  const wasChapterOpenRef = useRef(false);
  const passageQueryInputRef = useRef<HTMLInputElement>(null);
  const journalQueryInputRef = useRef<HTMLInputElement>(null);
  const relatedTabBtnRef = useRef<HTMLButtonElement>(null);
  const passagesTabBtnRef = useRef<HTMLButtonElement>(null);
  const noteTitleInputRef = useRef<HTMLInputElement>(null);
  const addNoteBtnRef = useRef<HTMLButtonElement>(null);
  const [readingChapter, setReadingChapter] = useState<{
    bookName: string;
    chapter: number;
    startVerse?: number;
    endVerse?: number;
    highlightTerms?: Array<{ term: string; role: 'a' | 'b' | 'c' }>;
  } | null>(null);

  const chapterAdj = useMemo(() => {
    if (!readingChapter) return { prev: null, next: null };
    const bIdx = allBooks.findIndex((b) => b.name === readingChapter.bookName);
    if (bIdx === -1) return { prev: null, next: null };
    const curBook = allBooks[bIdx];
    const prev =
      readingChapter.chapter > 1
        ? { bookName: curBook.name, chapter: readingChapter.chapter - 1 }
        : bIdx > 0 && allBooks[bIdx - 1].chapters.length > 0
          ? { bookName: allBooks[bIdx - 1].name, chapter: allBooks[bIdx - 1].chapters.length }
          : null;
    const next =
      readingChapter.chapter < curBook.chapters.length
        ? { bookName: curBook.name, chapter: readingChapter.chapter + 1 }
        : bIdx + 1 < allBooks.length && allBooks[bIdx + 1].chapters.length > 0
          ? { bookName: allBooks[bIdx + 1].name, chapter: 1 }
          : null;
    return { prev, next };
  }, [allBooks, readingChapter]);

  const stepChapter = (target: { bookName: string; chapter: number } | null) => {
    if (!target || !readingChapter) return;
    setReadingChapter({
      bookName: target.bookName,
      chapter: target.chapter,
      highlightTerms: readingChapter.highlightTerms,
    });
  };

  const chapterKeyStateRef = useRef({ prev: chapterAdj.prev, next: chapterAdj.next, stepChapter });
  chapterKeyStateRef.current = { prev: chapterAdj.prev, next: chapterAdj.next, stepChapter };

  const isReadingChapterOpen = Boolean(readingChapter);
  useEffect(() => {
    if (isAddingNote) {
      noteTitleInputRef.current?.focus();
    }
  }, [isAddingNote]);
  useEffect(() => {
    if (isReadingChapterOpen && !wasChapterOpenRef.current) {
      chapterPrevFocusRef.current = document.activeElement as HTMLElement | null;
      chapterDialogRef.current?.focus();
    } else if (!isReadingChapterOpen && wasChapterOpenRef.current) {
      const prev = chapterPrevFocusRef.current;
      chapterPrevFocusRef.current = null;
      if (prev && prev.isConnected) {
        prev.focus();
      }
    }
    wasChapterOpenRef.current = isReadingChapterOpen;
  }, [isReadingChapterOpen]);

  useEffect(() => {
    if (!isReadingChapterOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const { prev, next, stepChapter: step } = chapterKeyStateRef.current;
      if (e.key === 'Tab') {
        trapFocusInDialog(e, chapterDialogRef.current);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        setReadingChapter(null);
      } else if (!e.metaKey && !e.ctrlKey && !e.altKey && e.key === 'ArrowLeft' && prev) {
        e.preventDefault();
        step(prev);
      } else if (!e.metaKey && !e.ctrlKey && !e.altKey && e.key === 'ArrowRight' && next) {
        e.preventDefault();
        step(next);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isReadingChapterOpen]);

  useEffect(() => {
    if (!readingChapter) return;
    if (document.activeElement === prevChapterBtnRef.current && !chapterAdj.prev) {
      (nextChapterBtnRef.current ?? chapterDialogRef.current)?.focus();
    } else if (document.activeElement === nextChapterBtnRef.current && !chapterAdj.next) {
      (prevChapterBtnRef.current ?? chapterDialogRef.current)?.focus();
    }
  }, [readingChapter, chapterAdj.prev, chapterAdj.next]);

  useEffect(() => {
    if (!readingChapter) return;
    if (readingChapter.startVerse) {
      const el = targetVerseRef.current;
      if (el && typeof el.scrollIntoView === 'function') {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    } else if (chapterScrollRef.current) {
      chapterScrollRef.current.scrollTop = 0;
    }
  }, [readingChapter?.bookName, readingChapter?.chapter, readingChapter?.startVerse]);

  const maxScore = relatedWords.length > 0 ? relatedWords[0].score : 1;
  const { matches, totalCount, bookCounts } = evidenceResult;
  const selectedWordVariants = useMemo(() => {
    if (!selectedWord || vocabulary.length === 0) return [];
    const entry = vocabulary.find((v) => v.word === selectedWord);
    return (entry?.variants ?? []).filter((v) => v !== selectedWord);
  }, [selectedWord, vocabulary]);
  const focalDisplayWord = useMemo(() => {
    if (!focalWord) return '';
    return vocabulary.find((v) => v.word === focalWord)?.displayWord ?? focalWord;
  }, [focalWord, vocabulary]);

  const savedIds = new Set(journalEntries.map((e) => e.id));
  const currentPairJournalId = selectedPair
    ? `pair:${[selectedPair[0], selectedPair[1]].sort().join('::')}`
    : null;
  const isPairSaved = currentPairJournalId ? savedIds.has(currentPairJournalId) : false;

  const toggleContext = (segmentId: string) => {
    setExpandedContextIds((prev) => {
      const next = new Set(prev);
      if (next.has(segmentId)) next.delete(segmentId);
      else next.add(segmentId);
      return next;
    });
  };

  const passageHeading =
    selectedPair && selectedPairDisplays
      ? triadWordDisplay
        ? `${selectedPairDisplays[0]} ↔ ${selectedPairDisplays[1]} + ${triadWordDisplay}`
        : `${selectedPairDisplays[0]} ↔ ${selectedPairDisplays[1]}`
      : selectedWordDisplay ?? selectedWord ?? 'Passages';

  const normalizedJournalQuery = journalQuery.trim().toLowerCase();
  const hasActiveJournalFilter = journalKindFilter !== 'all' || Boolean(normalizedJournalQuery);
  const journalKindCounts = useMemo(() => {
    const counts = { verse: 0, pair: 0, note: 0 };
    for (const entry of journalEntries) {
      counts[entry.kind] += 1;
    }
    return counts;
  }, [journalEntries]);
  const visibleJournalEntries = journalEntries.filter((entry) => {
    if (journalKindFilter !== 'all' && entry.kind !== journalKindFilter) return false;
    if (!normalizedJournalQuery) return true;
    return (
      entry.reference.toLowerCase().includes(normalizedJournalQuery) ||
      (entry.text?.toLowerCase().includes(normalizedJournalQuery) ?? false) ||
      entry.note.toLowerCase().includes(normalizedJournalQuery)
    );
  });

  const journalExportTargets = hasActiveJournalFilter ? visibleJournalEntries : journalEntries;

  const handleExportMarkdown = () => {
    if (journalExportTargets.length === 0) return;
    const markdown = formatJournalMarkdown(journalExportTargets);
    downloadTextFile('scripture-study-notes.md', markdown, 'text/markdown;charset=utf-8');
  };

  const handleCopyJournal = () => {
    if (journalExportTargets.length === 0) return;
    return copyWithFeedback('journal:all', formatJournalMarkdown(journalExportTargets));
  };

  const handleExportPassagesMarkdown = () => {
    if (matches.length === 0) return;
    const markdown = formatPassagesMarkdown(passageHeading, matches);
    downloadTextFile(
      `passages-${slugifyFilename(passageHeading)}.md`,
      markdown,
      'text/markdown;charset=utf-8'
    );
  };

  const handleCopyPassages = () => {
    if (matches.length === 0) return;
    return copyWithFeedback('passages:all', formatPassagesMarkdown(passageHeading, matches));
  };

  const handleSaveNewNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onAddJournalNote || (!newNoteTitle.trim() && !newNoteBody.trim())) return;
    onAddJournalNote(newNoteTitle, newNoteBody);
    if (journalKindFilter === 'verse' || journalKindFilter === 'pair') {
      setJournalKindFilter('all');
    }
    setJournalQuery('');
    setNewNoteTitle('');
    setNewNoteBody('');
    setIsAddingNote(false);
    requestAnimationFrame(() => addNoteBtnRef.current?.focus());
  };

  const handleCopyVerse = (key: string, reference: string, text: string) =>
    copyWithFeedback(key, `"${text}" — ${reference}`);

  const maxBookCount = Math.max(1, ...Object.values(bookCounts));

  const renderActiveAuthorBadge = () =>
    activeAuthorName ? (
      <div className="mt-2 flex items-center justify-between gap-2 rounded-lg bg-[#FAF5EC] px-2.5 py-1 text-[11px]">
        <span className="font-medium text-[#78350F]">
          Author: <strong>{activeAuthorName}</strong>
        </span>
        {onClearAuthorFilter && (
          <button
            type="button"
            onClick={() => {
              onClearAuthorFilter();
              const focusTarget =
                activeTab === 'passages'
                  ? (passageQueryInputRef.current ?? passagesTabBtnRef.current)
                  : relatedTabBtnRef.current;
              focusTarget?.focus();
            }}
            className="font-semibold text-[#B45309] hover:underline"
          >
            All authors
          </button>
        )}
      </div>
    ) : null;

  const renderPassagesExportControls = () =>
    matches.length > 0 ? (
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => void handleCopyPassages()}
          title="Copy visible passages as Markdown"
          aria-label="Copy matching passages"
          className="inline-flex items-center gap-1 rounded-lg border border-[#DFD6C7] bg-[#FAF7F2] px-2 py-0.5 text-[10px] font-semibold text-[#4A4238] transition hover:border-[#B45309] hover:text-[#92400E]"
        >
          {copiedKey === 'passages:all' ? (
            <>
              <Check className="h-3 w-3 text-[#15803D]" />
              Copied
            </>
          ) : (
            <>
              <Copy className="h-3 w-3" />
              Copy
            </>
          )}
        </button>
        <button
          type="button"
          onClick={handleExportPassagesMarkdown}
          title="Download visible passages as Markdown"
          aria-label="Export matching passages as Markdown"
          className="inline-flex items-center gap-1 rounded-lg border border-[#DFD6C7] bg-[#FAF7F2] px-2 py-0.5 text-[10px] font-semibold text-[#4A4238] transition hover:border-[#B45309] hover:text-[#92400E]"
        >
          <Download className="h-3 w-3" />
          Export .md
        </button>
      </div>
    ) : null;

  return (
    <aside className="flex h-full w-full flex-col border-l border-[#E6DEC8] bg-[#FDFBF7]">
      {/* Tab Header */}
      <div className="flex border-b border-[#E6DEC8] bg-white/70 px-2 pt-2.5">
        <button
          ref={relatedTabBtnRef}
          type="button"
          aria-pressed={activeTab === 'related'}
          onClick={() => onChangeTab('related')}
          className={`flex flex-1 items-center justify-center gap-1 border-b-2 pb-2.5 text-xs font-semibold transition ${
            activeTab === 'related'
              ? 'border-[#B45309] text-[#92400E]'
              : 'border-transparent text-[#7A6F61] hover:text-[#1F1C18]'
          }`}
        >
          <Network className="h-3.5 w-3.5" />
          Related
        </button>
        <button
          ref={passagesTabBtnRef}
          type="button"
          aria-pressed={activeTab === 'passages'}
          onClick={() => onChangeTab('passages')}
          className={`flex flex-1 items-center justify-center gap-1 border-b-2 pb-2.5 text-xs font-semibold transition ${
            activeTab === 'passages'
              ? 'border-[#B45309] text-[#92400E]'
              : 'border-transparent text-[#7A6F61] hover:text-[#1F1C18]'
          }`}
        >
          <BookMarked className="h-3.5 w-3.5" />
          Passages
          {totalCount > 0 && (
            <span className="rounded-full bg-[#F3ECE0] px-1.5 py-0.2 text-[10px] text-[#78350F]">
              {totalCount}
            </span>
          )}
        </button>
        <button
          type="button"
          aria-pressed={activeTab === 'journal'}
          onClick={() => onChangeTab('journal')}
          className={`flex flex-1 items-center justify-center gap-1 border-b-2 pb-2.5 text-xs font-semibold transition ${
            activeTab === 'journal'
              ? 'border-[#B45309] text-[#92400E]'
              : 'border-transparent text-[#7A6F61] hover:text-[#1F1C18]'
          }`}
        >
          <NotebookPen className="h-3.5 w-3.5" />
          Journal
          {journalEntries.length > 0 && (
            <span className="rounded-full bg-[#FEF3C7] px-1.5 py-0.2 text-[10px] font-bold text-[#92400E]">
              {journalEntries.length}
            </span>
          )}
        </button>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto px-4 py-4">
        {activeTab === 'related' ? (
          selectedWord ? (
            <div>
              {/* Selected word summary header */}
              <div className="mb-4 rounded-2xl border border-[#E6DEC8] bg-white p-3.5 shadow-2xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-[#9E9384]">
                      Selected Word
                    </div>
                    <h2 className="font-serif-editorial text-2xl font-semibold text-[#1F1C18]">
                      {selectedWordDisplay}
                    </h2>
                    <div className="mt-0.5 text-xs text-[#6E655A]">
                      Appears{' '}
                      <span className="font-semibold text-[#1F1C18]">
                        {selectedWordFreq.toLocaleString()}
                      </span>{' '}
                      {selectedWordFreq === 1 ? 'time' : 'times'} in this text
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {!isFocalWord && (
                      <button
                        type="button"
                        onClick={() => {
                          onCenterOnWord(selectedWord);
                          requestAnimationFrame(() => relatedTabBtnRef.current?.focus());
                        }}
                        className="inline-flex items-center gap-1 rounded-xl bg-[#B45309] px-2.5 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-[#92400E]"
                      >
                        <Crosshair className="h-3.5 w-3.5" />
                        Center Graph
                      </button>
                    )}
                    {onExcludeWord && (
                      <button
                        type="button"
                        onClick={() => {
                          onExcludeWord(selectedWord);
                          requestAnimationFrame(() => relatedTabBtnRef.current?.focus());
                        }}
                        title={`Hide "${selectedWordDisplay}" from analysis`}
                        aria-label={`Exclude ${selectedWordDisplay}`}
                        className="rounded-xl border border-[#DFD6C7] bg-[#FAF7F2] p-1.5 text-[#7A6F61] transition hover:border-[#B84A39]/50 hover:bg-[#FEF2F2] hover:text-[#B84A39]"
                      >
                        <EyeOff className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                {selectedWordVariants.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap items-center gap-1 border-t border-[#F2ECE2] pt-2">
                    <span className="mr-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#9E9384]">
                      Forms:
                    </span>
                    {selectedWordVariants.slice(0, 6).map((variant) => (
                      <span
                        key={variant}
                        className="rounded-md bg-[#F6F1E7] px-1.5 py-0.5 text-[10px] font-medium text-[#5C5347]"
                      >
                        {variant}
                      </span>
                    ))}
                    {selectedWordVariants.length > 6 && (
                      <span className="text-[10px] font-medium text-[#8E8273]">
                        +{selectedWordVariants.length - 6} more
                      </span>
                    )}
                  </div>
                )}
                {renderActiveAuthorBadge()}
                {selectedWordFreq > 0 && (
                  <div className="mt-2 flex justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        if (selectedPair) onClearPair();
                        onChangeTab('passages');
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#B45309] hover:underline"
                    >
                      Read verses
                      <ArrowRight className="h-3 w-3" />
                    </button>
                  </div>
                )}
              </div>

              <div className="mb-2 flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#7A6F61]">
                  Closest Related Words
                </h3>
                {relatedWords.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      void copyWithFeedback(
                        `related:${selectedWord}`,
                        formatRelatedWordsMarkdown(
                          selectedWordDisplay ?? selectedWord,
                          selectedWordFreq,
                          relatedWords
                        )
                      )
                    }
                    title="Copy related words as Markdown"
                    aria-label="Copy related words"
                    className="inline-flex items-center gap-1 rounded-lg border border-[#DFD6C7] bg-white px-2 py-0.5 text-[10px] font-semibold text-[#4A4238] transition hover:border-[#B45309] hover:text-[#92400E]"
                  >
                    {copiedKey === `related:${selectedWord}` ? (
                      <>
                        <Check className="h-3 w-3 text-[#15803D]" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        Copy
                      </>
                    )}
                  </button>
                )}
              </div>

              {relatedWords.length === 0 ? (
                <div className="space-y-3 rounded-xl border border-[#E6DEC8] bg-white p-4 text-xs text-[#6E655A]">
                  <p>
                    {minWordFreq && minWordFreq > 1
                      ? `No co-occurring words meet the current ${minWordFreq}× minimum appearance threshold.`
                      : 'No co-occurring words meet the current minimum frequency filter.'}
                  </p>
                  {minWordFreq && minWordFreq > 1 && onLowerMinFreq && (
                    <button
                      type="button"
                      onClick={() => {
                        onLowerMinFreq();
                        requestAnimationFrame(() => relatedTabBtnRef.current?.focus());
                      }}
                      className="rounded-lg bg-[#B45309] px-3 py-1.5 text-[11px] font-semibold text-white shadow-xs transition hover:bg-[#92400E]"
                    >
                      Lower minimum from {minWordFreq}× to 1×
                    </button>
                  )}
                </div>
              ) : (
                <div className="space-y-1.5">
                  {relatedWords.map((item, idx) => {
                    const pct = Math.max(8, Math.round((item.score / maxScore) * 100));
                    return (
                      <div key={item.word} className="flex items-stretch gap-1">
                        <button
                          type="button"
                          onClick={() => onSelectPair(selectedWord, item.word)}
                          className="group min-w-0 flex-1 rounded-xl border border-[#EAE2D3] bg-white px-3 py-2.5 text-left transition hover:border-[#B45309]/50 hover:bg-[#FFFDF9] hover:shadow-2xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex min-w-0 items-center gap-2">
                              <span className="w-5 shrink-0 text-[11px] font-semibold text-[#A49888]">
                                {idx + 1}.
                              </span>
                              <span className="truncate text-sm font-semibold text-[#1F1C18] group-hover:text-[#92400E]">
                                {item.displayWord}
                              </span>
                            </div>
                            <div className="flex shrink-0 items-center gap-2 text-[11px] text-[#6E655A]">
                              <span className="rounded-md bg-[#F6F1E7] px-1.5 py-0.5 font-medium">
                                avg {item.avgDistance.toFixed(1)} wds
                              </span>
                              <span className="font-semibold text-[#4A4238]">
                                {item.cooccurrenceCount}×
                              </span>
                              <ArrowRight className="h-3 w-3 text-[#C0B4A1] transition group-hover:translate-x-0.5 group-hover:text-[#B45309]" />
                            </div>
                          </div>

                          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#F3ECE0]">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-[#D97706] to-[#B45309]"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </button>
                        {onExcludeWord && (
                          <button
                            type="button"
                            onClick={() => {
                              onExcludeWord(item.word);
                              requestAnimationFrame(() => relatedTabBtnRef.current?.focus());
                            }}
                            title={`Hide "${item.displayWord}" from analysis`}
                            aria-label={`Exclude ${item.displayWord}`}
                            className="flex shrink-0 items-center justify-center rounded-xl border border-[#EAE2D3] bg-white px-2 text-[#9E9384] transition hover:border-[#B84A39]/50 hover:bg-[#FEF2F2] hover:text-[#B84A39]"
                          >
                            <EyeOff className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <div className="flex h-full flex-col items-center justify-center px-4 text-center">
              <Compass className="mb-3 h-8 w-8 text-[#C5B8A5]" />
              <p className="font-serif-editorial text-lg font-medium text-[#2A241E]">
                Click any word in the graph
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-[#7A6F61]">
                Select a node to see its closest companion words, or click a connecting line to
                read the exact verses where two words appear near each other.
              </p>
            </div>
          )
        ) : activeTab === 'passages' ? (
          /* Passages Tab */
          <div>
            {selectedPair && selectedPairDisplays ? (
              <div className="mb-3 rounded-2xl border border-[#E6DEC8] bg-white p-3.5 shadow-2xs">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#9E9384]">
                    {triadWordDisplay ? 'Co-occurring Triad' : 'Co-occurring Pair'} ({totalCount}{' '}
                    {totalCount === 1 ? 'verse' : 'verses'})
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      aria-pressed={isPairSaved}
                      onClick={() =>
                        onToggleSavePair(
                          selectedPair[0],
                          selectedPair[1],
                          `${selectedPairDisplays[0]} ↔ ${selectedPairDisplays[1]}`
                        )
                      }
                      title={isPairSaved ? 'Remove from Journal' : 'Save connection to Journal'}
                      className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-semibold transition ${
                        isPairSaved
                          ? 'bg-[#FEF3C7] text-[#92400E]'
                          : 'bg-[#F5EFE4] text-[#5C5347] hover:bg-[#FEF3C7]/70'
                      }`}
                    >
                      <Bookmark className={`h-3 w-3 ${isPairSaved ? 'fill-[#B45309]' : ''}`} />
                      {isPairSaved ? 'Saved' : 'Save'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onClearPair();
                        passageQueryInputRef.current?.focus();
                      }}
                      className="text-[11px] font-semibold text-[#B45309] hover:underline"
                    >
                      Single word
                    </button>
                  </div>
                </div>
                {renderPassagesExportControls() && (
                  <div className="mt-2 flex justify-end">{renderPassagesExportControls()}</div>
                )}
                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                  <span className="rounded-md bg-[#FDE68A] px-2 py-0.5 text-sm font-semibold text-[#78350F]">
                    {selectedPairDisplays[0]}
                  </span>
                  <span className="text-xs text-[#9E9384]">near</span>
                  <span className="rounded-md bg-[#DBEAFE] px-2 py-0.5 text-sm font-semibold text-[#1E3A8A]">
                    {selectedPairDisplays[1]}
                  </span>
                  {triadWordDisplay && (
                    <>
                      <span className="text-xs text-[#9E9384]">with</span>
                      <span className="rounded-md bg-[#DCFCE7] px-2 py-0.5 text-sm font-semibold text-[#166534]">
                        {triadWordDisplay}
                      </span>
                    </>
                  )}
                </div>
                {renderActiveAuthorBadge()}
                <div className="mt-1.5 flex items-center justify-between gap-2">
                  <p className="text-[11px] text-[#7A6F61]">
                    {passageSort === 'canonical'
                      ? 'Sorted in canonical scripture order.'
                      : 'Sorted by closest word distance first.'}
                  </p>
                  {onChangePassageSort && (
                    <div className="flex rounded-lg border border-[#E5DDD0] bg-[#FAF7F2] p-0.5">
                      <button
                        type="button"
                        aria-pressed={passageSort === 'distance'}
                        onClick={() => onChangePassageSort('distance')}
                        className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold transition ${
                          passageSort === 'distance'
                            ? 'bg-white text-[#92400E] shadow-2xs'
                            : 'text-[#6E655A] hover:text-[#1F1C18]'
                        }`}
                      >
                        Closest
                      </button>
                      <button
                        type="button"
                        aria-pressed={passageSort === 'canonical'}
                        onClick={() => onChangePassageSort('canonical')}
                        className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold transition ${
                          passageSort === 'canonical'
                            ? 'bg-white text-[#92400E] shadow-2xs'
                            : 'text-[#6E655A] hover:text-[#1F1C18]'
                        }`}
                      >
                        Canonical
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ) : selectedWord ? (
              <div className="mb-3 rounded-2xl border border-[#E6DEC8] bg-white p-3.5 shadow-2xs">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#9E9384]">
                    Passages Containing ({totalCount})
                  </div>
                  {renderPassagesExportControls()}
                </div>
                <div className="mt-1 flex items-center justify-between">
                  <span className="rounded-md bg-[#FDE68A] px-2.5 py-0.5 text-sm font-semibold text-[#78350F]">
                    {selectedWordDisplay}
                  </span>
                  {focalWord && selectedWord !== focalWord && (
                    <button
                      type="button"
                      onClick={() => {
                        onSelectPair(focalWord, selectedWord);
                        passageQueryInputRef.current?.focus();
                      }}
                      className="text-[11px] font-semibold text-[#B45309] hover:underline"
                    >
                      Pair with “{focalDisplayWord}”
                    </button>
                  )}
                </div>
                {renderActiveAuthorBadge()}
              </div>
            ) : null}

            {/* In-list Passage Keyword / Author Filter */}
            {onChangePassageQuery && (selectedPair || selectedWord) && (
              <div className="relative mb-3">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#9E9384]" />
                <input
                  ref={passageQueryInputRef}
                  type="text"
                  aria-label="Filter matching passages"
                  value={passageQuery}
                  onChange={(e) => onChangePassageQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape' && passageQuery) {
                      e.preventDefault();
                      e.stopPropagation();
                      onChangePassageQuery('');
                    }
                  }}
                  placeholder="Filter verses, refs, or author..."
                  className="w-full rounded-xl border border-[#DFD6C7] bg-white py-1.5 pr-7 pl-8 text-xs text-[#1F1C18] placeholder-[#9E9384] focus:border-[#B45309] focus:outline-none"
                />
                {passageQuery && (
                  <button
                    type="button"
                    aria-label="Clear passage filter"
                    onClick={() => {
                      onChangePassageQuery('');
                      passageQueryInputRef.current?.focus();
                    }}
                    className="absolute top-1/2 right-2 -translate-y-1/2 rounded-full p-0.5 text-[#8E8273] hover:text-[#1F1C18]"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
            )}

            {/* Book Distribution Strip */}
            {!isCustomScope && allBooks.length > 0 && totalCount > 0 && (
              <div className="mb-3.5 rounded-2xl border border-[#E6DEC8] bg-white p-3 shadow-2xs">
                <div className="mb-2 flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-semibold uppercase tracking-wider text-[#7A6F61]">
                    Across the {allBooks.length} Books
                  </span>
                  {bookFilter ? (
                    <div className="flex min-w-0 items-center gap-1.5">
                      {hoveredBook && hoveredBook !== bookFilter && (
                        <span className="truncate text-[#9E9384]">
                          {hoveredBook}: {bookCounts[hoveredBook] ?? 0}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          onChangeBookFilter(null);
                          passageQueryInputRef.current?.focus();
                        }}
                        className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#FEF3C7] px-2 py-0.5 font-semibold text-[#92400E] hover:bg-[#FDE68A]"
                      >
                        {bookFilter}
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ) : (
                    <span className="truncate text-[#9E9384]">
                      {hoveredBook
                        ? `${hoveredBook}: ${bookCounts[hoveredBook] ?? 0}`
                        : 'Click or focus bar'}
                    </span>
                  )}
                </div>

                {allBooks.length > 40 && (
                  <div className="mb-1.5 flex items-center gap-2.5 text-[9px] font-semibold text-[#7A6F61]">
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2 w-2 rounded-xs bg-[#D97706]" />
                      OT
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2 w-2 rounded-xs bg-[#355C7D]" />
                      NT
                    </span>
                    {allBooks.some((b) => BOM_SET.has(b.name)) && (
                      <span className="inline-flex items-center gap-1">
                        <span className="h-2 w-2 rounded-xs bg-[#2E7D6B]" />
                        BoM
                      </span>
                    )}
                  </div>
                )}

                <div
                  className={`flex h-10 items-end ${allBooks.length > 45 ? 'gap-px' : 'gap-[2px]'}`}
                >
                  {allBooks.map((book) => {
                    const count = bookCounts[book.name] ?? 0;
                    const heightPct =
                      count === 0 ? 8 : Math.max(18, Math.round((count / maxBookCount) * 100));
                    const isActive = bookFilter === book.name;
                    const barVolumeClass =
                      allBooks.length > 40
                        ? BOM_SET.has(book.name)
                          ? 'bg-[#2E7D6B]/80 hover:bg-[#2E7D6B]'
                          : NT_SET.has(book.name) && allBooks.some((b) => OT_SET.has(b.name))
                            ? 'bg-[#355C7D]/80 hover:bg-[#355C7D]'
                            : 'bg-[#D97706]/80 hover:bg-[#B45309]'
                        : 'bg-[#D97706]/75 hover:bg-[#B45309]';
                    return (
                      <button
                        key={book.name}
                        type="button"
                        disabled={count === 0}
                        aria-pressed={isActive}
                        aria-label={`${book.name}: ${count} ${count === 1 ? 'match' : 'matches'}`}
                        title={`${book.name}: ${count} ${count === 1 ? 'match' : 'matches'}`}
                        onMouseEnter={() => setHoveredBook(book.name)}
                        onMouseLeave={() => setHoveredBook(null)}
                        onFocus={() => setHoveredBook(book.name)}
                        onBlur={() => setHoveredBook((b) => (b === book.name ? null : b))}
                        onClick={() => onChangeBookFilter(isActive ? null : book.name)}
                        className={`flex-1 rounded-t-xs transition-all focus-visible:outline-2 focus-visible:outline-[#B45309] ${
                          count === 0
                            ? 'cursor-default bg-[#EFE8DC]'
                            : isActive
                              ? 'bg-[#92400E]'
                              : barVolumeClass
                        }`}
                        style={{ height: `${heightPct}%` }}
                      />
                    );
                  })}
                </div>
                <div className="mt-1 flex justify-between text-[9px] font-medium text-[#A49888]">
                  <span>{allBooks[0]?.name}</span>
                  {allBooks.length >= 6 && (
                    <span>{allBooks[Math.floor(allBooks.length / 3)]?.name}</span>
                  )}
                  {allBooks.length >= 9 && (
                    <span>{allBooks[Math.floor((allBooks.length * 2) / 3)]?.name}</span>
                  )}
                  <span>{allBooks[allBooks.length - 1]?.name}</span>
                </div>
              </div>
            )}

            {matches.length === 0 ? (
              <div className="rounded-xl border border-[#E6DEC8] bg-white p-5 text-center text-xs text-[#6E655A]">
                <Quote className="mx-auto mb-2 h-6 w-6 text-[#C5B8A5]" />
                {isLoading ? (
                  'Searching passages…'
                ) : bookFilter ? (
                  <div className="space-y-3">
                    <p>No matches found in {bookFilter}.</p>
                    <button
                      type="button"
                      onClick={() => {
                        onChangeBookFilter(null);
                        passageQueryInputRef.current?.focus();
                      }}
                      className="rounded-lg border border-[#DFD6C7] bg-[#FAF7F2] px-3 py-1.5 text-[11px] font-semibold text-[#92400E] transition hover:border-[#B45309] hover:bg-[#FEF3C7]"
                    >
                      Show all books
                    </button>
                  </div>
                ) : passageQuery.trim() ? (
                  <div className="space-y-3">
                    <p>No passages match &ldquo;{passageQuery.trim()}&rdquo;.</p>
                    {onChangePassageQuery && (
                      <button
                        type="button"
                        onClick={() => {
                          onChangePassageQuery('');
                          passageQueryInputRef.current?.focus();
                        }}
                        className="rounded-lg border border-[#DFD6C7] bg-[#FAF7F2] px-3 py-1.5 text-[11px] font-semibold text-[#92400E] transition hover:border-[#B45309] hover:bg-[#FEF3C7]"
                      >
                        Clear filter
                      </button>
                    )}
                  </div>
                ) : selectedPair && selectedPairDisplays ? (
                  <div className="space-y-3">
                    <p>
                      {triadWordDisplay
                        ? `No verses in this text selection contain “${selectedPairDisplays[0]}”, “${selectedPairDisplays[1]}”, and “${triadWordDisplay}” together.`
                        : `No passages in this text selection connect “${selectedPairDisplays[0]}” and “${selectedPairDisplays[1]}” within the current distance window.`}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        onClearPair();
                        passageQueryInputRef.current?.focus();
                      }}
                      className="rounded-lg border border-[#DFD6C7] bg-[#FAF7F2] px-3 py-1.5 text-[11px] font-semibold text-[#92400E] transition hover:border-[#B45309] hover:bg-[#FEF3C7]"
                    >
                      View “{selectedWordDisplay ?? selectedPairDisplays[0]}” alone
                    </button>
                  </div>
                ) : selectedWord ? (
                  `“${selectedWordDisplay ?? selectedWord}” does not appear in the current text selection.`
                ) : (
                  'Select a connecting line or word in the graph to view matching passages here.'
                )}
              </div>
            ) : (
              <div className="space-y-2.5">
                {matches.map((match) => {
                  const isExpanded = expandedContextIds.has(match.segmentId);
                  const isSaved = savedIds.has(`verse:${match.segmentId}`);
                  const canExpandContext =
                    !isCustomScope &&
                    match.chapter !== undefined &&
                    match.verse !== undefined;
                  const contextVerses =
                    isExpanded && canExpandContext
                      ? getSurroundingVerses(
                          allBooks,
                          match.bookName,
                          match.chapter!,
                          match.verse!,
                          2,
                          match.endChapter === match.chapter ? match.endVerse : undefined
                        )
                      : [];
                  const contextHighlightTerms =
                    isExpanded && canExpandContext
                      ? collectChapterHighlightTerms(
                          match,
                          selectedWord,
                          selectedPair,
                          triadWord,
                          vocabulary
                        )
                      : [];

                  return (
                    <article
                      key={match.segmentId}
                      className="rounded-xl border border-[#EAE2D3] bg-white p-3.5 shadow-2xs"
                    >
                      <div className="mb-1.5 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <span className="text-xs font-bold text-[#92400E]">
                            {match.reference}
                          </span>
                          {match.author && (
                            <span className="ml-1.5 inline-block rounded-md bg-[#F7F2E8] px-1.5 py-0.2 text-[10px] font-medium text-[#6E655A]">
                              {match.author}
                            </span>
                          )}
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          {selectedPair && (
                            <span className="rounded-full bg-[#F3ECE0] px-2 py-0.5 text-[10px] font-semibold text-[#5C5347]">
                              {triadWordDisplay
                                ? `${match.minDistance} wd span`
                                : `${match.minDistance} ${match.minDistance === 1 ? 'word apart' : 'words apart'}`}
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              handleCopyVerse(
                                `verse:${match.segmentId}`,
                                match.reference,
                                [match.contextPrefix, match.text, match.contextSuffix]
                                  .filter(Boolean)
                                  .join(' ')
                              )
                            }
                            title="Copy verse and reference"
                            aria-label={`Copy ${match.reference}`}
                            className="rounded-md p-1 text-[#BEB29F] transition hover:bg-[#FAF5EC] hover:text-[#92400E]"
                          >
                            {copiedKey === `verse:${match.segmentId}` ? (
                              <Check className="h-3.5 w-3.5 text-[#2E7D6B]" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            aria-pressed={isSaved}
                            aria-label={
                              isSaved
                                ? `Remove ${match.reference} bookmark`
                                : `Bookmark ${match.reference} in Journal`
                            }
                            onClick={() => onToggleSaveVerse(match)}
                            title={isSaved ? 'Saved in Journal' : 'Bookmark verse in Journal'}
                            className={`rounded-md p-1 transition ${
                              isSaved
                                ? 'text-[#B45309]'
                                : 'text-[#BEB29F] hover:bg-[#FAF5EC] hover:text-[#92400E]'
                            }`}
                          >
                            <Bookmark
                              className={`h-3.5 w-3.5 ${isSaved ? 'fill-[#B45309]' : ''}`}
                            />
                          </button>
                        </div>
                      </div>

                      {!isExpanded ? (
                        <p className="font-serif-editorial text-[15px] leading-relaxed text-[#2A241E]">
                          {match.contextPrefix && (
                            <span className="italic text-[#9E9384]">
                              {match.contextPrefix}{' '}
                            </span>
                          )}
                          {renderHighlightedText(match)}
                          {match.contextSuffix && (
                            <span className="italic text-[#9E9384]">
                              {' '}
                              {match.contextSuffix}
                            </span>
                          )}
                        </p>
                      ) : (
                        <div className="space-y-1.5 border-l-2 border-[#E7DEC9] pl-3">
                          {contextVerses.map((cv) => {
                            const spanEnd =
                              match.endChapter === match.chapter && match.endVerse
                                ? match.endVerse
                                : match.verse!;
                            if (cv.verse > match.verse! && cv.verse <= spanEnd) {
                              return null;
                            }
                            const isSpanHead = cv.verse === match.verse;
                            return (
                              <p
                                key={cv.verse}
                                className={`font-serif-editorial text-[14.5px] leading-relaxed ${
                                  cv.isTarget
                                    ? 'rounded-lg bg-[#FEF9E7] px-2 py-1 text-[#1F1C18]'
                                    : 'text-[#6A6054]'
                                }`}
                              >
                                <sup className="mr-1 font-sans text-[10px] font-bold text-[#B45309]">
                                  {isSpanHead && spanEnd > match.verse!
                                    ? `${match.verse}–${spanEnd}`
                                    : cv.verse}
                                </sup>
                                {isSpanHead ? (
                                  <>
                                    {match.contextPrefix && (
                                      <span className="italic text-[#9E9384]">
                                        {match.contextPrefix}{' '}
                                      </span>
                                    )}
                                    {renderHighlightedText(match)}
                                    {match.contextSuffix && (
                                      <span className="italic text-[#9E9384]">
                                        {' '}
                                        {match.contextSuffix}
                                      </span>
                                    )}
                                  </>
                                ) : (
                                  renderVerseWithTerms(cv.text, contextHighlightTerms)
                                )}
                              </p>
                            );
                          })}
                        </div>
                      )}

                      {canExpandContext && (
                        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                          <button
                            type="button"
                            aria-expanded={isExpanded}
                            onClick={() => toggleContext(match.segmentId)}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#847869] transition hover:text-[#92400E]"
                          >
                            {isExpanded ? (
                              <>
                                <ChevronUp className="h-3.5 w-3.5" />
                                Hide surrounding verses
                              </>
                            ) : (
                              <>
                                <ChevronDown className="h-3.5 w-3.5" />
                                Read in chapter context
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setReadingChapter({
                                bookName: match.bookName,
                                chapter: match.chapter!,
                                startVerse: match.verse,
                                endVerse:
                                  match.endChapter === match.chapter ? match.endVerse : match.verse,
                                highlightTerms: collectChapterHighlightTerms(
                                  match,
                                  selectedWord,
                                  selectedPair,
                                  triadWord,
                                  vocabulary
                                ),
                              })
                            }
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#92400E] hover:underline"
                          >
                            <BookOpen className="h-3 w-3" />
                            Full chapter
                          </button>
                        </div>
                      )}
                    </article>
                  );
                })}

                {(() => {
                  const filteredTotal = bookFilter ? (bookCounts[bookFilter] ?? 0) : totalCount;
                  if (!onLoadMorePassages || matches.length >= filteredTotal) return null;
                  return (
                    <button
                      type="button"
                      onClick={onLoadMorePassages}
                      className="w-full rounded-xl border border-[#DFD6C7] bg-white px-4 py-2.5 text-xs font-semibold text-[#92400E] shadow-2xs transition hover:border-[#B45309] hover:bg-[#FEF3C7]/45"
                    >
                      Show more passages (showing {matches.length} of{' '}
                      {filteredTotal.toLocaleString()})
                    </button>
                  );
                })()}
              </div>
            )}
          </div>
        ) : (
          /* Study Journal Tab */
          <div>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-serif-editorial text-lg font-semibold text-[#1F1C18]">
                  Study Journal
                </h2>
                <p className="text-[11px] text-[#7A6F61]">
                  Saved automatically in your browser.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {onAddJournalNote && (
                  <button
                    ref={addNoteBtnRef}
                    type="button"
                    aria-expanded={isAddingNote}
                    onClick={() => setIsAddingNote((prev) => !prev)}
                    className="inline-flex items-center gap-1 rounded-xl border border-[#DFD6C7] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#4A4238] transition hover:border-[#B45309] hover:text-[#92400E]"
                  >
                    <NotebookPen className="h-3.5 w-3.5" />
                    Add note
                  </button>
                )}
                {journalEntries.length > 0 && (
                  <>
                    <button
                      type="button"
                      disabled={journalExportTargets.length === 0}
                      onClick={() => void handleCopyJournal()}
                      className="inline-flex items-center gap-1 rounded-xl border border-[#DFD6C7] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#4A4238] transition hover:border-[#B45309] hover:text-[#92400E] disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      {copiedKey === 'journal:all' ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-[#15803D]" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          {hasActiveJournalFilter ? `Copy (${journalExportTargets.length})` : 'Copy'}
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={journalExportTargets.length === 0}
                      onClick={handleExportMarkdown}
                      title="Download study journal as Markdown"
                      aria-label="Export study journal as Markdown"
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#DFD6C7] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#4A4238] transition hover:border-[#B45309] hover:text-[#92400E] disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <Download className="h-3.5 w-3.5" />
                      {hasActiveJournalFilter
                        ? `Export (${journalExportTargets.length}) .md`
                        : 'Export .md'}
                    </button>
                  </>
                )}
              </div>
            </div>

            {isAddingNote && onAddJournalNote && (
              <form
                onSubmit={handleSaveNewNote}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.preventDefault();
                    e.stopPropagation();
                    setIsAddingNote(false);
                    setNewNoteTitle('');
                    setNewNoteBody('');
                    addNoteBtnRef.current?.focus();
                  }
                }}
                className="mb-3 space-y-2 rounded-xl border border-[#E2D5BE] bg-[#FCF9F3] p-3 shadow-2xs"
              >
                <input
                  ref={noteTitleInputRef}
                  type="text"
                  aria-label="New reflection title"
                  value={newNoteTitle}
                  onChange={(e) => setNewNoteTitle(e.target.value)}
                  placeholder="Reflection title (e.g., Grace & Mercy in Romans)"
                  className="w-full rounded-lg border border-[#DFD6C7] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#1F1C18] placeholder-[#9E9384] focus:border-[#B45309] focus:outline-none"
                />
                <textarea
                  rows={3}
                  aria-label="New reflection body"
                  value={newNoteBody}
                  onChange={(e) => setNewNoteBody(e.target.value)}
                  placeholder="Write an insight, question, or takeaway..."
                  className="w-full rounded-lg border border-[#DFD6C7] bg-white px-2.5 py-1.5 text-xs text-[#1F1C18] placeholder-[#9E9384] focus:border-[#B45309] focus:outline-none"
                />
                <div className="flex items-center justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setIsAddingNote(false);
                      setNewNoteTitle('');
                      setNewNoteBody('');
                      addNoteBtnRef.current?.focus();
                    }}
                    className="rounded-lg px-2.5 py-1 text-[11px] font-medium text-[#6B6156] hover:bg-[#F3ECE0]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={!newNoteTitle.trim() && !newNoteBody.trim()}
                    className="rounded-lg bg-[#92400E] px-3 py-1 text-[11px] font-semibold text-white transition hover:bg-[#78350F] disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    Save note
                  </button>
                </div>
              </form>
            )}

            {journalEntries.length > 0 && (
              <div className="mb-3 space-y-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#9E9384]" />
                  <input
                    ref={journalQueryInputRef}
                    type="text"
                    aria-label="Filter study journal entries"
                    value={journalQuery}
                    onChange={(e) => setJournalQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape' && journalQuery) {
                        e.preventDefault();
                        e.stopPropagation();
                        setJournalQuery('');
                      }
                    }}
                    placeholder="Search saved verses or notes..."
                    className="w-full rounded-xl border border-[#DFD6C7] bg-white py-1.5 pr-7 pl-8 text-xs text-[#1F1C18] placeholder-[#9E9384] focus:border-[#B45309] focus:outline-none"
                  />
                  {journalQuery && (
                    <button
                      type="button"
                      aria-label="Clear journal search"
                      onClick={() => {
                        setJournalQuery('');
                        journalQueryInputRef.current?.focus();
                      }}
                      className="absolute top-1/2 right-2 -translate-y-1/2 rounded-full p-0.5 text-[#8E8273] hover:text-[#1F1C18]"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap gap-1" role="group" aria-label="Filter journal by entry type">
                  {(
                    [
                      { id: 'all', label: `All (${journalEntries.length})` },
                      { id: 'verse', label: `Verses (${journalKindCounts.verse})` },
                      { id: 'pair', label: `Connections (${journalKindCounts.pair})` },
                      { id: 'note', label: `Notes (${journalKindCounts.note})` },
                    ] as const
                  ).map((filterOpt) => (
                    <button
                      key={filterOpt.id}
                      type="button"
                      aria-pressed={journalKindFilter === filterOpt.id}
                      onClick={() => setJournalKindFilter(filterOpt.id)}
                      className={`rounded-lg px-2 py-0.5 text-[10px] font-semibold transition ${
                        journalKindFilter === filterOpt.id
                          ? 'bg-[#FEF3C7] text-[#92400E]'
                          : 'bg-[#F5EFE4]/80 text-[#6E655A] hover:text-[#1F1C18]'
                      }`}
                    >
                      {filterOpt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {journalEntries.length === 0 ? (
              <div className="rounded-2xl border border-[#E6DEC8] bg-white p-6 text-center">
                <NotebookPen className="mx-auto mb-2.5 h-7 w-7 text-[#C5B8A5]" />
                <p className="font-serif-editorial text-base font-medium text-[#2A241E]">
                  Your study journal is empty
                </p>
                <p className="mt-1 text-xs leading-relaxed text-[#7A6F61]">
                  Click the bookmark icon on any verse or word connection in the Passages tab to
                  save it here with your personal reflections.
                </p>
              </div>
            ) : visibleJournalEntries.length === 0 ? (
              <div className="rounded-2xl border border-[#E6DEC8] bg-white p-5 text-center text-xs text-[#7A6F61]">
                <p>
                  {normalizedJournalQuery
                    ? `No saved journal entries match “${journalQuery}”.`
                    : 'No saved entries in this category yet.'}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setJournalQuery('');
                    setJournalKindFilter('all');
                    journalQueryInputRef.current?.focus();
                  }}
                  className="mt-2 rounded-lg border border-[#DFD6C7] bg-[#FAF7F2] px-2.5 py-1 text-[11px] font-semibold text-[#92400E] hover:border-[#B45309]"
                >
                  Show all entries
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {visibleJournalEntries.map((entry) => {
                  const parsedChapterRef =
                    !isCustomScope && entry.kind === 'verse'
                      ? parseVerseChapterRef(entry.reference, allBooks)
                      : null;
                  return (
                  <div
                    key={entry.id}
                    className="rounded-xl border border-[#E5DDD0] bg-white p-3.5 shadow-2xs"
                  >
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span className="truncate text-xs font-bold text-[#92400E]">
                          {entry.reference}
                        </span>
                        {entry.kind === 'note' && (
                          <span className="shrink-0 rounded-full bg-[#FEF3C7] px-1.5 py-0.5 text-[10px] font-semibold text-[#92400E]">
                            Note
                          </span>
                        )}
                        {formatEntryDate(entry.createdAt) && (
                          <span className="shrink-0 text-[10px] font-medium text-[#A49888]">
                            · {formatEntryDate(entry.createdAt)}
                          </span>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() =>
                            void copyWithFeedback(
                              `journal:${entry.id}`,
                              formatJournalEntryClipboard(entry)
                            )
                          }
                          title="Copy journal entry"
                          aria-label={`Copy ${entry.reference}`}
                          className="rounded-md p-1 text-[#BEB29F] transition hover:bg-[#FAF5EC] hover:text-[#92400E]"
                        >
                          {copiedKey === `journal:${entry.id}` ? (
                            <Check className="h-3.5 w-3.5 text-[#2E7D6B]" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onRemoveJournalEntry(entry.id);
                            requestAnimationFrame(() =>
                              (journalQueryInputRef.current ?? addNoteBtnRef.current)?.focus()
                            );
                          }}
                          title="Remove entry"
                          aria-label={`Remove ${entry.reference}`}
                          className="rounded-md p-1 text-[#B2A593] hover:bg-[#FEF2F2] hover:text-[#B84A39]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    {entry.text && (
                      <p className="mb-2 font-serif-editorial text-[14px] leading-relaxed text-[#3B342C]">
                        “{entry.text}”
                      </p>
                    )}
                    <textarea
                      rows={2}
                      aria-label={`Reflection note for ${entry.reference}`}
                      value={entry.note}
                      onChange={(e) => onUpdateJournalNote(entry.id, e.target.value)}
                      placeholder="Write a personal thought or takeaway..."
                      className="w-full rounded-lg border border-[#EAE2D3] bg-[#FCF9F4] px-2.5 py-1.5 text-xs text-[#1F1C18] placeholder-[#A49888] focus:border-[#B45309] focus:bg-white focus:outline-none"
                    />
                    {(entry.kind === 'pair' && entry.wordA && entry.wordB) || parsedChapterRef ? (
                      <div className="mt-2 flex flex-wrap items-center justify-end gap-2">
                        {entry.kind === 'pair' && entry.wordA && entry.wordB && (
                          <button
                            type="button"
                            onClick={() => onSelectPair(entry.wordA!, entry.wordB!)}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#92400E] hover:underline"
                          >
                            Open connection
                            <ArrowRight className="h-3 w-3" />
                          </button>
                        )}
                        {parsedChapterRef && (
                          <button
                            type="button"
                            onClick={() =>
                              setReadingChapter({
                                bookName: parsedChapterRef.bookName,
                                chapter: parsedChapterRef.chapter,
                                startVerse: parsedChapterRef.startVerse,
                                endVerse: parsedChapterRef.endVerse,
                                highlightTerms: collectChapterHighlightTerms(
                                  undefined,
                                  selectedWord,
                                  selectedPair,
                                  triadWord,
                                  vocabulary
                                ),
                              })
                            }
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#92400E] hover:underline"
                          >
                            <BookOpen className="h-3 w-3" />
                            Full chapter
                          </button>
                        )}
                      </div>
                    ) : null}
                  </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Full Chapter Reader Dialog */}
      {readingChapter && (() => {
        const chapterVerses = getChapterVerses(
          allBooks,
          readingChapter.bookName,
          readingChapter.chapter,
          readingChapter.startVerse,
          readingChapter.endVerse
        );
        return (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="chapter-reader-title"
          onClick={() => setReadingChapter(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4 backdrop-blur-xs"
        >
          <div
            ref={chapterDialogRef}
            tabIndex={-1}
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#E5DDD0] bg-[#FDFBF7] shadow-2xl focus:outline-none"
          >
            <div className="flex items-center justify-between gap-3 border-b border-[#E6DEC8] bg-white px-5 py-3.5">
              <div>
                <h2
                  id="chapter-reader-title"
                  className="font-serif-editorial text-xl font-semibold text-[#1F1C18]"
                >
                  {readingChapter.bookName} {readingChapter.chapter}
                </h2>
                <p className="text-[11px] text-[#7A6F61]">
                  {chapterVerses.length} {chapterVerses.length === 1 ? 'verse' : 'verses'}
                  {readingChapter.startVerse
                    ? readingChapter.endVerse && readingChapter.endVerse > readingChapter.startVerse
                      ? ` · Highlighting vv. ${readingChapter.startVerse}–${readingChapter.endVerse}`
                      : ` · Highlighting v. ${readingChapter.startVerse}`
                    : ''}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                {chapterVerses.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      void copyWithFeedback(
                        `chapter:${readingChapter.bookName}:${readingChapter.chapter}`,
                        formatChapterClipboard(
                          readingChapter.bookName,
                          readingChapter.chapter,
                          chapterVerses
                        )
                      )
                    }
                    title={`Copy ${readingChapter.bookName} ${readingChapter.chapter}`}
                    aria-label={`Copy ${readingChapter.bookName} ${readingChapter.chapter}`}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#DFD6C7] bg-[#FAF7F2] px-2.5 py-1.5 text-xs font-semibold text-[#4A4238] transition hover:border-[#B45309] hover:text-[#92400E]"
                  >
                    {copiedKey === `chapter:${readingChapter.bookName}:${readingChapter.chapter}` ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-[#15803D]" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Copy
                      </>
                    )}
                  </button>
                )}
                <button
                  ref={prevChapterBtnRef}
                  type="button"
                  disabled={!chapterAdj.prev}
                  onClick={() => stepChapter(chapterAdj.prev)}
                  title={
                    chapterAdj.prev
                      ? `Previous: ${chapterAdj.prev.bookName} ${chapterAdj.prev.chapter}`
                      : undefined
                  }
                  aria-label="Previous chapter"
                  className="inline-flex items-center gap-1 rounded-lg border border-[#DFD6C7] bg-[#FAF7F2] px-2.5 py-1.5 text-xs font-semibold text-[#4A4238] transition hover:border-[#B45309] hover:text-[#92400E] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Prev
                </button>
                <button
                  ref={nextChapterBtnRef}
                  type="button"
                  disabled={!chapterAdj.next}
                  onClick={() => stepChapter(chapterAdj.next)}
                  title={
                    chapterAdj.next
                      ? `Next: ${chapterAdj.next.bookName} ${chapterAdj.next.chapter}`
                      : undefined
                  }
                  aria-label="Next chapter"
                  className="inline-flex items-center gap-1 rounded-lg border border-[#DFD6C7] bg-[#FAF7F2] px-2.5 py-1.5 text-xs font-semibold text-[#4A4238] transition hover:border-[#B45309] hover:text-[#92400E] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Next
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  aria-label="Close chapter reader"
                  onClick={() => setReadingChapter(null)}
                  className="ml-1 rounded-lg p-1.5 text-[#7A6F61] hover:bg-[#F3ECE0] hover:text-[#1F1C18]"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>
            <div ref={chapterScrollRef} className="flex-1 space-y-1.5 overflow-y-auto px-5 py-4">
              {chapterVerses.map((cv) => {
                const segId = `${readingChapter.bookName}:${readingChapter.chapter}:${cv.verse}`;
                const verseRef = `${readingChapter.bookName} ${readingChapter.chapter}:${cv.verse}`;
                const isVerseSaved = savedIds.has(`verse:${segId}`);
                const chapterMatch: EvidenceMatch = {
                  segmentId: segId,
                  reference: verseRef,
                  bookName: readingChapter.bookName,
                  chapter: readingChapter.chapter,
                  verse: cv.verse,
                  text: cv.text,
                  minDistance: 0,
                  occurrences: [],
                  highlights: [],
                };
                return (
                  <div
                    key={cv.verse}
                    ref={cv.verse === readingChapter.startVerse ? targetVerseRef : undefined}
                    className={`group flex items-start justify-between gap-2 rounded-xl px-2 py-1.5 ${
                      cv.isTarget
                        ? 'border border-[#FDE68A] bg-[#FEF9E7] px-3 py-2 text-[#1F1C18]'
                        : 'text-[#2A241E] hover:bg-[#F7F1E6]/60'
                    }`}
                  >
                    <p className="font-serif-editorial text-[15px] leading-relaxed">
                      <sup className="mr-1.5 font-sans text-[11px] font-bold text-[#B45309]">
                        {cv.verse}
                      </sup>
                      {renderVerseWithTerms(cv.text, readingChapter.highlightTerms)}
                    </p>
                    <div className="mt-0.5 flex shrink-0 items-center gap-0.5 opacity-70 transition group-hover:opacity-100 group-focus-within:opacity-100">
                      <button
                        type="button"
                        onClick={() => handleCopyVerse(`ch:${segId}`, verseRef, cv.text)}
                        title={`Copy ${verseRef}`}
                        aria-label={`Copy ${verseRef}`}
                        className="rounded p-1 text-[#9E9384] hover:bg-white hover:text-[#92400E]"
                      >
                        {copiedKey === `ch:${segId}` ? (
                          <Check className="h-3.5 w-3.5 text-[#2E7D6B]" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        aria-pressed={isVerseSaved}
                        onClick={() => onToggleSaveVerse(chapterMatch)}
                        title={isVerseSaved ? 'Saved in Journal' : `Bookmark ${verseRef} in Journal`}
                        aria-label={isVerseSaved ? `Remove ${verseRef} bookmark` : `Bookmark ${verseRef}`}
                        className={`rounded p-1 transition ${
                          isVerseSaved
                            ? 'text-[#B45309]'
                            : 'text-[#9E9384] hover:bg-white hover:text-[#92400E]'
                        }`}
                      >
                        <Bookmark className={`h-3.5 w-3.5 ${isVerseSaved ? 'fill-[#B45309]' : ''}`} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
        );
      })()}
    </aside>
  );
};
