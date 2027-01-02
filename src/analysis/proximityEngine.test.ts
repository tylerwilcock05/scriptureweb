import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  buildEgoGraph,
  buildGlobalGraph,
  buildProximityIndex,
  findBridgeWords,
  findEvidencePassages,
  getRelatedWords,
  normalizeToken,
  resolveQueryWord,
  searchEvidencePassages,
} from './proximityEngine';
import {
  bibleBooksToSegments,
  buildAuthorBuckets,
  buildDivisionBuckets,
  filterBooksByScope,
  getActiveVolumeBooks,
  getChapterVerses,
  getComparisonGroupsForScope,
  getSegmentsForScope,
  getSurroundingVerses,
  parseBooksScope,
  parseCustomTextToSegments,
  scopeRequiresVolumes,
} from './corpusLoader';
import { resolveCanonicalWord } from './lemmatizer';
import { rankVocabularySuggestions } from './vocabSearch';
import { formatJournalMarkdown } from '../hooks/useStudyJournal';
import { formatPassagesMarkdown } from '../components/InspectorPanel';
import { computeAuthorDiff } from '../components/WritersComparisonView';
import { createProximityWorkerState } from '../workers/proximityWorker';
import type {
  AnalysisSettings,
  BibleAuthorsData,
  BibleBook,
  BomAuthorsData,
  RelatedWordItem,
} from '../types/corpus';

const defaultSettings: AnalysisSettings = {
  windowSize: 6,
  respectBoundaries: true,
  excludeStopwords: true,
  excludeArchaicStopwords: true,
  excludeNarrativePass: false,
  deduplicateBomIsaiah: false,
  groupWordForms: false,
  groupKjvConcepts: false,
  groupKeyPhrases: false,
  customStopwords: [],
  minWordLength: 3,
  minWordFreq: 1,
  scoringMethod: 'distance-weighted',
};

describe('normalizeToken', () => {
  it('normalizes possessives and punctuation', () => {
    expect(normalizeToken("Christ's")).toBe('christ');
    expect(normalizeToken("God’s")).toBe('god');
    expect(normalizeToken("Jesus'")).toBe('jesus');
    expect(normalizeToken('Faith!')).toBe('faith');
  });
});

describe('KJV lemmatization and concept unification', () => {
  it('groups KJV word forms without corrupting protected words', () => {
    const known = new Set([
      'love',
      'heal',
      'jesus',
      'righteous',
      'darkness',
      'shepherd',
      'jona',
      'anna',
      'zer',
      'jose',
      'share',
    ]);
    expect(
      resolveCanonicalWord('loveth', {
        groupWordForms: true,
        groupKjvConcepts: false,
        knownVocab: known,
      })
    ).toBe('love');
    expect(
      resolveCanonicalWord('healed', {
        groupWordForms: true,
        groupKjvConcepts: false,
        knownVocab: known,
      })
    ).toBe('heal');
    expect(
      resolveCanonicalWord('shepherds', {
        groupWordForms: true,
        groupKjvConcepts: false,
        knownVocab: known,
      })
    ).toBe('shepherd');
    expect(
      resolveCanonicalWord('jesus', {
        groupWordForms: true,
        groupKjvConcepts: false,
        knownVocab: known,
      })
    ).toBe('jesus');
    expect(
      resolveCanonicalWord('righteous', {
        groupWordForms: true,
        groupKjvConcepts: false,
        knownVocab: known,
      })
    ).toBe('righteous');
    expect(
      resolveCanonicalWord('darkness', {
        groupWordForms: true,
        groupKjvConcepts: false,
        knownVocab: known,
      })
    ).toBe('darkness');
    for (const protectedProper of ['jonas', 'joses', 'annas', 'zered', 'shared']) {
      expect(
        resolveCanonicalWord(protectedProper, {
          groupWordForms: true,
          groupKjvConcepts: false,
          knownVocab: known,
        })
      ).toBe(protectedProper);
    }
  });

  it('unifies KJV concepts when groupKjvConcepts is enabled', () => {
    const segments = parseCustomTextToSegments(
      'Charity brings peace.\n\nLove brings joy. Holy Ghost brings truth.',
      'Study'
    );
    const index = buildProximityIndex(segments, {
      ...defaultSettings,
      groupWordForms: true,
      groupKjvConcepts: true,
    });

    expect(index.wordToId.has('charity')).toBe(false);
    expect(index.wordToId.has('love')).toBe(true);
    expect(index.wordToId.has('ghost')).toBe(false);
    expect(index.wordToId.has('spirit')).toBe(true);

    const loveEntry = index.vocabulary[index.wordToId.get('love')!];
    expect(loveEntry.frequency).toBe(2);

    const lovePassages = searchEvidencePassages(index, 'love');
    expect(lovePassages.totalCount).toBe(2);
    expect(lovePassages.matches[0].text).toContain('Charity');
  });

  it('detects multi-word scriptural phrases and highlights full spans', () => {
    const segments = parseCustomTextToSegments(
      'Repent, for the kingdom of heaven is preached by Jesus Christ and Christ Jesus.',
      'PhraseTest'
    );
    const index = buildProximityIndex(segments, {
      ...defaultSettings,
      groupKeyPhrases: true,
      windowSize: 8,
    });

    expect(index.wordToId.has('kingdom of heaven')).toBe(true);
    expect(index.wordToId.has('jesus christ')).toBe(true);
    const jcEntry = index.vocabulary[index.wordToId.get('jesus christ')!];
    expect(jcEntry.frequency).toBe(2);
    expect(jcEntry.variants).toContain('christ jesus');
    expect(resolveQueryWord(index, 'Christ Jesus')).toBe('jesus christ');

    const rel = getRelatedWords(index, 'kingdom of heaven', 10);
    expect(rel.map((r) => r.word)).toContain('jesus christ');

    const matches = searchEvidencePassages(index, 'kingdom of heaven', 'jesus christ');
    expect(matches.totalCount).toBe(1);
    const hlText0 = matches.matches[0].text.slice(
      matches.matches[0].highlights[0].start,
      matches.matches[0].highlights[0].end
    );
    const hlText1 = matches.matches[0].text.slice(
      matches.matches[0].highlights[1].start,
      matches.matches[0].highlights[1].end
    );
    expect(hlText0.toLowerCase()).toBe('kingdom of heaven');
    expect(hlText1.toLowerCase()).toBe('jesus christ');
  });

  it('excludes narrative "came to pass" while preserving meaningful "pass" uses', () => {
    const segments = parseCustomTextToSegments(
      'It came to pass that faith abounded.\n\nHeaven and earth shall pass away forever.',
      'PassTest'
    );
    const withPass = buildProximityIndex(segments, {
      ...defaultSettings,
      excludeNarrativePass: false,
    });
    const withoutPass = buildProximityIndex(segments, {
      ...defaultSettings,
      excludeNarrativePass: true,
    });
    expect(withPass.vocabulary.find((v) => v.word === 'pass')?.frequency).toBe(2);
    expect(withoutPass.vocabulary.find((v) => v.word === 'pass')?.frequency).toBe(1);
    const matches = searchEvidencePassages(withoutPass, 'pass');
    expect(matches.totalCount).toBe(1);
    expect(matches.matches[0].text).toContain('pass away');
  });

  it('tracks surface variants and merged KJV concepts on WordEntry for variant-aware search', () => {
    const segments = parseCustomTextToSegments(
      'Charity suffereth long, and loveth all; therefore love abideth forever.',
      'VariantTest'
    );
    const index = buildProximityIndex(segments, {
      ...defaultSettings,
      groupWordForms: true,
      groupKjvConcepts: true,
    });
    const loveEntry = index.vocabulary.find((v) => v.word === 'love');
    expect(loveEntry).toBeDefined();
    expect(loveEntry!.frequency).toBe(3);
    expect(loveEntry!.variants).toEqual(expect.arrayContaining(['charity', 'loveth']));
  });

  it('retains meaningful theological nouns/adjectives (man, way, good, great, day, time) and detects will phrases', () => {
    const segments = parseCustomTextToSegments(
      'A good man walking in the way doth the will of god in his day and great time.',
      'ContentWordsTest'
    );
    const index = buildProximityIndex(segments, {
      ...defaultSettings,
      excludeStopwords: true,
      excludeArchaicStopwords: true,
      groupKeyPhrases: true,
      windowSize: 8,
    });

    expect(index.wordToId.has('good')).toBe(true);
    expect(index.wordToId.has('man')).toBe(true);
    expect(index.wordToId.has('way')).toBe(true);
    expect(index.wordToId.has('day')).toBe(true);
    expect(index.wordToId.has('great')).toBe(true);
    expect(index.wordToId.has('time')).toBe(true);
    expect(index.wordToId.has('will of god')).toBe(true);
  });
});

describe('proximityEngine on synthetic text', () => {
  it('ranks closer words higher under distance-weighted scoring', () => {
    const segments = parseCustomTextToSegments(
      [
        'Grace peace mercy abide.',
        'Grace mercy peace abide.',
        'Grace brings light and truth and peace.',
      ].join('\n\n'),
      'Sample'
    );

    const index = buildProximityIndex(segments, {
      ...defaultSettings,
      windowSize: 6,
    });

    const related = getRelatedWords(index, 'grace', 10);
    const peace = related.find((r) => r.word === 'peace');
    const truth = related.find((r) => r.word === 'truth');

    expect(peace).toBeDefined();
    expect(truth).toBeDefined();
    expect(peace!.score).toBeGreaterThan(truth!.score);
    expect(peace!.avgDistance).toBeLessThan(truth!.avgDistance);
  });

  it('finds highlighted passage evidence with accurate distances', () => {
    const segments = parseCustomTextToSegments(
      'Faith hope and charity abide in the heart.\n\nHope shines in darkness.',
      'Notes'
    );
    const index = buildProximityIndex(segments, defaultSettings);
    const matches = findEvidencePassages(index, 'faith', 'charity');

    expect(matches).toHaveLength(1);
    expect(matches[0].minDistance).toBe(3);
    expect(matches[0].highlights).toHaveLength(2);
    expect(matches[0].text.slice(matches[0].highlights[0].start, matches[0].highlights[0].end)).toBe(
      'Faith'
    );
    expect(matches[0].text.slice(matches[0].highlights[1].start, matches[0].highlights[1].end)).toBe(
      'charity'
    );
  });

  it('respects vs crosses boundaries and matches cross-verse evidence consistently', () => {
    const segments = [
      { id: 'Book:1:1', reference: 'Book 1:1', bookName: 'Book', chapter: 1, verse: 1, text: 'First alpha' },
      { id: 'Book:1:2', reference: 'Book 1:2', bookName: 'Book', chapter: 1, verse: 2, text: 'omega second' },
    ];

    const strictIdx = buildProximityIndex(segments, { ...defaultSettings, respectBoundaries: true });
    expect(getRelatedWords(strictIdx, 'alpha', 10).find((w) => w.word === 'omega')).toBeUndefined();
    expect(searchEvidencePassages(strictIdx, 'alpha', 'omega').totalCount).toBe(0);

    const continuousIdx = buildProximityIndex(segments, {
      ...defaultSettings,
      respectBoundaries: false,
    });
    expect(getRelatedWords(continuousIdx, 'alpha', 10).find((w) => w.word === 'omega')).toBeDefined();

    const crossMatches = searchEvidencePassages(continuousIdx, 'alpha', 'omega');
    expect(crossMatches.totalCount).toBe(1);
    expect(crossMatches.matches[0].reference).toBe('Book 1:1–2');
    expect(crossMatches.matches[0].endChapter).toBe(1);
    expect(crossMatches.matches[0].endVerse).toBe(2);
    expect(crossMatches.matches[0].highlights).toHaveLength(2);
  });

  it('marks full multi-verse span when expanding surrounding verses with endVerse', () => {
    const books: BibleBook[] = [
      {
        name: 'Sample',
        abbrev: 'Samp',
        chapters: [
          ['Verse one.', 'Verse two.', 'Verse three.', 'Verse four.', 'Verse five.'],
        ],
      },
    ];
    const span = getSurroundingVerses(books, 'Sample', 1, 2, 1, 3);
    expect(span.map((v) => v.verse)).toEqual([1, 2, 3, 4]);
    expect(span.filter((v) => v.isTarget).map((v) => v.verse)).toEqual([2, 3]);
  });

  it('finds multi-verse cross-boundary passages spanning 3 short verses', () => {
    const segments = [
      { id: 'Book:5:16', reference: 'Book 5:16', bookName: 'Book', chapter: 5, verse: 16, text: 'Rejoice evermore.' },
      { id: 'Book:5:17', reference: 'Book 5:17', bookName: 'Book', chapter: 5, verse: 17, text: 'Pray without ceasing.' },
      { id: 'Book:5:18', reference: 'Book 5:18', bookName: 'Book', chapter: 5, verse: 18, text: 'Thanks always.' },
    ];
    const continuousIdx = buildProximityIndex(segments, {
      ...defaultSettings,
      windowSize: 8,
      respectBoundaries: false,
    });
    expect(
      getRelatedWords(continuousIdx, 'rejoice', 10).find((w) => w.word === 'thanks')
    ).toBeDefined();

    const matches = searchEvidencePassages(continuousIdx, 'rejoice', 'thanks');
    expect(matches.totalCount).toBe(1);
    expect(matches.matches[0].reference).toBe('Book 5:16–18');
    expect(matches.matches[0].highlights).toHaveLength(2);
  });

  it('discovers bridge words connecting two concepts', () => {
    const segments = parseCustomTextToSegments(
      'Grace and faith, yea faith, bring peace.\n\nMercy abounds with peace.\n\nGrace and mercy abide.',
      'Bridge'
    );
    const index = buildProximityIndex(segments, defaultSettings);
    const bridges = findBridgeWords(index, 'grace', 'peace', 5);
    expect(bridges.length).toBe(2);
    const faith = bridges.find((b) => b.word === 'faith');
    const mercy = bridges.find((b) => b.word === 'mercy');
    expect(faith?.sharedVerseCount).toBe(1);
    expect(mercy?.sharedVerseCount).toBe(0);
  });
});

describe('proximityEngine and study lenses on full KJV New Testament', () => {
  it('indexes all 27 books quickly, builds graphs, and extracts Sermon on the Mount context', () => {
    const raw = readFileSync(
      resolve(process.cwd(), 'public/data/kjv-new-testament.json'),
      'utf-8'
    );
    const books = JSON.parse(raw) as BibleBook[];
    expect(books).toHaveLength(27);

    const segments = bibleBooksToSegments(books);
    expect(segments).toHaveLength(7957);

    const start = performance.now();
    const index = buildProximityIndex(segments, {
      ...defaultSettings,
      groupWordForms: true,
      minWordFreq: 5,
    });
    const elapsedMs = performance.now() - start;
    expect(elapsedMs).toBeLessThan(1500);

    const relatedToJesus = getRelatedWords(index, 'jesus', 10);
    const topWords = relatedToJesus.map((r) => r.word);
    expect(topWords).toContain('christ');
    expect(topWords).toContain('lord');

    const ego = buildEgoGraph(index, 'faith', { maxNeighbors: 15 });
    expect(ego.nodes.length).toBeGreaterThan(5);
    expect(ego.nodes[0].isFocal).toBe(true);

    const global = buildGlobalGraph(index, { maxNodes: 40, maxEdges: 90 });
    expect(global.nodes.length).toBeGreaterThan(20);
    expect(global.links.length).toBeGreaterThan(30);

    const sermonSegments = getSegmentsForScope(books, 'lens:sermon-mount', '', '');
    expect(sermonSegments.every((s) => s.bookName === 'Matthew' && s.chapter! >= 5 && s.chapter! <= 7)).toBe(true);
    expect(sermonSegments.length).toBe(111);

    const context = getSurroundingVerses(books, 'Matthew', 5, 3, 2);
    expect(context.map((v) => v.verse)).toEqual([1, 2, 3, 4, 5]);
    expect(context.find((v) => v.verse === 3)?.isTarget).toBe(true);
  });

  it('indexes Entire Bible (66 books) and Book of Mormon (15 books) cleanly', () => {
    const otBooks = JSON.parse(
      readFileSync(resolve(process.cwd(), 'public/data/kjv-old-testament.json'), 'utf-8')
    ) as BibleBook[];
    const ntBooks = JSON.parse(
      readFileSync(resolve(process.cwd(), 'public/data/kjv-new-testament.json'), 'utf-8')
    ) as BibleBook[];
    const bomBooks = JSON.parse(
      readFileSync(resolve(process.cwd(), 'public/data/book-of-mormon.json'), 'utf-8')
    ) as BibleBook[];

    expect(otBooks).toHaveLength(39);
    expect(ntBooks).toHaveLength(27);
    expect(bomBooks).toHaveLength(15);

    const bibleSegments = getSegmentsForScope([...otBooks, ...ntBooks], 'bible', '', '');
    expect(bibleSegments).toHaveLength(31102);

    const startBible = performance.now();
    const bibleIndex = buildProximityIndex(bibleSegments, {
      ...defaultSettings,
      groupWordForms: true,
      minWordFreq: 8,
    });
    expect(performance.now() - startBible).toBeLessThan(3500);
    expect(getRelatedWords(bibleIndex, 'shepherd', 10).map((r) => r.word)).toContain('sheep');

    const bomSegments = getSegmentsForScope(bomBooks, 'bom', '', '');
    expect(bomSegments).toHaveLength(6604);

    const bomIndex = buildProximityIndex(bomSegments, {
      ...defaultSettings,
      groupWordForms: true,
      minWordFreq: 3,
    });
    expect(getRelatedWords(bomIndex, 'jesus', 10).map((r) => r.word)).toContain('christ');

    const threeNephi = getSegmentsForScope(bomBooks, 'lens:3nephi-visit', '', '');
    expect(threeNephi.every((s) => s.bookName === '3 Nephi' && s.chapter! >= 11 && s.chapter! <= 18)).toBe(true);

    expect(scopeRequiresVolumes('bible')).toEqual({ needsOt: true, needsBom: false });
    expect(scopeRequiresVolumes('bom')).toEqual({ needsOt: false, needsBom: true });
    expect(scopeRequiresVolumes('bible-bom')).toEqual({ needsOt: true, needsBom: true });
    expect(getComparisonGroupsForScope('all').groups.map((g) => g.name)).toEqual([
      'Matthew',
      'Mark',
      'Luke',
      'John',
      'Paul',
      'Author of Hebrews',
      'James',
      'Peter',
      'Jude',
    ]);
    expect(getComparisonGroupsForScope('bom').groups[0].name).toBe('Nephi (Son of Lehi)');
    expect(getComparisonGroupsForScope('bom').groups).toHaveLength(12);
    expect(getComparisonGroupsForScope('bible').groups[0].name).toBe('Moses');

    const bibleAuthors = JSON.parse(
      readFileSync(resolve(process.cwd(), 'public/data/bible-authors.json'), 'utf-8')
    ) as BibleAuthorsData;
    const bomAuthors = JSON.parse(
      readFileSync(resolve(process.cwd(), 'public/data/bom-authors.json'), 'utf-8')
    ) as BomAuthorsData;

    const bibleBuckets = buildAuthorBuckets(
      [...otBooks, ...ntBooks],
      'bible',
      bibleAuthors,
      null
    ).buckets;
    const mosesBucket = bibleBuckets.find((b) => b.name === 'Moses');
    const davidBucket = bibleBuckets.find((b) => b.name === 'David');
    const paulBucket = bibleBuckets.find((b) => b.name === 'Paul');
    expect(mosesBucket).toBeDefined();
    expect(mosesBucket!.segments.some((s) => s.bookName === 'Job')).toBe(true);
    expect(mosesBucket!.subtitle).toContain('Psalms (1 ch)');
    expect(mosesBucket!.subtitle).toContain('7 books');
    expect(davidBucket?.subtitle).toBe('Psalms (76 ch)');
    expect(paulBucket?.segments.some((s) => s.bookName === 'Hebrews')).toBe(true);

    const bomSpeakerBuckets = buildAuthorBuckets(
      bomBooks,
      'bom',
      null,
      bomAuthors,
      'speakers'
    ).buckets;
    expect(bomSpeakerBuckets.some((b) => b.name === 'Jesus Christ (3 Nephi)')).toBe(true);
    expect(bomSpeakerBuckets.some((b) => b.name === 'Voice of God (Revelation)')).toBe(true);
    expect(bomSpeakerBuckets.some((b) => b.name === 'King Benjamin')).toBe(true);

    // Verify full-verse context prefix preserved on Mosiah 2:9 (Mormon intro -> King Benjamin speech)
    const benjaminBucket = bomSpeakerBuckets.find((b) => b.name === 'King Benjamin')!;
    const mosiah2_9 = benjaminBucket.segments.find((s) => s.reference === 'Mosiah 2:9');
    expect(mosiah2_9).toBeDefined();
    expect(mosiah2_9!.contextPrefix).toContain('And these are the words');
    expect(mosiah2_9!.text).toContain('My brethren');

    const bomPlateBuckets = buildAuthorBuckets(
      bomBooks,
      'bom',
      null,
      bomAuthors,
      'plateWriters'
    ).buckets;
    expect(bomPlateBuckets).toHaveLength(11);
    expect(bomPlateBuckets.some((b) => b.name === 'Amaleki')).toBe(true);

    // Scope narrowing: Gospels should only yield Gospel authors; 3 Nephi 11-18 lens only its chapters
    const gospelBuckets = buildAuthorBuckets(ntBooks, 'gospels', bibleAuthors, null).buckets;
    expect(gospelBuckets.map((b) => b.name)).toEqual(['Matthew', 'Mark', 'Luke', 'John']);

    const threeNephiBuckets = buildAuthorBuckets(
      bomBooks,
      'lens:3nephi-visit',
      null,
      bomAuthors,
      'speakers'
    ).buckets;
    expect(
      threeNephiBuckets.every((b) =>
        b.segments.every((s) => s.bookName === '3 Nephi' && s.chapter! >= 11 && s.chapter! <= 18)
      )
    ).toBe(true);
  });
});

describe('UI and worker helpers', () => {
  it('formats Study Journal entries as readable markdown', () => {
    const md = formatJournalMarkdown([
      {
        id: 'verse:John:3:16',
        kind: 'verse',
        reference: 'John 3:16',
        text: 'For God so loved the world...',
        note: 'Core gospel promise.',
        createdAt: '2026-01-01T00:00:00.000Z',
      },
      {
        id: 'pair:faith::love',
        kind: 'pair',
        reference: 'Connection: Faith ↔ Love',
        note: '',
        createdAt: '2026-01-01T00:00:00.000Z',
      },
    ]);
    expect(md).toContain('# Scripture Web Study Notes');
    expect(md).toContain('## John 3:16');
    expect(md).toContain('> For God so loved the world...');
    expect(md).toContain('Core gospel promise.');
    expect(md).toContain('## Connection: Faith ↔ Love');

    const passagesMd = formatPassagesMarkdown('Grace ↔ Peace', [
      {
        segmentId: 'Romans:1:7',
        reference: 'Romans 1:7',
        bookName: 'Romans',
        chapter: 1,
        verse: 7,
        author: 'Paul',
        text: 'Grace to you and peace from God our Father.',
        minDistance: 3,
        occurrences: [],
        highlights: [],
      },
    ]);
    expect(passagesMd).toContain('# Scripture Passages: Grace ↔ Peace');
    expect(passagesMd).toContain('## Romans 1:7 (Paul)');
    expect(passagesMd).toContain('> Grace to you and peace from God our Father.');
  });

  it('partitions shared and unique companion words cleanly in computeAuthorDiff', () => {
    const item = (word: string): RelatedWordItem => ({
      word,
      displayWord: word,
      frequency: 20,
      cooccurrenceCount: 4,
      distanceWeightedScore: 10,
      pmiScore: 2,
      score: 10,
      avgDistance: 2.5,
    });
    const diff = computeAuthorDiff(
      { related: [item('grace'), item('law'), item('spirit')] },
      { related: [item('faith'), item('grace'), item('works')] }
    );
    expect(diff.shared.map((s) => s.word)).toEqual(['grace']);
    expect(diff.uniqueA.map((u) => u.word)).toEqual(['law', 'spirit']);
    expect(diff.uniqueB.map((u) => u.word)).toEqual(['faith', 'works']);
  });

  it('runs split-stage analysis and passage pagination inside proximityWorker state', () => {
    const state = createProximityWorkerState();
    const segments = parseCustomTextToSegments(
      'Faith and grace bring peace.\n\nGrace strengthens faith and hope.\n\nLove and faith endure.',
      'WorkerTest'
    );
    expect(state.handleMessage({ type: 'SET_SEGMENTS', segments })).toBeNull();

    const firstRes = state.handleMessage({
      type: 'QUERY',
      requestId: 1,
      settings: defaultSettings,
      viewMode: 'ego',
      focalWord: 'faith',
      selectedWord: 'faith',
      selectedPair: null,
      bridgePair: ['grace', 'peace'],
      maxGraphNodesEgo: 10,
      maxGraphNodesGlobal: 20,
      includeCrossLinks: true,
      bookFilter: null,
      maxPassages: 2,
      useAuthorEvidence: false,
    });

    expect(firstRes).not.toBeNull();
    expect(firstRes!.vocabulary).toBeDefined();
    expect(firstRes!.vocabVersion).toBe(1);
    expect(firstRes!.evidenceResult.totalCount).toBe(3);
    expect(firstRes!.evidenceResult.matches).toHaveLength(2);

    // Second query with only maxPassages changed reuses tokenized vocabulary without re-sending it
    const secondRes = state.handleMessage({
      type: 'QUERY',
      requestId: 2,
      settings: defaultSettings,
      viewMode: 'bridge',
      focalWord: 'faith',
      selectedWord: 'faith',
      selectedPair: null,
      bridgePair: ['grace', 'peace'],
      maxGraphNodesEgo: 10,
      maxGraphNodesGlobal: 20,
      includeCrossLinks: true,
      bookFilter: null,
      maxPassages: 5,
      useAuthorEvidence: false,
    });

    expect(secondRes!.vocabulary).toBeUndefined();
    expect(secondRes!.evidenceResult.matches).toHaveLength(3);
    expect(secondRes!.bridges.map((b) => b.word)).toContain('faith');

    // Author evidence rebuilds cleanly when minWordLength changes
    const authorSegs = parseCustomTextToSegments(
      'Joy and peace.\n\nJoyful grace and peace.',
      'AuthorCacheTest'
    );
    expect(state.handleMessage({ type: 'SET_AUTHOR_SEGMENTS', segments: authorSegs })).toBeNull();
    const authorRes1 = state.handleMessage({
      type: 'QUERY',
      requestId: 3,
      settings: { ...defaultSettings, minWordLength: 3 },
      viewMode: 'ego',
      focalWord: 'grace',
      selectedWord: 'grace',
      selectedPair: ['joy', 'peace'],
      bridgePair: ['faith', 'grace'],
      maxGraphNodesEgo: 10,
      maxGraphNodesGlobal: 20,
      includeCrossLinks: true,
      bookFilter: null,
      maxPassages: 10,
      useAuthorEvidence: true,
    });
    expect(authorRes1!.evidenceResult.totalCount).toBe(1);

    const authorRes2 = state.handleMessage({
      type: 'QUERY',
      requestId: 4,
      settings: { ...defaultSettings, minWordLength: 5 },
      viewMode: 'ego',
      focalWord: 'grace',
      selectedWord: 'grace',
      selectedPair: ['joy', 'peace'],
      bridgePair: ['faith', 'grace'],
      maxGraphNodesEgo: 10,
      maxGraphNodesGlobal: 20,
      includeCrossLinks: true,
      bookFilter: null,
      maxPassages: 10,
      useAuthorEvidence: true,
    });
    expect(authorRes2!.evidenceResult.totalCount).toBe(0);

    // Replacing SET_AUTHOR_SEGMENTS with same length and endpoint IDs busts cache via version bump
    const updatedAuthorSegs = parseCustomTextToSegments(
      'Truth and light.\n\nJoyful peace and joy.',
      'AuthorCacheTest'
    );
    expect(
      state.handleMessage({ type: 'SET_AUTHOR_SEGMENTS', segments: updatedAuthorSegs })
    ).toBeNull();
    const authorRes3 = state.handleMessage({
      type: 'QUERY',
      requestId: 5,
      settings: { ...defaultSettings, minWordLength: 3 },
      viewMode: 'ego',
      focalWord: 'grace',
      selectedWord: 'grace',
      selectedPair: ['joy', 'peace'],
      bridgePair: ['faith', 'grace'],
      maxGraphNodesEgo: 10,
      maxGraphNodesGlobal: 20,
      includeCrossLinks: true,
      bookFilter: null,
      maxPassages: 10,
      useAuthorEvidence: true,
    });
    expect(authorRes3!.evidenceResult.matches[0]?.text).toBe('Joyful peace and joy.');
  });

  it('supports canonical passage sort, query filtering, division buckets, and full-chapter retrieval', () => {
    const segs = parseCustomTextToSegments(
      'Grace and deep wisdom and peace.\n\nGrace and peace abide in Christ.',
      'OrderTest'
    );
    const idx = buildProximityIndex(segs, { ...defaultSettings, windowSize: 6 });

    const byDistance = searchEvidencePassages(idx, 'grace', 'peace', { sortMode: 'distance' });
    expect(byDistance.matches[0].text).toContain('Christ');

    const byCanonical = searchEvidencePassages(idx, 'grace', 'peace', { sortMode: 'canonical' });
    expect(byCanonical.matches[0].text).toContain('wisdom');

    const filtered = searchEvidencePassages(idx, 'grace', 'peace', { queryFilter: 'wisdom' });
    expect(filtered.totalCount).toBe(1);
    expect(filtered.matches[0].text).toContain('wisdom');

    const books: BibleBook[] = [
      { name: 'Genesis', abbrev: 'Gen', chapters: [['In the beginning God created the heaven and the earth.']] },
      { name: 'Matthew', abbrev: 'Matt', chapters: [['The book of the generation of Jesus Christ.', 'Verse two.']] },
      { name: '1 Nephi', abbrev: '1Ne', chapters: [['I, Nephi, having been born of goodly parents.']] },
    ];
    const divisions = buildDivisionBuckets(books, 'bible-bom', null, null);
    expect(divisions.map((d) => d.name)).toEqual([
      'Old Testament',
      'New Testament',
      'Book of Mormon',
    ]);

    const fullChapter = getChapterVerses(books, 'Matthew', 1, 2, 2);
    expect(fullChapter).toHaveLength(2);
    expect(fullChapter[0].isTarget).toBe(false);
    expect(fullChapter[1].isTarget).toBe(true);

    // Multi-book cross-volume scoping (books:Isaiah,2 Nephi)
    expect(parseBooksScope('books:Isaiah,2 Nephi')).toEqual(['Isaiah', '2 Nephi']);
    expect(scopeRequiresVolumes('books:Isaiah,2 Nephi')).toEqual({
      needsOt: true,
      needsBom: true,
    });
    const combinedBooks = filterBooksByScope(books, 'books:Genesis,1 Nephi');
    expect(combinedBooks.map((b) => b.name)).toEqual(['Genesis', '1 Nephi']);
    expect(getActiveVolumeBooks([books[1]], [books[0]], [books[2]], 'books:Genesis,1 Nephi').map((b) => b.name)).toEqual([
      'Genesis',
      '1 Nephi',
    ]);
    const combinedDivs = buildDivisionBuckets(combinedBooks, 'books:Genesis,1 Nephi', null, null);
    expect(combinedDivs.map((d) => d.name)).toEqual([
      'Old Testament',
      'Book of Mormon',
    ]);
    expect(combinedDivs.map((d) => d.subtitle)).toEqual(['Genesis', '1 Nephi']);
    // Scoped divisions respect single-book and study-lens chapter subsets strictly
    const lensBooks: BibleBook[] = [
      {
        name: 'Matthew',
        abbrev: 'Matt',
        chapters: Array.from({ length: 28 }, (_, i) => [`Matt chapter ${i + 1}`]),
      },
      {
        name: '1 Corinthians',
        abbrev: '1Cor',
        chapters: Array.from({ length: 16 }, (_, i) => [`1Cor chapter ${i + 1}`]),
      },
      {
        name: 'Romans',
        abbrev: 'Rom',
        chapters: [['Romans 1 grace']],
      },
    ];
    expect(buildDivisionBuckets(lensBooks, 'book:Romans', null, null).map((d) => d.name)).toEqual([
      'Pauline Epistles',
    ]);
    const resDivs = buildDivisionBuckets(lensBooks, 'lens:resurrection', null, null);
    expect(resDivs.map((d) => d.name)).toEqual(['The Gospels', 'Pauline Epistles']);
    expect(resDivs.map((d) => d.subtitle)).toEqual(['Matthew (1 ch)', '1 Corinthians (1 ch)']);
    expect(resDivs[0].segments.map((s) => s.chapter)).toEqual([28]);
    expect(resDivs[1].segments.map((s) => s.chapter)).toEqual([15]);
    expect(buildAuthorBuckets(combinedBooks, 'books:Genesis,1 Nephi', null, null).title).toBe(
      'Compare Bible & Book of Mormon Authors'
    );
    expect(
      buildAuthorBuckets(
        [{ name: 'Isaiah', abbrev: 'Isa', chapters: Array.from({ length: 55 }, () => ['Lord.']) }],
        'lens:isaiah-messiah',
        null,
        null
      ).title
    ).toBe('Compare Across Old Testament Authors');
    expect(
      buildAuthorBuckets(
        [{ name: '3 Nephi', abbrev: '3Ne', chapters: Array.from({ length: 12 }, () => ['Jesus.']) }],
        'lens:3nephi-visit',
        null,
        null
      ).title
    ).toBe('Compare Book of Mormon Speakers & Authors');

    // Multi-book scopes resolve By Section volume groups accurately instead of falling back to NT
    expect(getComparisonGroupsForScope('books:1 Nephi,Alma').title).toBe(
      'Compare Across Book of Mormon Authors'
    );
    expect(getComparisonGroupsForScope('books:Genesis,Isaiah').title).toBe(
      'Compare Across Old Testament Authors'
    );
    expect(getComparisonGroupsForScope('books:Genesis,Romans').title).toBe(
      'Compare Across All Bible Authors'
    );
    expect(getComparisonGroupsForScope('books:Isaiah,1 Nephi').title).toBe(
      'Compare Across Bible & Book of Mormon Authors'
    );
    expect(getComparisonGroupsForScope('books:1 Nephi,Alma').groups.map((g) => g.id)).toContain(
      'alma'
    );
    const bomDivisionIds = buildDivisionBuckets(
      [
        { name: '1 Nephi', abbrev: '1Ne', chapters: [['Faith in Christ.']] },
        { name: 'Alma', abbrev: 'Alma', chapters: [['Faith is like a seed.']] },
      ],
      'books:1 Nephi,Alma',
      null,
      null
    ).map((b) => b.id);
    expect(bomDivisionIds).toEqual(['div:bom-small', 'div:bom-abridged']);
    expect(
      filterBooksByScope(
        [
          { name: 'Matthew', abbrev: 'Mat', chapters: [['Blessed.']] },
          { name: 'Mark', abbrev: 'Mrk', chapters: [['Beginning.']] },
        ],
        'lens:sermon-mount'
      ).map((b) => b.name)
    ).toEqual(['Matthew']);

    // Compare Two diff with full-vocabulary lookup prevents false "Unique" when shared word sits past top 15
    const item = (word: string, count = 3): RelatedWordItem => ({
      word,
      displayWord: word,
      frequency: count,
      cooccurrenceCount: count,
      distanceWeightedScore: count * 2,
      pmiScore: 1.5,
      score: count * 2,
      avgDistance: 2.0,
    });
    const diffFull = computeAuthorDiff(
      { related: [item('mercy'), item('covenant')] },
      { related: [item('faith')] },
      [item('mercy'), item('covenant'), item('grace')],
      [item('faith'), item('covenant', 1)]
    );
    expect(diffFull.uniqueA.map((u) => u.word)).toEqual(['mercy']);
    expect(diffFull.shared.map((s) => s.word)).toContain('covenant');

    // 3-word triad passage search finds verses containing A, Bridge, and B with three highlight roles
    const triadSegs = [
      { id: '1', reference: 'Rom 5:1', bookName: 'Romans', chapter: 5, verse: 1, text: 'Being justified by faith, we have peace with God and grace.' },
      { id: '2', reference: 'Rom 5:2', bookName: 'Romans', chapter: 5, verse: 2, text: 'By faith we have access into this grace.' },
      { id: '3', reference: 'Rom 1:7', bookName: 'Romans', chapter: 1, verse: 7, text: 'Grace to you and peace from God our Father.' },
    ];
    const triadIdx = buildProximityIndex(triadSegs, { ...defaultSettings, minWordFreq: 1 });
    const triadMatches = searchEvidencePassages(triadIdx, 'grace', 'peace', {
      requiredThirdWord: 'faith',
    });
    expect(triadMatches.totalCount).toBe(1);
    expect(triadMatches.matches[0].reference).toBe('Rom 5:1');
    expect(new Set(triadMatches.matches[0].highlights.map((h) => h.role))).toEqual(
      new Set(['a', 'b', 'c'])
    );
    expect(
      searchEvidencePassages(triadIdx, 'grace', 'peace', {
        requiredThirdWord: 'nonexistent',
      }).totalCount
    ).toBe(0);

    // KJV -ieth/-iest inflection folding to -y without false-folding ordinals or priest
    const kjvInflectSegs = [
      { id: '1', reference: '1 Cor 14:4', bookName: '1 Corinthians', chapter: 14, verse: 4, text: 'He that edifieth the church will edify and purify his heart, even as he purifieth it.' },
      { id: '2', reference: 'John 5:32', bookName: 'John', chapter: 5, verse: 32, text: 'Why criest thou? Cry unto the priest on the twentieth day.' },
    ];
    const kjvInflectIdx = buildProximityIndex(kjvInflectSegs, {
      ...defaultSettings,
      groupWordForms: true,
      minWordFreq: 1,
    });
    const getInflectEntry = (word: string) => {
      const id = kjvInflectIdx.wordToId.get(word);
      return id === undefined ? undefined : kjvInflectIdx.vocabulary[id];
    };
    expect(getInflectEntry('edify')?.frequency).toBe(2);
    expect(getInflectEntry('purify')?.frequency).toBe(2);
    expect(getInflectEntry('cry')?.frequency).toBe(2);
    expect(kjvInflectIdx.wordToId.has('twentieth')).toBe(true);
    expect(kjvInflectIdx.wordToId.has('priest')).toBe(true);

    // rankVocabularySuggestions prioritizes exact word and exact variant over higher-frequency prefix matches
    const vocabSample = [
      { id: 1, word: 'kingdom', displayWord: 'Kingdom', frequency: 800 },
      { id: 2, word: 'king', displayWord: 'King', frequency: 200 },
      { id: 3, word: 'love', displayWord: 'Love', frequency: 300, variants: ['charity', 'loveth'] },
      { id: 4, word: 'charityless', displayWord: 'Charityless', frequency: 400 },
    ];
    expect(rankVocabularySuggestions(vocabSample, 'king', 4).map((s) => s.item.word)).toEqual([
      'king',
      'kingdom',
    ]);
    const charityMatches = rankVocabularySuggestions(vocabSample, 'charity', 4);
    expect(charityMatches[0].item.word).toBe('love');
    expect(charityMatches[0].matchedVariant).toBe('charity');
    expect(rankVocabularySuggestions(vocabSample, '   ', 2).map((s) => s.item.word)).toEqual([
      'kingdom',
      'charityless',
    ]);
    expect(rankVocabularySuggestions(vocabSample, '', 0)).toEqual([]);

    // Irregular KJV verb forms fold cleanly into canonical base verbs
    const irregularCases: Array<[string, string]> = [
      ['besought', 'beseech'],
      ['beseecheth', 'beseech'],
      ['fled', 'flee'],
      ['fleeth', 'flee'],
      ['forbad', 'forbid'],
      ['forbade', 'forbid'],
      ['slain', 'slay'],
      ['slew', 'slay'],
      ['smote', 'smite'],
      ['smitten', 'smite'],
      ['brake', 'break'],
      ['broken', 'break'],
      ['breaketh', 'break'],
      ['holden', 'hold'],
      ['sware', 'swear'],
      ['sworn', 'swear'],
      ['sweareth', 'swear'],
      ['coming', 'come'],
      ['cometh', 'come'],
      ['comest', 'come'],
      ['carcases', 'carcase'],
      ['calves', 'calf'],
      ['careth', 'care'],
      ['carest', 'care'],
      ['cared', 'care'],
      ['jared', 'jared'],
      ['hareth', 'hareth'],
      ['zereth', 'zereth'],
      ['heled', 'heled'],
      ['putteth', 'put'],
      ['sittest', 'sit'],
      ['runneth', 'run'],
      ['committeth', 'commit'],
      ['leddest', 'lead'],
      ['fulfilleth', 'fulfill'],
      ['burnt', 'burn'],
      ['dealt', 'deal'],
      ['drew', 'draw'],
      ['drawn', 'draw'],
      ['driven', 'drive'],
      ['forgotten', 'forget'],
      ['gat', 'get'],
      ['grew', 'grow'],
      ['hid', 'hide'],
      ['hidden', 'hide'],
      ['shook', 'shake'],
      ['shaken', 'shake'],
      ['slept', 'sleep'],
      ['sown', 'sow'],
      ['spent', 'spend'],
      ['stolen', 'steal'],
      ['swept', 'sweep'],
      ['torn', 'tear'],
      ['tares', 'tare'],
      ['threw', 'throw'],
      ['thrown', 'throw'],
      ['beateth', 'beat'],
      ['beating', 'beat'],
      ['beaten', 'beat'],
      ['caught', 'catch'],
      ['catcheth', 'catch'],
      ['catching', 'catch'],
      ['fought', 'fight'],
      ['fighteth', 'fight'],
      ['fighting', 'fight'],
      ['lieth', 'lie'],
      ['lying', 'lie'],
      ['trod', 'tread'],
      ['trodden', 'tread'],
      ['treadeth', 'tread'],
      ['loaves', 'loaf'],
      ['oxen', 'ox'],
      ['sheaves', 'sheaf'],
      ['staves', 'staff'],
      ['teeth', 'tooth'],
      ['thieves', 'thief'],
      ['wives', 'wife'],
      ['wolves', 'wolf'],
    ];
    const stemDecoys = new Set([
      'com',
      'come',
      'carcas',
      'carcase',
      'calve',
      'calf',
      'car',
      'care',
      'jar',
      'hare',
      'zer',
      'hel',
      'put',
      'sit',
      'run',
      'commit',
      'led',
      'fulfil',
      'tare',
    ]);
    for (const [surface, canonical] of irregularCases) {
      expect(
        resolveCanonicalWord(surface, {
          groupWordForms: true,
          groupKjvConcepts: false,
          knownVocab: stemDecoys,
        })
      ).toBe(canonical);
    }

    // parseCustomTextToSegments trims and falls back on blank/whitespace source titles
    const blankTitleSegs = parseCustomTextToSegments('Grace and truth came by Jesus Christ.', '   ');
    expect(blankTitleSegs[0].reference).toBe('Custom Text · Section 1');
    expect(blankTitleSegs[0].bookName).toBe('Custom Text');

    // BoM author bucket fallback preserves bookName as segment author when verse span entry is absent
    const bomFallbackRes = buildAuthorBuckets(
      [{ name: 'Enos', abbrev: 'Enos', chapters: [['My soul hungered and I kneeled.']] }],
      'bom',
      null,
      { plateWriters: ['Enos'], speakers: ['Enos'], speakerWordCounts: { Enos: 7 }, books: {} },
      'speakers'
    );
    expect(bomFallbackRes.buckets[0]?.segments[0]?.author).toBe('Enos');

    // Cross-segment passage search matches queryFilter across intermediate verses & preserves combined authors/context
    const crossSegs = [
      {
        id: 'Mosiah:3:1',
        reference: 'Mosiah 3:1',
        bookName: 'Mosiah',
        chapter: 3,
        verse: 1,
        author: 'King Benjamin',
        contextPrefix: 'Opening:',
        text: 'Receive this grace',
      },
      {
        id: 'Mosiah:3:2',
        reference: 'Mosiah 3:2',
        bookName: 'Mosiah',
        chapter: 3,
        verse: 2,
        author: 'Alma',
        text: 'of the',
      },
      {
        id: 'Mosiah:3:3',
        reference: 'Mosiah 3:3',
        bookName: 'Mosiah',
        chapter: 3,
        verse: 3,
        author: 'Mormon',
        contextSuffix: 'Amen.',
        text: 'peace forever.',
      },
    ];
    const crossIdx = buildProximityIndex(crossSegs, {
      ...defaultSettings,
      respectBoundaries: false,
      windowSize: 6,
      minWordFreq: 1,
    });
    const mormonCross = searchEvidencePassages(crossIdx, 'grace', 'peace', { queryFilter: 'Mormon' });
    expect(mormonCross.totalCount).toBe(1);
    expect(mormonCross.matches[0].author).toBe('King Benjamin · Alma · Mormon');
    expect(mormonCross.matches[0].contextPrefix).toBe('Opening:');
    expect(mormonCross.matches[0].contextSuffix).toBe('Amen.');
    expect(
      searchEvidencePassages(crossIdx, 'grace', 'peace', { queryFilter: 'Alma' }).totalCount
    ).toBe(1);
    expect(
      searchEvidencePassages(crossIdx, 'grace', 'peace', { queryFilter: '3:1–3' }).totalCount
    ).toBe(1);

    // Non-adjacent chapters/verses stay isolated even with respectBoundaries: false, while ch N->N+1:1 flows
    const discontSegs = [
      { id: 'Isaiah:53:12', reference: 'Isaiah 53:12', bookName: 'Isaiah', chapter: 53, verse: 12, text: 'Sorrow.' },
      { id: 'Isaiah:55:1', reference: 'Isaiah 55:1', bookName: 'Isaiah', chapter: 55, verse: 1, text: 'Thirst.' },
      { id: 'John:3:36', reference: 'John 3:36', bookName: 'John', chapter: 3, verse: 36, text: 'Believeth.' },
      { id: 'John:4:1', reference: 'John 4:1', bookName: 'John', chapter: 4, verse: 1, text: 'Baptized.' },
    ];
    const discontIdx = buildProximityIndex(discontSegs, {
      ...defaultSettings,
      respectBoundaries: false,
      windowSize: 6,
      minWordFreq: 1,
    });
    expect(searchEvidencePassages(discontIdx, 'sorrow', 'thirst').totalCount).toBe(0);
    expect(searchEvidencePassages(discontIdx, 'believeth', 'baptized').totalCount).toBe(1);
    expect(buildEgoGraph(discontIdx, 'sorrow').nodes.some((n) => n.id === 'thirst')).toBe(false);
    expect(buildEgoGraph(discontIdx, 'believeth').nodes.some((n) => n.id === 'baptized')).toBe(true);

    // Fallback author buckets respect Guided Passage Lens chapter filters even when author metadata is null
    const lensBook = {
      name: 'Matthew',
      abbrev: 'Matt',
      chapters: Array.from({ length: 8 }, (_, idx) => [`Chapter ${idx + 1} blessing.`]),
    };
    const fallbackLensBuckets = buildAuthorBuckets(
      [lensBook],
      'lens:sermon-mount',
      null,
      null,
      'speakers'
    );
    expect(fallbackLensBuckets.buckets[0]?.segments.map((s) => s.chapter)).toEqual([5, 6, 7]);
  });
});
