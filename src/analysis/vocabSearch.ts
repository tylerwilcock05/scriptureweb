import { normalizeToken } from './proximityEngine';
import type { WordEntry } from '../types/corpus';

export interface VocabSuggestion {
  item: WordEntry;
  matchedVariant?: string;
}

/** Rank vocabulary entries for autocomplete, matching canonical words and inflected/KJV variants. */
export function rankVocabularySuggestions(
  vocabulary: WordEntry[],
  query: string,
  limit = 10
): VocabSuggestion[] {
  if (limit <= 0 || vocabulary.length === 0) return [];
  const q = normalizeToken(query);
  if (!q) {
    const k = Math.min(limit, 8);
    const top: WordEntry[] = [];
    for (const item of vocabulary) {
      if (top.length < k || item.frequency > top[top.length - 1].frequency) {
        let pos = top.length;
        while (pos > 0 && item.frequency > top[pos - 1].frequency) {
          pos -= 1;
        }
        top.splice(pos, 0, item);
        if (top.length > k) top.pop();
      }
    }
    return top.map((item) => ({ item }));
  }

  const matches: Array<VocabSuggestion & { rank: number }> = [];
  for (const item of vocabulary) {
    if (item.word === q) {
      matches.push({ item, rank: 4 });
      continue;
    }

    const exactVariant = item.variants?.find((vr) => vr === q);
    if (exactVariant) {
      matches.push({ item, matchedVariant: exactVariant, rank: 3.5 });
      continue;
    }

    if (item.word.startsWith(q)) {
      matches.push({ item, rank: 3 });
    } else if (item.word.includes(q)) {
      matches.push({ item, rank: 1.5 });
    } else if (item.variants) {
      const prefixVr = item.variants.find((vr) => vr.startsWith(q));
      const directVr = prefixVr ?? item.variants.find((vr) => vr.includes(q));
      if (directVr) {
        matches.push({
          item,
          matchedVariant: directVr,
          rank: prefixVr ? 2 : 1,
        });
      }
    }
  }

  matches.sort((a, b) => b.rank - a.rank || b.item.frequency - a.item.frequency);
  return matches.slice(0, limit).map(({ item, matchedVariant }) => ({ item, matchedVariant }));
}
