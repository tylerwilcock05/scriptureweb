// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { ErrorBoundary } from './components/ErrorBoundary';

describe('App full DOM render with KJV New Testament', () => {
  let container: HTMLDivElement;
  let root: ReturnType<typeof createRoot> | null = null;
  let errorSpy: ReturnType<typeof vi.spyOn>;

  const waitForText = async (expected: string, timeoutMs = 2000) => {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      if (container.textContent?.includes(expected)) return;
      await act(async () => {
        await new Promise((r) => setTimeout(r, 30));
      });
    }
  };

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    window.history.replaceState(null, '', '/');
    window.localStorage.clear();
    container = document.createElement('div');
    document.body.appendChild(container);
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = class {
      observe() {}
      disconnect() {}
      unobserve() {}
    };

    const raw = readFileSync(
      resolve(process.cwd(), 'public/data/kjv-new-testament.json'),
      'utf-8'
    );
    const jsonData = JSON.parse(raw);
    const bibleAuthorsData = JSON.parse(
      readFileSync(resolve(process.cwd(), 'public/data/bible-authors.json'), 'utf-8')
    );

    (globalThis as unknown as { fetch: unknown }).fetch = vi.fn().mockImplementation(
      async (url: string) => ({
        ok: true,
        json: async () => (url.includes('bible-authors') ? bibleAuthorsData : jsonData),
      })
    );
  });

  afterEach(() => {
    if (root) {
      act(() => {
        root!.unmount();
      });
      root = null;
    }
    errorSpy.mockRestore();
    container.remove();
  });

  it('mounts cleanly, exercises all modes, cluster legend, bridge words, and journal', async () => {
    root = createRoot(container);

    await act(async () => {
      root!.render(
        React.createElement(ErrorBoundary, null, React.createElement(App))
      );
    });

    await act(async () => {
      await new Promise((r) => setTimeout(r, 120));
    });

    const nodeEls = container.querySelectorAll('g.graph-node');
    expect(nodeEls.length).toBeGreaterThan(5);
    expect(container.textContent).toContain('Scripture Web');
    expect(container.textContent).not.toContain('Something went wrong');

    // Re-centering on a neighbor creates a capitalized word-history breadcrumb and allows stepping back
    await act(async () => {
      nodeEls[1].dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    });
    const backToJesus = container.querySelector('button[title="Back to Jesus"]') as HTMLButtonElement | null;
    expect(backToJesus).not.toBeNull();
    expect(backToJesus?.textContent).toContain('Jesus');
    await act(async () => {
      backToJesus!.click();
    });
    expect(container.querySelector('button[title="Back to Jesus"]')).toBeNull();

    // Click "Thematic Map" and verify Thematic Clusters legend renders
    const buttons = () => Array.from(container.querySelectorAll('button'));
    const thematicBtn = buttons().find((b) => b.textContent?.includes('Thematic Map'));
    expect(thematicBtn).toBeDefined();

    await act(async () => {
      thematicBtn!.click();
      await new Promise((r) => setTimeout(r, 80));
    });

    const globalNodes = container.querySelectorAll('g.graph-node');
    expect(globalNodes.length).toBeGreaterThan(15);
    expect(container.textContent).toContain('Thematic Clusters');

    // Click a node in the graph and verify inspector updates
    await act(async () => {
      globalNodes[0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(container.textContent).toContain('Closest Related Words');

    // Switch to "Bridge Words" mode and verify SVG diagram + ranked bridge cards
    const bridgeBtn = buttons().find((b) => b.textContent?.includes('Bridge Words'));
    expect(bridgeBtn).toBeDefined();
    await act(async () => {
      bridgeBtn!.click();
    });
    await waitForText('Bridge Words Explorer');
    expect(container.textContent).toContain('Bridge Words Explorer');
    expect(container.textContent).toContain('Proximity Bridge Flow');

    // Switch to "Compare Writers" mode
    const compareBtn = buttons().find((b) => b.textContent?.includes('Compare Writers'));
    expect(compareBtn).toBeDefined();
    await act(async () => {
      compareBtn!.click();
    });
    await waitForText('Matthew');
    expect(container.textContent).toContain('Matthew');
    expect(container.textContent).toContain('Luke');
    expect(container.textContent).toContain('John');
    expect(container.textContent).toContain('Paul');
    expect(container.textContent).toContain('James');
    expect(container.textContent).toContain('Peter');

    // Inspecting a Paul companion pair and clicking a book bar in Inspector preserves Author: Paul
    const deadline = Date.now() + 3000;
    while (!container.querySelector('main section h3') && Date.now() < deadline) {
      await act(async () => {
        await new Promise((r) => setTimeout(r, 25));
      });
    }
    const paulSection = Array.from(container.querySelectorAll('main section')).find(
      (sec) => sec.querySelector('h3')?.textContent?.trim() === 'Paul'
    );
    const explorePaulBtn = Array.from(paulSection?.querySelectorAll('button') ?? []).find((b) =>
      b.textContent?.includes('Explore Graph')
    ) as HTMLButtonElement | undefined;
    expect(explorePaulBtn).toBeDefined();
    await act(async () => {
      explorePaulBtn!.click();
      await new Promise((r) => setTimeout(r, 40));
    });
    const clearTopAuthorBtn = container.querySelector(
      'button[title="Clear author filter"]'
    ) as HTMLButtonElement | null;
    expect(clearTopAuthorBtn).not.toBeNull();
    clearTopAuthorBtn!.focus();
    await act(async () => {
      clearTopAuthorBtn!.click();
    });
    expect(container.querySelector('button[title="Clear author filter"]')).toBeNull();
    expect(document.activeElement).toBe(
      container.querySelector('button[aria-label="Word Focus"]')
    );
    expect(container.querySelector('#word-search-listbox')).toBeNull();

    await act(async () => {
      (container.querySelector('button[aria-label="Compare Writers"]') as HTMLButtonElement).click();
      await new Promise((r) => setTimeout(r, 40));
    });
    const paulSectionAfter = Array.from(container.querySelectorAll('main section')).find(
      (sec) => sec.querySelector('h3')?.textContent?.trim() === 'Paul'
    );
    const paulCompanionBtn = paulSectionAfter?.querySelector('button');
    expect(paulCompanionBtn).toBeDefined();
    await act(async () => {
      paulCompanionBtn!.click();
      await new Promise((r) => setTimeout(r, 60));
    });
    expect(container.textContent).toContain('Author: Paul');
    const romansBookBar = container.querySelector(
      'aside button[aria-label^="Romans:"]'
    ) as HTMLButtonElement | null;
    if (romansBookBar && !romansBookBar.disabled) {
      await act(async () => {
        romansBookBar.click();
        await new Promise((r) => setTimeout(r, 40));
      });
      expect(container.textContent).toContain('Author: Paul');
    }

    // Activate Sermon on the Mount study lens and inspect passages + bookmark into Journal
    const sermonBtn = buttons().find((b) => b.textContent?.includes('Sermon on the Mount'));
    expect(sermonBtn).toBeDefined();
    await act(async () => {
      sermonBtn!.click();
      await new Promise((r) => setTimeout(r, 60));
    });
    expect(container.textContent).toContain('Study Lens · Sermon on the Mount');
    expect(window.location.search).toContain('scope=lens%3Asermon-mount');

    const passagesTabBtn = buttons().find((b) => b.textContent?.includes('Passages'));
    expect(passagesTabBtn).toBeDefined();
    await act(async () => {
      passagesTabBtn!.click();
      await new Promise((r) => setTimeout(r, 40));
    });
    expect(container.textContent).toContain('Across the 27 Books');

    // Bookmark a verse into Study Journal
    const bookmarkBtn = container.querySelector('button[title="Bookmark verse in Journal"]');
    expect(bookmarkBtn).not.toBeNull();
    await act(async () => {
      (bookmarkBtn as HTMLButtonElement).click();
    });

    const journalTabBtn = buttons().find((b) => b.textContent?.includes('Journal'));
    expect(journalTabBtn).toBeDefined();
    await act(async () => {
      journalTabBtn!.click();
    });
    expect(container.textContent).toContain('Export .md');
    expect(container.querySelectorAll('textarea').length).toBeGreaterThan(0);

    // Header navigation mode buttons expose aria-pressed and '?' toggles Keyboard Shortcuts
    const wordFocusNavBtn = container.querySelector('button[aria-label="Word Focus"]');
    const compareNavBtn = container.querySelector('button[aria-label="Compare Writers"]');
    expect(wordFocusNavBtn?.getAttribute('aria-pressed')).toBe('false');
    expect(compareNavBtn?.getAttribute('aria-pressed')).toBe('true');
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: '?' }));
    });
    expect(container.textContent).toContain('Toggle shortcuts');

    // Switch back to Word Focus and test history breadcrumb focus recovery + excluding active focal word + disabling Hide on empty input
    await act(async () => {
      (wordFocusNavBtn as HTMLButtonElement).click();
    });
    const neighborNode = container.querySelector(
      'g.graph-node:not([aria-label*="focal word"])'
    ) as SVGGElement | null;
    expect(neighborNode).not.toBeNull();
    await act(async () => {
      neighborNode!.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true, bubbles: true, cancelable: true })
      );
      await new Promise((r) => setTimeout(r, 40));
    });
    const backCrumbBtn = container.querySelector(
      'button[title^="Back to "]'
    ) as HTMLButtonElement | null;
    expect(backCrumbBtn).not.toBeNull();
    backCrumbBtn!.focus();
    await act(async () => {
      backCrumbBtn!.click();
      await new Promise((r) => setTimeout(r, 25));
    });
    expect(document.activeElement).toBe(wordFocusNavBtn);
    expect(container.querySelector('#word-search-listbox')).toBeNull();
    const excludeInput = container.querySelector(
      'input[aria-label="Exclude word from analysis"]'
    ) as HTMLInputElement;
    const hideSubmitBtn = excludeInput.closest('form')!.querySelector('button[type="submit"]') as HTMLButtonElement;
    expect(hideSubmitBtn.disabled).toBe(true);
    const inputSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    await act(async () => {
      inputSetter?.call(excludeInput, 'father');
      excludeInput.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(hideSubmitBtn.disabled).toBe(false);
    await act(async () => {
      excludeInput.closest('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      await new Promise((r) => setTimeout(r, 40));
    });
    expect(container.textContent).not.toContain('No matching connections found');
    expect(window.location.search).not.toContain('word=father');

    // Empty-state search feedback & modifier-key shortcut guard + drawer focus restore
    const headerSearchInput = container.querySelector(
      'input[aria-label="Search word to focus or compare"]'
    ) as HTMLInputElement;
    await act(async () => {
      headerSearchInput.focus();
      inputSetter?.call(headerSearchInput, 'zzznomatch');
      headerSearchInput.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(container.querySelector('[role="status"]')?.textContent).toContain(
      'No active words match'
    );

    // 3-step Escape on header search: close popover (keep focus) -> clear query (keep focus) -> blur
    await act(async () => {
      headerSearchInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    });
    expect(document.activeElement).toBe(headerSearchInput);
    expect(headerSearchInput.value).toBe('zzznomatch');
    await act(async () => {
      headerSearchInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    });
    expect(document.activeElement).toBe(headerSearchInput);
    expect(headerSearchInput.value).toBe('');
    await act(async () => {
      headerSearchInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    });
    expect(document.activeElement).not.toBe(headerSearchInput);

    await act(async () => {
      headerSearchInput.blur();
      (document.body as HTMLElement).focus();
      window.dispatchEvent(new KeyboardEvent('keydown', { key: '/', metaKey: true, cancelable: true }));
    });
    expect(document.activeElement).not.toBe(headerSearchInput);

    const toggleSettingsBtn = container.querySelector(
      'button[aria-label="Toggle Settings"]'
    ) as HTMLButtonElement;
    await act(async () => {
      toggleSettingsBtn.click();
    });
    expect(container.querySelector('[data-testid="drawer-backdrop"]')).not.toBeNull();
    // Opening shortcuts popover while drawer is open: first Escape closes only shortcuts, second Escape closes drawer
    if (!container.querySelector('[aria-label="Keyboard shortcuts reference"]')) {
      await act(async () => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: '?' }));
      });
    }
    expect(container.querySelector('[aria-label="Keyboard shortcuts reference"]')).not.toBeNull();
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(container.querySelector('[aria-label="Keyboard shortcuts reference"]')).toBeNull();
    expect(container.querySelector('[data-testid="drawer-backdrop"]')).not.toBeNull();
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(container.querySelector('[data-testid="drawer-backdrop"]')).toBeNull();
    expect(document.activeElement).toBe(toggleSettingsBtn);

    expect(errorSpy).not.toHaveBeenCalled();

    await act(async () => {
      root!.unmount();
      root = null;
    });
  }, 15000);
});
