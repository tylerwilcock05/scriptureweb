import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowRight,
  Check,
  Compass,
  Copy,
  Download,
  GitMerge,
  ImageDown,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { getScopeVolumeCategory } from '../analysis/corpusLoader';
import { normalizeToken } from '../analysis/proximityEngine';
import { rankVocabularySuggestions } from '../analysis/vocabSearch';
import { useCopyFeedback } from '../hooks/useCopyFeedback';
import {
  downloadTextFile,
  exportSvgDiagram,
  slugifyFilename,
} from '../utils/browserActions';
import type { BridgeWordItem, ScopePreset, WordEntry } from '../types/corpus';

interface BridgeWordsViewProps {
  vocabulary: WordEntry[];
  bridges: BridgeWordItem[];
  isLoading?: boolean;
  scope?: ScopePreset;
  wordA: string;
  wordB: string;
  displayA: string;
  displayB: string;
  hasA: boolean;
  hasB: boolean;
  onChangePair: (wordA: string, wordB: string) => void;
  onInspectBridgeLink: (w1: string, w2: string) => void;
  onInspectTriad?: (wordA: string, wordB: string, bridgeWord: string) => void;
  onFocusWordInGraph: (word: string) => void;
}

interface BridgePreset {
  a: string;
  b: string;
  label: string;
}

const DEFAULT_PRESETS: BridgePreset[] = [
  { a: 'grace', b: 'peace', label: 'Grace ↔ Peace' },
  { a: 'faith', b: 'work', label: 'Faith ↔ Works' },
  { a: 'god', b: 'heart', label: 'God ↔ Heart' },
  { a: 'christ', b: 'glory', label: 'Christ ↔ Glory' },
  { a: 'spirit', b: 'truth', label: 'Spirit ↔ Truth' },
  { a: 'love', b: 'commandment', label: 'Love ↔ Commandment' },
];

const PRESETS_BY_SCOPE: Partial<Record<string, BridgePreset[]>> = {
  ot: [
    { a: 'lord', b: 'covenant', label: 'Lord ↔ Covenant' },
    { a: 'mercy', b: 'truth', label: 'Mercy ↔ Truth' },
    { a: 'shepherd', b: 'israel', label: 'Shepherd ↔ Israel' },
    { a: 'righteousness', b: 'peace', label: 'Righteousness ↔ Peace' },
    { a: 'heart', b: 'spirit', label: 'Heart ↔ Spirit' },
    { a: 'sacrifice', b: 'altar', label: 'Sacrifice ↔ Altar' },
  ],
  bom: [
    { a: 'faith', b: 'christ', label: 'Faith ↔ Christ' },
    { a: 'covenant', b: 'mercy', label: 'Covenant ↔ Mercy' },
    { a: 'atonement', b: 'repentance', label: 'Atonement ↔ Repentance' },
    { a: 'spirit', b: 'truth', label: 'Spirit ↔ Truth' },
    { a: 'charity', b: 'humble', label: 'Charity ↔ Humble' },
    { a: 'jesus', b: 'redemption', label: 'Jesus ↔ Redemption' },
  ],
  'bible-bom': [
    { a: 'grace', b: 'peace', label: 'Grace ↔ Peace' },
    { a: 'covenant', b: 'promise', label: 'Covenant ↔ Promise' },
    { a: 'jesus', b: 'christ', label: 'Jesus ↔ Christ' },
    { a: 'faith', b: 'repentance', label: 'Faith ↔ Repentance' },
    { a: 'shepherd', b: 'lamb', label: 'Shepherd ↔ Lamb' },
    { a: 'spirit', b: 'truth', label: 'Spirit ↔ Truth' },
  ],
};

export function formatBridgeMarkdown(
  displayA: string,
  displayB: string,
  bridges: BridgeWordItem[]
): string {
  const lines = [
    `# Bridge Words: "${displayA}" ↔ "${displayB}"`,
    '',
    ...bridges.map(
      (b, idx) =>
        `${idx + 1}. **${b.displayWord}** (${b.frequency}× total) — ` +
        `${displayA} ${b.countWithA}× (avg ${b.avgDistToA.toFixed(1)} wds) · ` +
        `${displayB} ${b.countWithB}× (avg ${b.avgDistToB.toFixed(1)} wds)` +
        (b.sharedVerseCount > 0
          ? ` · All 3 in ${b.sharedVerseCount} ${b.sharedVerseCount === 1 ? 'verse' : 'verses'}`
          : '')
    ),
    '',
  ];
  return lines.join('\n');
}

export const BridgeWordsView: React.FC<BridgeWordsViewProps> = ({
  vocabulary,
  bridges,
  isLoading = false,
  scope = 'all',
  wordA,
  wordB,
  displayA,
  displayB,
  hasA,
  hasB,
  onChangePair,
  onInspectBridgeLink,
  onInspectTriad,
  onFocusWordInGraph,
}) => {
  const svgRef = useRef<SVGSVGElement>(null);
  const inputARef = useRef<HTMLInputElement>(null);
  const inputBRef = useRef<HTMLInputElement>(null);
  const blurTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [inputA, setInputA] = useState(wordA);
  const [inputB, setInputB] = useState(wordB);
  const [openField, setOpenField] = useState<'a' | 'b' | null>(null);
  const [activeSuggestionIdx, setActiveSuggestionIdx] = useState(0);
  const [hoveredBridge, setHoveredBridge] = useState<string | null>(null);
  const [copiedBridgeMd, triggerCopyBridgeMd] = useCopyFeedback<boolean>(1500);

  useEffect(() => {
    return () => {
      if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
    };
  }, []);

  useEffect(() => {
    setInputA(wordA);
  }, [wordA]);

  useEffect(() => {
    setInputB(wordB);
  }, [wordB]);

  const activePresets = PRESETS_BY_SCOPE[getScopeVolumeCategory(scope)] ?? DEFAULT_PRESETS;
  const diagramBridges = bridges.slice(0, 8);
  const maxScore = Math.max(
    1,
    ...diagramBridges.map((b) => Math.max(b.scoreToA, b.scoreToB))
  );

  const resolveFromVocab = (raw: string): string => {
    const norm = normalizeToken(raw);
    if (!norm) return '';
    const match = vocabulary.find(
      (item) => item.word === norm || item.variants?.includes(norm)
    );
    return match ? match.word : norm;
  };

  const handleApply = (e: React.FormEvent) => {
    e.preventDefault();
    const nextA = resolveFromVocab(inputA || wordA);
    const nextB = resolveFromVocab(inputB || wordB);
    setOpenField(null);
    if (nextA && nextB) {
      setInputA(nextA);
      setInputB(nextB);
      onChangePair(nextA, nextB);
    }
  };

  const handleExportMarkdown = () => {
    if (bridges.length === 0) return;
    const md = formatBridgeMarkdown(displayA, displayB, bridges);
    downloadTextFile(
      `bridge-${slugifyFilename(displayA)}-${slugifyFilename(displayB)}.md`,
      md,
      'text/markdown;charset=utf-8'
    );
  };

  const handleCopyMarkdown = () => {
    if (bridges.length === 0) return;
    return triggerCopyBridgeMd(true, formatBridgeMarkdown(displayA, displayB, bridges));
  };

  const svgWidth = 820;
  const svgHeight = Math.max(280, diagramBridges.length * 46 + 44);
  const leftX = 115;
  const midX = 410;
  const rightX = 705;
  const centerY = svgHeight / 2;
  const radiusA = Math.max(42, Math.min(54, displayA.length * 3.1 + 18));
  const radiusB = Math.max(42, Math.min(54, displayB.length * 3.1 + 18));

  const suggestionsA =
    openField === 'a' ? rankVocabularySuggestions(vocabulary, inputA, 8) : [];
  const suggestionsB =
    openField === 'b' ? rankVocabularySuggestions(vocabulary, inputB, 8) : [];

  const selectSuggestion = (field: 'a' | 'b', selectedWord: string) => {
    setOpenField(null);
    setActiveSuggestionIdx(0);
    if (field === 'a') {
      setInputA(selectedWord);
      onChangePair(selectedWord, resolveFromVocab(inputB || wordB) || wordB);
    } else {
      setInputB(selectedWord);
      onChangePair(resolveFromVocab(inputA || wordA) || wordA, selectedWord);
    }
  };

  const handleSwapWords = () => {
    const nextA = resolveFromVocab(inputB || wordB) || wordB;
    const nextB = resolveFromVocab(inputA || wordA) || wordA;
    setOpenField(null);
    setInputA(nextA);
    setInputB(nextB);
    if (nextA && nextB) {
      onChangePair(nextA, nextB);
    }
  };

  const handleFieldKeyDown = (
    field: 'a' | 'b',
    suggestions: ReturnType<typeof rankVocabularySuggestions>,
    e: React.KeyboardEvent<HTMLInputElement>
  ) => {
    if (e.key === 'Escape') {
      if (openField === field) {
        e.preventDefault();
        e.stopPropagation();
        setOpenField(null);
      }
      return;
    }
    if (openField !== field || suggestions.length === 0) return;
    const bounded = Math.min(activeSuggestionIdx, suggestions.length - 1);
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveSuggestionIdx((bounded + 1) % suggestions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveSuggestionIdx((bounded - 1 + suggestions.length) % suggestions.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      selectSuggestion(field, suggestions[Math.max(0, bounded)].item.word);
    }
  };

  const handleSvgKeyActivate = (e: React.KeyboardEvent, action: () => void) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      action();
    }
  };

  const renderEndpointLabel = (label: string) => {
    const words = label.split(/\s+/);
    if (label.length > 12 && words.length >= 2) {
      const splitAt = Math.ceil(words.length / 2);
      const line1 = words.slice(0, splitAt).join(' ');
      const line2 = words.slice(splitAt).join(' ');
      return (
        <text
          textAnchor="middle"
          fontSize={11.5}
          fontWeight={700}
          fill="#FFFFFF"
        >
          <tspan x={0} dy="-0.25em">
            {line1}
          </tspan>
          <tspan x={0} dy="1.15em">
            {line2}
          </tspan>
        </text>
      );
    }
    const fontSize = label.length > 11 ? 11.5 : 14;
    return (
      <text y={5} textAnchor="middle" fontSize={fontSize} fontWeight={700} fill="#FFFFFF">
        {label}
      </text>
    );
  };

  return (
    <div
      className="h-full w-full overflow-y-auto bg-[#FAF7F2] px-4 py-5 sm:px-7"
      style={{
        backgroundImage:
          'radial-gradient(circle at 50% 0%, rgba(254, 243, 199, 0.35) 0%, rgba(250, 247, 242, 0.9) 55%)',
      }}
    >
      <div className="mx-auto max-w-5xl space-y-5">
        {/* Top Bridge Selector Card */}
        <div className="rounded-2xl border border-[#E6DEC8] bg-white/95 p-5 shadow-2xs">
          <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
            <div>
              <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#B45309]">
                <GitMerge className="h-3.5 w-3.5" />
                Bridge Words Explorer
              </div>
              <h2 className="mt-1 font-serif-editorial text-2xl font-semibold text-[#1F1C18]">
                Words connecting{' '}
                <span className="rounded-md bg-[#FDE68A] px-2 py-0.5 text-[#78350F]">
                  {displayA}
                </span>{' '}
                and{' '}
                <span className="rounded-md bg-[#DBEAFE] px-2 py-0.5 text-[#1E3A8A]">
                  {displayB}
                </span>
              </h2>
              <p className="mt-1 text-xs text-[#6E655A]">
                Discovers words that frequently stand near both concepts—showing the spiritual ideas
                that unite them.
              </p>
            </div>

            <form onSubmit={handleApply} className="flex flex-wrap items-center gap-2">
              {(
                [
                  {
                    field: 'a' as const,
                    ariaLabel: 'First bridge word',
                    placeholder: 'First word...',
                    clearLabel: 'Clear first bridge word',
                    value: inputA,
                    setValue: setInputA,
                    inputRef: inputARef,
                    suggestions: suggestionsA,
                    hoverBg: 'hover:bg-[#FEF3C7]/60',
                    activeBg: 'bg-[#FEF3C7]/85',
                  },
                  {
                    field: 'b' as const,
                    ariaLabel: 'Second bridge word',
                    placeholder: 'Second word...',
                    clearLabel: 'Clear second bridge word',
                    value: inputB,
                    setValue: setInputB,
                    inputRef: inputBRef,
                    suggestions: suggestionsB,
                    hoverBg: 'hover:bg-[#DBEAFE]/60',
                    activeBg: 'bg-[#DBEAFE]/85',
                  },
                ] as const
              ).map((cfg, fieldIdx) => {
                const isOpen = openField === cfg.field && cfg.suggestions.length > 0;
                const boundedIdx = isOpen
                  ? Math.min(activeSuggestionIdx, cfg.suggestions.length - 1)
                  : -1;
                return (
                  <React.Fragment key={cfg.field}>
                    {fieldIdx === 1 && (
                      <button
                        type="button"
                        onClick={handleSwapWords}
                        title="Swap bridge words"
                        aria-label="Swap bridge words"
                        className="rounded-lg border border-[#DFD6C7] bg-[#FAF7F2] p-1.5 text-[#6E655A] transition hover:border-[#B45309] hover:bg-[#FEF3C7]/60 hover:text-[#92400E]"
                      >
                        <ArrowLeftRight className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <div className="relative">
                      <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#9E9384]" />
                      <input
                        ref={cfg.inputRef}
                        type="text"
                        role="combobox"
                        aria-label={cfg.ariaLabel}
                        aria-expanded={isOpen}
                        aria-controls={`bridge-listbox-${cfg.field}`}
                        aria-activedescendant={
                          isOpen && boundedIdx >= 0
                            ? `bridge-option-${cfg.field}-${boundedIdx}`
                            : undefined
                        }
                        value={cfg.value}
                        onFocus={() => {
                          if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
                          setOpenField(cfg.field);
                          setActiveSuggestionIdx(0);
                        }}
                        onBlur={() => {
                          if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
                          blurTimerRef.current = setTimeout(
                            () => setOpenField((f) => (f === cfg.field ? null : f)),
                            140
                          );
                        }}
                        onKeyDown={(e) => handleFieldKeyDown(cfg.field, cfg.suggestions, e)}
                        onChange={(e) => {
                          cfg.setValue(e.target.value);
                          setOpenField(cfg.field);
                          setActiveSuggestionIdx(0);
                        }}
                        placeholder={cfg.placeholder}
                        className="w-40 rounded-xl border border-[#DFD6C7] bg-[#FAF7F2] py-1.5 pr-7 pl-8 text-xs font-medium text-[#1F1C18] focus:border-[#B45309] focus:bg-white focus:outline-none"
                      />
                      {cfg.value && (
                        <button
                          type="button"
                          aria-label={cfg.clearLabel}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            cfg.setValue('');
                            setOpenField(cfg.field);
                            setActiveSuggestionIdx(0);
                            cfg.inputRef.current?.focus();
                          }}
                          className="absolute top-1/2 right-2 -translate-y-1/2 rounded-full p-0.5 text-[#8E8273] transition hover:text-[#1F1C18]"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      )}
                      {isOpen && (
                        <div
                          id={`bridge-listbox-${cfg.field}`}
                          role="listbox"
                          aria-label={`${cfg.ariaLabel} suggestions`}
                          className="absolute right-0 left-0 z-40 mt-1 max-h-56 overflow-y-auto rounded-xl border border-[#E5DDD0] bg-white p-1 shadow-lg"
                        >
                          {cfg.suggestions.map(({ item, matchedVariant }, sIdx) => {
                            const isActive = sIdx === boundedIdx;
                            return (
                              <button
                                key={item.word}
                                id={`bridge-option-${cfg.field}-${sIdx}`}
                                role="option"
                                aria-selected={isActive}
                                type="button"
                                onMouseEnter={() => setActiveSuggestionIdx(sIdx)}
                                onMouseDown={(e) => {
                                  e.preventDefault();
                                  selectSuggestion(cfg.field, item.word);
                                }}
                                className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs ${
                                  isActive ? cfg.activeBg : cfg.hoverBg
                                }`}
                              >
                                <span className="flex min-w-0 items-center gap-1 font-medium text-[#1F1C18]">
                                  <span className="truncate">{item.displayWord}</span>
                                  {matchedVariant && (
                                    <span className="shrink-0 rounded bg-[#F5EFE4] px-1 py-0.2 text-[9px] text-[#7A6F61]">
                                      via {matchedVariant}
                                    </span>
                                  )}
                                </span>
                                <span className="shrink-0 text-[10px] text-[#8E8273]">
                                  {item.frequency}×
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                      {!isOpen && openField === cfg.field && cfg.value.trim().length > 0 && (
                        <div
                          role="status"
                          className="absolute right-0 left-0 z-40 mt-1 rounded-xl border border-[#E5DDD0] bg-white px-2.5 py-2 text-[11px] text-[#6E655A] shadow-lg"
                        >
                          No active words match &ldquo;{cfg.value.trim()}&rdquo;.
                        </div>
                      )}
                    </div>
                  </React.Fragment>
                );
              })}

              <button
                type="submit"
                className="rounded-xl bg-[#B45309] px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-[#92400E]"
              >
                Find Bridges
              </button>
            </form>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#F2ECE2] pt-3">
            <div className="flex flex-wrap gap-1.5">
              <span className="flex items-center gap-1 pr-1 text-[11px] font-medium text-[#8E8273]">
                <Sparkles className="h-3 w-3 text-[#B45309]" />
                Try:
              </span>
              {activePresets.map((p) => {
                const isActivePreset =
                  (wordA === p.a && wordB === p.b) || (wordA === p.b && wordB === p.a);
                return (
                  <button
                    key={p.label}
                    type="button"
                    aria-pressed={isActivePreset}
                    onClick={() => {
                      setOpenField(null);
                      setInputA(p.a);
                      setInputB(p.b);
                      onChangePair(p.a, p.b);
                    }}
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition ${
                      isActivePreset
                        ? 'border-[#B45309] bg-[#FEF3C7] text-[#78350F]'
                        : 'border-[#E5DDD0] bg-[#FAF7F2] text-[#4A4238] hover:border-[#B45309]/50 hover:bg-[#FEF3C7]/60'
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {hasA && hasB && wordA !== wordB && (
                <button
                  type="button"
                  onClick={() => onInspectBridgeLink(wordA, wordB)}
                  className="inline-flex items-center gap-1 rounded-xl border border-[#E5DDD0] bg-[#FAF5EC] px-2.5 py-1 text-[11px] font-semibold text-[#92400E] transition hover:border-[#B45309] hover:bg-[#FEF3C7]"
                >
                  Direct {displayA} ↔ {displayB}
                </button>
              )}
              {diagramBridges.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      exportSvgDiagram(
                        svgRef.current,
                        svgWidth,
                        svgHeight,
                        `bridge-${slugifyFilename(displayA)}-${slugifyFilename(displayB)}`,
                        'svg',
                        false
                      )
                    }
                    title="Download diagram as SVG"
                    aria-label="Download diagram as SVG"
                    className="inline-flex items-center gap-1 rounded-xl border border-[#DFD6C7] bg-white px-2 py-1 text-[11px] font-semibold text-[#4A4238] transition hover:border-[#B45309] hover:text-[#92400E]"
                  >
                    <Download className="h-3 w-3" />
                    SVG
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      exportSvgDiagram(
                        svgRef.current,
                        svgWidth,
                        svgHeight,
                        `bridge-${slugifyFilename(displayA)}-${slugifyFilename(displayB)}`,
                        'png',
                        false
                      )
                    }
                    title="Download diagram as PNG"
                    aria-label="Download diagram as PNG"
                    className="inline-flex items-center gap-1 rounded-xl border border-[#DFD6C7] bg-white px-2 py-1 text-[11px] font-semibold text-[#4A4238] transition hover:border-[#B45309] hover:text-[#92400E]"
                  >
                    <ImageDown className="h-3 w-3" />
                    PNG
                  </button>
                </>
              )}
              {bridges.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => void handleCopyMarkdown()}
                    title="Copy bridge words as Markdown"
                    aria-label="Copy bridge words as Markdown"
                    className="inline-flex items-center gap-1 rounded-xl border border-[#DFD6C7] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#4A4238] transition hover:border-[#B45309] hover:text-[#92400E]"
                  >
                    {copiedBridgeMd ? (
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
                  <button
                    type="button"
                    onClick={handleExportMarkdown}
                    title="Download bridge words as Markdown"
                    aria-label="Export bridge words as Markdown"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#DFD6C7] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#4A4238] transition hover:border-[#B45309] hover:text-[#92400E]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Export .md
                  </button>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Visual SVG Bridge Diagram */}
        {diagramBridges.length === 0 ? (
          isLoading ? (
            <div className="rounded-2xl border border-[#E6DEC8] bg-white p-8 text-center">
              <div className="mx-auto mb-2.5 h-3 w-3 animate-ping rounded-full bg-[#B45309]" />
              <p className="font-serif-editorial text-lg font-medium text-[#2A241E]">
                Discovering bridge concepts…
              </p>
              <p className="mt-1 text-xs text-[#7A6F61]">
                Finding words that unite both concepts across passages
              </p>
            </div>
          ) : (
            <div className="rounded-2xl border border-[#E6DEC8] bg-white p-8 text-center">
              <p className="font-serif-editorial text-lg font-medium text-[#2A241E]">
                {!hasA || !hasB
                  ? `${[!hasA ? `“${displayA}”` : null, !hasB ? `“${displayB}”` : null]
                      .filter(Boolean)
                      .join(' and ')} ${!hasA && !hasB ? 'do' : 'does'} not appear in the current text selection`
                  : wordA === wordB
                    ? `“${displayA}” is selected for both words`
                    : `No shared bridge words found between “${displayA}” and “${displayB}”`}
              </p>
              <p className="mt-1 text-xs text-[#7A6F61]">
                {!hasA || !hasB
                  ? 'Choose words from the current text or click a preset pair above.'
                  : wordA === wordB
                    ? 'Choose two different concepts above to discover words that unite them.'
                    : 'Try widening the Word Distance Window, lowering Min. Word Appearances, or trying a different pair above.'}
              </p>
            </div>
          )
        ) : (
          <div className="overflow-hidden rounded-2xl border border-[#E6DEC8] bg-white p-4 shadow-2xs">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#7A6F61]">
              <span className="font-semibold uppercase tracking-wider">
                Proximity Bridge Flow
              </span>
              {(() => {
                const hoveredItem = hoveredBridge
                  ? diagramBridges.find((item) => item.word === hoveredBridge)
                  : undefined;
                if (!hoveredItem) {
                  return <span>Click any connecting line to read matching verses</span>;
                }
                return (
                  <span className="font-medium text-[#4A4238]">
                    <strong>{hoveredItem.displayWord}</strong>: {displayA}{' '}
                    {hoveredItem.countWithA}× · {displayB} {hoveredItem.countWithB}×
                    {hoveredItem.sharedVerseCount > 0
                      ? ` · All 3 in ${hoveredItem.sharedVerseCount}`
                      : ''}
                  </span>
                );
              })()}
            </div>
            <svg
              ref={svgRef}
              aria-label={`Bridge concepts diagram connecting ${displayA} and ${displayB}`}
              viewBox={`0 0 ${svgWidth} ${svgHeight}`}
              className="h-auto w-full select-none"
            >
              {diagramBridges.map((b, idx) => {
                const y =
                  34 +
                  (diagramBridges.length === 1
                    ? (svgHeight - 68) / 2
                    : (idx / (diagramBridges.length - 1)) * (svgHeight - 68));
                const isHovered = hoveredBridge === b.word;
                const dimmed = hoveredBridge !== null && !isHovered;
                const wA = 1.6 + (b.scoreToA / maxScore) * 4.5;
                const wB = 1.6 + (b.scoreToB / maxScore) * 4.5;
                const pillWidth = Math.max(116, Math.min(220, b.displayWord.length * 7.8 + 26));
                const halfPill = pillWidth / 2;

                const pathA = `M ${leftX + radiusA} ${centerY} C ${leftX + 145} ${centerY}, ${midX - halfPill - 75} ${y}, ${midX - halfPill - 2} ${y}`;
                const pathB = `M ${midX + halfPill + 2} ${y} C ${midX + halfPill + 75} ${y}, ${rightX - 145} ${centerY}, ${rightX - radiusB} ${centerY}`;

                return (
                  <g
                    key={b.word}
                    style={{ opacity: dimmed ? 0.28 : 1, transition: 'opacity 140ms' }}
                  >
                    <path
                      d={pathA}
                      fill="none"
                      stroke="transparent"
                      strokeWidth={14}
                      role="button"
                      tabIndex={0}
                      aria-label={`Inspect passages linking ${displayA} and ${b.displayWord} (${b.countWithA} times)`}
                      className="cursor-pointer focus-visible:outline-2 focus-visible:outline-[#B45309]"
                      onMouseEnter={() => setHoveredBridge(b.word)}
                      onMouseLeave={() => setHoveredBridge(null)}
                      onFocus={() => setHoveredBridge(b.word)}
                      onBlur={() => setHoveredBridge((cur) => (cur === b.word ? null : cur))}
                      onClick={() => onInspectBridgeLink(wordA, b.word)}
                      onKeyDown={(e) =>
                        handleSvgKeyActivate(e, () => onInspectBridgeLink(wordA, b.word))
                      }
                    />
                    <path
                      d={pathA}
                      fill="none"
                      stroke="#D97706"
                      strokeWidth={wA}
                      strokeOpacity={isHovered ? 0.9 : 0.48}
                      className="pointer-events-none"
                    />
                    <path
                      d={pathB}
                      fill="none"
                      stroke="transparent"
                      strokeWidth={14}
                      role="button"
                      tabIndex={0}
                      aria-label={`Inspect passages linking ${b.displayWord} and ${displayB} (${b.countWithB} times)`}
                      className="cursor-pointer focus-visible:outline-2 focus-visible:outline-[#B45309]"
                      onMouseEnter={() => setHoveredBridge(b.word)}
                      onMouseLeave={() => setHoveredBridge(null)}
                      onFocus={() => setHoveredBridge(b.word)}
                      onBlur={() => setHoveredBridge((cur) => (cur === b.word ? null : cur))}
                      onClick={() => onInspectBridgeLink(b.word, wordB)}
                      onKeyDown={(e) =>
                        handleSvgKeyActivate(e, () => onInspectBridgeLink(b.word, wordB))
                      }
                    />
                    <path
                      d={pathB}
                      fill="none"
                      stroke="#355C7D"
                      strokeWidth={wB}
                      strokeOpacity={isHovered ? 0.9 : 0.48}
                      className="pointer-events-none"
                    />

                    <g
                      transform={`translate(${midX}, ${y})`}
                      role="button"
                      tabIndex={0}
                      aria-label={`Focus graph on ${b.displayWord}`}
                      className="cursor-pointer focus-visible:outline-2 focus-visible:outline-[#B45309]"
                      onMouseEnter={() => setHoveredBridge(b.word)}
                      onMouseLeave={() => setHoveredBridge(null)}
                      onFocus={() => setHoveredBridge(b.word)}
                      onBlur={() => setHoveredBridge((cur) => (cur === b.word ? null : cur))}
                      onClick={() => onFocusWordInGraph(b.word)}
                      onKeyDown={(e) =>
                        handleSvgKeyActivate(e, () => onFocusWordInGraph(b.word))
                      }
                    >
                      <rect
                        x={-halfPill}
                        y={-15}
                        width={pillWidth}
                        height={30}
                        rx={15}
                        fill={isHovered ? '#FEF3C7' : '#FAF7F2'}
                        stroke={isHovered ? '#B45309' : '#DFD6C7'}
                        strokeWidth={isHovered ? 2 : 1.2}
                      />
                      <text
                        y={4}
                        textAnchor="middle"
                        fontSize={12.5}
                        fontWeight={700}
                        fill="#1F1C18"
                      >
                        {b.displayWord}
                      </text>
                    </g>
                  </g>
                );
              })}

              <g
                transform={`translate(${leftX}, ${centerY})`}
                role="button"
                tabIndex={0}
                aria-label={`Center graph on ${displayA}`}
                className="cursor-pointer focus-visible:outline-2 focus-visible:outline-[#B45309]"
                onClick={() => onFocusWordInGraph(wordA)}
                onKeyDown={(e) => handleSvgKeyActivate(e, () => onFocusWordInGraph(wordA))}
              >
                <circle r={radiusA} fill="#B45309" stroke="#FEF3C7" strokeWidth={5} />
                {renderEndpointLabel(displayA)}
              </g>

              <g
                transform={`translate(${rightX}, ${centerY})`}
                role="button"
                tabIndex={0}
                aria-label={`Center graph on ${displayB}`}
                className="cursor-pointer focus-visible:outline-2 focus-visible:outline-[#B45309]"
                onClick={() => onFocusWordInGraph(wordB)}
                onKeyDown={(e) => handleSvgKeyActivate(e, () => onFocusWordInGraph(wordB))}
              >
                <circle r={radiusB} fill="#355C7D" stroke="#DBEAFE" strokeWidth={5} />
                {renderEndpointLabel(displayB)}
              </g>
            </svg>
          </div>
        )}

        {/* Ranked Bridge Cards */}
        {bridges.length > 0 && (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {bridges.map((b, idx) => (
              <div
                key={b.word}
                className="rounded-2xl border border-[#E5DDD0] bg-white p-4 shadow-2xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold text-[#A49888]">#{idx + 1}</span>
                      <h3 className="font-serif-editorial text-xl font-semibold text-[#1F1C18]">
                        {b.displayWord}
                      </h3>
                      {b.sharedVerseCount > 0 && (
                        onInspectTriad ? (
                          <button
                            type="button"
                            onClick={() => onInspectTriad(wordA, wordB, b.word)}
                            title={`Read all ${b.sharedVerseCount} verses containing ${displayA}, ${b.displayWord}, and ${displayB}`}
                            className="inline-flex items-center gap-1 rounded-full bg-[#DCFCE7] px-2 py-0.5 text-[10px] font-semibold text-[#166534] transition hover:bg-[#BBF7D0]"
                          >
                            All 3 in {b.sharedVerseCount}{' '}
                            {b.sharedVerseCount === 1 ? 'verse' : 'verses'} →
                          </button>
                        ) : (
                          <span className="rounded-full bg-[#DCFCE7] px-2 py-0.5 text-[10px] font-semibold text-[#166534]">
                            All 3 in {b.sharedVerseCount}{' '}
                            {b.sharedVerseCount === 1 ? 'verse' : 'verses'}
                          </span>
                        )
                      )}
                    </div>
                    <p className="mt-0.5 text-[11px] text-[#7A6F61]">
                      Appears {b.frequency.toLocaleString()}× in current text
                    </p>
                  </div>

                  <button
                    type="button"
                    aria-label={`Center graph on ${b.displayWord}`}
                    onClick={() => onFocusWordInGraph(b.word)}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#E5DDD0] bg-[#FAF7F2] px-2.5 py-1 text-[11px] font-semibold text-[#5C5347] hover:border-[#B45309] hover:text-[#92400E]"
                  >
                    <Compass className="h-3 w-3" />
                    Center
                  </button>
                </div>

                <div className="mt-3 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => onInspectBridgeLink(wordA, b.word)}
                    className="group flex items-center justify-between rounded-xl border border-[#F3ECE0] bg-[#FFFBEB]/65 px-2.5 py-2 text-left transition hover:border-[#B45309]/50"
                  >
                    <div>
                      <div className="text-[11px] font-semibold text-[#92400E]">
                        {displayA} ↔ {b.displayWord}
                      </div>
                      <div className="text-[10px] text-[#7A6F61]">
                        {b.countWithA}× · avg {b.avgDistToA.toFixed(1)} wds
                      </div>
                    </div>
                    <ArrowRight className="h-3.5 w-3.5 text-[#D97706] transition group-hover:translate-x-0.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => onInspectBridgeLink(b.word, wordB)}
                    className="group flex items-center justify-between rounded-xl border border-[#E8EEF5] bg-[#EFF6FF]/65 px-2.5 py-2 text-left transition hover:border-[#355C7D]/50"
                  >
                    <div>
                      <div className="text-[11px] font-semibold text-[#1E3A8A]">
                        {b.displayWord} ↔ {displayB}
                      </div>
                      <div className="text-[10px] text-[#7A6F61]">
                        {b.countWithB}× · avg {b.avgDistToB.toFixed(1)} wds
                      </div>
                    </div>
                    <ArrowRight className="h-3.5 w-3.5 text-[#355C7D] transition group-hover:translate-x-0.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
