// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { CustomTextModal } from './CustomTextModal';
import { saveCustomText } from '../hooks/useUrlSync';

describe('CustomTextModal', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    container.remove();
  });

  it('renders nothing when closed', () => {
    const root = createRoot(container);
    act(() => {
      root.render(
        React.createElement(CustomTextModal, {
          isOpen: false,
          initialTitle: 'Custom',
          initialText: '',
          onClose: vi.fn(),
          onApply: vi.fn(),
        })
      );
    });
    expect(container.innerHTML).toBe('');
  });

  it('validates empty text, loads sample passage, and applies custom text', async () => {
    const onClose = vi.fn();
    const onApply = vi.fn();
    const root = createRoot(container);

    act(() => {
      root.render(
        React.createElement(CustomTextModal, {
          isOpen: true,
          initialTitle: 'Notes',
          initialText: '',
          onClose,
          onApply,
        })
      );
    });

    const buttons = Array.from(container.querySelectorAll('button'));
    const submitBtn = buttons.find((b) => b.textContent?.includes('Analyze Text'))!;
    expect(submitBtn).toBeDefined();

    // Empty submit displays validation message
    await act(async () => {
      submitBtn.click();
    });
    expect(container.textContent).toContain('Please paste some text or upload a file');
    expect(onApply).not.toHaveBeenCalled();

    // Load Sample populates 1 Corinthians 13 and clears validation error
    const sampleBtn = buttons.find((b) => b.textContent?.includes('Load Sample'))!;
    await act(async () => {
      sampleBtn.click();
    });
    const titleInput = container.querySelector('input[type="text"]') as HTMLInputElement;
    const textArea = container.querySelector('textarea') as HTMLTextAreaElement;
    expect(titleInput.value).toBe('1 Corinthians 13 (Charity)');
    expect(textArea.value).toContain('Charity suffereth long');
    expect(container.textContent).toContain('10 sections');

    await act(async () => {
      submitBtn.click();
    });
    expect(onApply).toHaveBeenCalledWith(
      '1 Corinthians 13 (Charity)',
      expect.stringContaining('Charity suffereth long')
    );
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('imports uploaded .txt file content and derives document title', async () => {
    const onApply = vi.fn();
    const onClose = vi.fn();
    const root = createRoot(container);

    act(() => {
      root.render(
        React.createElement(CustomTextModal, {
          isOpen: true,
          initialTitle: 'Custom',
          initialText: '',
          onClose,
          onApply,
        })
      );
    });

    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(['Faith, hope, and charity abide forever.'], 'sermon-notes.txt', {
      type: 'text/plain',
    });
    Object.defineProperty(file, 'text', {
      value: async () => 'Faith, hope, and charity abide forever.',
    });

    Object.defineProperty(fileInput, 'files', {
      value: [file],
      configurable: true,
    });

    await act(async () => {
      fileInput.dispatchEvent(new Event('change', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 20));
    });

    const titleInput = container.querySelector('input[type="text"]') as HTMLInputElement;
    const textArea = container.querySelector('textarea') as HTMLTextAreaElement;
    expect(titleInput.value).toBe('sermon-notes');
    expect(textArea.value).toContain('Faith, hope, and charity');
  });

  it('resets unsaved draft state on reopen and closes on Escape / backdrop click', async () => {
    const onClose = vi.fn();
    const onApply = vi.fn();
    const root = createRoot(container);

    act(() => {
      root.render(
        React.createElement(CustomTextModal, {
          isOpen: true,
          initialTitle: 'Original Title',
          initialText: 'Original scripture text.',
          onClose,
          onApply,
        })
      );
    });

    const dialog = container.querySelector('[role="dialog"]');
    expect(dialog).not.toBeNull();
    expect(dialog!.getAttribute('aria-modal')).toBe('true');

    // Modify textarea without applying
    const textArea = container.querySelector('textarea') as HTMLTextAreaElement;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(
        HTMLTextAreaElement.prototype,
        'value'
      )?.set;
      setter?.call(textArea, 'Unsaved temporary draft\n\nSecond paragraph here');
      textArea.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(textArea.value).toBe('Unsaved temporary draft\n\nSecond paragraph here');
    expect(container.textContent).toContain('6 words');
    expect(container.textContent).toContain('2 sections');

    // Escape triggers onClose
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(onClose).toHaveBeenCalledTimes(1);

    // Clicking backdrop also closes
    await act(async () => {
      (dialog as HTMLElement).click();
    });
    expect(onClose).toHaveBeenCalledTimes(2);

    // Reopening restores original initialText instead of stale edits
    act(() => {
      root.render(
        React.createElement(CustomTextModal, {
          isOpen: false,
          initialTitle: 'Original Title',
          initialText: 'Original scripture text.',
          onClose,
          onApply,
        })
      );
    });
    act(() => {
      root.render(
        React.createElement(CustomTextModal, {
          isOpen: true,
          initialTitle: 'Original Title',
          initialText: 'Original scripture text.',
          onClose,
          onApply,
        })
      );
    });
    const reopenedTextarea = container.querySelector('textarea') as HTMLTextAreaElement;
    expect(reopenedTextarea.value).toBe('Original scripture text.');
    expect(document.activeElement?.id).toBe('custom-title-input');

    // Clear button resets draft cleanly and binary files are rejected with a clear message
    const clearBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Clear'
    );
    expect(clearBtn).toBeDefined();
    await act(async () => {
      clearBtn!.click();
    });
    expect(reopenedTextarea.value).toBe('');
    expect(document.activeElement).toBe(reopenedTextarea);

    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    const binaryFile = new File(['\u0000PDF-binary'], 'bad.pdf', { type: 'application/pdf' });
    Object.defineProperty(binaryFile, 'text', {
      value: async () => '\u0000PDF-binary',
    });
    Object.defineProperty(fileInput, 'files', {
      value: [binaryFile],
      configurable: true,
    });
    await act(async () => {
      fileInput.dispatchEvent(new Event('change', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      'Could not read that file as plain text'
    );

    // Focus returns to trigger element on close
    const triggerBtn = document.createElement('button');
    document.body.appendChild(triggerBtn);
    triggerBtn.focus();
    act(() => {
      root.render(
        React.createElement(CustomTextModal, {
          isOpen: false,
          initialTitle: 'Original Title',
          initialText: 'Original scripture text.',
          onClose,
          onApply,
        })
      );
    });
    act(() => {
      root.render(
        React.createElement(CustomTextModal, {
          isOpen: true,
          initialTitle: 'Original Title',
          initialText: 'Original scripture text.',
          onClose,
          onApply,
        })
      );
    });
    expect(document.activeElement?.id).toBe('custom-title-input');

    // Tab and Shift+Tab keep focus trapped inside the Custom Text dialog
    const dialogEl = container.querySelector('[role="dialog"]') as HTMLElement;
    const focusables = Array.from(
      dialogEl.querySelectorAll<HTMLElement>(
        'a[href], button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex="-1"])'
      )
    );
    expect(focusables.length).toBeGreaterThan(2);
    const firstFocusable = focusables[0];
    const lastFocusable = focusables[focusables.length - 1];
    firstFocusable.focus();
    act(() => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true })
      );
    });
    expect(document.activeElement).toBe(lastFocusable);
    act(() => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
      );
    });
    expect(document.activeElement).toBe(firstFocusable);

    act(() => {
      root.render(
        React.createElement(CustomTextModal, {
          isOpen: false,
          initialTitle: 'Original Title',
          initialText: 'Original scripture text.',
          onClose,
          onApply,
        })
      );
    });
    expect(document.activeElement).toBe(triggerBtn);
    triggerBtn.remove();

    // Saved custom text chip exposes aria-pressed and removing any saved chip restores focus to title input
    window.localStorage.clear();
    saveCustomText('First Talk', 'Hope abides.');
    saveCustomText('Saved Talk', 'Faith works by love.');
    act(() => {
      root.render(
        React.createElement(CustomTextModal, {
          isOpen: true,
          initialTitle: 'Saved Talk',
          initialText: 'Faith works by love.',
          onClose,
          onApply,
        })
      );
    });
    const savedChipBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Saved Talk'
    ) as HTMLButtonElement;
    expect(savedChipBtn.getAttribute('aria-pressed')).toBe('true');
    const removeFirstBtn = container.querySelector(
      'button[aria-label="Remove saved First Talk"]'
    ) as HTMLButtonElement;
    removeFirstBtn.focus();
    act(() => {
      removeFirstBtn.click();
    });
    expect(document.activeElement?.id).toBe('custom-title-input');
    const removeSavedBtn = container.querySelector(
      'button[aria-label="Remove saved Saved Talk"]'
    ) as HTMLButtonElement;
    removeSavedBtn.focus();
    act(() => {
      removeSavedBtn.click();
    });
    expect(document.activeElement?.id).toBe('custom-title-input');
  });
});
