import { useEffect, useState } from 'react';
import type { EvidenceMatch, JournalEntry } from '../types/corpus';

const JOURNAL_STORAGE_KEY = 'nt-proximity-journal-v1';

function normalizeStoredEntry(raw: unknown): JournalEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const item = raw as Partial<JournalEntry>;
  if (
    typeof item.id !== 'string' ||
    !item.id ||
    (item.kind !== 'verse' && item.kind !== 'pair' && item.kind !== 'note') ||
    typeof item.reference !== 'string'
  ) {
    return null;
  }
  return {
    id: item.id,
    kind: item.kind,
    reference: item.reference,
    text: typeof item.text === 'string' ? item.text : undefined,
    wordA: typeof item.wordA === 'string' ? item.wordA : undefined,
    wordB: typeof item.wordB === 'string' ? item.wordB : undefined,
    note: typeof item.note === 'string' ? item.note : '',
    createdAt: typeof item.createdAt === 'string' ? item.createdAt : new Date().toISOString(),
  };
}

function loadSavedJournal(): JournalEntry[] {
  try {
    const raw = window.localStorage.getItem(JOURNAL_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(normalizeStoredEntry)
      .filter((entry): entry is JournalEntry => entry !== null);
  } catch {
    return [];
  }
}

export function formatJournalMarkdown(entries: JournalEntry[]): string {
  const lines = ['# Scripture Web Study Notes', ''];
  for (const entry of entries) {
    lines.push(`## ${entry.reference}`);
    if (entry.text) lines.push(`> ${entry.text}`);
    if (entry.note.trim()) lines.push('', entry.note.trim());
    lines.push('');
  }
  return lines.join('\n');
}

export function useStudyJournal() {
  const [journalEntries, setJournalEntries] = useState<JournalEntry[]>(loadSavedJournal);

  useEffect(() => {
    try {
      window.localStorage.setItem(JOURNAL_STORAGE_KEY, JSON.stringify(journalEntries));
    } catch {
      // Ignore storage quota errors
    }
  }, [journalEntries]);

  const toggleSaveVerse = (match: EvidenceMatch) => {
    const id = `verse:${match.segmentId}`;
    setJournalEntries((prev) => {
      if (prev.some((e) => e.id === id)) {
        return prev.filter((e) => e.id !== id);
      }
      const fullText = [match.contextPrefix, match.text, match.contextSuffix]
        .filter(Boolean)
        .join(' ');
      return [
        {
          id,
          kind: 'verse',
          reference: match.reference,
          text: fullText,
          note: '',
          createdAt: new Date().toISOString(),
        },
        ...prev,
      ];
    });
  };

  const toggleSavePair = (wordA: string, wordB: string, displayLabel: string) => {
    const sorted = [wordA, wordB].sort();
    const id = `pair:${sorted.join('::')}`;
    setJournalEntries((prev) => {
      if (prev.some((e) => e.id === id)) {
        return prev.filter((e) => e.id !== id);
      }
      return [
        {
          id,
          kind: 'pair',
          reference: `Connection: ${displayLabel}`,
          wordA: sorted[0],
          wordB: sorted[1],
          note: '',
          createdAt: new Date().toISOString(),
        },
        ...prev,
      ];
    });
  };

  const addJournalNote = (title: string, note: string) => {
    const cleanBody = note.trim();
    const cleanTitle = title.trim() || 'Study Reflection';
    if (!cleanBody && !title.trim()) return;
    setJournalEntries((prev) => [
      {
        id: `note:${Date.now()}:${Math.random().toString(36).slice(2, 7)}`,
        kind: 'note',
        reference: cleanTitle,
        note: cleanBody,
        createdAt: new Date().toISOString(),
      },
      ...prev,
    ]);
  };

  const updateJournalNote = (id: string, note: string) => {
    setJournalEntries((prev) => prev.map((e) => (e.id === id ? { ...e, note } : e)));
  };

  const removeJournalEntry = (id: string) => {
    setJournalEntries((prev) => prev.filter((e) => e.id !== id));
  };

  return {
    journalEntries,
    toggleSaveVerse,
    toggleSavePair,
    addJournalNote,
    updateJournalNote,
    removeJournalEntry,
  };
}
