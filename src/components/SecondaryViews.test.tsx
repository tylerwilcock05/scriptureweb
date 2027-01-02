// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import React, { StrictMode, act } from 'react';
import { createRoot } from 'react-dom/client';
import { BridgeWordsView, formatBridgeMarkdown } from './BridgeWordsView';
import { ControlsSidebar } from './ControlsSidebar';
import { ErrorBoundary } from './ErrorBoundary';
import { InspectorPanel } from './InspectorPanel';
import { NetworkGraph } from './NetworkGraph';
import {
  WritersComparisonView,
  formatAuthorDiffMarkdown,
  formatAuthorGridCsv,
  formatAuthorGridMarkdown,
} from './WritersComparisonView';
import { useAuthorComparison } from '../hooks/useAuthorComparison';
import { useCopyFeedback } from '../hooks/useCopyFeedback';
import { useProximityAnalysis } from '../hooks/useProximityAnalysis';
import { useScriptureData } from '../hooks/useScriptureData';
import { useStudyJournal } from '../hooks/useStudyJournal';
import { BASE_INITIAL_SETTINGS } from '../hooks/useUrlSync';
import { createAuthorCompareWorkerState } from '../workers/authorCompareWorker';
import { createProximityWorkerState } from '../workers/proximityWorker';
import { parseCustomTextToSegments } from '../analysis/corpusLoader';
import { copyTextToClipboard } from '../utils/browserActions';
import type { BridgeWordItem, RelatedWordItem } from '../types/corpus';

describe('Secondary components, worker comparison, and data hook', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    container.remove();
  });

  it('catches render errors cleanly in ErrorBoundary', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const Broken: React.FC = () => {
      throw new Error('Boom test error');
    };

    const root = createRoot(container);
    act(() => {
      root.render(React.createElement(ErrorBoundary, null, React.createElement(Broken)));
    });

    expect(container.querySelector('[role="alert"]')?.textContent).toContain('Boom test error');
    expect(container.textContent).toContain('Something went wrong');
    expect(container.textContent).toContain('Boom test error');
    expect(container.textContent).toContain('Reload Page');
    expect(container.textContent).toContain('Reset Saved Settings & Reload');
    spy.mockRestore();
  });

  it('supports BridgeWordsView substring autocomplete, BoM presets, and Markdown export', async () => {
    const onChangePair = vi.fn();
    const bridges: BridgeWordItem[] = [
      {
        word: 'faith',
        displayWord: 'Faith',
        frequency: 42,
        scoreToA: 12,
        scoreToB: 10,
        bridgeScore: 11,
        countWithA: 8,
        countWithB: 7,
        avgDistToA: 2.1,
        avgDistToB: 2.5,
        sharedVerseCount: 3,
      },
    ];

    const root = createRoot(container);
    act(() => {
      root.render(
        React.createElement(BridgeWordsView, {
          vocabulary: [
            { id: 0, word: 'jesus christ', displayWord: 'Jesus Christ', frequency: 88 },
            { id: 1, word: 'grace', displayWord: 'Grace', frequency: 55 },
            { id: 2, word: 'peace', displayWord: 'Peace', frequency: 34 },
          ],
          bridges,
          scope: 'bom',
          wordA: 'grace',
          wordB: 'peace',
          displayA: 'Grace',
          displayB: 'Peace',
          hasA: true,
          hasB: true,
          onChangePair,
          onInspectBridgeLink: vi.fn(),
          onFocusWordInGraph: vi.fn(),
        })
      );
    });

    // Scoped BoM presets render
    expect(container.textContent).toContain('Atonement ↔ Repentance');
    expect(container.textContent).toContain('Export .md');

    // Focus first bridge input and type substring "christ" -> matches "Jesus Christ"
    const inputA = container.querySelector(
      'input[aria-label="First bridge word"]'
    ) as HTMLInputElement;
    await act(async () => {
      inputA.focus();
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(inputA, 'christ');
      inputA.dispatchEvent(new Event('input', { bubbles: true }));
    });

    const matchBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Jesus Christ')
    );
    expect(matchBtn).toBeDefined();

    await act(async () => {
      matchBtn!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    });
    expect(onChangePair).toHaveBeenCalledWith('jesus christ', 'peace');

    const md = formatBridgeMarkdown('Grace', 'Peace', bridges);
    expect(md).toContain('# Bridge Words: "Grace" ↔ "Peace"');
    expect(md).toContain('**Faith** (42× total)');
    expect(md).toContain('All 3 in 3 verses');
  });

  it('shows friendly scripture prompt for custom scope in WritersComparisonView and formats diff Markdown', () => {
    const onSwitchToScripture = vi.fn();
    const root = createRoot(container);

    act(() => {
      root.render(
        React.createElement(WritersComparisonView, {
          books: [],
          scope: 'custom',
          settings: BASE_INITIAL_SETTINGS,
          focalWord: 'grace',
          bibleAuthors: null,
          bomAuthors: null,
          bomAuthorMode: 'speakers',
          onChangeBomAuthorMode: vi.fn(),
          onSelectWord: vi.fn(),
          onInspectAuthorPair: vi.fn(),
          onSwitchToScripture,
        })
      );
    });

    expect(container.textContent).toContain('Author Comparison Uses Scripture Collections');
    const switchBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Switch to New Testament Authors')
    )!;
    act(() => {
      switchBtn.click();
    });
    expect(onSwitchToScripture).toHaveBeenCalledTimes(1);

    const item = (word: string): RelatedWordItem => ({
      word,
      displayWord: word,
      frequency: 12,
      cooccurrenceCount: 3,
      distanceWeightedScore: 8,
      pmiScore: 1.5,
      score: 8,
      avgDistance: 2.2,
    });
    const md = formatAuthorDiffMarkdown(
      {
        cardA: {
          bucket: {
            id: 'bible:Paul',
            name: 'Paul',
            subtitle: 'Romans–Philemon',
            volume: 'Bible',
            wordCountEstimate: 30000,
            segments: [],
          },
          resolvedFocalWord: 'grace',
          wordCount: 80,
          displayWord: 'Grace',
          perThousandWords: 2.5,
          totalRawTokens: 32000,
          related: [item('peace')],
        },
        cardB: {
          bucket: {
            id: 'bible:James',
            name: 'James',
            subtitle: 'James',
            volume: 'Bible',
            wordCountEstimate: 2300,
            segments: [],
          },
          resolvedFocalWord: 'grace',
          wordCount: 2,
          displayWord: 'Grace',
          perThousandWords: 0.9,
          totalRawTokens: 2300,
          related: [item('humble')],
        },
        shared: [
          { word: 'faith', displayWord: 'Faith', a: item('faith'), b: item('faith') },
        ],
        uniqueA: [item('peace')],
        uniqueB: [item('humble')],
      },
      'Grace'
    );
    expect(md).toContain('# Author Comparison: Paul vs. James (Focus: "Grace")');
    expect(md).toContain('## Shared Themes (1)');
    expect(md).toContain('## Unique to Paul (1)');
    expect(md).toContain('## Unique to James (1)');
  });

  it('computes per-author metrics, companion lists, and full diffContext inside authorCompareWorker state', () => {
    const state = createAuthorCompareWorkerState();
    expect(
      state.handleMessage({
        type: 'SET_BUCKETS',
        buckets: [
          {
            id: 'author-a',
            segments: parseCustomTextToSegments('Grace and peace abound with faith.', 'A'),
          },
          {
            id: 'author-b',
            segments: parseCustomTextToSegments('Faith and works abide in love.', 'B'),
          },
        ],
      })
    ).toBeNull();

    const res = state.handleMessage({
      type: 'QUERY',
      requestId: 1,
      settings: { ...BASE_INITIAL_SETTINGS, minWordFreq: 1 },
      focalWord: 'faith',
      diffPair: ['author-a', 'author-b'],
    });

    expect(res).not.toBeNull();
    expect(res!.cards).toHaveLength(2);
    expect(res!.cards[0].wordCount).toBe(1);
    expect(res!.cards[0].related.map((r) => r.word)).toContain('grace');
    expect(res!.cards[1].related.map((r) => r.word)).toContain('love');
    expect(res!.diffContext?.bucketIdA).toBe('author-a');
    expect(res!.diffContext?.fullRelatedB.map((r) => r.word)).toContain('work');

    // Swapping diffPair reuses cached per-author cards while updating diffContext
    const swappedRes = state.handleMessage({
      type: 'QUERY',
      requestId: 2,
      settings: { ...BASE_INITIAL_SETTINGS, minWordFreq: 1 },
      focalWord: 'faith',
      diffPair: ['author-b', 'author-a'],
    });
    expect(swappedRes!.cards).toBe(res!.cards);
    expect(swappedRes!.diffContext?.bucketIdA).toBe('author-b');
    expect(swappedRes!.diffContext?.bucketIdB).toBe('author-a');

    // Changing minWordFreq reuses cached diffContext object without recomputing 2k lists
    const minFreqRes = state.handleMessage({
      type: 'QUERY',
      requestId: 3,
      settings: { ...BASE_INITIAL_SETTINGS, minWordFreq: 3 },
      focalWord: 'faith',
      diffPair: ['author-b', 'author-a'],
    });
    expect(minFreqRes!.diffContext).toBe(swappedRes!.diffContext);
  });

  it('loads NT and Bible authors cleanly via useScriptureData hook', async () => {
    const sampleBook = [{ name: 'John', abbrev: 'John', chapters: [['In the beginning was the Word.']] }];
    const sampleAuthors = { writers: ['John'], chapters: { John: ['John'] } };
    const prevFetch = globalThis.fetch;
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (String(url).includes('bom-authors')) {
        return { ok: false, status: 404, json: async () => null };
      }
      return {
        ok: true,
        json: async () => (String(url).includes('bible-authors') ? sampleAuthors : sampleBook),
      };
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    let latestState: ReturnType<typeof useScriptureData> | null = null;
    function HookReader({ scope }: { scope: 'all' | 'bom' | 'bible' | 'bible-bom' }) {
      latestState = useScriptureData(scope);
      return null;
    }

    const root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(HookReader, { scope: 'all' }));
      await new Promise((r) => setTimeout(r, 30));
    });

    expect(latestState!.loading).toBe(false);
    expect(latestState!.loadError).toBeNull();
    expect(latestState!.ntBooks).toHaveLength(1);
    expect(latestState!.bibleAuthors?.writers).toEqual(['John']);

    // Optional missing bom-authors.json is fetched only once across bom <-> bible-bom transitions
    await act(async () => {
      root.render(React.createElement(HookReader, { scope: 'bom' }));
      await new Promise((r) => setTimeout(r, 30));
    });
    const bomAuthorsCallsBefore = fetchMock.mock.calls.filter(([u]) =>
      String(u).includes('bom-authors')
    ).length;
    expect(bomAuthorsCallsBefore).toBe(1);
    await act(async () => {
      root.render(React.createElement(HookReader, { scope: 'bible-bom' }));
      await new Promise((r) => setTimeout(r, 30));
    });
    const bomAuthorsCallsAfter = fetchMock.mock.calls.filter(([u]) =>
      String(u).includes('bom-authors')
    ).length;
    expect(bomAuthorsCallsAfter).toBe(1);

    // Unmounting aborts in-flight volume fetches via AbortSignal
    let capturedOtSignal: AbortSignal | undefined;
    globalThis.fetch = vi.fn((url: RequestInfo | URL, init?: RequestInit) => {
      if (String(url).includes('old-testament')) {
        capturedOtSignal = init?.signal ?? undefined;
        return new Promise<Response>(() => {});
      }
      return Promise.resolve({ ok: true, json: async () => [] } as Response);
    }) as typeof fetch;
    const abortContainer = document.createElement('div');
    const abortRoot = createRoot(abortContainer);
    await act(async () => {
      abortRoot.render(React.createElement(HookReader, { scope: 'bible' }));
      await new Promise((r) => setTimeout(r, 15));
    });
    expect(capturedOtSignal).toBeDefined();
    expect(capturedOtSignal?.aborted).toBe(false);
    act(() => {
      abortRoot.unmount();
    });
    expect(capturedOtSignal?.aborted).toBe(true);

    // Aborting mid-flight before bom-authors settles does not permanently block retrying bom-authors
    let bomAuthorsAttempts = 0;
    const sampleBomAuthors = {
      plateWriters: ['Nephi'],
      speakers: ['Nephi'],
      speakerWordCounts: { Nephi: 600 },
      books: {},
    };
    globalThis.fetch = vi.fn((url: RequestInfo | URL, init?: RequestInit) => {
      const s = String(url);
      if (s.includes('bom-authors')) {
        bomAuthorsAttempts += 1;
        if (bomAuthorsAttempts === 1) {
          return new Promise<Response>((_res, rej) => {
            init?.signal?.addEventListener('abort', () =>
              rej(new DOMException('Aborted', 'AbortError'))
            );
          });
        }
        return Promise.resolve({ ok: true, json: async () => sampleBomAuthors } as Response);
      }
      return Promise.resolve({
        ok: true,
        json: async () => (s.includes('bible-authors') ? sampleAuthors : sampleBook),
      } as Response);
    }) as typeof fetch;

    const retryAbortContainer = document.createElement('div');
    const retryAbortRoot = createRoot(retryAbortContainer);
    await act(async () => {
      retryAbortRoot.render(React.createElement(HookReader, { scope: 'bom' }));
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(bomAuthorsAttempts).toBe(1);
    await act(async () => {
      retryAbortRoot.render(React.createElement(HookReader, { scope: 'all' }));
      await new Promise((r) => setTimeout(r, 20));
    });
    await act(async () => {
      retryAbortRoot.render(React.createElement(HookReader, { scope: 'bom' }));
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(bomAuthorsAttempts).toBe(2);
    expect(latestState!.bomAuthors?.speakers).toEqual(['Nephi']);
    act(() => {
      retryAbortRoot.unmount();
    });

    globalThis.fetch = prevFetch;
  });

  it('supports InspectorPanel passage sort toggle, filter input, and full chapter reader dialog', async () => {
    const onChangePassageSort = vi.fn();
    const onChangePassageQuery = vi.fn();

    const root = createRoot(container);
    act(() => {
      root.render(
        React.createElement(InspectorPanel, {
          activeTab: 'passages',
          onChangeTab: vi.fn(),
          allBooks: [
            {
              name: 'John',
              abbrev: 'John',
              chapters: [
                ['Chapter one verse.'],
                ['Chapter two verse.'],
                [
                  'Verse one.',
                  'Verse two.',
                  ...Array.from({ length: 13 }, (_, idx) => `Verse ${idx + 3}.`),
                  'For God so loved the world, that he gave his only begotten Son.',
                ],
              ],
            },
          ],
          isCustomScope: false,
          selectedWord: 'god',
          selectedWordDisplay: 'God',
          selectedWordFreq: 10,
          focalWord: 'god',
          isFocalWord: true,
          relatedWords: [],
          selectedPair: ['god', 'love'],
          selectedPairDisplays: ['God', 'Love'],
          evidenceResult: {
            totalCount: 1,
            bookCounts: { John: 1 },
            matches: [
              {
                segmentId: 'John:3:16',
                reference: 'John 3:16',
                bookName: 'John',
                chapter: 3,
                verse: 16,
                author: 'John',
                text: 'For God so loved the world, that he gave his only begotten Son.',
                minDistance: 2,
                occurrences: [],
                highlights: [
                  { start: 4, end: 7, role: 'a' },
                  { start: 11, end: 16, role: 'b' },
                ],
              },
            ],
          },
          bookFilter: null,
          onChangeBookFilter: vi.fn(),
          onCenterOnWord: vi.fn(),
          onSelectPair: vi.fn(),
          onClearPair: vi.fn(),
          journalEntries: [],
          onToggleSaveVerse: vi.fn(),
          onToggleSavePair: vi.fn(),
          onUpdateJournalNote: vi.fn(),
          onRemoveJournalEntry: vi.fn(),
          passageSort: 'distance',
          onChangePassageSort,
          passageQuery: '',
          onChangePassageQuery,
        })
      );
    });

    const canonicalBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent === 'Canonical'
    )!;
    act(() => {
      canonicalBtn.click();
    });
    expect(onChangePassageSort).toHaveBeenCalledWith('canonical');

    const filterInput = container.querySelector(
      'input[aria-label="Filter matching passages"]'
    ) as HTMLInputElement;
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(filterInput, 'world');
      filterInput.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(onChangePassageQuery).toHaveBeenCalledWith('world');

    const fullChapterBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Full chapter')
    )!;
    act(() => {
      fullChapterBtn.click();
    });
    const dialog = container.querySelector('[role="dialog"]');
    expect(dialog?.textContent).toContain('John 3');
    expect(dialog?.textContent).toContain('begotten Son');
    expect(dialog?.querySelectorAll('mark').length).toBeGreaterThan(0);

    // Step backward cleanly to John 2 via Prev button
    const prevBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.getAttribute('aria-label') === 'Previous chapter'
    )!;
    act(() => {
      prevBtn.click();
    });
    expect(container.querySelector('[role="dialog"]')?.textContent).toContain('John 2');
  });

  it('triggers one-click onExcludeWord directly from Related Words list', () => {
    const onExcludeWord = vi.fn();
    const root = createRoot(container);
    act(() => {
      root.render(
        React.createElement(InspectorPanel, {
          activeTab: 'related',
          onChangeTab: vi.fn(),
          allBooks: [],
          isCustomScope: false,
          selectedWord: 'jesus',
          selectedWordDisplay: 'Jesus',
          selectedWordFreq: 100,
          focalWord: 'jesus',
          isFocalWord: true,
          relatedWords: [
            {
              word: 'grace',
              displayWord: 'Grace',
              frequency: 30,
              cooccurrenceCount: 12,
              distanceWeightedScore: 8,
              pmiScore: 1.5,
              score: 8,
              avgDistance: 2.4,
            },
          ],
          selectedPair: null,
          selectedPairDisplays: null,
          evidenceResult: { matches: [], totalCount: 0, bookCounts: {} },
          bookFilter: null,
          onChangeBookFilter: vi.fn(),
          onCenterOnWord: vi.fn(),
          onSelectPair: vi.fn(),
          onClearPair: vi.fn(),
          journalEntries: [],
          onToggleSaveVerse: vi.fn(),
          onToggleSavePair: vi.fn(),
          onUpdateJournalNote: vi.fn(),
          onRemoveJournalEntry: vi.fn(),
          onExcludeWord,
        })
      );
    });

    const excludeBtn = container.querySelector(
      'button[aria-label="Exclude Grace"]'
    ) as HTMLButtonElement;
    expect(excludeBtn).not.toBeNull();
    act(() => {
      excludeBtn.click();
    });
    expect(onExcludeWord).toHaveBeenCalledWith('grace');
  });

  it('re-sends buckets and segments cleanly to new Workers under React StrictMode remounts', async () => {
    const prevWorker = globalThis.Worker;
    class StatefulMockWorker {
      private state = createAuthorCompareWorkerState();
      private proxState = createProximityWorkerState();
      private isProx: boolean;
      onmessage: ((e: MessageEvent) => void) | null = null;
      constructor(url: URL) {
        this.isProx = String(url).includes('proximityWorker');
      }
      postMessage(data: unknown) {
        const res = this.isProx
          ? this.proxState.handleMessage(data as never)
          : this.state.handleMessage(data as never);
        if (res && this.onmessage) {
          Promise.resolve().then(() => {
            this.onmessage?.({ data: res } as MessageEvent);
          });
        }
      }
      terminate() {}
    }
    (globalThis as unknown as { Worker: unknown }).Worker = StatefulMockWorker;

    try {
      const segs = parseCustomTextToSegments('Jesus wept. Jesus is Christ.', 'John');
      const stableBuckets = [
        {
          id: 'bible:John',
          name: 'John',
          subtitle: 'John',
          volume: 'Bible' as const,
          wordCountEstimate: 6,
          segments: segs,
        },
      ];

      let latestCompare: ReturnType<typeof useAuthorComparison> | null = null;
      let latestProx: ReturnType<typeof useProximityAnalysis> | null = null;

      function StrictHarness() {
        latestCompare = useAuthorComparison(
          stableBuckets,
          { ...BASE_INITIAL_SETTINGS, minWordFreq: 1 },
          'jesus'
        );
        latestProx = useProximityAnalysis({
          segments: segs,
          authorSegments: null,
          settings: { ...BASE_INITIAL_SETTINGS, minWordFreq: 1 },
          viewMode: 'ego',
          focalWord: 'jesus',
          selectedWord: 'jesus',
          selectedPair: null,
          bridgePair: ['grace', 'peace'],
          maxGraphNodesEgo: 10,
          maxGraphNodesGlobal: 20,
          includeCrossLinks: true,
          bookFilter: null,
          maxPassages: 20,
        });
        return null;
      }

      const root = createRoot(container);
      await act(async () => {
        root.render(React.createElement(StrictMode, null, React.createElement(StrictHarness)));
        await new Promise((r) => setTimeout(r, 30));
      });

      expect(latestCompare!.cardStats).toHaveLength(1);
      expect(latestCompare!.cardStats[0].wordCount).toBe(2);
      expect(latestCompare!.cardStats[0].related.map((r) => r.word)).toContain('christ');
      expect(latestProx!.graphData.nodes.length).toBeGreaterThan(0);

      act(() => {
        root.unmount();
      });
    } finally {
      (globalThis as unknown as { Worker: unknown }).Worker = prevWorker;
    }
  });

  it('keeps isAnalyzing true synchronously until Worker replies and shows loading card instead of empty state', async () => {
    const prevWorker = globalThis.Worker;
    const prevResizeObserver = globalThis.ResizeObserver;
    const pendingReplies: Array<() => void> = [];
    let latestWorkerInstance: DelayedProximityWorker | null = null;

    class DelayedProximityWorker {
      private proxState = createProximityWorkerState();
      onmessage: ((event: MessageEvent) => void) | null = null;
      onerror: ((event: ErrorEvent) => void) | null = null;

      constructor() {
        latestWorkerInstance = this;
      }

      postMessage(data: unknown) {
        const res = this.proxState.handleMessage(data as never);
        if (res) {
          pendingReplies.push(() => {
            this.onmessage?.({ data: res } as MessageEvent);
          });
        }
      }

      terminate() {}
    }

    class MockResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    }

    (globalThis as unknown as { Worker: unknown }).Worker = DelayedProximityWorker;
    (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = MockResizeObserver;

    try {
      const observations: Array<{ isAnalyzing: boolean; nodeCount: number }> = [];
      let triggerSegments!: () => void;

      function Harness() {
        const [segments, setSegments] = React.useState<ReturnType<typeof parseCustomTextToSegments>>(
          []
        );
        triggerSegments = () =>
          setSegments(
            parseCustomTextToSegments('Jesus Christ grace truth love. Grace and peace.', 'John')
          );

        const analysis = useProximityAnalysis({
          segments,
          authorSegments: null,
          settings: { ...BASE_INITIAL_SETTINGS, minWordFreq: 1 },
          viewMode: 'ego',
          focalWord: 'christ',
          selectedWord: 'christ',
          selectedPair: null,
          bridgePair: ['grace', 'peace'],
          maxGraphNodesEgo: 10,
          maxGraphNodesGlobal: 20,
          includeCrossLinks: true,
          bookFilter: null,
          maxPassages: 20,
        });

        observations.push({
          isAnalyzing: analysis.isAnalyzing,
          nodeCount: analysis.graphData.nodes.length,
        });

        return (
          <NetworkGraph
            graphData={analysis.graphData}
            viewMode="ego"
            isLoading={analysis.isAnalyzing}
            selectedWord={null}
            selectedPair={null}
            onSelectNode={() => {}}
            onFocusNode={() => {}}
            onSelectLink={() => {}}
          />
        );
      }

      const container = document.createElement('div');
      const root = createRoot(container);

      await act(async () => {
        root.render(<Harness />);
      });

      await act(async () => {
        triggerSegments();
      });

      // Immediately after segments load (before the delayed Worker posts back),
      // isAnalyzing must be true and the empty-state message must NOT appear.
      const pendingObs = observations[observations.length - 1];
      expect(pendingObs.isAnalyzing).toBe(true);
      expect(pendingObs.nodeCount).toBe(0);
      expect(container.textContent).toContain('Building proximity network');
      expect(container.textContent).not.toContain('No matching connections found');

      // Triggering worker.onerror clears isAnalyzing cleanly instead of deadlocking on pending segments
      await act(async () => {
        triggerSegments();
      });
      expect(observations[observations.length - 1].isAnalyzing).toBe(true);
      await act(async () => {
        latestWorkerInstance?.onerror?.(new Event('error') as ErrorEvent);
      });
      expect(observations[observations.length - 1].isAnalyzing).toBe(false);

      // Flush Worker replies and verify analysis settles with rendered nodes.
      await act(async () => {
        while (pendingReplies.length > 0) {
          pendingReplies.shift()?.();
        }
      });
      const settledObs = observations[observations.length - 1];
      expect(settledObs.isAnalyzing).toBe(false);
      expect(settledObs.nodeCount).toBeGreaterThan(0);

      // Also verify non-loading empty state shows the empty message.
      await act(async () => {
        root.render(
          <NetworkGraph
            graphData={{ nodes: [], links: [], clusterCount: 0 }}
            viewMode="global"
            isLoading={false}
            selectedWord={null}
            selectedPair={null}
            onSelectNode={() => {}}
            onFocusNode={() => {}}
            onSelectLink={() => {}}
          />,
        );
      });
      expect(container.textContent).toContain('No matching connections found');
      expect(container.textContent).not.toContain('Building proximity network');

      act(() => {
        root.unmount();
      });
    } finally {
      (globalThis as unknown as { Worker: unknown }).Worker = prevWorker;
      (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = prevResizeObserver;
    }
  });

  it('supports variant autocomplete and interactive triad inspection in BridgeWordsView, Compare Two loading, and Journal search/chapter actions', async () => {
    const onInspectTriad = vi.fn();
    const onChangePair = vi.fn();
    const bridgeItems: BridgeWordItem[] = [
      {
        word: 'faith',
        displayWord: 'faith',
        frequency: 24,
        scoreToA: 5.2,
        scoreToB: 4.1,
        bridgeScore: 4.6,
        countWithA: 6,
        countWithB: 5,
        avgDistToA: 2.1,
        avgDistToB: 2.4,
        sharedVerseCount: 3,
      },
    ];

    const root = createRoot(container);
    await act(async () => {
      root.render(
        <BridgeWordsView
          vocabulary={[
            { id: 0, word: 'love', displayWord: 'love', frequency: 80, variants: ['charity', 'loveth'] },
            { id: 1, word: 'grace', displayWord: 'grace', frequency: 60 },
            { id: 2, word: 'peace', displayWord: 'peace', frequency: 50 },
          ]}
          bridges={bridgeItems}
          wordA="grace"
          wordB="peace"
          displayA="grace"
          displayB="peace"
          hasA={true}
          hasB={true}
          onChangePair={onChangePair}
          onInspectBridgeLink={() => {}}
          onInspectTriad={onInspectTriad}
          onFocusWordInGraph={() => {}}
        />
      );
    });

    // SVG nodes & links expose keyboard accessibility attributes
    const svgButtons = container.querySelectorAll('svg [role="button"][tabindex="0"]');
    expect(svgButtons.length).toBeGreaterThanOrEqual(5);

    // Clicking "All 3 in 3 verses ->" triggers triad lookup
    const triadBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('All 3 in 3 verses')
    );
    expect(triadBtn).toBeDefined();
    await act(async () => {
      triadBtn!.click();
    });
    expect(onInspectTriad).toHaveBeenCalledWith('grace', 'peace', 'faith');

    // Typing variant "charity" surfaces "love (via charity)" in autocomplete dropdown
    const firstInput = container.querySelector('input[aria-label="First bridge word"]') as HTMLInputElement;
    await act(async () => {
      firstInput.focus();
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      setter.call(firstInput, 'char');
      firstInput.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(container.textContent).toContain('via charity');

    // Export Markdown & CSV helpers for author grid
    const gridCards = [
      {
        bucket: {
          id: 'bible:Paul',
          name: 'Paul',
          subtitle: 'Romans–Philemon',
          volume: 'Bible' as const,
          wordCountEstimate: 32000,
          segments: [],
        },
        resolvedFocalWord: 'grace',
        wordCount: 100,
        displayWord: 'Grace',
        perThousandWords: 3.1,
        totalRawTokens: 32000,
        related: [
          {
            word: 'peace',
            displayWord: 'peace',
            frequency: 45,
            cooccurrenceCount: 22,
            distanceWeightedScore: 10,
            pmiScore: 3,
            score: 10,
            avgDistance: 2.3,
          },
        ],
      },
    ];
    expect(formatAuthorGridMarkdown(gridCards, 'Grace', 'Bible Authors')).toContain('## Paul');
    expect(formatAuthorGridCsv(gridCards, 'Grace')).toContain(
      'Paul,Romans–Philemon,Bible,Grace,100,3.10,32000,peace (22x)'
    );
    expect(
      formatAuthorGridCsv(
        [
          {
            ...gridCards[0],
            bucket: { ...gridCards[0].bucket, subtitle: 'Romans, 1–2 Cor' },
          },
        ],
        'Grace'
      )
    ).toContain('Paul,"Romans, 1–2 Cor",Bible,Grace');

    // InspectorPanel: Journal search filtering & chapter reader bookmarking
    const onToggleSaveVerse = vi.fn();
    await act(async () => {
      root.render(
        <InspectorPanel
          activeTab="journal"
          onChangeTab={() => {}}
          allBooks={[
            {
              name: 'John',
              abbrev: 'Jhn',
              chapters: [['For God so loved the world.', 'He that loveth me is loved.']],
            },
          ]}
          isCustomScope={false}
          selectedWord="love"
          selectedWordDisplay="love"
          selectedWordFreq={2}
          focalWord="love"
          isFocalWord={true}
          relatedWords={[]}
          selectedPair={null}
          selectedPairDisplays={null}
          vocabulary={[
            { id: 0, word: 'love', displayWord: 'love', frequency: 2, variants: ['loved', 'loveth'] },
          ]}
          evidenceResult={{ matches: [], totalCount: 0, bookCounts: {} }}
          bookFilter={null}
          onChangeBookFilter={() => {}}
          onCenterOnWord={() => {}}
          onSelectPair={() => {}}
          onClearPair={() => {}}
          journalEntries={[
            {
              id: 'verse:John:1:1',
              kind: 'verse',
              reference: 'John 1:1',
              text: 'In the beginning was the Word.',
              note: 'Creation theme',
              createdAt: '2026-01-01T00:00:00.000Z',
            },
            {
              id: 'verse:Rom:5:1',
              kind: 'verse',
              reference: 'Romans 5:1',
              text: 'We have peace with God.',
              note: 'Justification',
              createdAt: '2026-01-01T00:00:00.000Z',
            },
          ]}
          onToggleSaveVerse={onToggleSaveVerse}
          onToggleSavePair={() => {}}
          onUpdateJournalNote={() => {}}
          onRemoveJournalEntry={() => {}}
        />
      );
    });

    const journalSearch = container.querySelector('input[aria-label="Filter study journal entries"]') as HTMLInputElement;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      setter.call(journalSearch, 'Justification');
      journalSearch.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(container.textContent).toContain('Romans 5:1');
    expect(container.textContent).not.toContain('John 1:1');

    // WritersComparisonView in Compare Two loading state
    const prevWorker = globalThis.Worker;
    class NeverReplyWorker {
      onmessage: ((e: MessageEvent) => void) | null = null;
      postMessage() {}
      terminate() {}
    }
    (globalThis as unknown as { Worker: unknown }).Worker = NeverReplyWorker;
    try {
      await act(async () => {
        root.render(
          <WritersComparisonView
            books={[
              { name: 'Matthew', abbrev: 'Mat', chapters: [['Jesus Christ, son of David. '.repeat(40)]] },
              { name: 'John', abbrev: 'Jhn', chapters: [['In the beginning was the Word. '.repeat(40)]] },
            ]}
            scope="all"
            settings={{ ...BASE_INITIAL_SETTINGS, minWordFreq: 1 }}
            focalWord="christ"
            bibleAuthors={{
              writers: ['Matthew', 'John'],
              chapters: { Matthew: ['Matthew'], John: ['John'] },
            }}
            bomAuthors={null}
            bomAuthorMode="speakers"
            onChangeBomAuthorMode={() => {}}
            onSelectWord={() => {}}
            onInspectAuthorPair={() => {}}
            compareMode="diff"
            minAuthorWords={0}
          />
        );
      });
      expect(container.textContent).toContain('Analyzing authors across scripture');
      expect(container.textContent).not.toContain('at least 2 authors above');
    } finally {
      (globalThis as unknown as { Worker: unknown }).Worker = prevWorker;
    }

    // InspectorPanel Passages: Full chapter reader highlights canonical variants & bookmarks chapter verses
    await act(async () => {
      root.render(
        <InspectorPanel
          activeTab="passages"
          onChangeTab={() => {}}
          allBooks={[
            {
              name: 'John',
              abbrev: 'Jhn',
              chapters: [['For God so loved the world.', 'He that loveth me is loved.']],
            },
          ]}
          isCustomScope={false}
          selectedWord="love"
          selectedWordDisplay="love"
          selectedWordFreq={2}
          focalWord="love"
          isFocalWord={true}
          relatedWords={[]}
          selectedPair={null}
          selectedPairDisplays={null}
          vocabulary={[
            { id: 0, word: 'love', displayWord: 'love', frequency: 2, variants: ['loved', 'loveth'] },
          ]}
          evidenceResult={{
            totalCount: 1,
            bookCounts: { John: 1 },
            matches: [
              {
                segmentId: 'John:1:1',
                reference: 'John 1:1',
                bookName: 'John',
                chapter: 1,
                verse: 1,
                text: 'For God so loved the world.',
                minDistance: 0,
                occurrences: [],
                highlights: [{ start: 11, end: 16, role: 'a' }],
              },
            ],
          }}
          bookFilter={null}
          onChangeBookFilter={() => {}}
          onCenterOnWord={() => {}}
          onSelectPair={() => {}}
          onClearPair={() => {}}
          journalEntries={[]}
          onToggleSaveVerse={onToggleSaveVerse}
          onToggleSavePair={() => {}}
          onUpdateJournalNote={() => {}}
          onRemoveJournalEntry={() => {}}
        />
      );
    });

    const fullChapterBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Full chapter')
    );
    expect(fullChapterBtn).toBeDefined();
    await act(async () => {
      fullChapterBtn!.click();
    });

    const dialog = container.querySelector('[role="dialog"]');
    expect(dialog).not.toBeNull();
    expect(dialog!.textContent).toContain('2 verses');
    const highlightedMarks = Array.from(dialog!.querySelectorAll('mark')).map((m) =>
      m.textContent?.toLowerCase()
    );
    expect(highlightedMarks).toContain('loved');
    expect(highlightedMarks).toContain('loveth');

    const chapterBookmarkV2 = dialog!.querySelector('button[aria-label="Bookmark John 1:2"]');
    expect(chapterBookmarkV2).not.toBeNull();
    await act(async () => {
      (chapterBookmarkV2 as HTMLButtonElement).click();
    });
    expect(onToggleSaveVerse).toHaveBeenCalledWith(
      expect.objectContaining({ reference: 'John 1:2', verse: 2 })
    );

    // NetworkGraph cluster isolate dims unrelated clusters
    const prevRO = globalThis.ResizeObserver;
    (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
    try {
      await act(async () => {
        root.render(
          <NetworkGraph
            graphData={{
              clusterCount: 2,
              nodes: [
                { id: 'faith', label: 'Faith', frequency: 20, degree: 1, totalStrength: 5, cluster: 0 },
                { id: 'hope', label: 'Hope', frequency: 18, degree: 1, totalStrength: 4, cluster: 0 },
                { id: 'law', label: 'Law', frequency: 15, degree: 1, totalStrength: 3, cluster: 1 },
              ],
              links: [
                {
                  id: 'faith::hope',
                  source: 'faith',
                  target: 'hope',
                  cooccurrenceCount: 4,
                  distanceWeightedScore: 3,
                  pmiScore: 2,
                  score: 3,
                  normalizedWeight: 0.9,
                  avgDistance: 1.5,
                },
              ],
            }}
            viewMode="global"
            selectedWord={null}
            selectedPair={null}
            onSelectNode={() => {}}
            onFocusNode={() => {}}
            onSelectLink={() => {}}
          />
        );
      });
      const isolateBtn = container.querySelector('button[aria-label="Isolate cluster Faith"]') as HTMLButtonElement;
      expect(isolateBtn).not.toBeNull();
      await act(async () => {
        isolateBtn.click();
      });
      expect(isolateBtn.getAttribute('aria-pressed')).toBe('true');
      const lawNode = container.querySelector('g[data-node-id="law"]') as SVGGElement;
      expect(lawNode.style.opacity).toBe('0.25');
    } finally {
      (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = prevRO;
    }

    // InspectorPanel empty pair state explains 0 matches and offers single-word fallback
    const onClearPair = vi.fn();
    await act(async () => {
      root.render(
        <InspectorPanel
          activeTab="passages"
          onChangeTab={() => {}}
          allBooks={[]}
          isCustomScope={false}
          isLoading={false}
          selectedWord="grace"
          selectedWordDisplay="Grace"
          selectedWordFreq={10}
          focalWord="grace"
          isFocalWord={true}
          relatedWords={[]}
          selectedPair={['paul', 'grace']}
          selectedPairDisplays={['Paul', 'Grace']}
          evidenceResult={{ totalCount: 0, bookCounts: {}, matches: [] }}
          bookFilter={null}
          onChangeBookFilter={() => {}}
          onCenterOnWord={() => {}}
          onSelectPair={() => {}}
          onClearPair={onClearPair}
          journalEntries={[]}
          onToggleSaveVerse={() => {}}
          onToggleSavePair={() => {}}
          onUpdateJournalNote={() => {}}
          onRemoveJournalEntry={() => {}}
        />
      );
    });
    expect(container.textContent).toContain('connect “Paul” and “Grace”');
    const aloneBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('View “Grace” alone')
    );
    expect(aloneBtn).toBeDefined();
    await act(async () => {
      aloneBtn!.click();
    });
    expect(onClearPair).toHaveBeenCalledTimes(1);

    act(() => {
      root.unmount();
    });
  });

  it('supports author search, hidden-author recovery hints, author swap in Compare Two, and ControlsSidebar reset', async () => {
    const root = createRoot(container);

    // 1. ControlsSidebar Reset button appears when hasCustomSettings is true and triggers onResetSettings
    const onResetSettings = vi.fn();
    await act(async () => {
      root.render(
        <ControlsSidebar
          scope="all"
          customTitle=""
          authorOptions={[]}
          selectedAuthorId={null}
          onChangeSelectedAuthor={() => {}}
          onChangeScope={() => {}}
          onOpenCustomModal={() => {}}
          settings={{ ...BASE_INITIAL_SETTINGS, windowSize: 12 }}
          onUpdateSettings={() => {}}
          hasCustomSettings={true}
          onResetSettings={onResetSettings}
          viewMode="ego"
          maxGraphNodes={22}
          onChangeMaxGraphNodes={() => {}}
          includeCrossLinks={true}
          onToggleCrossLinks={() => {}}
          suggestedWords={[]}
          focalWord="jesus"
          onSelectSuggestedWord={() => {}}
          corpusStats={{ segmentCount: 10, vocabCount: 20, totalTokens: 100 }}
        />
      );
    });
    const resetBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.trim() === 'Reset'
    ) as HTMLButtonElement;
    expect(resetBtn).toBeDefined();
    resetBtn.focus();
    await act(async () => {
      resetBtn.click();
      await new Promise((r) => setTimeout(r, 25));
    });
    expect(onResetSettings).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(
      container.querySelector('input[aria-label="Word distance window"]')
    );

    // 2. WritersComparisonView Find author input + hidden small-author hint + Swap button
    const onChangeDiffAuthors = vi.fn();
    await act(async () => {
      root.render(
        <WritersComparisonView
          books={[
            {
              name: 'Matthew',
              abbrev: 'Mat',
              chapters: [['Jesus Christ grace peace. '.repeat(260)]],
            },
            {
              name: 'John',
              abbrev: 'Jhn',
              chapters: [['Jesus Christ love truth. '.repeat(260)]],
            },
            {
              name: 'Jude',
              abbrev: 'Jud',
              chapters: [['Jesus mercy peace grace. '.repeat(12)]],
            },
          ]}
          scope="all"
          settings={{ ...BASE_INITIAL_SETTINGS, minWordFreq: 1 }}
          focalWord="jesus"
          bibleAuthors={{
            writers: ['Matthew', 'John', 'Jude'],
            chapters: { Matthew: ['Matthew'], John: ['John'], Jude: ['Jude'] },
          }}
          bomAuthors={null}
          bomAuthorMode="speakers"
          onChangeBomAuthorMode={() => {}}
          onSelectWord={() => {}}
          onInspectAuthorPair={() => {}}
          minAuthorWords={1000}
        />
      );
      await new Promise((r) => setTimeout(r, 20));
    });

    const findInput = container.querySelector('input[aria-label="Find author"]') as HTMLInputElement;
    expect(findInput).not.toBeNull();
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      setter.call(findInput, 'Jude');
      findInput.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(container.textContent).toContain('1 under 1,000 words');
    const includeBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Include all text lengths')
    );
    expect(includeBtn).toBeDefined();
    await act(async () => {
      includeBtn!.click();
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(container.textContent).toContain('Jude');

    // Swap button flips Author A and Author B in Compare Two
    await act(async () => {
      root.render(
        <WritersComparisonView
          books={[
            { name: 'Matthew', abbrev: 'Mat', chapters: [['Jesus Christ grace. '.repeat(260)]] },
            { name: 'John', abbrev: 'Jhn', chapters: [['Jesus Christ love. '.repeat(260)]] },
          ]}
          scope="all"
          settings={{ ...BASE_INITIAL_SETTINGS, minWordFreq: 1 }}
          focalWord="jesus"
          bibleAuthors={{
            writers: ['Matthew', 'John'],
            chapters: { Matthew: ['Matthew'], John: ['John'] },
          }}
          bomAuthors={null}
          bomAuthorMode="speakers"
          onChangeBomAuthorMode={() => {}}
          onSelectWord={() => {}}
          onInspectAuthorPair={() => {}}
          compareMode="diff"
          minAuthorWords={0}
          diffAuthorAId="bible:Matthew"
          diffAuthorBId="bible:John"
          onChangeDiffAuthors={onChangeDiffAuthors}
        />
      );
      await new Promise((r) => setTimeout(r, 20));
    });
    const swapBtn = container.querySelector(
      'button[aria-label="Swap Author A and Author B"]'
    ) as HTMLButtonElement;
    expect(swapBtn).not.toBeNull();
    await act(async () => {
      swapBtn.click();
    });
    expect(onChangeDiffAuthors).toHaveBeenCalledWith('bible:John', 'bible:Matthew');

    // InspectorPanel Study Journal supports creating standalone custom notes
    const onAddJournalNote = vi.fn();
    await act(async () => {
      root.render(
        <InspectorPanel
          activeTab="journal"
          onChangeTab={() => {}}
          allBooks={[]}
          isCustomScope={false}
          selectedWord="grace"
          selectedWordDisplay="Grace"
          selectedWordFreq={10}
          focalWord="grace"
          isFocalWord={true}
          relatedWords={[]}
          selectedPair={null}
          selectedPairDisplays={null}
          evidenceResult={{
            totalCount: 0,
            bookCounts: {},
            matches: [],
          }}
          bookFilter={null}
          onChangeBookFilter={() => {}}
          onCenterOnWord={() => {}}
          onSelectPair={() => {}}
          onClearPair={() => {}}
          journalEntries={[]}
          onToggleSaveVerse={() => {}}
          onToggleSavePair={() => {}}
          onAddJournalNote={onAddJournalNote}
          onUpdateJournalNote={() => {}}
          onRemoveJournalEntry={() => {}}
        />
      );
    });
    const addNoteBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Add note')
    );
    expect(addNoteBtn).toBeDefined();
    await act(async () => {
      addNoteBtn!.click();
    });
    const titleInput = container.querySelector(
      'input[aria-label="New reflection title"]'
    ) as HTMLInputElement;
    const bodyInput = container.querySelector(
      'textarea[aria-label="New reflection body"]'
    ) as HTMLTextAreaElement;
    expect(titleInput).not.toBeNull();
    expect(bodyInput).not.toBeNull();
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(
        titleInput,
        'Grace & Covenant'
      );
      titleInput.dispatchEvent(new Event('input', { bubbles: true }));
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(
        bodyInput,
        'Compare Paul and Nephi on grace.'
      );
      bodyInput.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const saveNoteBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Save note')
    );
    await act(async () => {
      saveNoteBtn!.click();
    });
    expect(onAddJournalNote).toHaveBeenCalledWith(
      'Grace & Covenant',
      'Compare Paul and Nephi on grace.'
    );

    // BridgeWordsView: Swap button and ArrowDown+Enter combobox selection
    const onChangeBridgePair = vi.fn();
    await act(async () => {
      root.render(
        <BridgeWordsView
          vocabulary={[
            { id: 1, word: 'grace', displayWord: 'Grace', frequency: 120 },
            { id: 2, word: 'peace', displayWord: 'Peace', frequency: 90 },
            { id: 3, word: 'grant', displayWord: 'Grant', frequency: 25 },
          ]}
          bridges={[]}
          wordA="grace"
          wordB="peace"
          displayA="Grace"
          displayB="Peace"
          hasA={true}
          hasB={true}
          onChangePair={onChangeBridgePair}
          onInspectBridgeLink={() => {}}
          onFocusWordInGraph={() => {}}
        />
      );
    });
    const swapBridgeBtn = container.querySelector(
      'button[aria-label="Swap bridge words"]'
    ) as HTMLButtonElement;
    expect(swapBridgeBtn).not.toBeNull();
    await act(async () => {
      swapBridgeBtn.click();
    });
    expect(onChangeBridgePair).toHaveBeenCalledWith('peace', 'grace');

    const firstBridgeInput = container.querySelector(
      'input[aria-label="First bridge word"]'
    ) as HTMLInputElement;
    await act(async () => {
      firstBridgeInput.focus();
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(
        firstBridgeInput,
        'gr'
      );
      firstBridgeInput.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => {
      firstBridgeInput.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true })
      );
    });
    await act(async () => {
      firstBridgeInput.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
      );
    });
    expect(onChangeBridgePair).toHaveBeenLastCalledWith('grant', 'grace');

    // BridgeWordsView exposes Copy bridge words as Markdown alongside Export .md when bridges exist
    await act(async () => {
      root.render(
        <BridgeWordsView
          vocabulary={[
            { id: 1, word: 'grace', displayWord: 'Grace', frequency: 120 },
            { id: 2, word: 'peace', displayWord: 'Peace', frequency: 90 },
          ]}
          bridges={[
            {
              word: 'faith',
              displayWord: 'Faith',
              frequency: 110,
              scoreToA: 12,
              scoreToB: 10,
              bridgeScore: 10.9,
              countWithA: 8,
              countWithB: 7,
              avgDistToA: 2.1,
              avgDistToB: 2.4,
              sharedVerseCount: 2,
            },
          ]}
          wordA="grace"
          wordB="peace"
          displayA="Grace"
          displayB="Peace"
          hasA={true}
          hasB={true}
          onChangePair={() => {}}
          onInspectBridgeLink={() => {}}
          onFocusWordInGraph={() => {}}
        />
      );
    });
    expect(
      container.querySelector('button[aria-label="Copy bridge words as Markdown"]')
    ).not.toBeNull();
    expect(
      container.querySelector('svg[aria-label="Bridge concepts diagram connecting Grace and Peace"]')
    ).not.toBeNull();

    // InspectorPanel Passages: shows Copy & Export .md buttons when matches exist
    await act(async () => {
      root.render(
        <InspectorPanel
          activeTab="passages"
          onChangeTab={() => {}}
          allBooks={[]}
          isCustomScope={false}
          selectedWord="grace"
          selectedWordDisplay="Grace"
          selectedWordFreq={10}
          focalWord="grace"
          isFocalWord={true}
          relatedWords={[]}
          selectedPair={null}
          selectedPairDisplays={null}
          evidenceResult={{
            totalCount: 1,
            bookCounts: { Romans: 1 },
            matches: [
              {
                segmentId: 'Romans:1:7',
                reference: 'Romans 1:7',
                bookName: 'Romans',
                chapter: 1,
                verse: 7,
                text: 'Grace to you and peace from God our Father.',
                minDistance: 0,
                occurrences: [],
                highlights: [],
              },
            ],
          }}
          bookFilter={null}
          onChangeBookFilter={() => {}}
          onCenterOnWord={() => {}}
          onSelectPair={() => {}}
          onClearPair={() => {}}
          journalEntries={[]}
          onToggleSaveVerse={() => {}}
          onToggleSavePair={() => {}}
          onUpdateJournalNote={() => {}}
          onRemoveJournalEntry={() => {}}
        />
      );
    });
    expect(container.querySelector('button[aria-label="Copy matching passages"]')).not.toBeNull();
    expect(
      container.querySelector('button[aria-label="Export matching passages as Markdown"]')
    ).not.toBeNull();

    // InspectorPanel Related: displays grouped surface Forms chips and Read verses shortcut
    const onChangeTab = vi.fn();
    await act(async () => {
      root.render(
        <InspectorPanel
          activeTab="related"
          onChangeTab={onChangeTab}
          allBooks={[]}
          isCustomScope={false}
          selectedWord="mercy"
          selectedWordDisplay="Mercy"
          selectedWordFreq={42}
          focalWord="mercy"
          isFocalWord={true}
          vocabulary={[
            {
              id: 1,
              word: 'mercy',
              displayWord: 'Mercy',
              frequency: 42,
              variants: ['mercy', 'mercies', 'merciful'],
            },
          ]}
          relatedWords={[]}
          selectedPair={null}
          selectedPairDisplays={null}
          evidenceResult={{ totalCount: 0, bookCounts: {}, matches: [] }}
          bookFilter={null}
          onChangeBookFilter={() => {}}
          onCenterOnWord={() => {}}
          onSelectPair={() => {}}
          onClearPair={() => {}}
          journalEntries={[]}
          onToggleSaveVerse={() => {}}
          onToggleSavePair={() => {}}
          onUpdateJournalNote={() => {}}
          onRemoveJournalEntry={() => {}}
        />
      );
    });
    expect(container.textContent).toContain('Forms:');
    expect(container.textContent).toContain('mercies');
    expect(container.textContent).toContain('merciful');
    const readVersesBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Read verses')
    );
    expect(readVersesBtn).toBeDefined();
    await act(async () => {
      readVersesBtn!.click();
    });
    expect(onChangeTab).toHaveBeenCalledWith('passages');

    // ControlsSidebar: groups Bible Authors and Book of Mormon Voices into optgroups when both exist
    await act(async () => {
      root.render(
        <ControlsSidebar
          scope="bible-bom"
          customTitle="Custom Text"
          authorOptions={[
            {
              id: 'bible:Paul',
              name: 'Paul',
              subtitle: 'Romans',
              volume: 'Bible',
              wordCountEstimate: 30000,
              segments: [],
            },
            {
              id: 'bom:Nephi',
              name: 'Nephi (Son of Lehi)',
              subtitle: '1–2 Nephi',
              volume: 'Book of Mormon',
              wordCountEstimate: 25000,
              segments: [],
            },
          ]}
          selectedAuthorId={null}
          onChangeSelectedAuthor={() => {}}
          onChangeScope={() => {}}
          onOpenCustomModal={() => {}}
          settings={BASE_INITIAL_SETTINGS}
          onUpdateSettings={() => {}}
          viewMode="ego"
          maxGraphNodes={22}
          onChangeMaxGraphNodes={() => {}}
          includeCrossLinks={true}
          onToggleCrossLinks={() => {}}
          suggestedWords={[]}
          focalWord="grace"
          onSelectSuggestedWord={() => {}}
          corpusStats={{ segmentCount: 100, vocabCount: 500, totalTokens: 1000 }}
        />
      );
    });
    const optgroups = Array.from(
      container.querySelectorAll('select[aria-label="Filter by Author or Speaker"] optgroup')
    ).map((g) => g.getAttribute('label'));
    expect(optgroups).toEqual(['Bible Authors (1)', 'Book of Mormon Voices (1)']);
    expect(container.querySelector('select[aria-label="Scripture scope"]')).not.toBeNull();
    expect(container.querySelector('input[aria-label="Word distance window"]')).not.toBeNull();
    expect(container.querySelector('input[aria-label="Minimum word appearances"]')).not.toBeNull();
    expect(
      container.querySelector('input[aria-label="Exclude word from analysis"]')
    ).not.toBeNull();

    // CSV formula neutralization protects spreadsheet exports
    const formulaSafeCsv = formatAuthorGridCsv(
      [
        {
          bucket: {
            id: 'bible:Paul',
            name: '=SUM(1+1)',
            subtitle: 'Romans',
            volume: 'Bible',
            wordCountEstimate: 1000,
            segments: [],
          },
          resolvedFocalWord: 'grace',
          wordCount: 5,
          displayWord: 'Grace',
          perThousandWords: 5,
          totalRawTokens: 1000,
          related: [],
        },
      ],
      'Grace'
    );
    expect(formulaSafeCsv).toContain("'=SUM(1+1)");

    // WritersComparisonView Compare Two: renders Copy Diff button and prevents self-comparison on stale fallback
    await act(async () => {
      root.render(
        <WritersComparisonView
          books={[
            { name: 'Matthew', abbrev: 'Mat', chapters: [['Jesus Christ grace. '.repeat(260)]] },
            { name: 'John', abbrev: 'Jhn', chapters: [['Jesus Christ love. '.repeat(260)]] },
          ]}
          scope="all"
          settings={{ ...BASE_INITIAL_SETTINGS, minWordFreq: 1 }}
          focalWord="jesus"
          bibleAuthors={{
            writers: ['Matthew', 'John'],
            chapters: { Matthew: ['Matthew'], John: ['John'] },
          }}
          bomAuthors={null}
          bomAuthorMode="speakers"
          onChangeBomAuthorMode={() => {}}
          onSelectWord={() => {}}
          onInspectAuthorPair={() => {}}
          compareMode="diff"
          minAuthorWords={0}
          diffAuthorAId="bible:NonExistent"
          diffAuthorBId="bible:Matthew"
        />
      );
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(
      container.querySelector('button[aria-label="Copy author diff as Markdown"]')
    ).not.toBeNull();
    expect(
      (container.querySelector('select[aria-label="Compare Author A"]') as HTMLSelectElement).value
    ).toBe('bible:Matthew');
    expect(
      (container.querySelector('select[aria-label="Compare Author B"]') as HTMLSelectElement).value
    ).toBe('bible:John');
    expect(container.textContent).toContain('Companions near “jesus” not paired with it in John');
    expect(
      container.querySelector('button[aria-label="Read Matthew passages pairing jesus and Christ"]')
    ).not.toBeNull();

    // WritersComparisonView All Authors grid exposes Copy comparison as Markdown button
    await act(async () => {
      root.render(
        <WritersComparisonView
          books={[
            { name: 'Matthew', abbrev: 'Mat', chapters: [['Jesus Christ grace. '.repeat(260)]] },
            { name: 'John', abbrev: 'Jhn', chapters: [['Jesus Christ love. '.repeat(260)]] },
          ]}
          scope="all"
          settings={{ ...BASE_INITIAL_SETTINGS, minWordFreq: 1 }}
          focalWord="jesus"
          bibleAuthors={{
            writers: ['Matthew', 'John'],
            chapters: { Matthew: ['Matthew'], John: ['John'] },
          }}
          bomAuthors={null}
          bomAuthorMode="speakers"
          onChangeBomAuthorMode={() => {}}
          onSelectWord={() => {}}
          onInspectAuthorPair={() => {}}
          compareMode="grid"
          minAuthorWords={0}
        />
      );
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(
      container.querySelector('button[aria-label="Copy comparison as Markdown"]')
    ).not.toBeNull();

    // Unfiltered empty author grid reveals recovery button to include short texts
    await act(async () => {
      root.render(
        <WritersComparisonView
          books={[
            { name: 'Matthew', abbrev: 'Mat', chapters: [['Jesus Christ grace. '.repeat(260)]] },
            { name: 'Jude', abbrev: 'Jud', chapters: [['Contend earnestly for faith.']] },
          ]}
          scope="all"
          settings={{ ...BASE_INITIAL_SETTINGS, minWordFreq: 1 }}
          focalWord="contend"
          bibleAuthors={{
            writers: ['Matthew', 'Jude'],
            chapters: { Matthew: ['Matthew'], Jude: ['Jude'] },
          }}
          bomAuthors={null}
          bomAuthorMode="speakers"
          onChangeBomAuthorMode={() => {}}
          onSelectWord={() => {}}
          onInspectAuthorPair={() => {}}
          compareMode="grid"
        />
      );
      await new Promise((r) => setTimeout(r, 20));
    });
    const includeShortBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Include all text lengths')
    );
    expect(includeShortBtn).toBeDefined();
    await act(async () => {
      includeShortBtn!.click();
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(container.textContent).toContain('Jude');

    // Study Journal shows date label and filter-scoped Copy (1) / Export (1) .md counts
    await act(async () => {
      root.render(
        <InspectorPanel
          activeTab="journal"
          onChangeTab={() => {}}
          allBooks={[]}
          isCustomScope={false}
          selectedWord="grace"
          selectedWordDisplay="Grace"
          selectedWordFreq={10}
          focalWord="grace"
          isFocalWord={true}
          relatedWords={[]}
          selectedPair={null}
          selectedPairDisplays={null}
          evidenceResult={{ totalCount: 0, bookCounts: {}, matches: [] }}
          bookFilter={null}
          onChangeBookFilter={() => {}}
          onCenterOnWord={() => {}}
          onSelectPair={() => {}}
          onClearPair={() => {}}
          journalEntries={[
            {
              id: 'verse:Romans:5:1',
              kind: 'verse',
              reference: 'Romans 5:1',
              text: 'Peace with God.',
              note: 'Justification',
              createdAt: '2026-12-22T12:00:00.000Z',
            },
            {
              id: 'note:2',
              kind: 'note',
              reference: 'Alma 32 Study',
              note: 'Seed of faith',
              createdAt: '2026-12-22T12:00:00.000Z',
            },
          ]}
          onToggleSaveVerse={() => {}}
          onToggleSavePair={() => {}}
          onUpdateJournalNote={() => {}}
          onRemoveJournalEntry={() => {}}
        />
      );
    });
    const journalFilter = container.querySelector(
      'input[aria-label="Filter study journal entries"]'
    ) as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(
        journalFilter,
        'Romans'
      );
      journalFilter.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(container.textContent).toContain('Copy (1)');
    expect(container.textContent).toContain('Export (1) .md');
    expect(container.textContent).toContain('Dec 22');

    // InspectorPanel Passages: Show all books & Clear filter recovery buttons in empty filtered states
    const onClearBookFilter = vi.fn();
    const onClearPassageQuery = vi.fn();
    await act(async () => {
      root.render(
        <InspectorPanel
          activeTab="passages"
          onChangeTab={() => {}}
          allBooks={[]}
          isCustomScope={false}
          selectedWord="grace"
          selectedWordDisplay="Grace"
          selectedWordFreq={10}
          focalWord="grace"
          isFocalWord={true}
          relatedWords={[]}
          selectedPair={null}
          selectedPairDisplays={null}
          evidenceResult={{ totalCount: 1, bookCounts: { Romans: 1 }, matches: [] }}
          bookFilter="Jude"
          onChangeBookFilter={onClearBookFilter}
          onCenterOnWord={() => {}}
          onSelectPair={() => {}}
          onClearPair={() => {}}
          journalEntries={[]}
          onToggleSaveVerse={() => {}}
          onToggleSavePair={() => {}}
          onUpdateJournalNote={() => {}}
          onRemoveJournalEntry={() => {}}
        />
      );
    });
    const showAllBooksBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Show all books')
    );
    expect(showAllBooksBtn).toBeDefined();
    await act(async () => {
      showAllBooksBtn!.click();
    });
    expect(onClearBookFilter).toHaveBeenCalledWith(null);

    await act(async () => {
      root.render(
        <InspectorPanel
          activeTab="passages"
          onChangeTab={() => {}}
          allBooks={[]}
          isCustomScope={false}
          selectedWord="grace"
          selectedWordDisplay="Grace"
          selectedWordFreq={10}
          focalWord="grace"
          isFocalWord={true}
          relatedWords={[]}
          selectedPair={null}
          selectedPairDisplays={null}
          evidenceResult={{ totalCount: 1, bookCounts: { Romans: 1 }, matches: [] }}
          bookFilter={null}
          passageQuery="nonexistent"
          onChangePassageQuery={onClearPassageQuery}
          onChangeBookFilter={() => {}}
          onCenterOnWord={() => {}}
          onSelectPair={() => {}}
          onClearPair={() => {}}
          journalEntries={[]}
          onToggleSaveVerse={() => {}}
          onToggleSavePair={() => {}}
          onUpdateJournalNote={() => {}}
          onRemoveJournalEntry={() => {}}
        />
      );
    });
    const clearFilterBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Clear filter')
    );
    expect(clearFilterBtn).toBeDefined();
    await act(async () => {
      clearFilterBtn!.click();
    });
    expect(onClearPassageQuery).toHaveBeenCalledWith('');

    // NetworkGraph toolbar renders zoom readout inside Fit graph to view control
    await act(async () => {
      root.render(
        <NetworkGraph
          graphData={{
            nodes: [
              { id: 'grace', label: 'Grace', frequency: 10, degree: 1, totalStrength: 5, cluster: 0, isFocal: true },
              { id: 'peace', label: 'Peace', frequency: 5, degree: 1, totalStrength: 5, cluster: 1 },
            ],
            links: [
              {
                id: 'grace::peace',
                source: 'grace',
                target: 'peace',
                cooccurrenceCount: 4,
                distanceWeightedScore: 2,
                pmiScore: 1,
                score: 2,
                normalizedWeight: 1,
                avgDistance: 2,
                isFocalLink: true,
              },
            ],
            clusterCount: 2,
          }}
          viewMode="ego"
          selectedWord="grace"
          selectedPair={null}
          onSelectNode={() => {}}
          onFocusNode={() => {}}
          onSelectLink={() => {}}
        />
      );
    });
    const fitBtn = container.querySelector('button[aria-label="Fit graph to view"]');
    expect(fitBtn?.textContent).toContain('100%');

    // Full Chapter Reader highlights base tokens matched via trailing possessives (e.g. Jesus')
    await act(async () => {
      root.render(
        <InspectorPanel
          activeTab="passages"
          onChangeTab={() => {}}
          allBooks={[
            { name: 'John', abbrev: 'Jhn', chapters: [["Keep Jesus' word."]] },
          ]}
          isCustomScope={false}
          selectedWord="jesus"
          selectedWordDisplay="Jesus"
          selectedWordFreq={1}
          focalWord="jesus"
          isFocalWord={true}
          relatedWords={[]}
          selectedPair={null}
          selectedPairDisplays={null}
          vocabulary={[{ id: 0, word: 'jesus', displayWord: 'Jesus', frequency: 1 }]}
          evidenceResult={{
            totalCount: 1,
            bookCounts: { John: 1 },
            matches: [
              {
                segmentId: 'John:1:1',
                reference: 'John 1:1',
                bookName: 'John',
                chapter: 1,
                verse: 1,
                text: "Keep Jesus' word.",
                minDistance: 0,
                occurrences: [],
                highlights: [{ start: 5, end: 11, role: 'a' }],
              },
            ],
          }}
          bookFilter={null}
          onChangeBookFilter={() => {}}
          onCenterOnWord={() => {}}
          onSelectPair={() => {}}
          onClearPair={() => {}}
          journalEntries={[]}
          onToggleSaveVerse={() => {}}
          onToggleSavePair={() => {}}
          onUpdateJournalNote={() => {}}
          onRemoveJournalEntry={() => {}}
        />
      );
    });
    const chBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Full chapter')
    );
    await act(async () => {
      chBtn!.click();
    });
    const possessiveDialog = container.querySelector('[role="dialog"]');
    expect(possessiveDialog?.textContent).toContain('1 verse');
    expect(
      Array.from(possessiveDialog?.querySelectorAll('mark') ?? []).map((m) => m.textContent)
    ).toContain('Jesus');

    act(() => {
      root.unmount();
    });
  });

  it('supports Journal category filtering, connection/chapter jumps, and Bridge variant resolution + clear controls', async () => {
    const root = createRoot(container);

    const onSelectPair = vi.fn();
    await act(async () => {
      root.render(
        <InspectorPanel
          activeTab="journal"
          onChangeTab={() => {}}
          allBooks={[
            { name: 'Romans', abbrev: 'Rom', chapters: [['For by grace are ye saved.', 'Therefore being justified by faith.']] },
          ]}
          isCustomScope={false}
          selectedWord="grace"
          selectedWordDisplay="Grace"
          selectedWordFreq={10}
          focalWord="grace"
          isFocalWord={true}
          relatedWords={[]}
          selectedPair={null}
          selectedPairDisplays={null}
          evidenceResult={{ totalCount: 0, bookCounts: {}, matches: [] }}
          bookFilter={null}
          onChangeBookFilter={() => {}}
          onCenterOnWord={() => {}}
          onSelectPair={onSelectPair}
          onClearPair={() => {}}
          journalEntries={[
            {
              id: 'verse:Romans:1:2',
              kind: 'verse',
              reference: 'Romans 1:2',
              text: 'Therefore being justified by faith.',
              note: '',
              createdAt: '2026-12-24T12:00:00Z',
            },
            {
              id: 'pair:faith::grace',
              kind: 'pair',
              reference: 'Connection: Faith ↔ Grace',
              wordA: 'faith',
              wordB: 'grace',
              note: 'Key Pauline pairing',
              createdAt: '2026-12-24T12:05:00Z',
            },
          ]}
          onToggleSaveVerse={() => {}}
          onToggleSavePair={() => {}}
          onUpdateJournalNote={() => {}}
          onRemoveJournalEntry={() => {}}
        />
      );
    });

    // Category filter pills show accurate counts and narrow cards cleanly
    const connectionsFilterBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Connections (1)')
    );
    expect(connectionsFilterBtn).toBeDefined();
    await act(async () => {
      connectionsFilterBtn!.click();
    });
    expect(container.textContent).toContain('Connection: Faith ↔ Grace');
    expect(container.textContent).not.toContain('Romans 1:2');

    // Open connection button jumps straight back to the saved word pair
    const openConnBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Open connection')
    );
    expect(openConnBtn).toBeDefined();
    await act(async () => {
      openConnBtn!.click();
    });
    expect(onSelectPair).toHaveBeenCalledWith('faith', 'grace');

    // Switch to Verses filter and open saved verse in Full Chapter Reader
    const versesFilterBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Verses (1)')
    );
    await act(async () => {
      versesFilterBtn!.click();
    });
    const verseChapterBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Full chapter')
    );
    expect(verseChapterBtn).toBeDefined();
    await act(async () => {
      verseChapterBtn!.click();
    });
    expect(container.querySelector('[role="dialog"]')?.textContent).toContain('Romans 1');

    // BridgeWordsView resolves typed variants (loveth -> love) on submit and supports Clear button
    const onChangeBridgePair = vi.fn();
    await act(async () => {
      root.render(
        <BridgeWordsView
          vocabulary={[
            { id: 0, word: 'love', displayWord: 'Love', frequency: 50, variants: ['love', 'loveth'] },
            { id: 1, word: 'grace', displayWord: 'Grace', frequency: 40 },
          ]}
          bridges={[]}
          wordA="faith"
          wordB="grace"
          displayA="Faith"
          displayB="Grace"
          hasA={true}
          hasB={true}
          onChangePair={onChangeBridgePair}
          onInspectBridgeLink={() => {}}
          onFocusWordInGraph={() => {}}
        />
      );
    });

    const inputA = container.querySelector('input[aria-label="First bridge word"]') as HTMLInputElement;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(inputA, 'loveth');
      inputA.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => {
      const form = inputA.closest('form')!;
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    expect(onChangeBridgePair).toHaveBeenCalledWith('love', 'grace');

    const clearABtn = container.querySelector('button[aria-label="Clear first bridge word"]') as HTMLButtonElement;
    expect(clearABtn).toBeDefined();
    await act(async () => {
      clearABtn.click();
    });
    expect(inputA.value).toBe('');

    // ControlsSidebar renders "Clear all" when multiple custom excluded words exist
    const onUpdateSettings = vi.fn();
    await act(async () => {
      root.render(
        <ControlsSidebar
          scope="all"
          customTitle=""
          authorOptions={[]}
          selectedAuthorId={null}
          onChangeSelectedAuthor={() => {}}
          onChangeScope={() => {}}
          onOpenCustomModal={() => {}}
          settings={{ ...BASE_INITIAL_SETTINGS, customStopwords: ['behold', 'verily'] }}
          onUpdateSettings={onUpdateSettings}
          viewMode="ego"
          maxGraphNodes={22}
          onChangeMaxGraphNodes={() => {}}
          includeCrossLinks={true}
          onToggleCrossLinks={() => {}}
          suggestedWords={[]}
          focalWord="jesus"
          onSelectSuggestedWord={() => {}}
          corpusStats={{ segmentCount: 10, vocabCount: 20, totalTokens: 100 }}
        />
      );
    });
    const clearAllExcludedBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Clear all'
    );
    expect(clearAllExcludedBtn).toBeDefined();
    await act(async () => {
      clearAllExcludedBtn!.click();
    });
    expect(onUpdateSettings).toHaveBeenCalledWith({ customStopwords: [] });

    // Single-word Passages header shows active Author badge and All authors reset action
    const onClearAuthorFilter = vi.fn();
    await act(async () => {
      root.render(
        <InspectorPanel
          activeTab="passages"
          onChangeTab={() => {}}
          allBooks={[]}
          isCustomScope={false}
          selectedWord="grace"
          selectedWordDisplay="Grace"
          selectedWordFreq={10}
          focalWord="grace"
          isFocalWord={true}
          relatedWords={[]}
          selectedPair={null}
          selectedPairDisplays={null}
          evidenceResult={{ totalCount: 1, bookCounts: {}, matches: [] }}
          bookFilter={null}
          activeAuthorName="Paul"
          onClearAuthorFilter={onClearAuthorFilter}
          onChangeBookFilter={() => {}}
          onCenterOnWord={() => {}}
          onSelectPair={() => {}}
          onClearPair={() => {}}
          journalEntries={[]}
          onToggleSaveVerse={() => {}}
          onToggleSavePair={() => {}}
          onUpdateJournalNote={() => {}}
          onRemoveJournalEntry={() => {}}
        />
      );
    });
    expect(container.textContent).toContain('Author: Paul');
    const allAuthorsBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'All authors'
    );
    expect(allAuthorsBtn).toBeDefined();
    await act(async () => {
      allAuthorsBtn!.click();
    });
    expect(onClearAuthorFilter).toHaveBeenCalledTimes(1);

    // BridgeWordsView SVG diagram renders 14px hit targets and updates header stats on focus
    await act(async () => {
      root.render(
        <BridgeWordsView
          vocabulary={[]}
          bridges={[
            {
              word: 'spirit',
              displayWord: 'Spirit',
              frequency: 30,
              countWithA: 7,
              countWithB: 5,
              avgDistToA: 2.1,
              avgDistToB: 2.4,
              scoreToA: 10,
              scoreToB: 8,
              bridgeScore: 9,
              sharedVerseCount: 3,
            },
          ]}
          wordA="grace"
          wordB="peace"
          displayA="Grace"
          displayB="Peace"
          hasA={true}
          hasB={true}
          onChangePair={() => {}}
          onInspectBridgeLink={() => {}}
          onFocusWordInGraph={() => {}}
        />
      );
    });
    const hitPath = container.querySelector('svg path[stroke="transparent"][stroke-width="14"]') as SVGElement | null;
    expect(hitPath).not.toBeNull();
    await act(async () => {
      hitPath!.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    });
    expect(container.textContent).toContain('Spirit: Grace 7× · Peace 5× · All 3 in 3');

    // InspectorPanel Related tab author badge, capitalized Pair with, aria-pressed book bar, and vv. X-Y chapter subtitle
    await act(async () => {
      root.render(
        <InspectorPanel
          activeTab="related"
          onChangeTab={() => {}}
          allBooks={[]}
          isCustomScope={false}
          selectedWord="grace"
          selectedWordDisplay="Grace"
          selectedWordFreq={10}
          focalWord="jesus"
          isFocalWord={false}
          relatedWords={[]}
          selectedPair={null}
          selectedPairDisplays={null}
          vocabulary={[{ id: 0, word: 'jesus', displayWord: 'Jesus', frequency: 25 }]}
          evidenceResult={{ totalCount: 0, bookCounts: {}, matches: [] }}
          bookFilter={null}
          activeAuthorName="Paul"
          onChangeBookFilter={() => {}}
          onCenterOnWord={() => {}}
          onSelectPair={() => {}}
          onClearPair={() => {}}
          journalEntries={[]}
          onToggleSaveVerse={() => {}}
          onToggleSavePair={() => {}}
          onUpdateJournalNote={() => {}}
          onRemoveJournalEntry={() => {}}
        />
      );
    });
    expect(container.textContent).toContain('Author: Paul');

    await act(async () => {
      root.render(
        <InspectorPanel
          activeTab="passages"
          onChangeTab={() => {}}
          allBooks={[
            { name: 'Romans', abbrev: 'Rom', chapters: [['For by grace are ye saved.', 'And through faith in Jesus.']] },
          ]}
          isCustomScope={false}
          selectedWord="grace"
          selectedWordDisplay="Grace"
          selectedWordFreq={10}
          focalWord="jesus"
          isFocalWord={false}
          relatedWords={[]}
          selectedPair={null}
          selectedPairDisplays={null}
          vocabulary={[{ id: 0, word: 'jesus', displayWord: 'Jesus', frequency: 25 }]}
          evidenceResult={{
            totalCount: 1,
            bookCounts: { Romans: 1 },
            matches: [
              {
                segmentId: 'Romans:1:1..2',
                reference: 'Romans 1:1–2',
                bookName: 'Romans',
                chapter: 1,
                verse: 1,
                endChapter: 1,
                endVerse: 2,
                text: 'For by grace are ye saved. And through faith in Jesus.',
                minDistance: 2,
                occurrences: [],
                highlights: [],
              },
            ],
          }}
          bookFilter="Romans"
          onChangeBookFilter={() => {}}
          onCenterOnWord={() => {}}
          onSelectPair={() => {}}
          onClearPair={() => {}}
          journalEntries={[]}
          onToggleSaveVerse={() => {}}
          onToggleSavePair={() => {}}
          onUpdateJournalNote={() => {}}
          onRemoveJournalEntry={() => {}}
        />
      );
    });
    expect(container.textContent).toContain('Pair with “Jesus”');
    const romansBar = container.querySelector('button[aria-label="Romans: 1 match"]');
    expect(romansBar?.getAttribute('aria-pressed')).toBe('true');

    const openChapterBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Full chapter')
    );
    await act(async () => {
      openChapterBtn!.click();
    });
    expect(container.querySelector('[role="dialog"]')?.textContent).toContain('Highlighting vv. 1–2');

    // ControlsSidebar normalizes punctuation when adding excluded words & exposes ARIA + multi-book count
    const onUpdateExclude = vi.fn();
    await act(async () => {
      root.render(
        <ControlsSidebar
          scope="books:Isaiah,2 Nephi"
          customTitle=""
          authorOptions={[]}
          selectedAuthorId={null}
          onChangeSelectedAuthor={() => {}}
          onChangeScope={() => {}}
          onOpenCustomModal={() => {}}
          settings={{ ...BASE_INITIAL_SETTINGS, customStopwords: [] }}
          onUpdateSettings={onUpdateExclude}
          viewMode="ego"
          maxGraphNodes={22}
          onChangeMaxGraphNodes={() => {}}
          includeCrossLinks={true}
          onToggleCrossLinks={() => {}}
          suggestedWords={[]}
          focalWord="jesus"
          onSelectSuggestedWord={() => {}}
          corpusStats={{ segmentCount: 10, vocabCount: 20, totalTokens: 100 }}
        />
      );
    });
    const multiBookToggle = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Combine Multiple Books')
    );
    expect(multiBookToggle?.getAttribute('aria-expanded')).toBe('false');
    expect(multiBookToggle?.textContent).toContain('2');

    const excludeInput = container.querySelector('input[aria-label="Exclude word from analysis"]') as HTMLInputElement;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(excludeInput, 'Grace,');
      excludeInput.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => {
      excludeInput.closest('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    expect(onUpdateExclude).toHaveBeenCalledWith({ customStopwords: ['grace'] });

    // NetworkGraph Freeze layout button reflects aria-pressed state
    await act(async () => {
      root.render(
        <NetworkGraph
          graphData={{
            nodes: [{ id: 'grace', label: 'Grace', frequency: 10, degree: 0, totalStrength: 0, cluster: 0, isFocal: true }],
            links: [],
            clusterCount: 1,
          }}
          viewMode="ego"
          selectedWord="grace"
          selectedPair={null}
          onSelectNode={() => {}}
          onFocusNode={() => {}}
          onSelectLink={() => {}}
        />
      );
    });
    const freezeBtn = container.querySelector('button[aria-label="Freeze layout"]') as HTMLButtonElement;
    expect(freezeBtn.getAttribute('aria-pressed')).toBe('false');
    await act(async () => {
      freezeBtn.click();
    });
    const resumeBtn = container.querySelector('button[aria-label="Resume layout physics"]') as HTMLButtonElement;
    expect(resumeBtn.getAttribute('aria-pressed')).toBe('true');

    // ControlsSidebar marks theme pills absent from availableWords as disabled
    await act(async () => {
      root.render(
        <ControlsSidebar
          scope="all"
          customTitle=""
          authorOptions={[]}
          selectedAuthorId={null}
          onChangeSelectedAuthor={() => {}}
          onChangeScope={() => {}}
          onOpenCustomModal={() => {}}
          settings={BASE_INITIAL_SETTINGS}
          onUpdateSettings={() => {}}
          viewMode="ego"
          maxGraphNodes={22}
          onChangeMaxGraphNodes={() => {}}
          includeCrossLinks={true}
          onToggleCrossLinks={() => {}}
          suggestedWords={[]}
          availableWords={new Set(['jesus', 'christ'])}
          focalWord="jesus"
          onSelectSuggestedWord={() => {}}
          corpusStats={{ segmentCount: 10, vocabCount: 2, totalTokens: 20 }}
        />
      );
    });
    const jesusPill = Array.from(container.querySelectorAll('button')).find((b) => b.textContent === 'Jesus');
    const redeemerPill = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent === 'Redeemer'
    );
    expect(jesusPill?.disabled).toBe(false);
    expect(redeemerPill?.disabled).toBe(true);
    expect(redeemerPill?.getAttribute('title')).toContain('does not appear');

    // Compare Two preserves off-scope diff pair when browsing grid mode, and resolves cleanly in diff mode
    const onChangeDiffAuthors = vi.fn();
    const padPaul = Array.from({ length: 12 }, () => 'grace faith peace').join(' ');
    const padJames = Array.from({ length: 12 }, () => 'faith works truth').join(' ');
    const padMatt = Array.from({ length: 12 }, () => 'kingdom heaven mercy').join(' ');
    await act(async () => {
      root.render(
        <WritersComparisonView
          books={[
            { name: 'Romans', abbrev: 'Rom', chapters: [[padPaul]] },
            { name: 'James', abbrev: 'Jas', chapters: [[padJames]] },
            { name: 'Matthew', abbrev: 'Mat', chapters: [[padMatt]] },
          ]}
          scope="all"
          settings={{ ...BASE_INITIAL_SETTINGS, minWordFreq: 1 }}
          focalWord="faith"
          bibleAuthors={{
            writers: ['Paul', 'James', 'Matthew'],
            chapters: { Romans: ['Paul'], James: ['James'], Matthew: ['Matthew'] },
          }}
          bomAuthors={null}
          bomAuthorMode="speakers"
          onChangeBomAuthorMode={() => {}}
          onSelectWord={() => {}}
          onInspectAuthorPair={() => {}}
          compareMode="grid"
          minAuthorWords={0}
          diffAuthorAId="bom:Nephi (Son of Lehi)"
          diffAuthorBId="bom:Jacob"
          onChangeDiffAuthors={onChangeDiffAuthors}
        />
      );
    });
    expect(onChangeDiffAuthors).not.toHaveBeenCalled();

    await act(async () => {
      root.render(
        <WritersComparisonView
          books={[
            { name: 'Romans', abbrev: 'Rom', chapters: [[padPaul]] },
            { name: 'James', abbrev: 'Jas', chapters: [[padJames]] },
            { name: 'Matthew', abbrev: 'Mat', chapters: [[padMatt]] },
          ]}
          scope="all"
          settings={{ ...BASE_INITIAL_SETTINGS, minWordFreq: 1 }}
          focalWord="faith"
          bibleAuthors={{
            writers: ['Paul', 'James', 'Matthew'],
            chapters: { Romans: ['Paul'], James: ['James'], Matthew: ['Matthew'] },
          }}
          bomAuthors={null}
          bomAuthorMode="speakers"
          onChangeBomAuthorMode={() => {}}
          onSelectWord={() => {}}
          onInspectAuthorPair={() => {}}
          compareMode="diff"
          minAuthorWords={0}
          diffAuthorAId="bom:Nephi (Son of Lehi)"
          diffAuthorBId="bom:Jacob"
          onChangeDiffAuthors={onChangeDiffAuthors}
        />
      );
    });
    const selectB = container.querySelector('select[aria-label="Compare Author B"]') as HTMLSelectElement;
    expect(selectB.value).toBe('bible:James');
    await act(async () => {
      selectB.value = 'bible:Matthew';
      selectB.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(onChangeDiffAuthors).toHaveBeenLastCalledWith('bible:Paul', 'bible:Matthew');

    // Compare mode toggle exposes accurate aria-pressed state
    const compareTwoBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Compare Two'
    );
    expect(compareTwoBtn?.getAttribute('aria-pressed')).toBe('true');

    // Saving a new Journal note clears a conflicting "Verses" category filter so the new note shows
    const onAddJournalNote = vi.fn();
    await act(async () => {
      root.render(
        <InspectorPanel
          activeTab="journal"
          onChangeTab={() => {}}
          allBooks={[]}
          isCustomScope={false}
          selectedWord="grace"
          selectedWordDisplay="Grace"
          selectedWordFreq={10}
          focalWord="grace"
          isFocalWord={true}
          relatedWords={[]}
          selectedPair={null}
          selectedPairDisplays={null}
          evidenceResult={{ totalCount: 0, bookCounts: {}, matches: [] }}
          bookFilter={null}
          onChangeBookFilter={() => {}}
          onCenterOnWord={() => {}}
          onSelectPair={() => {}}
          onClearPair={() => {}}
          journalEntries={[
            {
              id: 'verse:Romans:1:1',
              kind: 'verse',
              reference: 'Romans 1:1',
              text: 'Paul, a servant of Jesus Christ',
              note: '',
              createdAt: '2026-12-25T12:00:00Z',
            },
          ]}
          onToggleSaveVerse={() => {}}
          onToggleSavePair={() => {}}
          onAddJournalNote={onAddJournalNote}
          onUpdateJournalNote={() => {}}
          onRemoveJournalEntry={() => {}}
        />
      );
    });
    const versesBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Verses (1)')
    );
    await act(async () => {
      versesBtn!.click();
    });
    expect(versesBtn?.getAttribute('aria-pressed')).toBe('true');
    const addNoteBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Add note')
    );
    await act(async () => {
      addNoteBtn!.click();
    });
    const noteTitleInput = container.querySelector('input[aria-label="New reflection title"]') as HTMLInputElement;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(noteTitleInput, 'Pauline Grace');
      noteTitleInput.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => {
      noteTitleInput.closest('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    expect(onAddJournalNote).toHaveBeenCalledWith('Pauline Grace', '');
    const allFilterBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('All (1)')
    );
    expect(allFilterBtn?.getAttribute('aria-pressed')).toBe('true');

    // Inspector tablist ARIA roles and Full Chapter Reader Copy button
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });
    await act(async () => {
      root.render(
        <InspectorPanel
          activeTab="passages"
          onChangeTab={() => {}}
          allBooks={[
            { name: 'Romans', abbrev: 'Rom', chapters: [['Verse one.', 'Verse two.']] },
          ]}
          isCustomScope={false}
          selectedWord="verse"
          selectedWordDisplay="Verse"
          selectedWordFreq={2}
          focalWord="verse"
          isFocalWord={true}
          relatedWords={[]}
          selectedPair={null}
          selectedPairDisplays={null}
          evidenceResult={{
            totalCount: 1,
            bookCounts: { Romans: 1 },
            matches: [
              {
                segmentId: 'Romans:1:1',
                reference: 'Romans 1:1',
                bookName: 'Romans',
                chapter: 1,
                verse: 1,
                text: 'Verse one.',
                minDistance: 0,
                occurrences: [],
                highlights: [],
              },
            ],
          }}
          bookFilter={null}
          onChangeBookFilter={() => {}}
          onCenterOnWord={() => {}}
          onSelectPair={() => {}}
          onClearPair={() => {}}
          journalEntries={[]}
          onToggleSaveVerse={() => {}}
          onToggleSavePair={() => {}}
          onUpdateJournalNote={() => {}}
          onRemoveJournalEntry={() => {}}
        />
      );
    });
    const passagesTab = Array.from(container.querySelectorAll('button')).find(
      (b) => b.getAttribute('aria-pressed') === 'true' && b.textContent?.includes('Passages')
    );
    expect(passagesTab).toBeDefined();
    const bookmarkBtn = container.querySelector('button[aria-label="Bookmark Romans 1:1 in Journal"]');
    expect(bookmarkBtn?.getAttribute('aria-pressed')).toBe('false');
    const expandContextBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Read in chapter context')
    );
    expect(expandContextBtn?.getAttribute('aria-expanded')).toBe('false');

    const openCopyChapterBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Full chapter')
    );
    await act(async () => {
      openCopyChapterBtn!.click();
    });
    const copyChapterBtn = container.querySelector(
      'button[aria-label="Copy Romans 1"]'
    ) as HTMLButtonElement | null;
    expect(copyChapterBtn).not.toBeNull();
    await act(async () => {
      copyChapterBtn!.click();
    });
    expect(writeText).toHaveBeenCalledWith('Romans 1\n1 Verse one.\n2 Verse two.');

    // Related tab Copy button & empty-state Lower minimum action + ControlsSidebar lens aria-pressed
    await act(async () => {
      root.render(
        <InspectorPanel
          activeTab="related"
          onChangeTab={() => {}}
          allBooks={[]}
          isCustomScope={false}
          selectedWord="grace"
          selectedWordDisplay="Grace"
          selectedWordFreq={12}
          focalWord="grace"
          isFocalWord={true}
          relatedWords={[
            {
              word: 'peace',
              displayWord: 'Peace',
              frequency: 10,
              cooccurrenceCount: 6,
              distanceWeightedScore: 3,
              pmiScore: 1,
              score: 3,
              avgDistance: 2.5,
            },
          ]}
          selectedPair={null}
          selectedPairDisplays={null}
          evidenceResult={{ totalCount: 0, bookCounts: {}, matches: [] }}
          bookFilter={null}
          onChangeBookFilter={() => {}}
          onCenterOnWord={() => {}}
          onSelectPair={() => {}}
          onClearPair={() => {}}
          journalEntries={[]}
          onToggleSaveVerse={() => {}}
          onToggleSavePair={() => {}}
          onUpdateJournalNote={() => {}}
          onRemoveJournalEntry={() => {}}
        />
      );
    });
    const copyRelatedBtn = container.querySelector('button[aria-label="Copy related words"]') as HTMLButtonElement | null;
    expect(copyRelatedBtn).not.toBeNull();
    await act(async () => {
      copyRelatedBtn!.click();
    });
    expect(writeText).toHaveBeenLastCalledWith(
      '# Closest Related Words: Grace (12×)\n\n1. **Peace** — 6× (avg 2.5 wds)\n'
    );

    const onLowerMin = vi.fn();
    await act(async () => {
      root.render(
        <InspectorPanel
          activeTab="related"
          onChangeTab={() => {}}
          allBooks={[]}
          isCustomScope={false}
          selectedWord="grace"
          selectedWordDisplay="Grace"
          selectedWordFreq={2}
          focalWord="grace"
          isFocalWord={true}
          relatedWords={[]}
          selectedPair={null}
          selectedPairDisplays={null}
          evidenceResult={{ totalCount: 0, bookCounts: {}, matches: [] }}
          bookFilter={null}
          onChangeBookFilter={() => {}}
          onCenterOnWord={() => {}}
          onSelectPair={() => {}}
          onClearPair={() => {}}
          journalEntries={[]}
          onToggleSaveVerse={() => {}}
          onToggleSavePair={() => {}}
          onUpdateJournalNote={() => {}}
          onRemoveJournalEntry={() => {}}
          minWordFreq={5}
          onLowerMinFreq={onLowerMin}
        />
      );
    });
    const lowerBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Lower minimum from 5× to 1×')
    );
    expect(lowerBtn).toBeDefined();
    await act(async () => {
      lowerBtn!.click();
    });
    expect(onLowerMin).toHaveBeenCalledTimes(1);

    await act(async () => {
      root.render(
        <ControlsSidebar
          scope="lens:sermon-mount"
          customTitle=""
          authorOptions={[]}
          selectedAuthorId={null}
          onChangeSelectedAuthor={() => {}}
          onChangeScope={() => {}}
          onOpenCustomModal={() => {}}
          settings={BASE_INITIAL_SETTINGS}
          onUpdateSettings={() => {}}
          viewMode="ego"
          maxGraphNodes={22}
          onChangeMaxGraphNodes={() => {}}
          includeCrossLinks={true}
          onToggleCrossLinks={() => {}}
          suggestedWords={[]}
          focalWord="father"
          onSelectSuggestedWord={() => {}}
          corpusStats={{ segmentCount: 111, vocabCount: 50, totalTokens: 500 }}
        />
      );
    });
    const sermonLensBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Sermon on the Mount')
    );
    expect(sermonLensBtn?.getAttribute('aria-pressed')).toBe('true');

    // Escape clears an isolated cluster filter in NetworkGraph Thematic Map mode
    await act(async () => {
      root.render(
        <NetworkGraph
          graphData={{
            nodes: [
              { id: 'grace', label: 'Grace', frequency: 10, degree: 1, totalStrength: 5, cluster: 0 },
              { id: 'peace', label: 'Peace', frequency: 8, degree: 1, totalStrength: 4, cluster: 1 },
            ],
            links: [
              {
                id: 'grace::peace',
                source: 'grace',
                target: 'peace',
                cooccurrenceCount: 3,
                distanceWeightedScore: 2,
                pmiScore: 1,
                score: 2,
                normalizedWeight: 1,
                avgDistance: 2,
              },
            ],
            clusterCount: 2,
          }}
          viewMode="global"
          selectedWord="grace"
          selectedPair={null}
          onSelectNode={() => {}}
          onFocusNode={() => {}}
          onSelectLink={() => {}}
        />
      );
    });
    const isolateBtn = container.querySelector('button[aria-label^="Isolate cluster"]') as HTMLButtonElement | null;
    expect(isolateBtn).not.toBeNull();
    await act(async () => {
      isolateBtn!.click();
    });
    expect(isolateBtn?.getAttribute('aria-pressed')).toBe('true');
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    const unpinnedBtn = container.querySelector('button[aria-label^="Isolate cluster"]');
    expect(unpinnedBtn?.getAttribute('aria-pressed')).toBe('false');

    // BridgeWordsView volume-aware presets on single-book scope, clear focus restoration, and opposite-field variant resolution
    const bridgeSpy = vi.fn();
    await act(async () => {
      root.render(
        <BridgeWordsView
          vocabulary={[
            { id: 0, word: 'faith', displayWord: 'Faith', frequency: 80 },
            { id: 1, word: 'love', displayWord: 'Love', frequency: 70, variants: ['charity'] },
          ]}
          bridges={[]}
          scope="book:Alma"
          wordA="faith"
          wordB="christ"
          displayA="Faith"
          displayB="Christ"
          hasA={true}
          hasB={true}
          onChangePair={bridgeSpy}
          onInspectBridgeLink={() => {}}
          onFocusWordInGraph={() => {}}
        />
      );
    });
    const bomPresetActive = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Faith ↔ Christ')
    );
    expect(bomPresetActive?.getAttribute('aria-pressed')).toBe('true');
    expect(container.textContent).toContain('Atonement ↔ Repentance');

    const bInputA = container.querySelector('input[aria-label="First bridge word"]') as HTMLInputElement;
    const bInputB = container.querySelector('input[aria-label="Second bridge word"]') as HTMLInputElement;
    const setterB = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    await act(async () => {
      setterB?.call(bInputB, 'charity');
      bInputB.dispatchEvent(new Event('input', { bubbles: true }));
      bInputA.focus();
      setterB?.call(bInputA, 'fai');
      bInputA.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const faithOpt = container.querySelector('#bridge-option-a-0') as HTMLButtonElement | null;
    expect(faithOpt).not.toBeNull();
    await act(async () => {
      faithOpt!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    });
    expect(bridgeSpy).toHaveBeenCalledWith('faith', 'love');

    const clearBridgeABtn = container.querySelector('button[aria-label="Clear first bridge word"]') as HTMLButtonElement;
    clearBridgeABtn.focus();
    await act(async () => {
      clearBridgeABtn.click();
    });
    expect(document.activeElement).toBe(bInputA);

    // Chapter Reader modal focuses on open and restores focus to trigger button on Escape
    await act(async () => {
      root.render(
        <InspectorPanel
          activeTab="passages"
          onChangeTab={() => {}}
          allBooks={[
            {
              name: 'Romans',
              abbrev: 'Rom',
              chapters: [['Faith comes by hearing.'], ['Faith works by love.']],
            },
          ]}
          isCustomScope={false}
          selectedWord="faith"
          selectedWordDisplay="Faith"
          selectedWordFreq={1}
          focalWord="faith"
          isFocalWord={true}
          relatedWords={[]}
          selectedPair={null}
          selectedPairDisplays={null}
          evidenceResult={{
            totalCount: 1,
            bookCounts: { Romans: 1 },
            matches: [
              {
                segmentId: 'Romans:1:1',
                reference: 'Romans 1:1',
                bookName: 'Romans',
                chapter: 1,
                verse: 1,
                text: 'Faith comes by hearing.',
                minDistance: 0,
                occurrences: [],
                highlights: [],
              },
            ],
          }}
          bookFilter={null}
          onChangeBookFilter={() => {}}
          onCenterOnWord={() => {}}
          onSelectPair={() => {}}
          onClearPair={() => {}}
          journalEntries={[]}
          onToggleSaveVerse={() => {}}
          onToggleSavePair={() => {}}
          onUpdateJournalNote={() => {}}
          onRemoveJournalEntry={() => {}}
        />
      );
    });
    const fullChapterTrigger = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Full chapter')
    ) as HTMLButtonElement;
    fullChapterTrigger.focus();
    await act(async () => {
      fullChapterTrigger.click();
    });
    const chapterDialog = container.querySelector('[role="dialog"]');
    expect(chapterDialog).not.toBeNull();
    expect(chapterDialog?.contains(document.activeElement)).toBe(true);
    const nextChBtn = chapterDialog!.querySelector(
      'button[aria-label="Next chapter"]'
    ) as HTMLButtonElement;
    const prevChBtn = chapterDialog!.querySelector(
      'button[aria-label="Previous chapter"]'
    ) as HTMLButtonElement;
    nextChBtn.focus();
    await act(async () => {
      nextChBtn.click();
    });
    expect(chapterDialog!.querySelector('h2')?.textContent).toBe('Romans 2');
    expect(nextChBtn.disabled).toBe(true);
    expect(document.activeElement).toBe(prevChBtn);
    await act(async () => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowLeft', altKey: true, cancelable: true })
      );
    });
    expect(chapterDialog!.querySelector('h2')?.textContent).toBe('Romans 2');
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(fullChapterTrigger);

    // NetworkGraph Cluster Legend aria-pressed & hide/show toggle ARIA attributes
    await act(async () => {
      root.render(
        <NetworkGraph
          graphData={{
            nodes: [
              { id: 'grace', label: 'Grace', frequency: 10, degree: 1, totalStrength: 5, cluster: 0 },
              { id: 'peace', label: 'Peace', frequency: 8, degree: 1, totalStrength: 4, cluster: 1 },
            ],
            links: [
              {
                id: 'grace::peace',
                source: 'grace',
                target: 'peace',
                cooccurrenceCount: 3,
                distanceWeightedScore: 2,
                pmiScore: 1,
                score: 2,
                normalizedWeight: 1,
                avgDistance: 2,
              },
            ],
            clusterCount: 2,
          }}
          viewMode="global"
          selectedWord="grace"
          selectedPair={null}
          onSelectNode={() => {}}
          onFocusNode={() => {}}
          onSelectLink={() => {}}
        />
      );
    });
    const activeClusterWordBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.getAttribute('aria-pressed') === 'true' && b.textContent?.includes('Grace')
    );
    expect(activeClusterWordBtn).toBeDefined();
    const hideLegendBtn = container.querySelector('button[aria-label="Hide cluster legend"]') as HTMLButtonElement | null;
    expect(hideLegendBtn?.getAttribute('aria-expanded')).toBe('true');
    await act(async () => {
      hideLegendBtn!.click();
      await new Promise((r) => setTimeout(r, 25));
    });
    const showLegendBtn = container.querySelector('button[aria-label="Show thematic clusters legend"]') as HTMLButtonElement | null;
    expect(showLegendBtn?.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(showLegendBtn);
    await act(async () => {
      showLegendBtn!.click();
      await new Promise((r) => setTimeout(r, 25));
    });
    expect(document.activeElement).toBe(
      container.querySelector('button[aria-label="Hide cluster legend"]')
    );
    const legendIsolateBtn = container.querySelector(
      'button[aria-label^="Isolate cluster"]'
    ) as HTMLButtonElement;
    await act(async () => {
      legendIsolateBtn.click();
    });
    const legendClearBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Clear filter'
    ) as HTMLButtonElement;
    legendClearBtn.focus();
    await act(async () => {
      legendClearBtn.click();
    });
    expect(document.activeElement).toBe(
      container.querySelector('button[aria-label="Hide cluster legend"]')
    );
    await act(async () => {
      legendIsolateBtn.click();
    });
    const escClearBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Clear filter'
    ) as HTMLButtonElement;
    escClearBtn.focus();
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      await new Promise((r) => setTimeout(r, 25));
    });
    expect(document.activeElement).toBe(
      container.querySelector('button[aria-label="Hide cluster legend"]')
    );

    // WritersComparisonView OT starters, aria-pressed on active starter, and Clear author search focus restoration
    await act(async () => {
      root.render(
        <WritersComparisonView
          books={[{ name: 'Psalms', abbrev: 'Ps', chapters: [['The Lord is my shepherd.']] }]}
          scope="ot"
          settings={BASE_INITIAL_SETTINGS}
          focalWord="shepherd"
          bibleAuthors={null}
          bomAuthors={null}
          bomAuthorMode="speakers"
          onChangeBomAuthorMode={() => {}}
          onSelectWord={() => {}}
          onInspectAuthorPair={() => {}}
        />
      );
    });
    const shepherdStarter = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent === 'Shepherd'
    );
    expect(shepherdStarter?.getAttribute('aria-pressed')).toBe('true');
    expect(container.textContent).toContain('Righteousness');
    const findAuthorInput = container.querySelector('input[aria-label="Find author"]') as HTMLInputElement;
    const setterA = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    await act(async () => {
      setterA?.call(findAuthorInput, 'David');
      findAuthorInput.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const clearAuthorBtn = container.querySelector('button[aria-label="Clear author search"]') as HTMLButtonElement;
    clearAuthorBtn.focus();
    await act(async () => {
      clearAuthorBtn.click();
    });
    expect(document.activeElement).toBe(findAuthorInput);

    // InspectorPanel Clear passage filter & Add note aria-expanded/auto-focus & Clear journal search focus restoration
    const onClearPassageQuery = vi.fn();
    await act(async () => {
      root.render(
        <InspectorPanel
          activeTab="passages"
          onChangeTab={() => {}}
          allBooks={[]}
          isCustomScope={false}
          selectedWord="grace"
          selectedWordDisplay="Grace"
          selectedWordFreq={1}
          focalWord="grace"
          isFocalWord={true}
          relatedWords={[]}
          selectedPair={null}
          selectedPairDisplays={null}
          evidenceResult={{ totalCount: 0, bookCounts: {}, matches: [] }}
          bookFilter={null}
          onChangeBookFilter={() => {}}
          onCenterOnWord={() => {}}
          onSelectPair={() => {}}
          onClearPair={() => {}}
          journalEntries={[
            {
              id: 'note:1',
              kind: 'note',
              reference: 'Sample',
              text: 'Reflection',
              note: '',
              createdAt: '2026-01-01T00:00:00Z',
            },
          ]}
          onToggleSaveVerse={() => {}}
          onToggleSavePair={() => {}}
          onAddJournalNote={() => {}}
          onUpdateJournalNote={() => {}}
          onRemoveJournalEntry={() => {}}
          passageQuery="romans"
          onChangePassageQuery={onClearPassageQuery}
        />
      );
    });
    const passageFilterInput = container.querySelector(
      'input[aria-label="Filter matching passages"]'
    ) as HTMLInputElement;
    const clearPassageFilterBtn = container.querySelector(
      'button[aria-label="Clear passage filter"]'
    ) as HTMLButtonElement;
    clearPassageFilterBtn.focus();
    await act(async () => {
      clearPassageFilterBtn.click();
    });
    expect(onClearPassageQuery).toHaveBeenCalledWith('');
    expect(document.activeElement).toBe(passageFilterInput);

    await act(async () => {
      root.render(
        <InspectorPanel
          activeTab="journal"
          onChangeTab={() => {}}
          allBooks={[]}
          isCustomScope={false}
          selectedWord="grace"
          selectedWordDisplay="Grace"
          selectedWordFreq={1}
          focalWord="grace"
          isFocalWord={true}
          relatedWords={[]}
          selectedPair={null}
          selectedPairDisplays={null}
          evidenceResult={{ totalCount: 0, bookCounts: {}, matches: [] }}
          bookFilter={null}
          onChangeBookFilter={() => {}}
          onCenterOnWord={() => {}}
          onSelectPair={() => {}}
          onClearPair={() => {}}
          journalEntries={[
            {
              id: 'note:1',
              kind: 'note',
              reference: 'Sample',
              text: 'Reflection',
              note: '',
              createdAt: '2026-01-01T00:00:00Z',
            },
          ]}
          onToggleSaveVerse={() => {}}
          onToggleSavePair={() => {}}
          onAddJournalNote={() => {}}
          onUpdateJournalNote={() => {}}
          onRemoveJournalEntry={() => {}}
        />
      );
    });
    const addNoteToggleBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Add note')
    );
    expect(addNoteToggleBtn?.getAttribute('aria-expanded')).toBe('false');
    await act(async () => {
      addNoteToggleBtn!.click();
    });
    expect(addNoteToggleBtn?.getAttribute('aria-expanded')).toBe('true');
    const titleInput = container.querySelector('input[aria-label="New reflection title"]');
    expect(document.activeElement).toBe(titleInput);

    const journalFilterInput = container.querySelector(
      'input[aria-label="Filter study journal entries"]'
    ) as HTMLInputElement;
    await act(async () => {
      setterA?.call(journalFilterInput, 'Sample');
      journalFilterInput.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const clearJournalBtn = container.querySelector(
      'button[aria-label="Clear journal search"]'
    ) as HTMLButtonElement;
    clearJournalBtn.focus();
    await act(async () => {
      clearJournalBtn.click();
    });
    expect(document.activeElement).toBe(journalFilterInput);

    // BridgeWordsView singular shared-verse markdown, identical-endpoint state, and card Center aria-label
    expect(
      formatBridgeMarkdown('Grace', 'Peace', [
        {
          word: 'hope',
          displayWord: 'Hope',
          frequency: 12,
          scoreToA: 3,
          scoreToB: 3,
          bridgeScore: 3,
          countWithA: 2,
          countWithB: 2,
          avgDistToA: 2,
          avgDistToB: 2,
          sharedVerseCount: 1,
        },
      ])
    ).toContain('All 3 in 1 verse');

    await act(async () => {
      root.render(
        <BridgeWordsView
          vocabulary={[{ id: 0, word: 'grace', displayWord: 'Grace', frequency: 55 }]}
          bridges={[]}
          scope="all"
          wordA="grace"
          wordB="grace"
          displayA="Grace"
          displayB="Grace"
          hasA={true}
          hasB={true}
          onChangePair={() => {}}
          onInspectBridgeLink={() => {}}
          onFocusWordInGraph={() => {}}
        />
      );
    });
    expect(container.textContent).toContain('“Grace” is selected for both words');
    expect(container.textContent).not.toContain('Direct Grace ↔ Grace');

    // useStudyJournal ignores corrupt localStorage entries and normalizes missing note strings
    window.localStorage.setItem(
      'nt-proximity-journal-v1',
      JSON.stringify([
        { bad: true },
        null,
        { id: 'note:ok', kind: 'note', reference: 'Valid Entry' },
      ])
    );
    let journalCount = -1;
    let firstJournalNote: string | null = null;
    const JournalHarness: React.FC = () => {
      const { journalEntries } = useStudyJournal();
      journalCount = journalEntries.length;
      firstJournalNote = journalEntries[0]?.note ?? null;
      return null;
    };
    await act(async () => {
      root.render(<JournalHarness />);
    });
    expect(journalCount).toBe(1);
    expect(firstJournalNote).toBe('');
    window.localStorage.removeItem('nt-proximity-journal-v1');

    // NetworkGraph exposes aria-pressed on selected nodes and links, and readable labels in aria-live
    await act(async () => {
      root.render(
        <NetworkGraph
          graphData={{
            nodes: [
              { id: 'grace', label: 'Grace', frequency: 10, degree: 1, totalStrength: 5, cluster: 0 },
              { id: 'peace', label: 'Peace', frequency: 8, degree: 1, totalStrength: 4, cluster: 1 },
            ],
            links: [
              {
                id: 'grace::peace',
                source: 'grace',
                target: 'peace',
                cooccurrenceCount: 3,
                distanceWeightedScore: 2,
                pmiScore: 1,
                score: 2,
                normalizedWeight: 1,
                avgDistance: 2,
              },
            ],
            clusterCount: 2,
          }}
          viewMode="global"
          selectedWord="grace"
          selectedPair={['grace', 'peace']}
          onSelectNode={() => {}}
          onFocusNode={() => {}}
          onSelectLink={() => {}}
        />
      );
    });
    const selectedNodeEl = container.querySelector('[data-node-id="grace"]');
    expect(selectedNodeEl?.getAttribute('aria-pressed')).toBe('true');
    const selectedLinkEl = container.querySelector(
      'path[aria-label^="Inspect connection between Grace and Peace"]'
    );
    expect(selectedLinkEl?.getAttribute('aria-pressed')).toBe('true');
    expect(container.querySelector('[aria-live="polite"]')?.textContent).toContain(
      'Inspecting passages linking Grace and Peace.'
    );

    // Cross-volume books:... scope shows By Volume in WritersComparisonView and Chapter Reader bookmark has aria-pressed
    await act(async () => {
      root.render(
        <WritersComparisonView
          books={[
            { name: 'Isaiah', abbrev: 'Isa', chapters: [['The Lord is strong.']] },
            { name: '2 Nephi', abbrev: '2Ne', chapters: [['The Lord is my strength.']] },
          ]}
          scope="books:Isaiah,2 Nephi"
          settings={BASE_INITIAL_SETTINGS}
          focalWord="lord"
          bibleAuthors={null}
          bomAuthors={null}
          bomAuthorMode="speakers"
          onChangeBomAuthorMode={() => {}}
          onSelectWord={() => {}}
          onInspectAuthorPair={() => {}}
        />
      );
    });
    expect(container.textContent).toContain('By Volume');

    await act(async () => {
      root.render(
        <InspectorPanel
          activeTab="passages"
          onChangeTab={() => {}}
          allBooks={[{ name: 'Romans', abbrev: 'Rom', chapters: [['Verse one.']] }]}
          isCustomScope={false}
          selectedWord="verse"
          selectedWordDisplay="Verse"
          selectedWordFreq={1}
          focalWord="verse"
          isFocalWord={true}
          relatedWords={[]}
          selectedPair={null}
          selectedPairDisplays={null}
          evidenceResult={{
            totalCount: 1,
            bookCounts: { Romans: 1 },
            matches: [
              {
                segmentId: 'Romans:1:1',
                reference: 'Romans 1:1',
                bookName: 'Romans',
                chapter: 1,
                verse: 1,
                text: 'Verse one.',
                minDistance: 0,
                occurrences: [],
                highlights: [],
              },
            ],
          }}
          bookFilter={null}
          onChangeBookFilter={() => {}}
          onCenterOnWord={() => {}}
          onSelectPair={() => {}}
          onClearPair={() => {}}
          journalEntries={[]}
          onToggleSaveVerse={() => {}}
          onToggleSavePair={() => {}}
          onUpdateJournalNote={() => {}}
          onRemoveJournalEntry={() => {}}
        />
      );
    });
    const fullChapBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Full chapter')
    );
    await act(async () => {
      fullChapBtn!.click();
    });
    const chBookmark = container.querySelector(
      '[role="dialog"] button[aria-label="Bookmark Romans 1:1"]'
    );
    expect(chBookmark?.getAttribute('aria-pressed')).toBe('false');

    // Journal note textarea has aria-label and Journal Full chapter highlights active study word
    await act(async () => {
      root.render(
        <InspectorPanel
          activeTab="journal"
          onChangeTab={() => {}}
          allBooks={[{ name: 'Romans', abbrev: 'Rom', chapters: [['Grace and peace to you.']] }]}
          isCustomScope={false}
          selectedWord="grace"
          selectedWordDisplay="Grace"
          selectedWordFreq={1}
          focalWord="grace"
          isFocalWord={true}
          relatedWords={[]}
          selectedPair={null}
          selectedPairDisplays={null}
          vocabulary={[{ id: 0, word: 'grace', displayWord: 'Grace', frequency: 1 }]}
          evidenceResult={{ totalCount: 0, bookCounts: {}, matches: [] }}
          bookFilter={null}
          onChangeBookFilter={() => {}}
          onCenterOnWord={() => {}}
          onSelectPair={() => {}}
          onClearPair={() => {}}
          journalEntries={[
            {
              id: 'verse:Romans:1:1',
              kind: 'verse',
              reference: 'Romans 1:1',
              text: 'Grace and peace to you.',
              note: '',
              createdAt: '2026-01-01T00:00:00Z',
            },
          ]}
          onToggleSaveVerse={() => {}}
          onToggleSavePair={() => {}}
          onUpdateJournalNote={() => {}}
          onRemoveJournalEntry={() => {}}
        />
      );
    });
    expect(
      container.querySelector('textarea[aria-label="Reflection note for Romans 1:1"]')
    ).not.toBeNull();
    const journalChapterBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Full chapter')
    );
    await act(async () => {
      journalChapterBtn!.click();
    });
    expect(container.querySelector('[role="dialog"] mark')?.textContent).toBe('Grace');

    // Tab and Shift+Tab stay trapped inside the Chapter Reader dialog
    const readerDialogEl = container.querySelector('[role="dialog"]') as HTMLElement;
    const chapterFocusables = Array.from(
      readerDialogEl.querySelectorAll<HTMLElement>(
        'a[href], button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex="-1"])'
      )
    );
    expect(chapterFocusables.length).toBeGreaterThan(1);
    const firstReaderFocusable = chapterFocusables[0];
    const lastReaderFocusable = chapterFocusables[chapterFocusables.length - 1];
    firstReaderFocusable.focus();
    act(() => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true })
      );
    });
    expect(document.activeElement).toBe(lastReaderFocusable);
    act(() => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
      );
    });
    expect(document.activeElement).toBe(firstReaderFocusable);

    // useCopyFeedback cancels overlapping timers on rapid copy and cleans up on unmount
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeTextMock },
      configurable: true,
    });
    let currentCopied: string | null = null;
    let triggerCopyFn: ((k: string, text: string) => Promise<boolean>) | null = null;
    const CopyHarness: React.FC = () => {
      const [copied, triggerCopy] = useCopyFeedback<string>(40);
      currentCopied = copied;
      triggerCopyFn = triggerCopy;
      return null;
    };
    await act(async () => {
      root.render(<CopyHarness />);
    });
    await act(async () => {
      await triggerCopyFn!('first', 'payload-1');
      await new Promise((r) => setTimeout(r, 25));
      await triggerCopyFn!('second', 'payload-2');
      await new Promise((r) => setTimeout(r, 25));
    });
    // First 40ms timer was cancelled when 'second' fired at 25ms, so 'second' stays active at 50ms total
    expect(currentCopied).toBe('second');
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(currentCopied).toBeNull();

    // ControlsSidebar restores focus to exclude input after Clear all
    await act(async () => {
      root.render(
        <ControlsSidebar
          scope="all"
          customTitle=""
          authorOptions={[]}
          selectedAuthorId={null}
          onChangeSelectedAuthor={() => {}}
          onChangeScope={() => {}}
          onOpenCustomModal={() => {}}
          settings={{ ...BASE_INITIAL_SETTINGS, customStopwords: ['thee', 'thou'] }}
          onUpdateSettings={() => {}}
          viewMode="ego"
          maxGraphNodes={22}
          onChangeMaxGraphNodes={() => {}}
          includeCrossLinks={true}
          onToggleCrossLinks={() => {}}
          suggestedWords={[]}
          focalWord="jesus"
          onSelectSuggestedWord={() => {}}
          corpusStats={{ segmentCount: 100, vocabCount: 50, totalTokens: 500 }}
        />
      );
    });
    expect(
      Array.from(container.querySelectorAll('button')).find((b) => b.textContent === 'Jesus')?.getAttribute('aria-pressed')
    ).toBe('true');
    expect(
      Array.from(container.querySelectorAll('button')).find((b) => b.textContent === 'Christ')?.getAttribute('aria-pressed')
    ).toBe('false');
    const clearAllStopBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Clear all')
    ) as HTMLButtonElement;
    clearAllStopBtn.focus();
    await act(async () => {
      clearAllStopBtn.click();
    });
    expect(document.activeElement).toBe(
      container.querySelector('input[aria-label="Exclude word from analysis"]')
    );

    // ControlsSidebar Multi-Book Clear button returns focus cleanly to Combine Multiple Books toggle
    const combineBooksBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Combine Multiple Books')
    ) as HTMLButtonElement;
    await act(async () => {
      combineBooksBtn.click();
    });
    const presetCrossBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Isaiah + 2 Nephi')
    ) as HTMLButtonElement;
    await act(async () => {
      presetCrossBtn.click();
    });
    const clearMultiBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.trim() === 'Clear'
    ) as HTMLButtonElement;
    clearMultiBtn.focus();
    await act(async () => {
      clearMultiBtn.click();
    });
    expect(document.activeElement).toBe(combineBooksBtn);

    // WritersComparisonView empty-state "Clear search" restores focus to Find author input
    await act(async () => {
      root.render(
        <WritersComparisonView
          books={[{ name: 'Romans', abbrev: 'Rom', chapters: [['faith grace peace hope truth']] }]}
          scope="all"
          settings={{ ...BASE_INITIAL_SETTINGS, minWordFreq: 1 }}
          focalWord="faith"
          bibleAuthors={{
            writers: ['Paul'],
            chapters: { Romans: ['Paul'] },
          }}
          bomAuthors={null}
          bomAuthorMode="speakers"
          onChangeBomAuthorMode={() => {}}
          onSelectWord={() => {}}
          onInspectAuthorPair={() => {}}
          compareMode="grid"
          minAuthorWords={0}
        />
      );
    });
    const authorFilterEl = container.querySelector(
      'input[aria-label="Find author"]'
    ) as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(
        authorFilterEl,
        'nonexistent-writer-xyz'
      );
      authorFilterEl.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const emptyClearBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.trim() === 'Clear search'
    ) as HTMLButtonElement;
    expect(emptyClearBtn).toBeTruthy();
    emptyClearBtn.focus();
    await act(async () => {
      emptyClearBtn.click();
    });
    expect(document.activeElement).toBe(authorFilterEl);

    // BridgeWordsView shows empty-state status notice when typing an unmatched word
    await act(async () => {
      root.render(
        <BridgeWordsView
          vocabulary={[{ id: 0, word: 'grace', displayWord: 'Grace', frequency: 5 }]}
          bridges={[]}
          scope="all"
          wordA="grace"
          wordB="peace"
          displayA="Grace"
          displayB="Peace"
          hasA={true}
          hasB={false}
          onChangePair={() => {}}
          onInspectBridgeLink={() => {}}
          onFocusWordInGraph={() => {}}
        />
      );
    });
    const firstBridgeInput = container.querySelector(
      'input[aria-label="First bridge word"]'
    ) as HTMLInputElement;
    await act(async () => {
      firstBridgeInput.focus();
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(
        firstBridgeInput,
        'zzznobridge'
      );
      firstBridgeInput.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(container.querySelector('[role="status"]')?.textContent).toContain(
      'No active words match'
    );

    // InspectorPanel Journal: Cancel add-note restores focus to Add note & Show all entries focuses Journal search
    await act(async () => {
      root.render(
        <InspectorPanel
          activeTab="journal"
          onChangeTab={() => {}}
          allBooks={[]}
          isCustomScope={false}
          selectedWord="grace"
          selectedWordDisplay="Grace"
          selectedWordFreq={1}
          focalWord="grace"
          isFocalWord={true}
          relatedWords={[]}
          selectedPair={null}
          selectedPairDisplays={null}
          vocabulary={[{ id: 0, word: 'grace', displayWord: 'Grace', frequency: 1 }]}
          evidenceResult={{ totalCount: 0, bookCounts: {}, matches: [] }}
          bookFilter={null}
          onChangeBookFilter={() => {}}
          onCenterOnWord={() => {}}
          onSelectPair={() => {}}
          onClearPair={() => {}}
          journalEntries={[
            {
              id: 'verse:Romans:1:1',
              kind: 'verse',
              reference: 'Romans 1:1',
              text: 'Grace and peace to you.',
              note: '',
              createdAt: '2026-01-01T00:00:00Z',
            },
          ]}
          onToggleSaveVerse={() => {}}
          onToggleSavePair={() => {}}
          onUpdateJournalNote={() => {}}
          onRemoveJournalEntry={() => {}}
          onAddJournalNote={() => {}}
        />
      );
    });
    const addNoteBtnEl = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Add note')
    ) as HTMLButtonElement;
    await act(async () => {
      addNoteBtnEl.click();
    });
    expect(document.activeElement?.getAttribute('aria-label')).toBe('New reflection title');
    const cancelNoteBtnEl = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.trim() === 'Cancel'
    ) as HTMLButtonElement;
    await act(async () => {
      cancelNoteBtnEl.click();
    });
    expect(document.activeElement).toBe(addNoteBtnEl);

    const journalSearchEl = container.querySelector(
      'input[aria-label="Filter study journal entries"]'
    ) as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(
        journalSearchEl,
        'zzznomatch'
      );
      journalSearchEl.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const showAllJournalBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.trim() === 'Show all entries'
    ) as HTMLButtonElement;
    showAllJournalBtn.focus();
    await act(async () => {
      showAllJournalBtn.click();
    });
    expect(document.activeElement).toBe(journalSearchEl);

    // Pressing Escape inside non-empty Journal filter clears query while keeping focus
    await act(async () => {
      journalSearchEl.focus();
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(
        journalSearchEl,
        'romans'
      );
      journalSearchEl.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(journalSearchEl.value).toBe('romans');
    await act(async () => {
      journalSearchEl.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
      );
    });
    expect(journalSearchEl.value).toBe('');
    expect(document.activeElement).toBe(journalSearchEl);

    // Removing a journal entry moves focus cleanly back inside Journal controls
    const removeEntryBtn = container.querySelector(
      'button[aria-label="Remove Romans 1:1"]'
    ) as HTMLButtonElement;
    removeEntryBtn.focus();
    await act(async () => {
      removeEntryBtn.click();
      await new Promise((r) => setTimeout(r, 25));
    });
    expect(document.activeElement).toBe(journalSearchEl);

    // WritersComparisonView Escape clears Find author and formats singular/plural match count
    await act(async () => {
      root.render(
        <WritersComparisonView
          books={[{ name: 'Romans', abbrev: 'Rom', chapters: [['grace hope peace']] }]}
          scope="all"
          settings={{ ...BASE_INITIAL_SETTINGS, minWordFreq: 1 }}
          focalWord="grace"
          bibleAuthors={{
            writers: ['Paul'],
            chapters: { Romans: ['Paul'] },
          }}
          bomAuthors={null}
          bomAuthorMode="speakers"
          onChangeBomAuthorMode={() => {}}
          onSelectWord={() => {}}
          onInspectAuthorPair={() => {}}
          compareMode="grid"
          minAuthorWords={0}
        />
      );
    });
    expect(container.textContent).toContain('Hide 0-match (1 match)');
    const escAuthorInput = container.querySelector(
      'input[aria-label="Find author"]'
    ) as HTMLInputElement;
    await act(async () => {
      escAuthorInput.focus();
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(
        escAuthorInput,
        'paul'
      );
      escAuthorInput.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(escAuthorInput.value).toBe('paul');
    let authorSearchEscBubbled = false;
    const onWindowAuthorEsc = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') authorSearchEscBubbled = true;
    };
    window.addEventListener('keydown', onWindowAuthorEsc);
    await act(async () => {
      escAuthorInput.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
      );
    });
    window.removeEventListener('keydown', onWindowAuthorEsc);
    expect(authorSearchEscBubbled).toBe(false);
    expect(escAuthorInput.value).toBe('');
    expect(document.activeElement).toBe(escAuthorInput);

    // Show 0-match authors recovers focus cleanly to Find author
    await act(async () => {
      root.render(
        <WritersComparisonView
          books={[{ name: 'Romans', abbrev: 'Rom', chapters: [['grace hope peace']] }]}
          scope="all"
          settings={{ ...BASE_INITIAL_SETTINGS, minWordFreq: 1 }}
          focalWord="charity"
          bibleAuthors={{
            writers: ['Paul'],
            chapters: { Romans: ['Paul'] },
          }}
          bomAuthors={null}
          bomAuthorMode="speakers"
          onChangeBomAuthorMode={() => {}}
          onSelectWord={() => {}}
          onInspectAuthorPair={() => {}}
          compareMode="grid"
          minAuthorWords={0}
        />
      );
    });
    const hideEmptyCheckbox = container.querySelector(
      'input[type="checkbox"]'
    ) as HTMLInputElement;
    await act(async () => {
      hideEmptyCheckbox.click();
    });
    const showZeroBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.trim() === 'Show 0-match authors'
    ) as HTMLButtonElement;
    expect(showZeroBtn).toBeTruthy();
    showZeroBtn.focus();
    await act(async () => {
      showZeroBtn.click();
      await new Promise((r) => setTimeout(r, 25));
    });
    expect(document.activeElement).toBe(
      container.querySelector('input[aria-label="Find author"]')
    );

    // NetworkGraph pure node click without dragging does not trigger drag physics wobble
    await act(async () => {
      root.render(
        <NetworkGraph
          graphData={{
            nodes: [
              { id: 'faith', label: 'Faith', frequency: 12, degree: 1, totalStrength: 5, cluster: 0, isFocal: true },
              { id: 'hope', label: 'Hope', frequency: 7, degree: 1, totalStrength: 4, cluster: 0 },
            ],
            links: [
              {
                id: 'faith::hope',
                source: 'faith',
                target: 'hope',
                cooccurrenceCount: 4,
                distanceWeightedScore: 3,
                pmiScore: 1,
                score: 3,
                normalizedWeight: 1,
                avgDistance: 2,
                isFocalLink: true,
              },
            ],
            clusterCount: 1,
          }}
          viewMode="ego"
          selectedWord="faith"
          selectedPair={null}
          onSelectNode={() => {}}
          onFocusNode={() => {}}
          onSelectLink={() => {}}
        />
      );
    });
    const hopeNode = container.querySelector('g.graph-node[data-node-id="hope"]') as SVGGElement;
    expect(hopeNode).toBeTruthy();
    const initialTransform = hopeNode.getAttribute('transform');
    await act(async () => {
      const downEvt = new MouseEvent('mousedown', { bubbles: true });
      Object.defineProperty(downEvt, 'view', { value: window });
      const upEvt = new MouseEvent('mouseup', { bubbles: true });
      Object.defineProperty(upEvt, 'view', { value: window });
      hopeNode.dispatchEvent(downEvt);
      window.dispatchEvent(upEvt);
      hopeNode.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 40));
    });
    expect(hopeNode.getAttribute('transform')).toBe(initialTransform);

    // copyTextToClipboard fallback preserves focused element when navigator.clipboard is unavailable
    const focusKeeper = document.createElement('button');
    container.appendChild(focusKeeper);
    focusKeeper.focus();
    const prevClipboard = navigator.clipboard;
    const prevExecCommand = (document as { execCommand?: (cmd: string) => boolean }).execCommand;
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
    (document as { execCommand?: (cmd: string) => boolean }).execCommand = vi.fn().mockReturnValue(true);
    const fallbackOk = await copyTextToClipboard('Grace and peace');
    expect(fallbackOk).toBe(true);
    expect(document.activeElement).toBe(focusKeeper);
    Object.defineProperty(navigator, 'clipboard', { value: prevClipboard, configurable: true });
    (document as { execCommand?: (cmd: string) => boolean }).execCommand = prevExecCommand;

    // Compare Two empty state: Include all text lengths restores focus cleanly to Min text select
    await act(async () => {
      root.render(
        <WritersComparisonView
          books={[
            { name: 'Romans', abbrev: 'Rom', chapters: [['grace faith peace']] },
            { name: 'James', abbrev: 'Jas', chapters: [['faith works patience']] },
          ]}
          scope="all"
          settings={{ ...BASE_INITIAL_SETTINGS, minWordFreq: 1 }}
          focalWord="faith"
          bibleAuthors={{
            writers: ['Paul', 'James'],
            chapters: { Romans: ['Paul'], James: ['James'] },
          }}
          bomAuthors={null}
          bomAuthorMode="speakers"
          onChangeBomAuthorMode={() => {}}
          onSelectWord={() => {}}
          onInspectAuthorPair={() => {}}
          compareMode="diff"
        />
      );
    });
    const diffIncludeAllBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Include all text lengths'
    ) as HTMLButtonElement;
    expect(diffIncludeAllBtn).toBeTruthy();
    diffIncludeAllBtn.focus();
    await act(async () => {
      diffIncludeAllBtn.click();
      await new Promise((r) => setTimeout(r, 25));
    });
    expect(document.activeElement).toBe(
      container.querySelector('select[aria-label="Minimum author word count"]')
    );

    // InspectorPanel Passages empty-state "Show all books" and "View alone" restore focus to passage filter input
    const onBookFilterReset = vi.fn();
    const onPairReset = vi.fn();
    await act(async () => {
      root.render(
        <InspectorPanel
          activeTab="passages"
          onChangeTab={() => {}}
          allBooks={[]}
          isCustomScope={false}
          selectedWord="grace"
          selectedWordDisplay="Grace"
          selectedWordFreq={1}
          focalWord="grace"
          isFocalWord={true}
          relatedWords={[]}
          selectedPair={['grace', 'peace']}
          selectedPairDisplays={['Grace', 'Peace']}
          evidenceResult={{ totalCount: 0, bookCounts: {}, matches: [] }}
          bookFilter="Romans"
          onChangeBookFilter={onBookFilterReset}
          onCenterOnWord={() => {}}
          onSelectPair={() => {}}
          onClearPair={onPairReset}
          onChangePassageQuery={() => {}}
          journalEntries={[]}
          onToggleSaveVerse={() => {}}
          onToggleSavePair={() => {}}
          onUpdateJournalNote={() => {}}
          onRemoveJournalEntry={() => {}}
        />
      );
    });
    const emptyStatePassageFilterInput = container.querySelector(
      'input[aria-label="Filter matching passages"]'
    ) as HTMLInputElement;
    const showAllBooksBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Show all books'
    ) as HTMLButtonElement;
    showAllBooksBtn.focus();
    await act(async () => {
      showAllBooksBtn.click();
    });
    expect(onBookFilterReset).toHaveBeenCalledWith(null);
    expect(document.activeElement).toBe(emptyStatePassageFilterInput);

    await act(async () => {
      root.render(
        <InspectorPanel
          activeTab="passages"
          onChangeTab={() => {}}
          allBooks={[]}
          isCustomScope={false}
          selectedWord="grace"
          selectedWordDisplay="Grace"
          selectedWordFreq={1}
          focalWord="grace"
          isFocalWord={true}
          relatedWords={[]}
          selectedPair={['grace', 'peace']}
          selectedPairDisplays={['Grace', 'Peace']}
          evidenceResult={{ totalCount: 0, bookCounts: {}, matches: [] }}
          bookFilter={null}
          onChangeBookFilter={onBookFilterReset}
          onCenterOnWord={() => {}}
          onSelectPair={() => {}}
          onClearPair={onPairReset}
          onChangePassageQuery={() => {}}
          journalEntries={[]}
          onToggleSaveVerse={() => {}}
          onToggleSavePair={() => {}}
          onUpdateJournalNote={() => {}}
          onRemoveJournalEntry={() => {}}
        />
      );
    });
    const viewAloneBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('View “Grace” alone')
    ) as HTMLButtonElement;
    viewAloneBtn.focus();
    await act(async () => {
      viewAloneBtn.click();
    });
    expect(onPairReset).toHaveBeenCalled();
    expect(document.activeElement).toBe(
      container.querySelector('input[aria-label="Filter matching passages"]')
    );

    // Book strip filter pill & "All authors" restore focus in Passages and Related tabs
    const onClearAuthorPassages = vi.fn();
    await act(async () => {
      root.render(
        <InspectorPanel
          activeTab="passages"
          onChangeTab={() => {}}
          allBooks={[{ name: 'Romans', abbrev: 'Rom', chapters: [['Grace to you and peace']] }]}
          isCustomScope={false}
          selectedWord="grace"
          selectedWordDisplay="Grace"
          selectedWordFreq={1}
          focalWord="grace"
          isFocalWord={true}
          relatedWords={[]}
          selectedPair={null}
          selectedPairDisplays={null}
          evidenceResult={{
            totalCount: 1,
            bookCounts: { Romans: 1 },
            matches: [
              {
                segmentId: 'Romans:1:7',
                reference: 'Romans 1:7',
                bookName: 'Romans',
                chapter: 1,
                verse: 7,
                text: 'Grace to you and peace',
                minDistance: 0,
                occurrences: [],
                highlights: [],
              },
            ],
          }}
          bookFilter="Romans"
          activeAuthorName="Paul"
          onClearAuthorFilter={onClearAuthorPassages}
          onChangeBookFilter={onBookFilterReset}
          onCenterOnWord={() => {}}
          onSelectPair={() => {}}
          onClearPair={() => {}}
          onChangePassageQuery={() => {}}
          journalEntries={[]}
          onToggleSaveVerse={() => {}}
          onToggleSavePair={() => {}}
          onUpdateJournalNote={() => {}}
          onRemoveJournalEntry={() => {}}
        />
      );
    });
    const bookChipResetBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Romans' && b.querySelector('svg')
    ) as HTMLButtonElement;
    bookChipResetBtn.focus();
    await act(async () => {
      bookChipResetBtn.click();
    });
    expect(onBookFilterReset).toHaveBeenLastCalledWith(null);
    expect(document.activeElement).toBe(
      container.querySelector('input[aria-label="Filter matching passages"]')
    );

    const allAuthorsPassagesBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'All authors'
    ) as HTMLButtonElement;
    allAuthorsPassagesBtn.focus();
    await act(async () => {
      allAuthorsPassagesBtn.click();
    });
    expect(onClearAuthorPassages).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(
      container.querySelector('input[aria-label="Filter matching passages"]')
    );

    const onClearAuthorRelated = vi.fn();
    await act(async () => {
      root.render(
        <InspectorPanel
          activeTab="related"
          onChangeTab={() => {}}
          allBooks={[]}
          isCustomScope={false}
          selectedWord="grace"
          selectedWordDisplay="Grace"
          selectedWordFreq={1}
          focalWord="grace"
          isFocalWord={true}
          relatedWords={[]}
          selectedPair={null}
          selectedPairDisplays={null}
          evidenceResult={{ totalCount: 0, bookCounts: {}, matches: [] }}
          bookFilter={null}
          activeAuthorName="Paul"
          onClearAuthorFilter={onClearAuthorRelated}
          onChangeBookFilter={() => {}}
          onCenterOnWord={() => {}}
          onSelectPair={() => {}}
          onClearPair={() => {}}
          journalEntries={[]}
          onToggleSaveVerse={() => {}}
          onToggleSavePair={() => {}}
          onUpdateJournalNote={() => {}}
          onRemoveJournalEntry={() => {}}
        />
      );
    });
    const allAuthorsRelatedBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'All authors'
    ) as HTMLButtonElement;
    allAuthorsRelatedBtn.focus();
    await act(async () => {
      allAuthorsRelatedBtn.click();
    });
    expect(onClearAuthorRelated).toHaveBeenCalledTimes(1);
    const relatedTabBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Related')
    );
    expect(document.activeElement).toBe(relatedTabBtn);

    // Journal empty category "Show all entries" restores focus to journal search input
    await act(async () => {
      root.render(
        <InspectorPanel
          activeTab="journal"
          onChangeTab={() => {}}
          allBooks={[]}
          isCustomScope={false}
          selectedWord="grace"
          selectedWordDisplay="Grace"
          selectedWordFreq={1}
          focalWord="grace"
          isFocalWord={true}
          relatedWords={[]}
          selectedPair={null}
          selectedPairDisplays={null}
          evidenceResult={{ totalCount: 0, bookCounts: {}, matches: [] }}
          bookFilter={null}
          onChangeBookFilter={() => {}}
          onCenterOnWord={() => {}}
          onSelectPair={() => {}}
          onClearPair={() => {}}
          journalEntries={[
            {
              id: 'verse:John:3:16',
              kind: 'verse',
              reference: 'John 3:16',
              text: 'For God so loved the world',
              note: '',
              createdAt: '2026-01-01T00:00:00Z',
            },
          ]}
          onToggleSaveVerse={() => {}}
          onToggleSavePair={() => {}}
          onUpdateJournalNote={() => {}}
          onRemoveJournalEntry={() => {}}
        />
      );
    });
    const notesCategoryBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Notes (0)')
    ) as HTMLButtonElement;
    await act(async () => {
      notesCategoryBtn.click();
    });
    const emptyCatShowAllBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Show all entries'
    ) as HTMLButtonElement;
    emptyCatShowAllBtn.focus();
    await act(async () => {
      emptyCatShowAllBtn.click();
    });
    expect(document.activeElement).toBe(
      container.querySelector('input[aria-label="Filter study journal entries"]')
    );

    // ControlsSidebar single exclude-chip removal restores focus to exclude word input
    const onRemoveSingleExclude = vi.fn();
    await act(async () => {
      root.render(
        <ControlsSidebar
          scope="all"
          customTitle=""
          authorOptions={[]}
          selectedAuthorId={null}
          onChangeSelectedAuthor={() => {}}
          onChangeScope={() => {}}
          onOpenCustomModal={() => {}}
          settings={{ ...BASE_INITIAL_SETTINGS, customStopwords: ['selah'] }}
          onUpdateSettings={onRemoveSingleExclude}
          viewMode="ego"
          maxGraphNodes={24}
          onChangeMaxGraphNodes={() => {}}
          includeCrossLinks={true}
          onToggleCrossLinks={() => {}}
          suggestedWords={[]}
          focalWord="grace"
          onSelectSuggestedWord={() => {}}
          corpusStats={{ segmentCount: 1, vocabCount: 1, totalTokens: 1 }}
        />
      );
    });
    const removeSelahBtn = container.querySelector(
      'button[aria-label="Remove selah"]'
    ) as HTMLButtonElement;
    removeSelahBtn.focus();
    await act(async () => {
      removeSelahBtn.click();
    });
    expect(onRemoveSingleExclude).toHaveBeenCalledWith({ customStopwords: [] });
    expect(document.activeElement).toBe(
      container.querySelector('input[aria-label="Exclude word from analysis"]')
    );

    // BridgeWordsView Escape closes open combobox without bubbling to parent handlers
    const bridgeKeyBubbleSpy = vi.fn();
    await act(async () => {
      root.render(
        <div onKeyDown={bridgeKeyBubbleSpy}>
          <BridgeWordsView
            vocabulary={[
              { id: 0, word: 'grace', displayWord: 'Grace', frequency: 55 },
              { id: 1, word: 'peace', displayWord: 'Peace', frequency: 40 },
            ]}
            bridges={[]}
            scope="all"
            wordA="grace"
            wordB="peace"
            displayA="Grace"
            displayB="Peace"
            hasA={true}
            hasB={true}
            onChangePair={() => {}}
            onInspectBridgeLink={() => {}}
            onFocusWordInGraph={() => {}}
          />
        </div>
      );
    });
    const bridgeEscInput = container.querySelector(
      'input[aria-label="First bridge word"]'
    ) as HTMLInputElement;
    await act(async () => {
      bridgeEscInput.focus();
    });
    expect(bridgeEscInput.getAttribute('aria-expanded')).toBe('true');
    await act(async () => {
      bridgeEscInput.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
      );
    });
    expect(bridgeEscInput.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(bridgeEscInput);
    expect(bridgeKeyBubbleSpy).not.toHaveBeenCalled();

    // InspectorPanel Related Exclude & Lower Min Freq buttons recover focus cleanly
    const onExcludeRel = vi.fn();
    const onLowerMinRel = vi.fn();
    await act(async () => {
      root.render(
        <InspectorPanel
          activeTab="related"
          onChangeTab={() => {}}
          allBooks={[]}
          isCustomScope={false}
          selectedWord="grace"
          selectedWordDisplay="Grace"
          selectedWordFreq={10}
          focalWord="grace"
          isFocalWord={true}
          relatedWords={[
            {
              word: 'peace',
              displayWord: 'Peace',
              frequency: 8,
              score: 5,
              cooccurrenceCount: 4,
              avgDistance: 2,
              distanceWeightedScore: 5,
              pmiScore: 1,
            },
          ]}
          selectedPair={null}
          selectedPairDisplays={null}
          evidenceResult={{ totalCount: 0, bookCounts: {}, matches: [] }}
          bookFilter={null}
          onChangeBookFilter={() => {}}
          onCenterOnWord={() => {}}
          onSelectPair={() => {}}
          onClearPair={() => {}}
          onExcludeWord={onExcludeRel}
          minWordFreq={5}
          onLowerMinFreq={onLowerMinRel}
          journalEntries={[]}
          onToggleSaveVerse={() => {}}
          onToggleSavePair={() => {}}
          onUpdateJournalNote={() => {}}
          onRemoveJournalEntry={() => {}}
        />
      );
    });
    const excludePeaceRelBtn = container.querySelector(
      'button[aria-label="Exclude Peace"]'
    ) as HTMLButtonElement;
    excludePeaceRelBtn.focus();
    await act(async () => {
      excludePeaceRelBtn.click();
      await new Promise((r) => setTimeout(r, 25));
    });
    expect(onExcludeRel).toHaveBeenCalledWith('peace');
    const relTabAfterExcl = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Related')
    );
    expect(document.activeElement).toBe(relTabAfterExcl);

    await act(async () => {
      root.render(
        <InspectorPanel
          activeTab="related"
          onChangeTab={() => {}}
          allBooks={[]}
          isCustomScope={false}
          selectedWord="grace"
          selectedWordDisplay="Grace"
          selectedWordFreq={10}
          focalWord="grace"
          isFocalWord={true}
          relatedWords={[]}
          selectedPair={null}
          selectedPairDisplays={null}
          evidenceResult={{ totalCount: 0, bookCounts: {}, matches: [] }}
          bookFilter={null}
          onChangeBookFilter={() => {}}
          onCenterOnWord={() => {}}
          onSelectPair={() => {}}
          onClearPair={() => {}}
          minWordFreq={5}
          onLowerMinFreq={onLowerMinRel}
          journalEntries={[]}
          onToggleSaveVerse={() => {}}
          onToggleSavePair={() => {}}
          onUpdateJournalNote={() => {}}
          onRemoveJournalEntry={() => {}}
        />
      );
    });
    const lowerMinRelBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Lower minimum from 5× to 1×')
    ) as HTMLButtonElement;
    lowerMinRelBtn.focus();
    await act(async () => {
      lowerMinRelBtn.click();
      await new Promise((r) => setTimeout(r, 25));
    });
    expect(onLowerMinRel).toHaveBeenCalled();
    const relTabAfterLower = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Related')
    );
    expect(document.activeElement).toBe(relTabAfterLower);

    // NetworkGraph floating Exclude button moves focus to remaining graph node
    const onGraphExclude = vi.fn();
    await act(async () => {
      root.render(
        <NetworkGraph
          graphData={{
            nodes: [
              { id: 'grace', label: 'Grace', frequency: 10, degree: 1, totalStrength: 5, cluster: 0, isFocal: true },
              { id: 'peace', label: 'Peace', frequency: 8, degree: 1, totalStrength: 4, cluster: 1 },
            ],
            links: [],
            clusterCount: 2,
          }}
          viewMode="ego"
          selectedWord="peace"
          selectedPair={null}
          onExcludeWord={onGraphExclude}
          onSelectNode={() => {}}
          onFocusNode={() => {}}
          onSelectLink={() => {}}
        />
      );
    });
    const excludeGraphNodeBtn = container.querySelector(
      'button[aria-label="Exclude Peace"]'
    ) as HTMLButtonElement;
    excludeGraphNodeBtn.focus();
    await act(async () => {
      excludeGraphNodeBtn.click();
      await new Promise((r) => setTimeout(r, 25));
    });
    expect(onGraphExclude).toHaveBeenCalledWith('peace');
    expect(document.activeElement?.getAttribute('data-node-id')).toBe('grace');

    // InspectorPanel highlights searched/pair words inside expanded surrounding chapter context verses
    await act(async () => {
      root.render(
        <InspectorPanel
          activeTab="passages"
          onChangeTab={() => {}}
          allBooks={[
            {
              name: 'John',
              abbrev: 'John',
              chapters: [
                [],
                [],
                [
                  ...Array.from({ length: 14 }, (_, i) => `Verse ${i + 1}`),
                  'Whosoever believeth in him should not perish.',
                  'For God so loved the world with grace.',
                  'For God sent his Son with grace.',
                ],
              ],
            },
          ]}
          isCustomScope={false}
          selectedWord="grace"
          selectedWordDisplay="Grace"
          selectedWordFreq={2}
          focalWord="grace"
          isFocalWord={true}
          relatedWords={[]}
          selectedPair={null}
          selectedPairDisplays={null}
          evidenceResult={{
            totalCount: 1,
            bookCounts: { John: 1 },
            matches: [
              {
                segmentId: 'John:3:16',
                reference: 'John 3:16',
                bookName: 'John',
                chapter: 3,
                verse: 16,
                text: 'For God so loved the world with grace.',
                minDistance: 0,
                occurrences: [],
                highlights: [{ start: 32, end: 37, role: 'a' }],
              },
            ],
          }}
          bookFilter={null}
          onChangeBookFilter={() => {}}
          onCenterOnWord={() => {}}
          onSelectPair={() => {}}
          onClearPair={() => {}}
          journalEntries={[]}
          onToggleSaveVerse={() => {}}
          onToggleSavePair={() => {}}
          onUpdateJournalNote={() => {}}
          onRemoveJournalEntry={() => {}}
        />
      );
    });
    const expandCtxBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Read in chapter context')
    ) as HTMLButtonElement;
    await act(async () => {
      expandCtxBtn.click();
    });
    const highlightedMarks = Array.from(container.querySelectorAll('mark')).map((m) =>
      m.textContent?.toLowerCase()
    );
    expect(highlightedMarks.filter((w) => w === 'grace').length).toBeGreaterThanOrEqual(2);

    // Study Journal Add Note form cancels and restores focus on Escape without bubbling
    const journalEscapeBubbleSpy = vi.fn();
    await act(async () => {
      root.render(
        <div onKeyDown={journalEscapeBubbleSpy}>
          <InspectorPanel
            activeTab="journal"
            onChangeTab={() => {}}
            allBooks={[
              { name: 'Romans', abbrev: 'Rom', chapters: [['Grace to you.']] },
            ]}
            isCustomScope={false}
            selectedWord="grace"
            selectedWordDisplay="Grace"
            selectedWordFreq={1}
            focalWord="grace"
            isFocalWord={true}
            relatedWords={[]}
            selectedPair={null}
            selectedPairDisplays={null}
            evidenceResult={{ totalCount: 0, bookCounts: {}, matches: [] }}
            bookFilter={null}
            onChangeBookFilter={() => {}}
            onCenterOnWord={() => {}}
            onSelectPair={() => {}}
            onClearPair={() => {}}
            journalEntries={[
              {
                id: 'verse:Romans:99:1',
                kind: 'verse',
                reference: 'Romans 99:1',
                text: 'Out of bounds chapter ref.',
                note: '',
                createdAt: '2026-01-01T00:00:00Z',
              },
            ]}
            onToggleSaveVerse={() => {}}
            onToggleSavePair={() => {}}
            onAddJournalNote={() => {}}
            onUpdateJournalNote={() => {}}
            onRemoveJournalEntry={() => {}}
          />
        </div>
      );
    });
    // Out-of-bounds chapter bookmark should not offer Full chapter button
    expect(
      Array.from(container.querySelectorAll('button')).some((b) =>
        b.textContent?.includes('Full chapter')
      )
    ).toBe(false);
    const openAddNoteBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Add note')
    ) as HTMLButtonElement;
    await act(async () => {
      openAddNoteBtn.click();
    });
    const noteTitleEl = container.querySelector(
      'input[aria-label="New reflection title"]'
    ) as HTMLInputElement;
    expect(document.activeElement).toBe(noteTitleEl);
    await act(async () => {
      noteTitleEl.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
      );
    });
    expect(container.querySelector('input[aria-label="New reflection title"]')).toBeNull();
    expect(document.activeElement).toBe(openAddNoteBtn);
    expect(journalEscapeBubbleSpy).not.toHaveBeenCalled();

    // Passages header "Single word" and "Pair with" restore focus to passage filter input
    const onHeaderClearPair = vi.fn();
    const onHeaderSelectPair = vi.fn();
    await act(async () => {
      root.render(
        <InspectorPanel
          activeTab="passages"
          onChangeTab={() => {}}
          allBooks={[]}
          isCustomScope={false}
          selectedWord="peace"
          selectedWordDisplay="Peace"
          selectedWordFreq={2}
          focalWord="grace"
          isFocalWord={false}
          relatedWords={[]}
          selectedPair={['grace', 'peace']}
          selectedPairDisplays={['Grace', 'Peace']}
          evidenceResult={{ totalCount: 0, bookCounts: {}, matches: [] }}
          bookFilter={null}
          onChangeBookFilter={() => {}}
          onCenterOnWord={() => {}}
          onSelectPair={onHeaderSelectPair}
          onClearPair={onHeaderClearPair}
          onChangePassageQuery={() => {}}
          journalEntries={[]}
          onToggleSaveVerse={() => {}}
          onToggleSavePair={() => {}}
          onUpdateJournalNote={() => {}}
          onRemoveJournalEntry={() => {}}
        />
      );
    });
    const singleWordBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Single word'
    ) as HTMLButtonElement;
    singleWordBtn.focus();
    await act(async () => {
      singleWordBtn.click();
    });
    expect(onHeaderClearPair).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(
      container.querySelector('input[aria-label="Filter matching passages"]')
    );

    await act(async () => {
      root.render(
        <InspectorPanel
          activeTab="passages"
          onChangeTab={() => {}}
          allBooks={[]}
          isCustomScope={false}
          selectedWord="peace"
          selectedWordDisplay="Peace"
          selectedWordFreq={2}
          focalWord="grace"
          isFocalWord={false}
          relatedWords={[]}
          selectedPair={null}
          selectedPairDisplays={null}
          evidenceResult={{ totalCount: 0, bookCounts: {}, matches: [] }}
          bookFilter={null}
          onChangeBookFilter={() => {}}
          onCenterOnWord={() => {}}
          onSelectPair={onHeaderSelectPair}
          onClearPair={onHeaderClearPair}
          onChangePassageQuery={() => {}}
          journalEntries={[]}
          onToggleSaveVerse={() => {}}
          onToggleSavePair={() => {}}
          onUpdateJournalNote={() => {}}
          onRemoveJournalEntry={() => {}}
        />
      );
    });
    const pairWithBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Pair with')
    ) as HTMLButtonElement;
    pairWithBtn.focus();
    await act(async () => {
      pairWithBtn.click();
    });
    expect(onHeaderSelectPair).toHaveBeenCalledWith('grace', 'peace');
    expect(document.activeElement).toBe(
      container.querySelector('input[aria-label="Filter matching passages"]')
    );

    // WritersComparisonView: 2 matching authors should not mark shared companions Distinctive & export buttons expose aria-labels
    await act(async () => {
      root.render(
        <WritersComparisonView
          books={[
            { name: 'Romans', abbrev: 'Rom', chapters: [['grace peace hope']] },
            { name: '1 Peter', abbrev: '1Pet', chapters: [['grace peace joy']] },
          ]}
          scope="all"
          settings={{ ...BASE_INITIAL_SETTINGS, minWordFreq: 1 }}
          focalWord="grace"
          bibleAuthors={{
            writers: ['Paul', 'Peter'],
            chapters: { Romans: ['Paul'], '1 Peter': ['Peter'] },
          }}
          bomAuthors={null}
          bomAuthorMode="speakers"
          onChangeBomAuthorMode={() => {}}
          onSelectWord={() => {}}
          onInspectAuthorPair={() => {}}
          compareMode="grid"
          minAuthorWords={0}
        />
      );
    });
    expect(
      container.querySelector('button[aria-label="Export comparison as Markdown"]')
    ).not.toBeNull();
    expect(
      container.querySelector('button[aria-label="Export comparison table as CSV"]')
    ).not.toBeNull();
    const gridBtns = Array.from(container.querySelectorAll('main button, section button'));
    const peaceCompanionBtns = gridBtns.filter(
      (b) => b.textContent?.includes('peace') && b.textContent?.includes('avg')
    );
    expect(peaceCompanionBtns.length).toBe(2);
    for (const btn of peaceCompanionBtns) {
      expect(btn.textContent).not.toContain('Distinctive');
    }
    const hopeCompanionBtn = gridBtns.find(
      (b) => b.textContent?.includes('hope') && b.textContent?.includes('avg')
    );
    expect(hopeCompanionBtn?.textContent).toContain('Distinctive');

    // useProximityAnalysis clears stale Worker results when segments becomes empty
    const prevWorker = globalThis.Worker;
    class MockProximityWorker {
      onmessage: ((ev: MessageEvent) => void) | null = null;
      onerror: ((ev: Event) => void) | null = null;
      private workerState = createProximityWorkerState();
      postMessage(msg: unknown) {
        const res = this.workerState.handleMessage(msg as never);
        if (res && this.onmessage) {
          this.onmessage({ data: res } as MessageEvent);
        }
      }
      terminate() {}
    }
    (globalThis as { Worker: unknown }).Worker = MockProximityWorker;
    let latestHookRes: ReturnType<typeof useProximityAnalysis> | null = null;
    const ProxEmptyHarness: React.FC<{ segs: Array<{ id: string; reference: string; bookName: string; text: string }> }> = ({
      segs,
    }) => {
      latestHookRes = useProximityAnalysis({
        segments: segs,
        authorSegments: null,
        settings: { ...BASE_INITIAL_SETTINGS, minWordFreq: 1 },
        viewMode: 'ego',
        focalWord: 'grace',
        selectedWord: 'grace',
        selectedPair: null,
        bridgePair: ['grace', 'peace'],
        maxGraphNodesEgo: 20,
        maxGraphNodesGlobal: 40,
        includeCrossLinks: true,
        bookFilter: null,
        maxPassages: 20,
      });
      return null;
    };
    try {
      await act(async () => {
        root.render(
          <ProxEmptyHarness
            segs={[{ id: 'Rom:1:7', reference: 'Romans 1:7', bookName: 'Romans', text: 'Grace and peace.' }]}
          />
        );
      });
      expect(latestHookRes!.vocabulary.length).toBeGreaterThan(0);
      expect(latestHookRes!.graphData.nodes.length).toBeGreaterThan(0);

      await act(async () => {
        root.render(<ProxEmptyHarness segs={[]} />);
      });
      expect(latestHookRes!.vocabulary).toEqual([]);
      expect(latestHookRes!.graphData.nodes).toEqual([]);
      expect(latestHookRes!.isAnalyzing).toBe(false);

      // Async queued Worker: superseded request vocabulary is still cached & empty resets reject stale in-flight replies
      const proxQueue: Array<{ target: { onmessage: ((ev: MessageEvent) => void) | null }; data: unknown }> = [];
      const cmpQueue: Array<{ target: { onmessage: ((ev: MessageEvent) => void) | null }; data: unknown }> = [];
      class DeferredWorker {
        onmessage: ((ev: MessageEvent) => void) | null = null;
        onerror: ((ev: Event) => void) | null = null;
        private isCompare: boolean;
        private proxState = createProximityWorkerState();
        private cmpState = createAuthorCompareWorkerState();
        constructor(url: URL) {
          this.isCompare = String(url).includes('authorCompareWorker');
        }
        postMessage(msg: unknown) {
          const res = this.isCompare
            ? this.cmpState.handleMessage(msg as never)
            : this.proxState.handleMessage(msg as never);
          if (res) {
            (this.isCompare ? cmpQueue : proxQueue).push({ target: this, data: res });
          }
        }
        terminate() {}
      }
      (globalThis as { Worker: unknown }).Worker = DeferredWorker;

      let asyncProxRes: ReturnType<typeof useProximityAnalysis> | null = null;
      let asyncCmpRes: ReturnType<typeof useAuthorComparison> | null = null;
      const AsyncHarness: React.FC<{
        segs: Array<{ id: string; reference: string; bookName: string; text: string }>;
        focal: string;
        buckets: Array<{ id: string; name: string; subtitle: string; volume: 'Bible'; wordCountEstimate: number; segments: Array<{ id: string; reference: string; bookName: string; text: string }> }>;
      }> = ({ segs, focal, buckets }) => {
        asyncProxRes = useProximityAnalysis({
          segments: segs,
          authorSegments: null,
          settings: { ...BASE_INITIAL_SETTINGS, minWordFreq: 1 },
          viewMode: 'ego',
          focalWord: focal,
          selectedWord: focal,
          selectedPair: null,
          bridgePair: ['grace', 'peace'],
          maxGraphNodesEgo: 20,
          maxGraphNodesGlobal: 40,
          includeCrossLinks: true,
          bookFilter: null,
          maxPassages: 20,
        });
        asyncCmpRes = useAuthorComparison(
          buckets,
          { ...BASE_INITIAL_SETTINGS, minWordFreq: 1 },
          focal
        );
        return null;
      };

      const asyncSegs = [
        { id: 'Mosiah:2:1', reference: 'Mosiah 2:1', bookName: 'Mosiah', text: 'Atonement mercy peace covenant.' },
      ];
      const asyncBuckets = [
        {
          id: 'bible:Paul',
          name: 'Paul',
          subtitle: 'Romans',
          volume: 'Bible' as const,
          wordCountEstimate: 1000,
          segments: [{ id: 'Rom:1:7', reference: 'Romans 1:7', bookName: 'Romans', text: 'Grace mercy peace.' }],
        },
      ];
      await act(async () => {
        root.render(<AsyncHarness segs={asyncSegs} focal="atonement" buckets={asyncBuckets} />);
      });
      await act(async () => {
        root.render(<AsyncHarness segs={asyncSegs} focal="mercy" buckets={asyncBuckets} />);
      });
      expect(proxQueue.length).toBe(2);
      await act(async () => {
        for (const item of proxQueue.splice(0)) {
          item.target.onmessage?.({ data: item.data } as MessageEvent);
        }
        for (const item of cmpQueue.splice(0)) {
          item.target.onmessage?.({ data: item.data } as MessageEvent);
        }
      });
      expect(asyncProxRes!.vocabulary.some((v) => v.word === 'atonement')).toBe(true);
      expect(asyncProxRes!.effectiveFocalWord).toBe('mercy');
      expect(asyncCmpRes!.cardStats.length).toBe(1);

      // Enqueue response then clear segments/buckets to empty before flushing: late reply must stay cleared
      await act(async () => {
        root.render(<AsyncHarness segs={asyncSegs} focal="covenant" buckets={asyncBuckets} />);
      });
      expect(proxQueue.length).toBe(1);
      expect(cmpQueue.length).toBe(1);
      await act(async () => {
        root.render(<AsyncHarness segs={[]} focal="covenant" buckets={[]} />);
      });
      await act(async () => {
        for (const item of proxQueue.splice(0)) {
          item.target.onmessage?.({ data: item.data } as MessageEvent);
        }
        for (const item of cmpQueue.splice(0)) {
          item.target.onmessage?.({ data: item.data } as MessageEvent);
        }
      });
      expect(asyncProxRes!.vocabulary).toEqual([]);
      expect(asyncProxRes!.graphData.nodes).toEqual([]);
      expect(asyncCmpRes!.cardStats).toEqual([]);
      expect(asyncCmpRes!.isComparing).toBe(false);
    } finally {
      (globalThis as { Worker: unknown }).Worker = prevWorker;
    }

    // Center Graph & header Exclude buttons in InspectorPanel + Re-center in NetworkGraph restore focus cleanly
    const onHeaderCenter = vi.fn();
    const onHeaderExclude = vi.fn();
    await act(async () => {
      root.render(
        <InspectorPanel
          activeTab="related"
          onChangeTab={() => {}}
          allBooks={[]}
          isCustomScope={false}
          selectedWord="peace"
          selectedWordDisplay="Peace"
          selectedWordFreq={8}
          focalWord="grace"
          isFocalWord={false}
          relatedWords={[]}
          selectedPair={null}
          selectedPairDisplays={null}
          evidenceResult={{ totalCount: 0, bookCounts: {}, matches: [] }}
          bookFilter={null}
          onChangeBookFilter={() => {}}
          onCenterOnWord={onHeaderCenter}
          onSelectPair={() => {}}
          onClearPair={() => {}}
          onExcludeWord={onHeaderExclude}
          journalEntries={[]}
          onToggleSaveVerse={() => {}}
          onToggleSavePair={() => {}}
          onUpdateJournalNote={() => {}}
          onRemoveJournalEntry={() => {}}
        />
      );
    });
    const centerHeaderBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Center Graph')
    ) as HTMLButtonElement;
    centerHeaderBtn.focus();
    await act(async () => {
      centerHeaderBtn.click();
      await new Promise((r) => setTimeout(r, 25));
    });
    expect(onHeaderCenter).toHaveBeenCalledWith('peace');
    const relTabAfterCenter = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Related')
    );
    expect(document.activeElement).toBe(relTabAfterCenter);

    const headerExcludeSelBtn = container.querySelector(
      'button[aria-label="Exclude Peace"]'
    ) as HTMLButtonElement;
    headerExcludeSelBtn.focus();
    await act(async () => {
      headerExcludeSelBtn.click();
      await new Promise((r) => setTimeout(r, 25));
    });
    expect(onHeaderExclude).toHaveBeenCalledWith('peace');
    expect(document.activeElement).toBe(relTabAfterCenter);

    const onGraphRecenter = vi.fn();
    await act(async () => {
      root.render(
        <NetworkGraph
          graphData={{
            nodes: [
              { id: 'grace', label: 'Grace', frequency: 10, degree: 1, totalStrength: 5, cluster: 0, isFocal: true },
              { id: 'peace', label: 'Peace', frequency: 8, degree: 1, totalStrength: 4, cluster: 1 },
            ],
            links: [],
            clusterCount: 2,
          }}
          viewMode="ego"
          selectedWord="peace"
          selectedPair={null}
          onSelectNode={() => {}}
          onFocusNode={onGraphRecenter}
          onSelectLink={() => {}}
        />
      );
    });
    const recenterGraphBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Re-center'
    ) as HTMLButtonElement;
    recenterGraphBtn.focus();
    await act(async () => {
      recenterGraphBtn.click();
      await new Promise((r) => setTimeout(r, 25));
    });
    expect(onGraphRecenter).toHaveBeenCalledWith('peace');
    expect(document.activeElement?.getAttribute('data-node-id')).toBe('grace');

    // BridgeWordsView marks preset active symmetrically even when endpoints are swapped
    await act(async () => {
      root.render(
        <BridgeWordsView
          vocabulary={[
            { id: 0, word: 'grace', displayWord: 'Grace', frequency: 55 },
            { id: 1, word: 'peace', displayWord: 'Peace', frequency: 40 },
          ]}
          bridges={[]}
          scope="all"
          wordA="peace"
          wordB="grace"
          displayA="Peace"
          displayB="Grace"
          hasA={true}
          hasB={true}
          onChangePair={() => {}}
          onInspectBridgeLink={() => {}}
          onFocusWordInGraph={() => {}}
        />
      );
    });
    const gracePeacePresetBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Grace ↔ Peace')
    );
    expect(gracePeacePresetBtn?.getAttribute('aria-pressed')).toBe('true');

    // Descriptive aria-labels on Bridge, Diff, and Journal Markdown export buttons
    await act(async () => {
      root.render(
        <BridgeWordsView
          vocabulary={[
            { id: 0, word: 'grace', displayWord: 'Grace', frequency: 55 },
            { id: 1, word: 'peace', displayWord: 'Peace', frequency: 40 },
          ]}
          bridges={[
            {
              word: 'faith',
              displayWord: 'Faith',
              frequency: 30,
              scoreToA: 4,
              scoreToB: 3,
              bridgeScore: 3.4,
              countWithA: 5,
              countWithB: 4,
              avgDistToA: 2,
              avgDistToB: 2.5,
              sharedVerseCount: 1,
            },
          ]}
          scope="all"
          wordA="grace"
          wordB="peace"
          displayA="Grace"
          displayB="Peace"
          hasA={true}
          hasB={true}
          onChangePair={() => {}}
          onInspectBridgeLink={() => {}}
          onFocusWordInGraph={() => {}}
        />
      );
    });
    expect(
      container.querySelector('button[aria-label="Export bridge words as Markdown"]')
    ).not.toBeNull();

    await act(async () => {
      root.render(
        <WritersComparisonView
          books={[
            { name: 'Romans', abbrev: 'Rom', chapters: [['grace peace hope']] },
            { name: '1 Peter', abbrev: '1Pet', chapters: [['grace peace joy']] },
          ]}
          scope="all"
          settings={{ ...BASE_INITIAL_SETTINGS, minWordFreq: 1 }}
          focalWord="grace"
          bibleAuthors={{
            writers: ['Paul', 'Peter'],
            chapters: { Romans: ['Paul'], '1 Peter': ['Peter'] },
          }}
          bomAuthors={null}
          bomAuthorMode="speakers"
          onChangeBomAuthorMode={() => {}}
          onSelectWord={() => {}}
          onInspectAuthorPair={() => {}}
          compareMode="diff"
          minAuthorWords={0}
          diffAuthorAId="bible:Paul"
          diffAuthorBId="bible:Peter"
        />
      );
    });
    expect(
      container.querySelector('button[aria-label="Export author diff as Markdown"]')
    ).not.toBeNull();

    await act(async () => {
      root.render(
        <InspectorPanel
          activeTab="journal"
          onChangeTab={() => {}}
          allBooks={[]}
          isCustomScope={false}
          selectedWord="grace"
          selectedWordDisplay="Grace"
          selectedWordFreq={1}
          focalWord="grace"
          isFocalWord={true}
          relatedWords={[]}
          selectedPair={null}
          selectedPairDisplays={null}
          evidenceResult={{ totalCount: 0, bookCounts: {}, matches: [] }}
          bookFilter={null}
          onChangeBookFilter={() => {}}
          onCenterOnWord={() => {}}
          onSelectPair={() => {}}
          onClearPair={() => {}}
          journalEntries={[
            {
              id: 'note:1',
              kind: 'note',
              reference: 'Study Note',
              note: 'Saved reflection',
              createdAt: '2026-01-01T00:00:00Z',
            },
          ]}
          onToggleSaveVerse={() => {}}
          onToggleSavePair={() => {}}
          onUpdateJournalNote={() => {}}
          onRemoveJournalEntry={() => {}}
        />
      );
    });
    expect(
      container.querySelector('button[aria-label="Export study journal as Markdown"]')
    ).not.toBeNull();

    // ControlsSidebar Escape clears exclude input & closes Combine Multiple Books without bubbling
    const sidebarEscBubbleSpy = vi.fn();
    await act(async () => {
      root.render(
        <div onKeyDown={sidebarEscBubbleSpy}>
          <ControlsSidebar
            scope="all"
            customTitle=""
            authorOptions={[]}
            selectedAuthorId={null}
            onChangeSelectedAuthor={() => {}}
            onChangeScope={() => {}}
            onOpenCustomModal={() => {}}
            settings={BASE_INITIAL_SETTINGS}
            onUpdateSettings={() => {}}
            viewMode="ego"
            maxGraphNodes={24}
            onChangeMaxGraphNodes={() => {}}
            includeCrossLinks={true}
            onToggleCrossLinks={() => {}}
            suggestedWords={[]}
            focalWord="grace"
            onSelectSuggestedWord={() => {}}
            corpusStats={{ segmentCount: 1, vocabCount: 1, totalTokens: 1 }}
          />
        </div>
      );
    });
    const exclInput = container.querySelector(
      'input[aria-label="Exclude word from analysis"]'
    ) as HTMLInputElement;
    await act(async () => {
      exclInput.focus();
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(
        exclInput,
        'selah'
      );
      exclInput.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(exclInput.value).toBe('selah');
    await act(async () => {
      exclInput.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
      );
    });
    expect(exclInput.value).toBe('');
    expect(document.activeElement).toBe(exclInput);
    expect(sidebarEscBubbleSpy).not.toHaveBeenCalled();

    const multiBookBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Combine Multiple Books')
    ) as HTMLButtonElement;
    await act(async () => {
      multiBookBtn.click();
    });
    expect(multiBookBtn.getAttribute('aria-expanded')).toBe('true');
    const firstSetBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Isaiah + 2 Nephi')
    ) as HTMLButtonElement;
    firstSetBtn.focus();
    await act(async () => {
      firstSetBtn.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
      );
    });
    expect(multiBookBtn.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(multiBookBtn);
    expect(sidebarEscBubbleSpy).not.toHaveBeenCalled();

    act(() => {
      root.unmount();
    });
  });
});
