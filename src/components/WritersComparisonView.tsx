import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowRight,
  BookOpen,
  Check,
  Compass,
  Copy,
  Download,
  GitCompare,
  Layers,
  LayoutGrid,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import {
  buildAuthorBuckets,
  buildDivisionBuckets,
  getScopeVolumeCategory,
  type AuthorBucket,
  type ScopeVolumeCategory,
} from '../analysis/corpusLoader';
import { useAuthorComparison } from '../hooks/useAuthorComparison';
import { useCopyFeedback } from '../hooks/useCopyFeedback';
import { downloadTextFile, slugifyFilename } from '../utils/browserActions';
import type {
  AnalysisSettings,
  AuthorSortMode,
  BibleAuthorsData,
  BibleBook,
  BomAuthorMode,
  BomAuthorsData,
  CompareLayoutMode,
  RelatedWordItem,
  ScopePreset,
} from '../types/corpus';

interface WritersComparisonViewProps {
  books: BibleBook[];
  scope: ScopePreset;
  settings: AnalysisSettings;
  focalWord: string;
  bibleAuthors: BibleAuthorsData | null;
  bomAuthors: BomAuthorsData | null;
  bomAuthorMode: BomAuthorMode;
  onChangeBomAuthorMode: (mode: BomAuthorMode) => void;
  onSelectWord: (word: string) => void;
  onInspectAuthorPair: (bucket: AuthorBucket, wordA: string, wordB: string) => void;
  onExploreAuthorGraph?: (bucket: AuthorBucket) => void;
  onSwitchToScripture?: () => void;
  compareMode?: CompareLayoutMode;
  onChangeCompareMode?: (mode: CompareLayoutMode) => void;
  minAuthorWords?: number;
  onChangeMinAuthorWords?: (val: number) => void;
  sortMode?: AuthorSortMode;
  onChangeSortMode?: (mode: AuthorSortMode) => void;
  diffAuthorAId?: string;
  diffAuthorBId?: string;
  onChangeDiffAuthors?: (idA: string, idB: string) => void;
}

const DEFAULT_COMPARE_STARTERS = [
  { word: 'faith', label: 'Faith' },
  { word: 'love', label: 'Love' },
  { word: 'grace', label: 'Grace' },
  { word: 'spirit', label: 'Spirit' },
  { word: 'covenant', label: 'Covenant' },
  { word: 'mercy', label: 'Mercy' },
  { word: 'jesus', label: 'Jesus' },
  { word: 'christ', label: 'Christ' },
  { word: 'lord', label: 'Lord' },
  { word: 'peace', label: 'Peace' },
];

const COMPARE_STARTERS_BY_VOLUME: Partial<
  Record<ScopeVolumeCategory, Array<{ word: string; label: string }>>
> = {
  ot: [
    { word: 'lord', label: 'Lord' },
    { word: 'covenant', label: 'Covenant' },
    { word: 'mercy', label: 'Mercy' },
    { word: 'heart', label: 'Heart' },
    { word: 'truth', label: 'Truth' },
    { word: 'spirit', label: 'Spirit' },
    { word: 'righteousness', label: 'Righteousness' },
    { word: 'peace', label: 'Peace' },
    { word: 'shepherd', label: 'Shepherd' },
    { word: 'praise', label: 'Praise' },
  ],
  bom: [
    { word: 'christ', label: 'Christ' },
    { word: 'faith', label: 'Faith' },
    { word: 'covenant', label: 'Covenant' },
    { word: 'repentance', label: 'Repentance' },
    { word: 'spirit', label: 'Spirit' },
    { word: 'mercy', label: 'Mercy' },
    { word: 'atonement', label: 'Atonement' },
    { word: 'jesus', label: 'Jesus' },
    { word: 'lord', label: 'Lord' },
    { word: 'humble', label: 'Humble' },
  ],
};

const DIFF_PRESETS: Array<{ label: string; idA: string; idB: string; word?: string }> = [
  { label: 'Paul vs. James', idA: 'bible:Paul', idB: 'bible:James', word: 'faith' },
  { label: 'Matthew vs. John', idA: 'bible:Matthew', idB: 'bible:John', word: 'kingdom' },
  { label: 'Moses vs. David', idA: 'bible:Moses', idB: 'bible:David', word: 'covenant' },
  { label: 'Isaiah vs. Jeremiah', idA: 'bible:Isaiah', idB: 'bible:Jeremiah', word: 'lord' },
  { label: 'King Benjamin vs. Alma', idA: 'bom:King Benjamin', idB: 'bom:Alma the Younger', word: 'christ' },
  { label: 'Nephi vs. Moroni', idA: 'bom:Nephi (Son of Lehi)', idB: 'bom:Moroni (Son of Mormon)', word: 'faith' },
  { label: 'Isaiah (Bible) vs. Isaiah (BoM)', idA: 'bible:Isaiah', idB: 'bom:Isaiah', word: 'lord' },
  { label: 'Jesus (3 Nephi) vs. Matthew', idA: 'bom:Jesus Christ (3 Nephi)', idB: 'bible:Matthew', word: 'father' },
  { label: 'Moses (Bible) vs. Nephi', idA: 'bible:Moses', idB: 'bom:Nephi (Son of Lehi)', word: 'covenant' },
];

export interface AuthorAnalysisCard {
  bucket: AuthorBucket;
  resolvedFocalWord: string;
  wordCount: number;
  displayWord: string;
  perThousandWords: number;
  totalRawTokens: number;
  related: RelatedWordItem[];
}

export interface AuthorDiffResult<T extends { related: RelatedWordItem[] } = AuthorAnalysisCard> {
  cardA: T;
  cardB: T;
  shared: Array<{ word: string; displayWord: string; a: RelatedWordItem; b: RelatedWordItem }>;
  uniqueA: RelatedWordItem[];
  uniqueB: RelatedWordItem[];
}

export function formatAuthorDiffMarkdown(
  diff: AuthorDiffResult<AuthorAnalysisCard>,
  focalDisplayWord: string
): string {
  const nameA = diff.cardA.bucket.name;
  const nameB = diff.cardB.bucket.name;
  const lines = [
    `# Author Comparison: ${nameA} vs. ${nameB} (Focus: "${focalDisplayWord}")`,
    '',
    `- **${nameA}**: ${diff.cardA.wordCount} occurrences (${diff.cardA.perThousandWords.toFixed(1)} per 1k words)`,
    `- **${nameB}**: ${diff.cardB.wordCount} occurrences (${diff.cardB.perThousandWords.toFixed(1)} per 1k words)`,
    '',
    `## Shared Themes (${diff.shared.length})`,
    ...(diff.shared.length > 0
      ? diff.shared.map(
          (s) =>
            `- **${s.displayWord}**: ${nameA} ${s.a.cooccurrenceCount}× (avg ${s.a.avgDistance.toFixed(1)} wds) · ${nameB} ${s.b.cooccurrenceCount}× (avg ${s.b.avgDistance.toFixed(1)} wds)`
        )
      : ['- None']),
    '',
    `## Unique to ${nameA} (${diff.uniqueA.length})`,
    ...(diff.uniqueA.length > 0
      ? diff.uniqueA.map(
          (u) => `- **${u.displayWord}** (${u.cooccurrenceCount}×, avg ${u.avgDistance.toFixed(1)} wds)`
        )
      : ['- None']),
    '',
    `## Unique to ${nameB} (${diff.uniqueB.length})`,
    ...(diff.uniqueB.length > 0
      ? diff.uniqueB.map(
          (u) => `- **${u.displayWord}** (${u.cooccurrenceCount}×, avg ${u.avgDistance.toFixed(1)} wds)`
        )
      : ['- None']),
    '',
  ];
  return lines.join('\n');
}

function escapeCsvCell(value: string | number): string {
  const raw = String(value);
  const str = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/** Format visible author or division comparison cards as Markdown. */
export function formatAuthorGridMarkdown(
  cards: AuthorAnalysisCard[],
  focalDisplayWord: string,
  sectionTitle: string
): string {
  const lines = [
    `# ${sectionTitle}: "${focalDisplayWord}"`,
    '',
    ...cards.map((card) => {
      const topCompanions = card.related
        .slice(0, 7)
        .map((r) => `${r.displayWord} (${r.cooccurrenceCount}×, avg ${r.avgDistance.toFixed(1)})`)
        .join(', ');
      return (
        `## ${card.bucket.name} (${card.bucket.subtitle})\n` +
        `- Occurrences: **${card.wordCount}×** (${card.perThousandWords.toFixed(1)} per 1k words · ${card.totalRawTokens.toLocaleString()} total words)\n` +
        `- Top companions: ${topCompanions || 'None'}`
      );
    }),
    '',
  ];
  return lines.join('\n');
}

/** Format visible author or division comparison cards as CSV. */
export function formatAuthorGridCsv(
  cards: AuthorAnalysisCard[],
  focalDisplayWord: string
): string {
  const header = [
    'Author',
    'Description',
    'Volume',
    'FocusWord',
    'Mentions',
    'Per1kWords',
    'TotalWords',
    'TopCompanions',
  ].join(',');
  const rows = cards.map((card) => {
    const companions = card.related
      .slice(0, 7)
      .map((r) => `${r.displayWord} (${r.cooccurrenceCount}x)`)
      .join('; ');
    return [
      card.bucket.name,
      card.bucket.subtitle,
      card.bucket.volume,
      focalDisplayWord,
      card.wordCount,
      card.perThousandWords.toFixed(2),
      card.totalRawTokens,
      companions,
    ]
      .map(escapeCsvCell)
      .join(',');
  });
  return [header, ...rows].join('\n');
}

export function computeAuthorDiff<T extends { related: RelatedWordItem[] }>(
  cardA: T,
  cardB: T,
  fullRelatedA?: RelatedWordItem[],
  fullRelatedB?: RelatedWordItem[]
): AuthorDiffResult<T> {
  const fullMapA = new Map((fullRelatedA ?? cardA.related).map((r) => [r.word, r]));
  const fullMapB = new Map((fullRelatedB ?? cardB.related).map((r) => [r.word, r]));

  const sharedMap = new Map<
    string,
    { word: string; displayWord: string; a: RelatedWordItem; b: RelatedWordItem }
  >();
  const uniqueA: RelatedWordItem[] = [];
  const uniqueB: RelatedWordItem[] = [];

  for (const itemA of cardA.related) {
    const itemB = fullMapB.get(itemA.word);
    if (itemB) {
      sharedMap.set(itemA.word, {
        word: itemA.word,
        displayWord: itemA.displayWord,
        a: itemA,
        b: itemB,
      });
    } else {
      uniqueA.push(itemA);
    }
  }
  for (const itemB of cardB.related) {
    const itemA = fullMapA.get(itemB.word);
    if (itemA) {
      if (!sharedMap.has(itemB.word)) {
        sharedMap.set(itemB.word, {
          word: itemB.word,
          displayWord: itemB.displayWord,
          a: itemA,
          b: itemB,
        });
      }
    } else {
      uniqueB.push(itemB);
    }
  }

  return { cardA, cardB, shared: [...sharedMap.values()], uniqueA, uniqueB };
}

const MIN_WORD_OPTIONS = [
  { value: 0, label: 'All' },
  { value: 500, label: '500+ wds' },
  { value: 1000, label: '1,000+ wds' },
  { value: 2500, label: '2,500+ wds' },
];

export const WritersComparisonView: React.FC<WritersComparisonViewProps> = ({
  books,
  scope,
  settings,
  focalWord,
  bibleAuthors,
  bomAuthors,
  bomAuthorMode,
  onChangeBomAuthorMode,
  onSelectWord,
  onInspectAuthorPair,
  onExploreAuthorGraph,
  onSwitchToScripture,
  compareMode: controlledCompareMode,
  onChangeCompareMode,
  minAuthorWords: controlledMinWords,
  onChangeMinAuthorWords,
  sortMode: controlledSortMode,
  onChangeSortMode,
  diffAuthorAId: controlledDiffA,
  diffAuthorBId: controlledDiffB,
  onChangeDiffAuthors,
}) => {
  const { title, buckets: rawBuckets, hasBom } = useMemo(
    () => buildAuthorBuckets(books, scope, bibleAuthors, bomAuthors, bomAuthorMode),
    [books, scope, bibleAuthors, bomAuthors, bomAuthorMode]
  );

  const authorSearchRef = useRef<HTMLInputElement>(null);
  const minAuthorSelectRef = useRef<HTMLSelectElement>(null);
  const [localCompareMode, setLocalCompareMode] = useState<CompareLayoutMode>('grid');
  const [localMinWords, setLocalMinWords] = useState<number>(1000);
  const [localSortMode, setLocalSortMode] = useState<AuthorSortMode>('canonical');
  const [authorSearch, setAuthorSearch] = useState('');
  const scopeCategory = getScopeVolumeCategory(scope);
  const isCrossVolumeScope = scopeCategory === 'bible-bom';
  const compareStarters =
    COMPARE_STARTERS_BY_VOLUME[scopeCategory] ?? DEFAULT_COMPARE_STARTERS;

  const compareMode = controlledCompareMode ?? localCompareMode;
  const setCompareMode = (mode: CompareLayoutMode) => {
    setLocalCompareMode(mode);
    onChangeCompareMode?.(mode);
  };

  const minAuthorWords = controlledMinWords ?? localMinWords;
  const setMinAuthorWords = (val: number) => {
    setLocalMinWords(val);
    onChangeMinAuthorWords?.(val);
  };

  const sortMode = controlledSortMode ?? localSortMode;
  const setSortMode = (mode: AuthorSortMode) => {
    setLocalSortMode(mode);
    onChangeSortMode?.(mode);
  };

  const activeBuckets = useMemo(() => {
    if (scope === 'custom') return [];
    if (minAuthorWords <= 0) return rawBuckets;
    return rawBuckets.filter((b) => b.wordCountEstimate >= minAuthorWords);
  }, [scope, rawBuckets, minAuthorWords]);

  const excludedSmallCount = scope === 'custom' ? 0 : rawBuckets.length - activeBuckets.length;

  const [hideEmptyAuthors, setHideEmptyAuthors] = useState(activeBuckets.length > 12);

  useEffect(() => {
    setHideEmptyAuthors(activeBuckets.length > 12);
  }, [activeBuckets.length]);

  const divisionBuckets = useMemo(
    () => (scope === 'custom' ? [] : buildDivisionBuckets(books, scope, bibleAuthors, bomAuthors)),
    [scope, books, bibleAuthors, bomAuthors]
  );

  const [localDiffA, setLocalDiffA] = useState<string>('');
  const [localDiffB, setLocalDiffB] = useState<string>('');
  const diffAuthorAId = controlledDiffA !== undefined ? controlledDiffA : localDiffA;
  const diffAuthorBId = controlledDiffB !== undefined ? controlledDiffB : localDiffB;

  const updateDiffPair = (nextA: string, nextB: string) => {
    setLocalDiffA(nextA);
    setLocalDiffB(nextB);
    onChangeDiffAuthors?.(nextA, nextB);
  };

  const availableDiffPresets = useMemo(() => {
    const ids = new Set(activeBuckets.map((b) => b.id));
    return DIFF_PRESETS.filter((p) => ids.has(p.idA) && ids.has(p.idB));
  }, [activeBuckets]);

  useEffect(() => {
    if (compareMode !== 'diff' || activeBuckets.length < 2) return;
    const ids = new Set(activeBuckets.map((b) => b.id));
    if (!ids.has(diffAuthorAId) || !ids.has(diffAuthorBId) || diffAuthorAId === diffAuthorBId) {
      if (availableDiffPresets.length > 0) {
        updateDiffPair(availableDiffPresets[0].idA, availableDiffPresets[0].idB);
      } else {
        updateDiffPair(activeBuckets[0].id, activeBuckets[1].id);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [compareMode, activeBuckets, availableDiffPresets, diffAuthorAId, diffAuthorBId]);

  const resolvedDiffPair = useMemo<[string, string] | null>(() => {
    if (compareMode !== 'diff' || activeBuckets.length < 2) return null;
    const a = activeBuckets.some((b) => b.id === diffAuthorAId)
      ? diffAuthorAId
      : activeBuckets[0].id;
    const exactB = activeBuckets.find((x) => x.id === diffAuthorBId);
    const b =
      exactB && exactB.id !== a
        ? exactB.id
        : activeBuckets.find((x) => x.id !== a)?.id ?? activeBuckets[1].id;
    return [a, b];
  }, [compareMode, activeBuckets, diffAuthorAId, diffAuthorBId]);

  const workerBuckets = compareMode === 'divisions' ? divisionBuckets : activeBuckets;
  const { cardStats, diffContext, isComparing } = useAuthorComparison(
    workerBuckets,
    settings,
    focalWord,
    resolvedDiffPair
  );

  const authorCards: AuthorAnalysisCard[] = useMemo(() => {
    const bucketById = new Map(workerBuckets.map((b) => [b.id, b]));
    const cards: AuthorAnalysisCard[] = [];
    for (const stat of cardStats) {
      const bucket = bucketById.get(stat.bucketId);
      if (!bucket) continue;
      cards.push({
        bucket,
        resolvedFocalWord: stat.resolvedFocalWord,
        wordCount: stat.wordCount,
        displayWord: stat.displayWord,
        perThousandWords: stat.perThousandWords,
        totalRawTokens: stat.totalRawTokens,
        related: stat.related,
      });
    }
    return cards;
  }, [workerBuckets, cardStats]);

  const cardsWithMatchesCount = useMemo(
    () => authorCards.filter((c) => c.wordCount > 0).length,
    [authorCards]
  );

  const normalizedAuthorSearch = authorSearch.trim().toLowerCase();

  const visibleCards = useMemo(() => {
    let base =
      compareMode === 'grid' && hideEmptyAuthors
        ? authorCards.filter((c) => c.wordCount > 0)
        : [...authorCards];

    if (normalizedAuthorSearch && compareMode !== 'diff') {
      base = base.filter(
        (c) =>
          c.bucket.name.toLowerCase().includes(normalizedAuthorSearch) ||
          c.bucket.subtitle.toLowerCase().includes(normalizedAuthorSearch)
      );
    }

    if (sortMode === 'count') {
      base.sort((a, b) => b.wordCount - a.wordCount);
    } else if (sortMode === 'rate') {
      base.sort((a, b) => b.perThousandWords - a.perThousandWords);
    }
    return base;
  }, [authorCards, compareMode, hideEmptyAuthors, normalizedAuthorSearch, sortMode]);

  const hiddenMatchedZeroCount = useMemo(() => {
    if (!normalizedAuthorSearch || compareMode !== 'grid' || !hideEmptyAuthors) return 0;
    return authorCards.filter(
      (c) =>
        c.wordCount === 0 &&
        (c.bucket.name.toLowerCase().includes(normalizedAuthorSearch) ||
          c.bucket.subtitle.toLowerCase().includes(normalizedAuthorSearch))
    ).length;
  }, [authorCards, compareMode, hideEmptyAuthors, normalizedAuthorSearch]);

  const hiddenMatchedSmallBuckets = useMemo(() => {
    if (!normalizedAuthorSearch || compareMode !== 'grid' || minAuthorWords <= 0) return [];
    return rawBuckets.filter(
      (b) =>
        b.wordCountEstimate < minAuthorWords &&
        (b.name.toLowerCase().includes(normalizedAuthorSearch) ||
          b.subtitle.toLowerCase().includes(normalizedAuthorSearch))
    );
  }, [rawBuckets, compareMode, minAuthorWords, normalizedAuthorSearch]);

  const companionGroupCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const card of authorCards) {
      for (const item of card.related.slice(0, 7)) {
        counts.set(item.word, (counts.get(item.word) ?? 0) + 1);
      }
    }
    return counts;
  }, [authorCards]);

  const distinctiveCutoff =
    cardsWithMatchesCount <= 2
      ? 1
      : Math.min(4, Math.max(2, Math.floor(cardsWithMatchesCount * 0.25)));

  const primaryDisplayWord =
    authorCards.find((c) => c.wordCount > 0)?.displayWord ?? focalWord;

  const [copiedMode, copyMarkdownWithFeedback] = useCopyFeedback<'grid' | 'diff'>(1500);

  const diffResult = useMemo(() => {
    const cardA = authorCards.find((c) => c.bucket.id === diffAuthorAId) ?? authorCards[0];
    const exactB = authorCards.find((c) => c.bucket.id === diffAuthorBId);
    const cardB =
      exactB && (!cardA || exactB.bucket.id !== cardA.bucket.id)
        ? exactB
        : authorCards.find((c) => c.bucket.id !== cardA?.bucket.id) ?? authorCards[1];
    if (!cardA || !cardB) return null;
    const useWorkerFull =
      diffContext &&
      diffContext.bucketIdA === cardA.bucket.id &&
      diffContext.bucketIdB === cardB.bucket.id;
    return computeAuthorDiff(
      cardA,
      cardB,
      useWorkerFull ? diffContext.fullRelatedA : undefined,
      useWorkerFull ? diffContext.fullRelatedB : undefined
    );
  }, [authorCards, diffAuthorAId, diffAuthorBId, diffContext]);

  const handleExportDiffMarkdown = () => {
    if (!diffResult) return;
    const md = formatAuthorDiffMarkdown(diffResult, primaryDisplayWord);
    downloadTextFile(
      `author-diff-${slugifyFilename(diffResult.cardA.bucket.name)}-${slugifyFilename(diffResult.cardB.bucket.name)}.md`,
      md,
      'text/markdown;charset=utf-8'
    );
  };

  const handleCopyDiffMarkdown = () => {
    if (!diffResult) return;
    return copyMarkdownWithFeedback('diff', formatAuthorDiffMarkdown(diffResult, primaryDisplayWord));
  };

  const handleCopyGridMarkdown = () => {
    if (visibleCards.length === 0) return;
    return copyMarkdownWithFeedback(
      'grid',
      formatAuthorGridMarkdown(visibleCards, primaryDisplayWord, title)
    );
  };

  const renderCompareAuthorOptions = (buckets: AuthorBucket[]) => {
    const bible = buckets.filter((b) => b.volume === 'Bible');
    const bom = buckets.filter((b) => b.volume === 'Book of Mormon');
    const renderOpt = (b: AuthorBucket) => (
      <option key={b.id} value={b.id}>
        {b.name}
      </option>
    );
    if (bible.length > 0 && bom.length > 0) {
      return (
        <>
          <optgroup label={`Bible Authors (${bible.length})`}>{bible.map(renderOpt)}</optgroup>
          <optgroup label={`Book of Mormon Voices (${bom.length})`}>
            {bom.map(renderOpt)}
          </optgroup>
        </>
      );
    }
    return buckets.map(renderOpt);
  };

  const handleExportGridMarkdown = () => {
    if (visibleCards.length === 0) return;
    const md = formatAuthorGridMarkdown(visibleCards, primaryDisplayWord, title);
    downloadTextFile(
      `authors-${slugifyFilename(primaryDisplayWord, 'study')}.md`,
      md,
      'text/markdown;charset=utf-8'
    );
  };

  const handleExportGridCsv = () => {
    if (visibleCards.length === 0) return;
    const csv = formatAuthorGridCsv(visibleCards, primaryDisplayWord);
    downloadTextFile(
      `authors-${slugifyFilename(primaryDisplayWord, 'study')}.csv`,
      csv,
      'text/csv;charset=utf-8'
    );
  };

  if (scope === 'custom') {
    return (
      <div className="flex h-full w-full items-center justify-center bg-[#FAF7F2] px-4 py-8">
        <div className="max-w-md rounded-2xl border border-[#E6DEC8] bg-white p-7 text-center shadow-sm">
          <BookOpen className="mx-auto mb-3 h-8 w-8 text-[#B45309]" />
          <h2 className="font-serif-editorial text-xl font-semibold text-[#1F1C18]">
            Author Comparison Uses Scripture Collections
          </h2>
          <p className="mt-2 text-xs leading-relaxed text-[#6E655A]">
            Custom pasted or uploaded texts don&rsquo;t have verse-by-verse authorship metadata.
            Switch back to a scripture volume (New Testament, Old Testament, Entire Bible, or Book
            of Mormon) to compare authors side-by-side.
          </p>
          {onSwitchToScripture && (
            <button
              type="button"
              onClick={onSwitchToScripture}
              className="mt-4 rounded-xl bg-[#B45309] px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-[#92400E]"
            >
              Switch to New Testament Authors
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      className="h-full w-full overflow-y-auto bg-[#FAF7F2] px-4 py-5 sm:px-7"
      style={{
        backgroundImage:
          'radial-gradient(circle at 50% 0%, rgba(254, 243, 199, 0.35) 0%, rgba(250, 247, 242, 0.9) 55%)',
      }}
    >
      <div className="mx-auto max-w-6xl">
        {/* Header Summary */}
        <div className="mb-4 rounded-2xl border border-[#E6DEC8] bg-white/95 p-5 shadow-2xs">
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
            <div>
              <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#B45309]">
                <Sparkles className="h-3.5 w-3.5" />
                {title}
              </div>
              <h2 className="mt-1 font-serif-editorial text-2xl font-semibold text-[#1F1C18]">
                How authors connect{' '}
                <span className="rounded-lg bg-[#FEF3C7] px-2 py-0.5 text-[#92400E]">
                  {primaryDisplayWord}
                </span>
              </h2>
              <p className="mt-1 text-xs text-[#6E655A]">
                {hasBom
                  ? 'Bible chapters follow traditional attributions (bible-authors.json); Book of Mormon spans reflect speaker/narrator tags. Click any companion word to read that author’s passages.'
                  : 'Bible chapters follow traditional attributions (bible-authors.json, including Psalms & Proverbs titles). Click any companion word to read that author’s passages.'}
              </p>
            </div>

            <div className="flex flex-wrap gap-1.5 md:max-w-sm md:justify-end">
              {compareStarters.map((s) => {
                const active =
                  focalWord.toLowerCase() === s.word ||
                  primaryDisplayWord.toLowerCase() === s.word;
                return (
                  <button
                    key={s.word}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onSelectWord(s.word)}
                    className={`rounded-full px-2.5 py-1 text-xs font-medium transition ${
                      active
                        ? 'bg-[#B45309] text-white shadow-xs'
                        : 'border border-[#E5DDD0] bg-[#FAF7F2] text-[#4A4238] hover:border-[#B45309]/50 hover:bg-[#FEF3C7]/60'
                    }`}
                  >
                    {s.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Toolbar */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#F1EAE0] pt-3 text-xs">
            <div className="flex flex-wrap items-center gap-2.5">
              {/* All Authors Grid vs Compare Two Authors */}
              <div className="flex rounded-lg border border-[#E5DDD0] bg-[#FAF7F2] p-0.5">
                <button
                  type="button"
                  aria-pressed={compareMode === 'grid'}
                  onClick={() => setCompareMode('grid')}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                    compareMode === 'grid'
                      ? 'bg-white text-[#92400E] shadow-2xs'
                      : 'text-[#6E655A] hover:text-[#1F1C18]'
                  }`}
                >
                  <LayoutGrid className="h-3 w-3" />
                  All Authors
                </button>
                <button
                  type="button"
                  aria-pressed={compareMode === 'divisions'}
                  onClick={() => setCompareMode('divisions')}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                    compareMode === 'divisions'
                      ? 'bg-white text-[#92400E] shadow-2xs'
                      : 'text-[#6E655A] hover:text-[#1F1C18]'
                  }`}
                >
                  <Layers className="h-3 w-3" />
                  {isCrossVolumeScope ? 'By Volume' : 'By Section'}
                </button>
                <button
                  type="button"
                  aria-pressed={compareMode === 'diff'}
                  onClick={() => setCompareMode('diff')}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                    compareMode === 'diff'
                      ? 'bg-white text-[#92400E] shadow-2xs'
                      : 'text-[#6E655A] hover:text-[#1F1C18]'
                  }`}
                >
                  <GitCompare className="h-3 w-3" />
                  Compare Two
                </button>
              </div>

              <span className="text-[#6E655A]">
                {compareMode === 'grid' ? (
                  <>
                    Showing <strong className="text-[#1F1C18]">{visibleCards.length}</strong> of{' '}
                    <strong className="text-[#1F1C18]">{authorCards.length}</strong> authors
                    {excludedSmallCount > 0 && (
                      <span className="text-[#9E9384]">
                        {' '}
                        ({excludedSmallCount} &lt; {minAuthorWords.toLocaleString()} wds hidden)
                      </span>
                    )}
                  </>
                ) : compareMode === 'divisions' ? (
                  <span className="text-[#9E9384]">
                    Comparing {visibleCards.length} scripture{' '}
                    {isCrossVolumeScope
                      ? visibleCards.length === 1
                        ? 'volume'
                        : 'volumes'
                      : visibleCards.length === 1
                        ? 'division'
                        : 'divisions'}
                  </span>
                ) : (
                  <span className="text-[#9E9384]">Side-by-side author diff</span>
                )}
                {isComparing && (
                  <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-[#FEF3C7] px-2 py-0.5 text-[10px] font-semibold text-[#92400E]">
                    Updating…
                  </span>
                )}
              </span>

              {hasBom && bomAuthors && (
                <div className="flex rounded-lg border border-[#E5DDD0] bg-[#FAF7F2] p-0.5">
                  <button
                    type="button"
                    aria-pressed={bomAuthorMode === 'speakers'}
                    onClick={() => onChangeBomAuthorMode('speakers')}
                    className={`rounded-md px-2 py-1 text-[11px] font-semibold transition ${
                      bomAuthorMode === 'speakers'
                        ? 'bg-white text-[#92400E] shadow-2xs'
                        : 'text-[#6E655A] hover:text-[#1F1C18]'
                    }`}
                  >
                    Speakers & Voices
                  </button>
                  <button
                    type="button"
                    aria-pressed={bomAuthorMode === 'plateWriters'}
                    onClick={() => onChangeBomAuthorMode('plateWriters')}
                    className={`rounded-md px-2 py-1 text-[11px] font-semibold transition ${
                      bomAuthorMode === 'plateWriters'
                        ? 'bg-white text-[#92400E] shadow-2xs'
                        : 'text-[#6E655A] hover:text-[#1F1C18]'
                    }`}
                  >
                    Plate Writers
                  </button>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {compareMode !== 'divisions' && (
                <label className="flex items-center gap-1.5 text-[#4A4238]">
                  <span className="text-[11px] font-medium text-[#7A6F61]">Min text:</span>
                  <select
                    ref={minAuthorSelectRef}
                    aria-label="Minimum author word count"
                    value={minAuthorWords}
                    onChange={(e) => setMinAuthorWords(Number(e.target.value))}
                    className="rounded-lg border border-[#DFD6C7] bg-white px-2 py-1 text-[11px] font-semibold text-[#1F1C18] focus:border-[#B45309] focus:outline-none"
                  >
                    {MIN_WORD_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              {(compareMode === 'grid' || compareMode === 'divisions') && (
                <>
                  <div className="relative">
                    <Search className="pointer-events-none absolute top-1/2 left-2 h-3 w-3 -translate-y-1/2 text-[#9E9384]" />
                    <input
                      ref={authorSearchRef}
                      type="text"
                      aria-label="Find author"
                      value={authorSearch}
                      onChange={(e) => setAuthorSearch(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape' && authorSearch) {
                          e.preventDefault();
                          e.stopPropagation();
                          setAuthorSearch('');
                        }
                      }}
                      placeholder="Find author..."
                      className="w-36 rounded-lg border border-[#DFD6C7] bg-white py-1 pr-6 pl-6 text-[11px] text-[#1F1C18] placeholder-[#9E9384] focus:border-[#B45309] focus:outline-none"
                    />
                    {authorSearch && (
                      <button
                        type="button"
                        aria-label="Clear author search"
                        onClick={() => {
                          setAuthorSearch('');
                          authorSearchRef.current?.focus();
                        }}
                        className="absolute top-1/2 right-1.5 -translate-y-1/2 rounded-full p-0.5 text-[#8E8273] hover:text-[#1F1C18]"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </div>

                  {compareMode === 'grid' && (
                    <label className="flex cursor-pointer items-center gap-1.5 text-[#4A4238]">
                      <input
                        type="checkbox"
                        checked={hideEmptyAuthors}
                        onChange={(e) => setHideEmptyAuthors(e.target.checked)}
                        className="h-3.5 w-3.5 rounded accent-[#B45309]"
                      />
                      <span>
                        Hide 0-match ({cardsWithMatchesCount}{' '}
                        {cardsWithMatchesCount === 1 ? 'match' : 'matches'})
                      </span>
                    </label>
                  )}

                  <div className="flex rounded-lg border border-[#E5DDD0] bg-[#FAF7F2] p-0.5">
                    {[
                      { id: 'canonical' as AuthorSortMode, label: 'Order' },
                      { id: 'count' as AuthorSortMode, label: 'Most Mentions' },
                      { id: 'rate' as AuthorSortMode, label: 'Highest Density' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={sortMode === opt.id}
                        onClick={() => setSortMode(opt.id)}
                        className={`rounded-md px-2 py-1 text-[11px] font-semibold transition ${
                          sortMode === opt.id
                            ? 'bg-white text-[#92400E] shadow-2xs'
                            : 'text-[#6E655A] hover:text-[#1F1C18]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  {visibleCards.length > 0 && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void handleCopyGridMarkdown()}
                        title="Copy comparison as Markdown"
                        aria-label="Copy comparison as Markdown"
                        className="inline-flex items-center gap-1 rounded-lg border border-[#DFD6C7] bg-white px-2 py-1 text-[11px] font-semibold text-[#4A4238] transition hover:border-[#B45309] hover:text-[#92400E]"
                      >
                        {copiedMode === 'grid' ? (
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
                        onClick={handleExportGridMarkdown}
                        title="Export comparison as Markdown"
                        aria-label="Export comparison as Markdown"
                        className="inline-flex items-center gap-1 rounded-lg border border-[#DFD6C7] bg-white px-2 py-1 text-[11px] font-semibold text-[#4A4238] transition hover:border-[#B45309] hover:text-[#92400E]"
                      >
                        <Download className="h-3 w-3" />
                        .md
                      </button>
                      <button
                        type="button"
                        onClick={handleExportGridCsv}
                        title="Export comparison table as CSV"
                        aria-label="Export comparison table as CSV"
                        className="inline-flex items-center gap-1 rounded-lg border border-[#DFD6C7] bg-white px-2 py-1 text-[11px] font-semibold text-[#4A4238] transition hover:border-[#B45309] hover:text-[#92400E]"
                      >
                        .csv
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>

        {/* Mode A: 2-Author Side-by-Side Diff */}
        {compareMode === 'diff' ? (
          diffResult ? (
            <div className="space-y-4">
              {/* Author A & B Picker + Quick Presets */}
              <div className="rounded-2xl border border-[#E5DDD0] bg-white p-4 shadow-2xs">
                <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <select
                      aria-label="Compare Author A"
                      value={diffResult.cardA.bucket.id}
                      onChange={(e) => {
                        const nextA = e.target.value;
                        const curB = diffResult.cardB.bucket.id;
                        updateDiffPair(nextA, nextA === curB ? diffResult.cardA.bucket.id : curB);
                      }}
                      className="rounded-xl border border-[#FCD34D] bg-[#FFFBEB] px-3 py-2 text-xs font-semibold text-[#78350F] focus:border-[#B45309] focus:outline-none"
                    >
                      {renderCompareAuthorOptions(activeBuckets)}
                    </select>

                    <button
                      type="button"
                      onClick={() =>
                        updateDiffPair(diffResult.cardB.bucket.id, diffResult.cardA.bucket.id)
                      }
                      title="Swap Author A and Author B"
                      aria-label="Swap Author A and Author B"
                      className="inline-flex items-center gap-1 rounded-lg border border-[#E5DDD0] bg-[#FAF7F2] px-2 py-1.5 text-[11px] font-bold text-[#7A6F61] transition hover:border-[#B45309] hover:text-[#92400E]"
                    >
                      <ArrowLeftRight className="h-3 w-3" />
                      vs.
                    </button>

                    <select
                      aria-label="Compare Author B"
                      value={diffResult.cardB.bucket.id}
                      onChange={(e) => {
                        const nextB = e.target.value;
                        const curA = diffResult.cardA.bucket.id;
                        updateDiffPair(nextB === curA ? diffResult.cardB.bucket.id : curA, nextB);
                      }}
                      className="rounded-xl border border-[#BFDBFE] bg-[#EFF6FF] px-3 py-2 text-xs font-semibold text-[#1E3A8A] focus:border-[#355C7D] focus:outline-none"
                    >
                      {renderCompareAuthorOptions(activeBuckets)}
                    </select>

                    <button
                      type="button"
                      onClick={() => void handleCopyDiffMarkdown()}
                      aria-label="Copy author diff as Markdown"
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#DFD6C7] bg-white px-3 py-2 text-xs font-semibold text-[#4A4238] transition hover:border-[#B45309] hover:text-[#92400E]"
                    >
                      {copiedMode === 'diff' ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-[#15803D]" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          Copy Diff
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={handleExportDiffMarkdown}
                      title="Download author diff as Markdown"
                      aria-label="Export author diff as Markdown"
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#DFD6C7] bg-white px-3 py-2 text-xs font-semibold text-[#4A4238] transition hover:border-[#B45309] hover:text-[#92400E]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Export Diff .md
                    </button>
                  </div>

                  {availableDiffPresets.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {availableDiffPresets.map((p) => {
                        const isPresetActive =
                          diffAuthorAId === p.idA && diffAuthorBId === p.idB;
                        return (
                          <button
                            key={p.label}
                            type="button"
                            aria-pressed={isPresetActive}
                            onClick={() => {
                              updateDiffPair(p.idA, p.idB);
                              if (p.word) onSelectWord(p.word);
                            }}
                            className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                              isPresetActive
                                ? 'border-[#B45309] bg-[#FEF3C7] text-[#92400E]'
                                : 'border-[#E5DDD0] bg-[#FAF7F2] text-[#4A4238] hover:border-[#B45309]/50'
                            }`}
                          >
                            {p.label}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Comparison summary metrics */}
                <div className="mt-3 grid grid-cols-1 gap-3 border-t border-[#F1EAE0] pt-3 text-xs sm:grid-cols-2">
                  <div className="flex items-center justify-between gap-2 rounded-xl bg-[#FFFBEB]/70 px-3 py-2">
                    <div>
                      <div className="font-semibold text-[#92400E]">{diffResult.cardA.bucket.name}</div>
                      <div className="text-[11px] text-[#7A6F61]">
                        “{primaryDisplayWord}” appears <strong>{diffResult.cardA.wordCount}×</strong> (
                        {diffResult.cardA.perThousandWords.toFixed(1)} / 1k wds)
                      </div>
                    </div>
                    {onExploreAuthorGraph && (
                      <button
                        type="button"
                        onClick={() => onExploreAuthorGraph(diffResult.cardA.bucket)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white px-2 py-1 text-[11px] font-semibold text-[#92400E] shadow-2xs transition hover:bg-[#FEF3C7]"
                      >
                        <Compass className="h-3 w-3" />
                        Explore Graph
                      </button>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-2 rounded-xl bg-[#EFF6FF]/70 px-3 py-2">
                    <div>
                      <div className="font-semibold text-[#1E3A8A]">{diffResult.cardB.bucket.name}</div>
                      <div className="text-[11px] text-[#7A6F61]">
                        “{primaryDisplayWord}” appears <strong>{diffResult.cardB.wordCount}×</strong> (
                        {diffResult.cardB.perThousandWords.toFixed(1)} / 1k wds)
                      </div>
                    </div>
                    {onExploreAuthorGraph && (
                      <button
                        type="button"
                        onClick={() => onExploreAuthorGraph(diffResult.cardB.bucket)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white px-2 py-1 text-[11px] font-semibold text-[#1E3A8A] shadow-2xs transition hover:bg-[#DBEAFE]"
                      >
                        <Compass className="h-3 w-3" />
                        Explore Graph
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* 3-Column Diff Breakdown */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                {/* Unique to Author A */}
                <section className="rounded-2xl border border-[#FDE68A] bg-white p-4 shadow-2xs">
                  <h3 className="font-serif-editorial text-lg font-semibold text-[#92400E]">
                    Unique to {diffResult.cardA.bucket.name}
                  </h3>
                  <p className="mb-3 text-[11px] text-[#7A6F61]">
                    Companions near “{primaryDisplayWord}” not paired with it in{' '}
                    {diffResult.cardB.bucket.name}
                  </p>
                  {diffResult.uniqueA.length === 0 ? (
                    <p className="text-xs text-[#8E8273]">No unique companions found.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {diffResult.uniqueA.map((item) => (
                        <button
                          key={item.word}
                          type="button"
                          onClick={() =>
                            onInspectAuthorPair(
                              diffResult.cardA.bucket,
                              diffResult.cardA.resolvedFocalWord,
                              item.word
                            )
                          }
                          className="group flex w-full items-center justify-between rounded-xl bg-[#FFFBEB]/65 px-3 py-2 text-left text-xs transition hover:bg-[#FEF3C7]"
                        >
                          <span className="font-semibold text-[#1F1C18]">
                            {item.displayWord}
                          </span>
                          <span className="text-[11px] text-[#6E655A]">
                            {item.cooccurrenceCount}× · avg {item.avgDistance.toFixed(1)}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </section>

                {/* Shared Between Both */}
                <section className="rounded-2xl border border-[#E5DDD0] bg-white p-4 shadow-2xs">
                  <h3 className="font-serif-editorial text-lg font-semibold text-[#1F1C18]">
                    Shared Themes ({diffResult.shared.length})
                  </h3>
                  <p className="mb-3 text-[11px] text-[#7A6F61]">
                    Companion words emphasized by both authors (click left or right to read)
                  </p>
                  {diffResult.shared.length === 0 ? (
                    <p className="text-xs text-[#8E8273]">No overlapping top companions.</p>
                  ) : (
                    <div className="space-y-2">
                      {diffResult.shared.map(({ word, displayWord, a, b }) => (
                        <div
                          key={word}
                          className="rounded-xl border border-[#EFE8DC] bg-[#FCF9F4] p-2.5"
                        >
                          <div className="mb-1.5 text-center text-xs font-bold text-[#1F1C18]">
                            {displayWord}
                          </div>
                          <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                            <button
                              type="button"
                              aria-label={`Read ${diffResult.cardA.bucket.name} passages pairing ${primaryDisplayWord} and ${displayWord}`}
                              onClick={() =>
                                onInspectAuthorPair(
                                  diffResult.cardA.bucket,
                                  diffResult.cardA.resolvedFocalWord,
                                  word
                                )
                              }
                              className="rounded-lg bg-[#FEF3C7]/70 px-2 py-1 text-left font-medium text-[#78350F] hover:bg-[#FDE68A]"
                            >
                              {a.cooccurrenceCount}× · {a.avgDistance.toFixed(1)} wds
                            </button>
                            <button
                              type="button"
                              aria-label={`Read ${diffResult.cardB.bucket.name} passages pairing ${primaryDisplayWord} and ${displayWord}`}
                              onClick={() =>
                                onInspectAuthorPair(
                                  diffResult.cardB.bucket,
                                  diffResult.cardB.resolvedFocalWord,
                                  word
                                )
                              }
                              className="rounded-lg bg-[#DBEAFE]/70 px-2 py-1 text-right font-medium text-[#1E3A8A] hover:bg-[#BFDBFE]"
                            >
                              {b.cooccurrenceCount}× · {b.avgDistance.toFixed(1)} wds
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                {/* Unique to Author B */}
                <section className="rounded-2xl border border-[#BFDBFE] bg-white p-4 shadow-2xs">
                  <h3 className="font-serif-editorial text-lg font-semibold text-[#1E3A8A]">
                    Unique to {diffResult.cardB.bucket.name}
                  </h3>
                  <p className="mb-3 text-[11px] text-[#7A6F61]">
                    Companions near “{primaryDisplayWord}” not paired with it in{' '}
                    {diffResult.cardA.bucket.name}
                  </p>
                  {diffResult.uniqueB.length === 0 ? (
                    <p className="text-xs text-[#8E8273]">No unique companions found.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {diffResult.uniqueB.map((item) => (
                        <button
                          key={item.word}
                          type="button"
                          onClick={() =>
                            onInspectAuthorPair(
                              diffResult.cardB.bucket,
                              diffResult.cardB.resolvedFocalWord,
                              item.word
                            )
                          }
                          className="group flex w-full items-center justify-between rounded-xl bg-[#EFF6FF]/65 px-3 py-2 text-left text-xs transition hover:bg-[#DBEAFE]"
                        >
                          <span className="font-semibold text-[#1F1C18]">
                            {item.displayWord}
                          </span>
                          <span className="text-[11px] text-[#6E655A]">
                            {item.cooccurrenceCount}× · avg {item.avgDistance.toFixed(1)}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            </div>
          ) : (
            <div className="space-y-3 rounded-2xl border border-[#E6DEC8] bg-white p-8 text-center text-sm text-[#6E655A]">
              <p>
                {isComparing
                  ? 'Analyzing authors across scripture…'
                  : 'Select a scripture collection with at least 2 authors above the minimum word threshold to compare side-by-side.'}
              </p>
              {!isComparing && excludedSmallCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setMinAuthorWords(0);
                    requestAnimationFrame(() => minAuthorSelectRef.current?.focus());
                  }}
                  className="rounded-lg border border-[#DFD6C7] bg-[#FAF7F2] px-3 py-1.5 text-xs font-semibold text-[#92400E] hover:border-[#B45309] hover:bg-[#FEF3C7]"
                >
                  Include all text lengths
                </button>
              )}
            </div>
          )
        ) : visibleCards.length === 0 ? (
          /* Mode B: All Authors Grid */
          <div className="rounded-2xl border border-[#E6DEC8] bg-white p-8 text-center text-sm text-[#6E655A]">
            {isComparing ? (
              'Analyzing authors across scripture…'
            ) : (
              <div className="space-y-3">
                <p>
                  {normalizedAuthorSearch
                    ? `No visible authors match “${authorSearch.trim()}”${
                        hiddenMatchedZeroCount > 0
                          ? ` (${hiddenMatchedZeroCount} matched author${hiddenMatchedZeroCount === 1 ? '' : 's'} have 0 mentions of “${primaryDisplayWord}”)`
                          : ''
                      }${
                        hiddenMatchedSmallBuckets.length > 0
                          ? ` (${hiddenMatchedSmallBuckets.length} under ${minAuthorWords.toLocaleString()} words)`
                          : ''
                      }.`
                    : `“${primaryDisplayWord}” does not appear in any of the authors shown under current filters.`}
                </p>
                {(() => {
                  const canShowZero =
                    compareMode === 'grid' &&
                    hideEmptyAuthors &&
                    (normalizedAuthorSearch ? hiddenMatchedZeroCount > 0 : authorCards.length > 0);
                  const canIncludeSmall =
                    compareMode === 'grid' &&
                    (normalizedAuthorSearch
                      ? hiddenMatchedSmallBuckets.length > 0
                      : excludedSmallCount > 0);
                  if (!canShowZero && !canIncludeSmall && !normalizedAuthorSearch) return null;
                  return (
                    <div className="flex flex-wrap justify-center gap-2">
                      {canShowZero && (
                        <button
                          type="button"
                          onClick={() => {
                            setHideEmptyAuthors(false);
                            requestAnimationFrame(() => authorSearchRef.current?.focus());
                          }}
                          className="rounded-lg border border-[#DFD6C7] bg-[#FAF7F2] px-3 py-1.5 text-xs font-semibold text-[#92400E] hover:border-[#B45309] hover:bg-[#FEF3C7]"
                        >
                          Show 0-match authors
                        </button>
                      )}
                      {canIncludeSmall && (
                        <button
                          type="button"
                          onClick={() => {
                            setMinAuthorWords(0);
                            requestAnimationFrame(() => authorSearchRef.current?.focus());
                          }}
                          className="rounded-lg border border-[#DFD6C7] bg-[#FAF7F2] px-3 py-1.5 text-xs font-semibold text-[#92400E] hover:border-[#B45309] hover:bg-[#FEF3C7]"
                        >
                          Include all text lengths
                        </button>
                      )}
                      {normalizedAuthorSearch && (
                        <button
                          type="button"
                          onClick={() => {
                            setAuthorSearch('');
                            authorSearchRef.current?.focus();
                          }}
                          className="rounded-lg border border-[#DFD6C7] bg-white px-3 py-1.5 text-xs font-semibold text-[#4A4238] hover:border-[#B45309]"
                        >
                          Clear search
                        </button>
                      )}
                    </div>
                  );
                })()}
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            {normalizedAuthorSearch && hiddenMatchedSmallBuckets.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-3.5 py-2 text-xs text-[#78350F]">
                <span>
                  Also matching below {minAuthorWords.toLocaleString()} words:{' '}
                  <strong>
                    {hiddenMatchedSmallBuckets
                      .slice(0, 3)
                      .map((b) => `${b.name} (${b.wordCountEstimate.toLocaleString()} wds)`)
                      .join(', ')}
                    {hiddenMatchedSmallBuckets.length > 3
                      ? `, +${hiddenMatchedSmallBuckets.length - 3} more`
                      : ''}
                  </strong>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setMinAuthorWords(0);
                    requestAnimationFrame(() => authorSearchRef.current?.focus());
                  }}
                  className="rounded-md bg-white px-2.5 py-1 text-[11px] font-semibold text-[#92400E] shadow-2xs hover:bg-[#FEF3C7]"
                >
                  Show all text lengths
                </button>
              </div>
            )}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {visibleCards.map((card) => {
              const topSeven = card.related.slice(0, 7);
              const maxScore = topSeven.length > 0 ? topSeven[0].score : 1;

              return (
                <section
                  key={card.bucket.id}
                  className="flex flex-col rounded-2xl border border-[#E5DDD0] bg-white p-4 shadow-2xs transition hover:border-[#D4C6AE]"
                >
                  <div className="mb-3 flex items-start justify-between gap-2 border-b border-[#F1EAE0] pb-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <h3 className="truncate font-serif-editorial text-lg font-semibold text-[#1F1C18]">
                          {card.bucket.name}
                        </h3>
                        {scope === 'bible-bom' && (
                          <span
                            className={`shrink-0 rounded-full px-1.5 py-0.2 text-[9px] font-semibold ${
                              card.bucket.volume === 'Bible'
                                ? 'bg-[#F3ECE0] text-[#78350F]'
                                : 'bg-[#E0F2FE] text-[#0369A1]'
                            }`}
                          >
                            {card.bucket.volume === 'Bible' ? 'Bible' : 'BoM'}
                          </span>
                        )}
                      </div>
                      <p className="truncate text-[11px] text-[#847869]">
                        {card.bucket.subtitle}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="rounded-lg bg-[#FAF5EC] px-2 py-0.5 text-xs font-bold text-[#92400E]">
                        {card.wordCount}×
                      </div>
                      <div className="mt-0.5 text-[10px] text-[#9E9384]">
                        {card.perThousandWords.toFixed(1)} / 1k wds
                      </div>
                    </div>
                  </div>

                  {topSeven.length === 0 ? (
                    <div className="flex flex-1 flex-col items-center justify-center py-8 text-center text-xs text-[#8E8273]">
                      <BookOpen className="mb-2 h-5 w-5 text-[#CFC4B2]" />
                      {card.wordCount === 0
                        ? `“${primaryDisplayWord}” does not appear in ${card.bucket.name}.`
                        : 'No co-occurring words meet current filters.'}
                    </div>
                  ) : (
                    <div className="flex-1 space-y-2">
                      {topSeven.map((item) => {
                        const pct = Math.max(10, Math.round((item.score / maxScore) * 100));
                        const isDistinctive =
                          (companionGroupCounts.get(item.word) ?? 0) <= distinctiveCutoff;

                        return (
                          <button
                            key={item.word}
                            type="button"
                            onClick={() =>
                              onInspectAuthorPair(card.bucket, card.resolvedFocalWord, item.word)
                            }
                            className="group w-full rounded-xl border border-transparent bg-[#FCF9F4] px-2.5 py-2 text-left transition hover:border-[#B45309]/40 hover:bg-[#FEF3C7]/35"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5">
                                <span className="text-xs font-semibold text-[#1F1C18] group-hover:text-[#92400E]">
                                  {item.displayWord}
                                </span>
                                {isDistinctive && (
                                  <span
                                    title="Distinctive emphasis for this author"
                                    className="rounded-full bg-[#E0F2FE] px-1.5 py-0.2 text-[9px] font-semibold text-[#0369A1]"
                                  >
                                    Distinctive
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-1.5 text-[11px] text-[#6E655A]">
                                <span>avg {item.avgDistance.toFixed(1)}</span>
                                <span className="font-semibold text-[#4A4238]">
                                  {item.cooccurrenceCount}×
                                </span>
                                <ArrowRight className="h-3 w-3 text-[#C5B8A5] transition group-hover:translate-x-0.5 group-hover:text-[#B45309]" />
                              </div>
                            </div>
                            <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[#EFE7DA]">
                              <div
                                className="h-full rounded-full bg-gradient-to-r from-[#D97706] to-[#B45309]"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <div className="mt-3 flex items-center justify-between gap-2 border-t border-[#F4EFE6] pt-2.5 text-[11px] text-[#8E8273]">
                    <span>{card.totalRawTokens.toLocaleString()} words</span>
                    {onExploreAuthorGraph && compareMode === 'grid' ? (
                      <button
                        type="button"
                        onClick={() => onExploreAuthorGraph(card.bucket)}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#FAF5EC] px-2 py-1 text-[11px] font-semibold text-[#92400E] transition hover:bg-[#FEF3C7]"
                      >
                        <Compass className="h-3 w-3" />
                        Explore Graph
                      </button>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[#92400E]">
                        <Compass className="h-3 w-3" />
                        Click word to read passages
                      </span>
                    )}
                  </div>
                </section>
              );
            })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
