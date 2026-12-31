// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import {
  BASE_INITIAL_SETTINGS,
  loadCustomLibrary,
  readInitialUrlState,
  removeCustomDocument,
  saveCustomText,
  useUrlSync,
} from './useUrlSync';

describe('useUrlSync and URL state persistence', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    window.localStorage.clear();
    window.history.replaceState(null, '', '/');
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    container.remove();
  });

  it('reads analysis settings, BoM mode, and saved custom text from URL + localStorage', () => {
    saveCustomText('Alma 32 Notes', 'Faith is not to have a perfect knowledge of things.');
    window.history.replaceState(
      null,
      '',
      '/?view=bridge&word=charity&scope=custom&win=9&min=2&score=pmi&kjv=1&phrases=1&forms=0&dedup=0&bounds=0&bomMode=plateWriters&bridgeA=faith&bridgeB=hope'
    );

    const parsed = readInitialUrlState();
    expect(parsed.viewMode).toBe('bridge');
    expect(parsed.focalWord).toBe('charity');
    expect(parsed.scope).toBe('custom');
    expect(parsed.customTitle).toBe('Alma 32 Notes');
    expect(parsed.customText).toContain('perfect knowledge');
    expect(parsed.bomAuthorMode).toBe('plateWriters');
    expect(parsed.bridgeA).toBe('faith');
    expect(parsed.bridgeB).toBe('hope');
    expect(parsed.settings.windowSize).toBe(9);
    expect(parsed.settings.minWordFreq).toBe(2);
    expect(parsed.settings.scoringMethod).toBe('pmi');
    expect(parsed.settings.groupKjvConcepts).toBe(true);
    expect(parsed.settings.groupKeyPhrases).toBe(true);
    expect(parsed.settings.groupWordForms).toBe(false);
    expect(parsed.settings.deduplicateBomIsaiah).toBe(false);
    expect(parsed.settings.respectBoundaries).toBe(false);
  });

  it('writes non-default settings to query parameters while omitting defaults', () => {
    function TestHarness() {
      useUrlSync({
        viewMode: 'ego',
        focalWord: 'grace',
        scope: 'bom',
        authorId: 'bom:Nephi (Son of Lehi)',
        bridgeA: 'grace',
        bridgeB: 'peace',
        bomAuthorMode: 'plateWriters',
        settings: {
          ...BASE_INITIAL_SETTINGS,
          windowSize: 10,
          groupKeyPhrases: true,
        },
      });
      return null;
    }

    const root = createRoot(container);
    act(() => {
      root.render(React.createElement(TestHarness));
    });

    expect(window.location.search).toContain('scope=bom');
    expect(window.location.search).toContain('win=10');
    expect(window.location.search).toContain('phrases=1');
    expect(window.location.search).toContain('bomMode=plateWriters');
    expect(window.location.search).not.toContain('score=');
  });

  it('persists custom stopwords in URL exclude param and manages custom text library', () => {
    window.history.replaceState(null, '', '/?exclude=Selah,Amen');
    const initial = readInitialUrlState();
    expect(initial.settings.customStopwords).toEqual(['selah', 'amen']);

    saveCustomText('Talk One', 'Faith is a principle of action and power.');
    saveCustomText('Talk Two', 'Charity never faileth.');
    const lib = loadCustomLibrary();
    expect(lib).toHaveLength(2);
    expect(lib[0].title).toBe('Talk Two');

    const remaining = removeCustomDocument(lib[0].id);
    expect(remaining).toHaveLength(1);
    expect(remaining[0].title).toBe('Talk One');

    window.history.replaceState(null, '', '/?scope=books:Isaiah,2+Nephi');
    const multiBookState = readInitialUrlState();
    expect(multiBookState.scope).toBe('books:Isaiah,2 Nephi');
  });

  it('persists full 1..20 window range, graph density, and Compare Writers state in URL + localStorage', () => {
    window.history.replaceState(
      null,
      '',
      '/?view=compare&word=grace&win=1&egoNodes=30&mapNodes=65&cross=0&cmpMode=diff&minWords=500&cmpSort=rate&cmpA=bible%3APaul&cmpB=bible%3AJames'
    );
    const lowWin = readInitialUrlState();
    expect(lowWin.settings.windowSize).toBe(1);
    expect(lowWin.maxGraphNodesEgo).toBe(30);
    expect(lowWin.maxGraphNodesGlobal).toBe(65);
    expect(lowWin.includeCrossLinks).toBe(false);
    expect(lowWin.compareMode).toBe('diff');
    expect(lowWin.minAuthorWords).toBe(500);
    expect(lowWin.authorSort).toBe('rate');
    expect(lowWin.diffAuthorA).toBe('bible:Paul');
    expect(lowWin.diffAuthorB).toBe('bible:James');

    window.history.replaceState(null, '', '/?view=compare');
    const defaultMinState = readInitialUrlState();
    expect(defaultMinState.minAuthorWords).toBe(1000);

    window.history.replaceState(null, '', '/?win=20');
    const highWin = readInitialUrlState();
    expect(highWin.settings.windowSize).toBe(20);

    function CompareSyncHarness({ viewMode }: { viewMode: 'compare' | 'ego' }) {
      useUrlSync({
        viewMode,
        focalWord: 'grace',
        scope: 'all',
        authorId: null,
        bridgeA: 'grace',
        bridgeB: 'peace',
        bomAuthorMode: 'speakers',
        settings: { ...BASE_INITIAL_SETTINGS, windowSize: 20 },
        maxGraphNodesEgo: 32,
        maxGraphNodesGlobal: 70,
        includeCrossLinks: false,
        compareMode: 'diff',
        minAuthorWords: 500,
        authorSort: 'rate',
        diffAuthorA: 'bible:Paul',
        diffAuthorB: 'bible:James',
      });
      return null;
    }

    const root = createRoot(container);
    act(() => {
      root.render(React.createElement(CompareSyncHarness, { viewMode: 'compare' }));
    });
    expect(window.location.search).toContain('win=20');
    expect(window.location.search).toContain('egoNodes=32');
    expect(window.location.search).toContain('mapNodes=70');
    expect(window.location.search).toContain('cross=0');
    expect(window.location.search).toContain('cmpMode=diff');
    expect(window.location.search).toContain('cmpA=bible%3APaul');

    act(() => {
      root.render(React.createElement(CompareSyncHarness, { viewMode: 'ego' }));
    });
    expect(window.location.search).not.toContain('cmpMode=');
    expect(window.location.search).not.toContain('cmpA=');

    act(() => {
      root.unmount();
    });
  });

  it('syncs and restores selected pair and optional triad word via URL parameters', () => {
    window.history.replaceState(null, '', '/?word=grace&pair=grace,peace&triad=faith');
    const initial = readInitialUrlState();
    expect(initial.selectedPair).toEqual(['grace', 'peace']);
    expect(initial.triadWord).toBe('faith');

    // Identical pair endpoints or missing pair clear triad cleanly
    window.history.replaceState(null, '', '/?pair=grace,grace&triad=faith');
    const invalid = readInitialUrlState();
    expect(invalid.selectedPair).toBeNull();
    expect(invalid.triadWord).toBeNull();

    function PairHarness({ pair, triad }: { pair: [string, string] | null; triad: string | null }) {
      useUrlSync({
        viewMode: 'ego',
        focalWord: 'grace',
        selectedPair: pair,
        triadWord: triad,
        scope: 'all',
        authorId: null,
        bridgeA: 'grace',
        bridgeB: 'peace',
        bomAuthorMode: 'speakers',
        settings: BASE_INITIAL_SETTINGS,
      });
      return null;
    }

    const root = createRoot(container);
    act(() => {
      root.render(React.createElement(PairHarness, { pair: ['grace', 'peace'], triad: 'faith' }));
    });
    expect(window.location.search).toContain('pair=grace%2Cpeace');
    expect(window.location.search).toContain('triad=faith');

    act(() => {
      root.render(React.createElement(PairHarness, { pair: null, triad: null }));
    });
    expect(window.location.search).not.toContain('pair=');
    expect(window.location.search).not.toContain('triad=');

    act(() => {
      root.unmount();
    });
  });

  it('persists and restores excludeStopwords, excludeArchaicStopwords, and excludeNarrativePass in URL', () => {
    window.history.replaceState(null, '', '/?stop=0&archaic=0&pass=0');
    const parsed = readInitialUrlState();
    expect(parsed.settings.excludeStopwords).toBe(false);
    expect(parsed.settings.excludeArchaicStopwords).toBe(false);
    expect(parsed.settings.excludeNarrativePass).toBe(false);

    function StopwordHarness({ customStop }: { customStop: boolean }) {
      useUrlSync({
        viewMode: 'ego',
        focalWord: 'grace',
        scope: 'all',
        authorId: null,
        bridgeA: 'grace',
        bridgeB: 'peace',
        bomAuthorMode: 'speakers',
        settings: {
          ...BASE_INITIAL_SETTINGS,
          excludeStopwords: customStop,
          excludeArchaicStopwords: customStop,
          excludeNarrativePass: customStop,
        },
      });
      return null;
    }

    const root = createRoot(container);
    act(() => {
      root.render(React.createElement(StopwordHarness, { customStop: false }));
    });
    expect(window.location.search).toContain('stop=0');
    expect(window.location.search).toContain('archaic=0');
    expect(window.location.search).toContain('pass=0');

    act(() => {
      root.render(React.createElement(StopwordHarness, { customStop: true }));
    });
    expect(window.location.search).not.toContain('stop=');
    expect(window.location.search).not.toContain('archaic=');
    expect(window.location.search).not.toContain('pass=');

    // Deduplicates custom stopwords parsed from ?exclude=
    window.history.replaceState(null, '', '/?exclude=thee,Thee,lord,');
    expect(readInitialUrlState().settings.customStopwords).toEqual(['thee', 'lord']);

    // Validates parameterized scope URLs and falls back cleanly on unknown/empty targets
    window.history.replaceState(null, '', '/?scope=book:');
    expect(readInitialUrlState().scope).toBe('all');
    window.history.replaceState(null, '', '/?scope=book:NonexistentBook');
    expect(readInitialUrlState().scope).toBe('all');
    window.history.replaceState(null, '', '/?scope=books:');
    expect(readInitialUrlState().scope).toBe('all');
    window.history.replaceState(null, '', '/?scope=books:Romans,TypoBook,Romans,John');
    expect(readInitialUrlState().scope).toBe('books:Romans,John');
    window.history.replaceState(null, '', '/?minWords=%20%20');
    expect(readInitialUrlState().minAuthorWords).toBe(1000);
    window.history.replaceState(null, '', '/?scope=lens:missing-lens');
    expect(readInitialUrlState().scope).toBe('all');
    window.history.replaceState(null, '', '/?scope=book:Romans');
    expect(readInitialUrlState().scope).toBe('book:Romans');
    window.history.replaceState(null, '', '/?scope=lens:sermon-mount');
    expect(readInitialUrlState().scope).toBe('lens:sermon-mount');

    // Sanitizes malformed localStorage settings instead of crashing or leaking invalid bounds
    window.history.replaceState(null, '', '/');
    window.localStorage.setItem(
      'nt-proximity-settings-v1',
      JSON.stringify({
        windowSize: 999,
        minWordFreq: -5,
        minWordLength: 'bad',
        scoringMethod: 'unknown-score',
        excludeStopwords: 'not-a-bool',
        customStopwords: ['Selah', '', 42, 'selah', 'Amen!'],
      })
    );
    const sanitized = readInitialUrlState().settings;
    expect(sanitized.windowSize).toBe(BASE_INITIAL_SETTINGS.windowSize);
    expect(sanitized.minWordFreq).toBe(BASE_INITIAL_SETTINGS.minWordFreq);
    expect(sanitized.minWordLength).toBe(BASE_INITIAL_SETTINGS.minWordLength);
    expect(sanitized.scoringMethod).toBe(BASE_INITIAL_SETTINGS.scoringMethod);
    expect(sanitized.excludeStopwords).toBe(BASE_INITIAL_SETTINGS.excludeStopwords);
    expect(sanitized.customStopwords).toEqual(['selah', 'amen']);

    act(() => {
      root.unmount();
    });
  });
});
