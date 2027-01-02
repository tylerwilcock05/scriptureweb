import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  ChevronRight,
  FileText,
  Filter,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import {
  BOM_BOOK_NAMES,
  CROSS_BOOK_STUDY_SETS,
  GUIDED_PASSAGE_LENSES,
  NT_BOOK_NAMES,
  OT_BOOK_NAMES,
  parseBooksScope,
  THEMATIC_STARTER_GROUPS,
  type AuthorBucket,
} from '../analysis/corpusLoader';
import { normalizeToken } from '../analysis/proximityEngine';
import type {
  AnalysisSettings,
  ScoringMethod,
  ScopePreset,
  ViewMode,
  WordEntry,
} from '../types/corpus';

interface ControlsSidebarProps {
  scope: ScopePreset;
  customTitle: string;
  isLoadingVolume?: boolean;
  authorOptions: AuthorBucket[];
  selectedAuthorId: string | null;
  onChangeSelectedAuthor: (authorId: string | null) => void;
  onChangeScope: (scope: ScopePreset, suggestedWord?: string) => void;
  onOpenCustomModal: () => void;
  settings: AnalysisSettings;
  onUpdateSettings: (patch: Partial<AnalysisSettings>) => void;
  hasCustomSettings?: boolean;
  onResetSettings?: () => void;
  viewMode: ViewMode;
  maxGraphNodes: number;
  onChangeMaxGraphNodes: (val: number) => void;
  includeCrossLinks: boolean;
  onToggleCrossLinks: (val: boolean) => void;
  suggestedWords: WordEntry[];
  availableWords?: Set<string>;
  focalWord: string;
  onSelectSuggestedWord: (word: string) => void;
  corpusStats: {
    segmentCount: number;
    vocabCount: number;
    totalTokens: number;
  };
}

const SCORING_OPTIONS: Array<{
  id: ScoringMethod;
  label: string;
  description: string;
}> = [
  {
    id: 'distance-weighted',
    label: 'Closeness Weighted',
    description: 'Words right next to each other score higher than distant ones.',
  },
  {
    id: 'pmi',
    label: 'Distinctive Affinity',
    description: 'Highlights pairs that uniquely belong together rather than common words.',
  },
  {
    id: 'cooccurrence',
    label: 'Co-occurrence Count',
    description: 'Ranks by how many total times two words appear within the window.',
  },
];

export const ControlsSidebar: React.FC<ControlsSidebarProps> = ({
  scope,
  customTitle,
  isLoadingVolume = false,
  authorOptions,
  selectedAuthorId,
  onChangeSelectedAuthor,
  onChangeScope,
  onOpenCustomModal,
  settings,
  onUpdateSettings,
  hasCustomSettings = false,
  onResetSettings,
  viewMode,
  maxGraphNodes,
  onChangeMaxGraphNodes,
  includeCrossLinks,
  onToggleCrossLinks,
  suggestedWords,
  availableWords,
  focalWord,
  onSelectSuggestedWord,
  corpusStats,
}) => {
  const [excludeInput, setExcludeInput] = useState('');
  const excludeInputRef = useRef<HTMLInputElement>(null);
  const multiBookToggleRef = useRef<HTMLButtonElement>(null);
  const windowSizeSliderRef = useRef<HTMLInputElement>(null);
  const [showGuidedThemes, setShowGuidedThemes] = useState(true);
  const [showMultiBookPicker, setShowMultiBookPicker] = useState(false);
  const [multiBooksSelected, setMultiBooksSelected] = useState<string[]>(() =>
    parseBooksScope(scope)
  );
  const [activeThemeGroupId, setActiveThemeGroupId] = useState<string>(
    THEMATIC_STARTER_GROUPS[0].id
  );

  useEffect(() => {
    if (scope.startsWith('books:')) {
      setMultiBooksSelected(parseBooksScope(scope));
    }
  }, [scope]);

  const toggleMultiBook = (bookName: string) => {
    setMultiBooksSelected((prev) =>
      prev.includes(bookName) ? prev.filter((b) => b !== bookName) : [...prev, bookName]
    );
  };

  const handleAddExcludeWord = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = normalizeToken(excludeInput);
    if (!cleaned) return;
    if (!settings.customStopwords.includes(cleaned)) {
      onUpdateSettings({
        customStopwords: [...settings.customStopwords, cleaned],
      });
    }
    setExcludeInput('');
    excludeInputRef.current?.focus();
  };

  const handleRemoveExcludeWord = (word: string) => {
    onUpdateSettings({
      customStopwords: settings.customStopwords.filter((w) => w !== word),
    });
    excludeInputRef.current?.focus();
  };

  const activeThemeGroup =
    THEMATIC_STARTER_GROUPS.find((g) => g.id === activeThemeGroupId) ??
    THEMATIC_STARTER_GROUPS[0];

  return (
    <aside className="flex h-full w-full flex-col overflow-y-auto border-r border-[#E6DEC8] bg-[#FDFBF7] px-4 py-4">
      {/* Corpus / Scope Section */}
      <section className="mb-5">
        <div className="mb-2 flex items-center justify-between">
          <label className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#7A6F61]">
            <BookOpen className="h-3.5 w-3.5 text-[#B45309]" />
            Text Source
          </label>
          <span className="text-[11px] text-[#8E8273]">
            {isLoadingVolume
              ? 'Loading…'
              : `${corpusStats.segmentCount.toLocaleString()} ${scope === 'custom' ? 'sections' : 'verses'}`}
          </span>
        </div>

        {/* One-click Volume Switcher */}
        <div className="mb-2 grid grid-cols-2 gap-1.5">
          {[
            { id: 'all' as ScopePreset, label: 'New Testament' },
            { id: 'bible' as ScopePreset, label: 'Entire Bible' },
            { id: 'bom' as ScopePreset, label: 'Book of Mormon' },
            { id: 'bible-bom' as ScopePreset, label: 'Bible + BoM' },
          ].map((vol) => {
            const active = scope === vol.id;
            return (
              <button
                key={vol.id}
                type="button"
                aria-pressed={active}
                onClick={() => onChangeScope(vol.id)}
                className={`rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition ${
                  active
                    ? 'border-[#B45309] bg-[#FEF3C7]/70 text-[#92400E] shadow-2xs'
                    : 'border-[#E5DDD0] bg-white text-[#4A4238] hover:border-[#CBBFA9] hover:bg-[#FAF6EE]'
                }`}
              >
                {vol.label}
              </button>
            );
          })}
        </div>

        <select
          aria-label="Scripture scope"
          value={scope}
          onChange={(e) => {
            const val = e.target.value as ScopePreset;
            const lens = val.startsWith('lens:')
              ? GUIDED_PASSAGE_LENSES.find((l) => l.id === val.slice(5))
              : undefined;
            onChangeScope(val, lens?.suggestedWord);
          }}
          className="w-full rounded-xl border border-[#DFD6C7] bg-white px-3 py-2 text-sm font-medium text-[#1F1C18] shadow-2xs transition focus:border-[#B45309] focus:outline-none"
        >
          <optgroup label="Scripture Volumes">
            <option value="all">New Testament (27 Books)</option>
            <option value="bible">Entire Bible — OT & NT (66 Books)</option>
            <option value="ot">Old Testament (39 Books)</option>
            <option value="bom">Book of Mormon (15 Books)</option>
            <option value="bible-bom">Entire Bible + Book of Mormon (81 Books)</option>
          </optgroup>
          <optgroup label="New Testament Divisions">
            <option value="gospels">The Gospels (Matthew – John)</option>
            <option value="acts">Acts of the Apostles</option>
            <option value="pauline">Pauline Epistles (Romans – Philemon)</option>
            <option value="general">General Epistles & Revelation</option>
          </optgroup>
          <optgroup label="Guided Passage Studies">
            {GUIDED_PASSAGE_LENSES.map((lens) => (
              <option key={lens.id} value={`lens:${lens.id}`}>
                {lens.label}
              </option>
            ))}
          </optgroup>
          <optgroup label="New Testament Books">
            {NT_BOOK_NAMES.map((name) => (
              <option key={name} value={`book:${name}`}>
                {name}
              </option>
            ))}
          </optgroup>
          <optgroup label="Old Testament Books">
            {OT_BOOK_NAMES.map((name) => (
              <option key={name} value={`book:${name}`}>
                {name}
              </option>
            ))}
          </optgroup>
          <optgroup label="Book of Mormon Books">
            {BOM_BOOK_NAMES.map((name) => (
              <option key={name} value={`book:${name}`}>
                {name}
              </option>
            ))}
          </optgroup>
          {scope.startsWith('books:') && (() => {
            const combinedBooks = parseBooksScope(scope);
            return (
              <optgroup label="Custom Book Combination">
                <option value={scope}>
                  Combined ({combinedBooks.length}{' '}
                  {combinedBooks.length === 1 ? 'book' : 'books'}):{' '}
                  {combinedBooks.slice(0, 2).join(', ')}
                  {combinedBooks.length > 2 ? '…' : ''}
                </option>
              </optgroup>
            );
          })()}
          {scope === 'custom' && (
            <optgroup label="Your Text">
              <option value="custom">Custom: {customTitle}</option>
            </optgroup>
          )}
        </select>

        {/* Multi-Book Cross-Scripture Combination Picker */}
        <div className="mt-2">
          <button
            ref={multiBookToggleRef}
            type="button"
            aria-expanded={showMultiBookPicker}
            onClick={() => setShowMultiBookPicker((v) => !v)}
            className="flex w-full items-center justify-between rounded-lg border border-[#E6DEC8] bg-white/80 px-2.5 py-1.5 text-[11px] font-semibold text-[#5C5347] transition hover:border-[#B45309]/50 hover:text-[#92400E]"
          >
            <span className="flex items-center gap-1.5">
              <span>Combine Multiple Books</span>
              {scope.startsWith('books:') && (
                <span className="rounded-full bg-[#FEF3C7] px-1.5 py-0.2 text-[10px] font-bold text-[#92400E]">
                  {parseBooksScope(scope).length}
                </span>
              )}
            </span>
            {showMultiBookPicker ? (
              <ChevronDown className="h-3.5 w-3.5" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5" />
            )}
          </button>

          {showMultiBookPicker && (
            <div
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  e.stopPropagation();
                  setShowMultiBookPicker(false);
                  multiBookToggleRef.current?.focus();
                }
              }}
              className="mt-1.5 rounded-xl border border-[#E5DDD0] bg-white p-2.5 shadow-xs"
            >
              <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#8E8273]">
                Quick Cross-Book Sets
              </div>
              <div className="mb-2 flex flex-wrap gap-1">
                {CROSS_BOOK_STUDY_SETS.map((set) => {
                  const targetScope = `books:${set.books.join(',')}` as ScopePreset;
                  const active = scope === targetScope;
                  return (
                    <button
                      key={set.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        setMultiBooksSelected(set.books);
                        onChangeScope(targetScope, set.suggestedWord);
                      }}
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold transition ${
                        active
                          ? 'bg-[#B45309] text-white'
                          : 'border border-[#E5DDD0] bg-[#FAF7F2] text-[#4A4238] hover:border-[#B45309]/50'
                      }`}
                    >
                      {set.label}
                    </button>
                  );
                })}
              </div>

              <div className="max-h-36 space-y-1 overflow-y-auto rounded-lg border border-[#F1EAE0] bg-[#FCF9F4] p-2">
                {[
                  { label: 'Old Testament', list: OT_BOOK_NAMES },
                  { label: 'New Testament', list: NT_BOOK_NAMES },
                  { label: 'Book of Mormon', list: BOM_BOOK_NAMES },
                ].map((grp) => (
                  <div key={grp.label}>
                    <div className="mt-1 mb-0.5 text-[9px] font-bold uppercase tracking-wider text-[#9E9384]">
                      {grp.label}
                    </div>
                    <div className="grid grid-cols-2 gap-0.5">
                      {grp.list.map((bName) => (
                        <label
                          key={bName}
                          className="flex cursor-pointer items-center gap-1 text-[10px] text-[#3B342C]"
                        >
                          <input
                            type="checkbox"
                            checked={multiBooksSelected.includes(bName)}
                            onChange={() => toggleMultiBook(bName)}
                            className="h-3 w-3 rounded accent-[#B45309]"
                          />
                          <span className="truncate">{bName}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-2 flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={multiBooksSelected.length === 0}
                  onClick={() =>
                    onChangeScope(`books:${multiBooksSelected.join(',')}` as ScopePreset)
                  }
                  className="flex-1 rounded-lg bg-[#B45309] px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-[#92400E] disabled:opacity-45"
                >
                  Study {multiBooksSelected.length}{' '}
                  {multiBooksSelected.length === 1 ? 'Book' : 'Books'}
                </button>
                {multiBooksSelected.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setMultiBooksSelected([]);
                      multiBookToggleRef.current?.focus();
                    }}
                    className="rounded-lg border border-[#DFD6C7] bg-white px-2 py-1 text-[11px] font-medium text-[#6E655A] transition hover:border-[#B45309] hover:text-[#92400E]"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Author / Speaker Filter across the whole app */}
        {scope !== 'custom' && authorOptions.length > 1 && (
          <div className="mt-2">
            <label className="mb-1 block text-[11px] font-medium text-[#7A6F61]">
              Filter by Author / Speaker
            </label>
            <select
              aria-label="Filter by Author or Speaker"
              disabled={viewMode === 'compare'}
              value={selectedAuthorId ?? ''}
              onChange={(e) => onChangeSelectedAuthor(e.target.value || null)}
              className={`w-full rounded-xl border border-[#DFD6C7] bg-white px-3 py-1.5 text-xs font-medium text-[#1F1C18] shadow-2xs transition focus:border-[#B45309] focus:outline-none ${
                viewMode === 'compare' ? 'cursor-not-allowed opacity-55' : ''
              }`}
            >
              <option value="">All Authors in Selection ({authorOptions.length})</option>
              {(() => {
                const bibleAuthors = authorOptions.filter((a) => a.volume === 'Bible');
                const bomAuthors = authorOptions.filter((a) => a.volume === 'Book of Mormon');
                const renderAuthorOpt = (a: AuthorBucket) => (
                  <option key={a.id} value={a.id}>
                    {a.name} — {a.wordCountEstimate.toLocaleString()} wds
                  </option>
                );
                if (bibleAuthors.length > 0 && bomAuthors.length > 0) {
                  return (
                    <>
                      <optgroup label={`Bible Authors (${bibleAuthors.length})`}>
                        {bibleAuthors.map(renderAuthorOpt)}
                      </optgroup>
                      <optgroup label={`Book of Mormon Voices (${bomAuthors.length})`}>
                        {bomAuthors.map(renderAuthorOpt)}
                      </optgroup>
                    </>
                  );
                }
                return authorOptions.map(renderAuthorOpt);
              })()}
            </select>
            {viewMode === 'compare' && (
              <p className="mt-1 text-[10px] text-[#8E8273]">
                Applies in Graph, Bridge Words & Passages views.
              </p>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={onOpenCustomModal}
          className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-[#CBBFA9] bg-[#F8F3EA]/70 px-3 py-2 text-xs font-semibold text-[#5C5347] transition hover:border-[#B45309] hover:bg-[#FEF3C7]/40 hover:text-[#92400E]"
        >
          <FileText className="h-3.5 w-3.5" />
          {scope === 'custom' ? 'Edit or Upload Custom Text' : 'Paste or Upload Custom Text'}
        </button>

        <div className="mt-2 flex items-center justify-between px-1 text-[11px] text-[#8E8273]">
          <span>{corpusStats.vocabCount.toLocaleString()} unique words</span>
          <span>{corpusStats.totalTokens.toLocaleString()} content words</span>
        </div>
      </section>

      {/* Guided Spiritual Themes & Passages */}
      {scope !== 'custom' && (
        <section className="mb-5 border-t border-[#ECE4D7] pt-4">
          <button
            type="button"
            aria-expanded={showGuidedThemes}
            onClick={() => setShowGuidedThemes((v) => !v)}
            className="mb-2 flex w-full items-center justify-between text-xs font-semibold uppercase tracking-wider text-[#7A6F61] hover:text-[#1F1C18]"
          >
            <span className="flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-[#B45309]" />
              Guided Study Themes
            </span>
            {showGuidedThemes ? (
              <ChevronDown className="h-3.5 w-3.5" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5" />
            )}
          </button>

          {showGuidedThemes && (
            <div className="space-y-2.5">
              {/* Theme category selector */}
              <select
                value={activeThemeGroup.id}
                onChange={(e) => setActiveThemeGroupId(e.target.value)}
                aria-label="Study theme category"
                className="w-full rounded-lg border border-[#E5DDD0] bg-white px-2.5 py-1.5 text-xs font-medium text-[#2A241E] focus:border-[#B45309] focus:outline-none"
              >
                {THEMATIC_STARTER_GROUPS.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.title}
                  </option>
                ))}
              </select>

              <p className="text-[11px] leading-snug text-[#7A6F61]">
                {activeThemeGroup.description}
              </p>

              <div className="flex flex-wrap gap-1.5">
                {activeThemeGroup.words.map((item) => {
                  const isActive = viewMode !== 'global' && focalWord === item.word;
                  const isAvailable = !availableWords || availableWords.has(item.word);
                  return (
                    <button
                      key={item.word}
                      type="button"
                      disabled={!isAvailable}
                      aria-pressed={isActive}
                      title={
                        isAvailable
                          ? undefined
                          : `${item.label} does not appear in the current selection`
                      }
                      onClick={() => onSelectSuggestedWord(item.word)}
                      className={`rounded-full px-2.5 py-1 text-xs font-medium transition ${
                        !isAvailable
                          ? 'cursor-not-allowed border border-[#EFE8DC] bg-[#FBF9F5] text-[#B8AE9E]'
                          : isActive
                            ? 'bg-[#B45309] text-white shadow-xs'
                            : 'border border-[#E5DDD0] bg-white text-[#4A4238] hover:border-[#B45309]/50 hover:bg-[#FEF3C7]/50'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>

              {/* Quick passage lenses grouped by scripture volume */}
              <div className="pt-1">
                <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#9E9384]">
                  Quick Passage Lenses
                </div>
                <div className="space-y-2.5">
                  {[
                    { vol: 'nt' as const, heading: 'New Testament' },
                    { vol: 'ot' as const, heading: 'Old Testament' },
                    { vol: 'bom' as const, heading: 'Book of Mormon' },
                  ].map((section) => {
                    const groupLenses = GUIDED_PASSAGE_LENSES.filter(
                      (l) => l.volume === section.vol
                    );
                    if (groupLenses.length === 0) return null;
                    return (
                      <div key={section.vol}>
                        <div className="mb-1 text-[9px] font-bold uppercase tracking-wider text-[#A49888]">
                          {section.heading}
                        </div>
                        <div className="grid grid-cols-1 gap-1">
                          {groupLenses.map((lens) => {
                            const isActive = scope === `lens:${lens.id}`;
                            return (
                              <button
                                key={lens.id}
                                type="button"
                                aria-pressed={isActive}
                                onClick={() =>
                                  onChangeScope(
                                    isActive ? 'all' : `lens:${lens.id}`,
                                    isActive ? undefined : lens.suggestedWord
                                  )
                                }
                                className={`rounded-lg border px-2.5 py-1.5 text-left transition ${
                                  isActive
                                    ? 'border-[#B45309] bg-[#FEF3C7]/50'
                                    : 'border-[#EAE2D3] bg-white/80 hover:border-[#D4C6AE] hover:bg-white'
                                }`}
                              >
                                <div className="text-xs font-semibold text-[#2A241E]">
                                  {lens.label}
                                </div>
                                <div className="text-[10px] text-[#7A6F61]">{lens.subtitle}</div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Custom Text Top Words */}
      {scope === 'custom' && suggestedWords.length > 0 && (
        <section className="mb-5 border-t border-[#ECE4D7] pt-4">
          <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#7A6F61]">
            <Sparkles className="h-3.5 w-3.5 text-[#B45309]" />
            Top Words in Text
          </div>
          <div className="flex flex-wrap gap-1.5">
            {suggestedWords.map((entry) => {
              const isActive = viewMode === 'ego' && focalWord === entry.word;
              return (
                <button
                  key={entry.word}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => onSelectSuggestedWord(entry.word)}
                  className={`rounded-full px-2.5 py-1 text-xs font-medium transition ${
                    isActive
                      ? 'bg-[#B45309] text-white shadow-xs'
                      : 'border border-[#E5DDD0] bg-white text-[#4A4238] hover:border-[#B45309]/50 hover:bg-[#FEF3C7]/50'
                  }`}
                >
                  {entry.displayWord}
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Proximity Settings */}
      <section className="mb-5 border-t border-[#ECE4D7] pt-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#7A6F61]">
            <SlidersHorizontal className="h-3.5 w-3.5 text-[#B45309]" />
            Proximity Analysis
          </div>
          {hasCustomSettings && onResetSettings && (
            <button
              type="button"
              onClick={() => {
                onResetSettings();
                requestAnimationFrame(() => windowSizeSliderRef.current?.focus());
              }}
              title="Reset proximity and word filters to defaults"
              className="inline-flex items-center gap-1 rounded-lg border border-[#E5DDD0] bg-white px-2 py-0.5 text-[10px] font-semibold text-[#7A6F61] transition hover:border-[#B45309] hover:text-[#92400E]"
            >
              <RotateCcw className="h-2.5 w-2.5" />
              Reset
            </button>
          )}
        </div>

        {/* Window Size */}
        <div className="mb-4">
          <div className="mb-1 flex items-center justify-between text-xs">
            <span className="font-medium text-[#3B342C]">Word Distance Window</span>
            <span className="rounded-md bg-[#F3ECE0] px-2 py-0.5 font-semibold text-[#92400E]">
              ±{settings.windowSize} words
            </span>
          </div>
          <input
            ref={windowSizeSliderRef}
            type="range"
            aria-label="Word distance window"
            min={1}
            max={20}
            value={settings.windowSize}
            onChange={(e) => onUpdateSettings({ windowSize: Number(e.target.value) })}
            className="w-full accent-[#B45309]"
          />
          <p className="mt-1 text-[11px] leading-snug text-[#847869]">
            Words appearing within {settings.windowSize}{' '}
            {settings.windowSize === 1 ? 'word' : 'words'} of each other are linked.
          </p>
        </div>

        {/* Scoring Method */}
        <div className="mb-4">
          <div className="mb-1.5 text-xs font-medium text-[#3B342C]">Relatedness Formula</div>
          <div className="space-y-1.5">
            {SCORING_OPTIONS.map((opt) => {
              const selected = settings.scoringMethod === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onUpdateSettings({ scoringMethod: opt.id })}
                  className={`w-full rounded-xl border px-3 py-2 text-left transition ${
                    selected
                      ? 'border-[#B45309] bg-[#FEF3C7]/45 shadow-2xs'
                      : 'border-[#E6DEC8] bg-white hover:bg-[#FAF6EE]'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`text-xs font-semibold ${
                        selected ? 'text-[#92400E]' : 'text-[#2A241E]'
                      }`}
                    >
                      {opt.label}
                    </span>
                    <span
                      className={`h-2 w-2 rounded-full ${
                        selected ? 'bg-[#B45309]' : 'bg-[#DFD6C7]'
                      }`}
                    />
                  </div>
                  <p className="mt-0.5 text-[11px] leading-snug text-[#7A6F61]">
                    {opt.description}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Visible Graph Nodes */}
        {(viewMode === 'ego' || viewMode === 'global') && (
          <div className="mb-3">
            <div className="mb-1 flex items-center justify-between text-xs">
              <span className="font-medium text-[#3B342C]">
                {viewMode === 'ego' ? 'Related Words Shown' : 'Words in Thematic Map'}
              </span>
              <span className="rounded-md bg-[#F3ECE0] px-2 py-0.5 font-semibold text-[#5C5347]">
                {maxGraphNodes}
              </span>
            </div>
            <input
              type="range"
              aria-label={viewMode === 'ego' ? 'Related words shown' : 'Words in thematic map'}
              min={viewMode === 'ego' ? 8 : 20}
              max={viewMode === 'ego' ? 38 : 85}
              value={maxGraphNodes}
              onChange={(e) => onChangeMaxGraphNodes(Number(e.target.value))}
              className="w-full accent-[#B45309]"
            />
          </div>
        )}

        {viewMode === 'ego' && (
          <label className="flex cursor-pointer items-center justify-between rounded-lg py-1.5 text-xs text-[#3B342C]">
            <span>Show connections between neighbors</span>
            <input
              type="checkbox"
              checked={includeCrossLinks}
              onChange={(e) => onToggleCrossLinks(e.target.checked)}
              className="h-4 w-4 rounded accent-[#B45309]"
            />
          </label>
        )}
      </section>

      {/* Filtering & Cleanup */}
      <section className="border-t border-[#ECE4D7] pt-4">
        <div className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#7A6F61]">
          <Filter className="h-3.5 w-3.5 text-[#B45309]" />
          Word Filters
        </div>

        <div className="space-y-2">
          <label className="flex cursor-pointer items-center justify-between text-xs text-[#3B342C]">
            <span>Detect key phrases (Jesus Christ, Holy Ghost)</span>
            <input
              type="checkbox"
              checked={settings.groupKeyPhrases}
              onChange={(e) => onUpdateSettings({ groupKeyPhrases: e.target.checked })}
              className="h-4 w-4 rounded accent-[#B45309]"
            />
          </label>

          <label className="flex cursor-pointer items-center justify-between text-xs text-[#3B342C]">
            <span>Group word forms (love, loveth, loved)</span>
            <input
              type="checkbox"
              checked={settings.groupWordForms}
              onChange={(e) => onUpdateSettings({ groupWordForms: e.target.checked })}
              className="h-4 w-4 rounded accent-[#B45309]"
            />
          </label>

          <label className="flex cursor-pointer items-center justify-between text-xs text-[#3B342C]">
            <span>Unify KJV concepts (charity → love)</span>
            <input
              type="checkbox"
              checked={settings.groupKjvConcepts}
              onChange={(e) => onUpdateSettings({ groupKjvConcepts: e.target.checked })}
              className="h-4 w-4 rounded accent-[#B45309]"
            />
          </label>

          <label className="flex cursor-pointer items-center justify-between text-xs text-[#3B342C]">
            <span>Hide &ldquo;came to pass&rdquo; filler (&ldquo;pass&rdquo;)</span>
            <input
              type="checkbox"
              checked={settings.excludeNarrativePass}
              onChange={(e) => onUpdateSettings({ excludeNarrativePass: e.target.checked })}
              className="h-4 w-4 rounded accent-[#B45309]"
            />
          </label>

          <label className="flex cursor-pointer items-center justify-between text-xs text-[#3B342C]">
            <span>Keep within verse boundaries</span>
            <input
              type="checkbox"
              checked={settings.respectBoundaries}
              onChange={(e) => onUpdateSettings({ respectBoundaries: e.target.checked })}
              className="h-4 w-4 rounded accent-[#B45309]"
            />
          </label>

          <label className="flex cursor-pointer items-center justify-between text-xs text-[#3B342C]">
            <span>Hide common filler words (the, and...)</span>
            <input
              type="checkbox"
              checked={settings.excludeStopwords}
              onChange={(e) => onUpdateSettings({ excludeStopwords: e.target.checked })}
              className="h-4 w-4 rounded accent-[#B45309]"
            />
          </label>

          <label className="flex cursor-pointer items-center justify-between text-xs text-[#3B342C]">
            <span>Hide KJV pronouns/verbs (thee, unto...)</span>
            <input
              type="checkbox"
              checked={settings.excludeArchaicStopwords}
              onChange={(e) =>
                onUpdateSettings({ excludeArchaicStopwords: e.target.checked })
              }
              className="h-4 w-4 rounded accent-[#B45309]"
            />
          </label>

          {scope === 'bible-bom' && (
            <label
              className="flex cursor-pointer items-center justify-between text-xs text-[#3B342C]"
              title="Avoid double-counting Isaiah chapters quoted inside 2 Nephi, Mosiah, and 3 Nephi alongside Old Testament Isaiah"
            >
              <span>Skip BoM Isaiah duplicates in combined view</span>
              <input
                type="checkbox"
                checked={settings.deduplicateBomIsaiah}
                onChange={(e) =>
                  onUpdateSettings({ deduplicateBomIsaiah: e.target.checked })
                }
                className="h-4 w-4 rounded accent-[#B45309]"
              />
            </label>
          )}
        </div>

        {/* Minimum Word Frequency */}
        <div className="mt-3">
          <div className="mb-1 flex items-center justify-between text-xs">
            <span className="font-medium text-[#3B342C]">Min. Word Appearances</span>
            <span className="rounded-md bg-[#F3ECE0] px-2 py-0.5 font-semibold text-[#5C5347]">
              {settings.minWordFreq}×
            </span>
          </div>
          <input
            type="range"
            aria-label="Minimum word appearances"
            min={1}
            max={25}
            value={settings.minWordFreq}
            onChange={(e) => onUpdateSettings({ minWordFreq: Number(e.target.value) })}
            className="w-full accent-[#B45309]"
          />
        </div>

        {/* Custom Excluded Words */}
        <div className="mt-3">
          <form onSubmit={handleAddExcludeWord} className="flex gap-1.5">
            <input
              ref={excludeInputRef}
              type="text"
              aria-label="Exclude word from analysis"
              value={excludeInput}
              onChange={(e) => setExcludeInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && excludeInput) {
                  e.preventDefault();
                  e.stopPropagation();
                  setExcludeInput('');
                }
              }}
              placeholder="Exclude a word..."
              className="min-w-0 flex-1 rounded-lg border border-[#DFD6C7] bg-white px-2.5 py-1.5 text-xs text-[#1F1C18] placeholder-[#A49888] focus:border-[#B45309] focus:outline-none"
            />
            <button
              type="submit"
              disabled={!normalizeToken(excludeInput)}
              className="rounded-lg bg-[#EFE7DA] px-2.5 py-1.5 text-xs font-semibold text-[#4A4238] transition hover:bg-[#E4D8C5] disabled:cursor-not-allowed disabled:opacity-45"
            >
              Hide
            </button>
          </form>

          {settings.customStopwords.length > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-1">
              {settings.customStopwords.map((w) => (
                <span
                  key={w}
                  className="inline-flex items-center gap-1 rounded-full bg-[#EFE7DA] px-2 py-0.5 text-[11px] font-medium text-[#5C5347]"
                >
                  {w}
                  <button
                    type="button"
                    onClick={() => handleRemoveExcludeWord(w)}
                    className="rounded-full hover:text-[#B84A39]"
                    aria-label={`Remove ${w}`}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
              {settings.customStopwords.length > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    onUpdateSettings({ customStopwords: [] });
                    excludeInputRef.current?.focus();
                  }}
                  className="rounded-full px-1.5 py-0.5 text-[10px] font-semibold text-[#8E8273] transition hover:text-[#B84A39]"
                >
                  Clear all
                </button>
              )}
            </div>
          )}
        </div>
      </section>
    </aside>
  );
};
