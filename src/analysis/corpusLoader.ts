import type {
  BibleAuthorsData,
  BibleBook,
  BomAuthorMode,
  BomAuthorsData,
  CorpusSegment,
  ScopePreset,
} from '../types/corpus';

export const OT_BOOK_NAMES = [
  'Genesis', 'Exodus', 'Leviticus', 'Numbers', 'Deuteronomy',
  'Joshua', 'Judges', 'Ruth', '1 Samuel', '2 Samuel',
  '1 Kings', '2 Kings', '1 Chronicles', '2 Chronicles', 'Ezra',
  'Nehemiah', 'Esther', 'Job', 'Psalms', 'Proverbs',
  'Ecclesiastes', 'Song of Solomon', 'Isaiah', 'Jeremiah', 'Lamentations',
  'Ezekiel', 'Daniel', 'Hosea', 'Joel', 'Amos',
  'Obadiah', 'Jonah', 'Micah', 'Nahum', 'Habakkuk',
  'Zephaniah', 'Haggai', 'Zechariah', 'Malachi',
] as const;

export const NT_BOOK_NAMES = [
  'Matthew', 'Mark', 'Luke', 'John', 'Acts',
  'Romans', '1 Corinthians', '2 Corinthians', 'Galatians', 'Ephesians',
  'Philippians', 'Colossians', '1 Thessalonians', '2 Thessalonians', '1 Timothy',
  '2 Timothy', 'Titus', 'Philemon', 'Hebrews', 'James',
  '1 Peter', '2 Peter', '1 John', '2 John', '3 John',
  'Jude', 'Revelation',
] as const;

export const BOM_BOOK_NAMES = [
  '1 Nephi', '2 Nephi', 'Jacob', 'Enos', 'Jarom',
  'Omni', 'Words of Mormon', 'Mosiah', 'Alma', 'Helaman',
  '3 Nephi', '4 Nephi', 'Mormon', 'Ether', 'Moroni',
] as const;

const OT_BOOK_SET = new Set<string>(OT_BOOK_NAMES);
const NT_BOOK_SET = new Set<string>(NT_BOOK_NAMES);
const BOM_BOOK_SET = new Set<string>(BOM_BOOK_NAMES);

export const GOSPEL_BOOKS = new Set(['Matthew', 'Mark', 'Luke', 'John']);
export const ACTS_BOOKS = new Set(['Acts']);
export const PAULINE_BOOKS = new Set([
  'Romans',
  '1 Corinthians',
  '2 Corinthians',
  'Galatians',
  'Ephesians',
  'Philippians',
  'Colossians',
  '1 Thessalonians',
  '2 Thessalonians',
  '1 Timothy',
  '2 Timothy',
  'Titus',
  'Philemon',
]);
export const GENERAL_BOOKS = new Set([
  'Hebrews',
  'James',
  '1 Peter',
  '2 Peter',
  '1 John',
  '2 John',
  '3 John',
  'Jude',
  'Revelation',
]);

export interface PassageLens {
  id: string;
  label: string;
  subtitle: string;
  volume: 'nt' | 'ot' | 'bom';
  suggestedWord: string;
  ranges: Array<{ book: string; chapters: number[] }>;
}

export const GUIDED_PASSAGE_LENSES: PassageLens[] = [
  {
    id: 'sermon-mount',
    label: 'Sermon on the Mount',
    subtitle: 'Matthew 5–7 · Beatitudes, prayer & discipleship',
    volume: 'nt',
    suggestedWord: 'father',
    ranges: [{ book: 'Matthew', chapters: [5, 6, 7] }],
  },
  {
    id: 'upper-room',
    label: 'Last Supper & Prayer',
    subtitle: 'John 13–17 · Vine, Comforter, love & unity',
    volume: 'nt',
    suggestedWord: 'love',
    ranges: [{ book: 'John', chapters: [13, 14, 15, 16, 17] }],
  },
  {
    id: 'resurrection',
    label: 'Resurrection & Witness',
    subtitle: 'Matt 28, Mark 16, Luke 24, John 20–21, 1 Cor 15',
    volume: 'nt',
    suggestedWord: 'rise',
    ranges: [
      { book: 'Matthew', chapters: [28] },
      { book: 'Mark', chapters: [16] },
      { book: 'Luke', chapters: [24] },
      { book: 'John', chapters: [20, 21] },
      { book: '1 Corinthians', chapters: [15] },
    ],
  },
  {
    id: 'faith-charity',
    label: 'Faith, Hope & Charity',
    subtitle: 'Rom 8, 1 Cor 13, Gal 5, Heb 11, 1 John 4',
    volume: 'nt',
    suggestedWord: 'love',
    ranges: [
      { book: 'Romans', chapters: [8] },
      { book: '1 Corinthians', chapters: [13] },
      { book: 'Galatians', chapters: [5] },
      { book: 'Hebrews', chapters: [11] },
      { book: '1 John', chapters: [4] },
    ],
  },
  {
    id: 'isaiah-messiah',
    label: "Isaiah's Messianic Chapters",
    subtitle: 'Isaiah 53, 55 & 61 · Suffering Servant & redemption',
    volume: 'ot',
    suggestedWord: 'lord',
    ranges: [{ book: 'Isaiah', chapters: [53, 55, 61] }],
  },
  {
    id: 'psalms-shepherd',
    label: 'Psalms of Trust & Mercy',
    subtitle: 'Psalms 23, 27, 51 & 139 · Shepherd, light & heart',
    volume: 'ot',
    suggestedWord: 'lord',
    ranges: [{ book: 'Psalms', chapters: [23, 27, 51, 139] }],
  },
  {
    id: '3nephi-visit',
    label: 'Christ in the Americas',
    subtitle: '3 Nephi 11–18 · Ministry, Beatitudes & prayer',
    volume: 'bom',
    suggestedWord: 'jesus',
    ranges: [{ book: '3 Nephi', chapters: [11, 12, 13, 14, 15, 16, 17, 18] }],
  },
  {
    id: 'moroni-charity',
    label: 'Moroni on Faith & Charity',
    subtitle: 'Moroni 7 & 10 · Pure love of Christ & Spirit',
    volume: 'bom',
    suggestedWord: 'christ',
    ranges: [{ book: 'Moroni', chapters: [7, 10] }],
  },
  {
    id: 'alma-faith',
    label: 'Alma on Faith & Rebirth',
    subtitle: 'Alma 32 & 36 · Seed of faith & joy in Christ',
    volume: 'bom',
    suggestedWord: 'faith',
    ranges: [{ book: 'Alma', chapters: [32, 36] }],
  },
];

export interface ThematicStarterGroup {
  id: string;
  title: string;
  description: string;
  words: Array<{ word: string; label: string }>;
}

export const THEMATIC_STARTER_GROUPS: ThematicStarterGroup[] = [
  {
    id: 'names-of-christ',
    title: 'Names & Titles of Christ',
    description: 'How scripture reveals who Jesus Christ is',
    words: [
      { word: 'jesus', label: 'Jesus' },
      { word: 'christ', label: 'Christ' },
      { word: 'lord', label: 'Lord' },
      { word: 'lamb', label: 'Lamb' },
      { word: 'shepherd', label: 'Shepherd' },
      { word: 'light', label: 'Light' },
      { word: 'redeemer', label: 'Redeemer' },
      { word: 'word', label: 'Word' },
    ],
  },
  {
    id: 'atonement-grace',
    title: 'Grace & Atonement',
    description: 'Redemption, mercy, sacrifice, and new life in Christ',
    words: [
      { word: 'grace', label: 'Grace' },
      { word: 'atonement', label: 'Atonement' },
      { word: 'blood', label: 'Blood' },
      { word: 'mercy', label: 'Mercy' },
      { word: 'forgive', label: 'Forgive' },
      { word: 'salvation', label: 'Salvation' },
      { word: 'righteousness', label: 'Righteousness' },
      { word: 'covenant', label: 'Covenant' },
    ],
  },
  {
    id: 'fruit-discipleship',
    title: 'Discipleship & Fruit of the Spirit',
    description: 'Virtues of walking with Christ daily',
    words: [
      { word: 'love', label: 'Love' },
      { word: 'faith', label: 'Faith' },
      { word: 'hope', label: 'Hope' },
      { word: 'peace', label: 'Peace' },
      { word: 'joy', label: 'Joy' },
      { word: 'charity', label: 'Charity' },
      { word: 'repent', label: 'Repent' },
      { word: 'humble', label: 'Humble' },
    ],
  },
  {
    id: 'worship-truth',
    title: 'Spirit, Prayer & Truth',
    description: 'Communion with God through the Spirit',
    words: [
      { word: 'spirit', label: 'Spirit' },
      { word: 'truth', label: 'Truth' },
      { word: 'prayer', label: 'Prayer' },
      { word: 'father', label: 'Father' },
      { word: 'kingdom', label: 'Kingdom' },
      { word: 'glory', label: 'Glory' },
      { word: 'heart', label: 'Heart' },
      { word: 'wisdom', label: 'Wisdom' },
    ],
  },
];

export interface WriterGroup {
  id: string;
  name: string;
  subtitle: string;
  books: string[];
}

export const WRITER_GROUPS: WriterGroup[] = [
  {
    id: 'matthew',
    name: 'Matthew',
    subtitle: 'Gospel of Matthew',
    books: ['Matthew'],
  },
  {
    id: 'mark',
    name: 'Mark',
    subtitle: 'Gospel of Mark',
    books: ['Mark'],
  },
  {
    id: 'luke',
    name: 'Luke',
    subtitle: 'Gospel of Luke & Acts',
    books: ['Luke', 'Acts'],
  },
  {
    id: 'john',
    name: 'John',
    subtitle: 'John, 1–3 John & Revelation',
    books: ['John', '1 John', '2 John', '3 John', 'Revelation'],
  },
  {
    id: 'paul',
    name: 'Paul',
    subtitle: 'Romans – Philemon (13 Epistles)',
    books: [...PAULINE_BOOKS],
  },
  {
    id: 'hebrews',
    name: 'Author of Hebrews',
    subtitle: 'Epistle to the Hebrews',
    books: ['Hebrews'],
  },
  {
    id: 'james',
    name: 'James',
    subtitle: 'Epistle of James',
    books: ['James'],
  },
  {
    id: 'peter',
    name: 'Peter',
    subtitle: '1 & 2 Peter',
    books: ['1 Peter', '2 Peter'],
  },
  {
    id: 'jude',
    name: 'Jude',
    subtitle: 'Epistle of Jude',
    books: ['Jude'],
  },
];

export const BOM_WRITER_GROUPS: WriterGroup[] = [
  {
    id: 'nephi-1',
    name: 'Nephi (Son of Lehi)',
    subtitle: '1 & 2 Nephi',
    books: ['1 Nephi', '2 Nephi'],
  },
  {
    id: 'jacob',
    name: 'Jacob',
    subtitle: 'Book of Jacob',
    books: ['Jacob'],
  },
  {
    id: 'enos',
    name: 'Enos',
    subtitle: 'Book of Enos',
    books: ['Enos'],
  },
  {
    id: 'jarom',
    name: 'Jarom',
    subtitle: 'Book of Jarom',
    books: ['Jarom'],
  },
  {
    id: 'omni',
    name: 'Omni (Record Keepers)',
    subtitle: 'Book of Omni',
    books: ['Omni'],
  },
  {
    id: 'mosiah',
    name: 'Mosiah',
    subtitle: 'Book of Mosiah',
    books: ['Mosiah'],
  },
  {
    id: 'alma',
    name: 'Alma',
    subtitle: 'Book of Alma',
    books: ['Alma'],
  },
  {
    id: 'helaman',
    name: 'Helaman',
    subtitle: 'Book of Helaman',
    books: ['Helaman'],
  },
  {
    id: 'nephi-2',
    name: 'Nephi (Son of Helaman)',
    subtitle: '3 & 4 Nephi',
    books: ['3 Nephi', '4 Nephi'],
  },
  {
    id: 'mormon',
    name: 'Mormon',
    subtitle: 'Words of Mormon & Mormon',
    books: ['Words of Mormon', 'Mormon'],
  },
  {
    id: 'ether',
    name: 'Ether',
    subtitle: 'Book of Ether',
    books: ['Ether'],
  },
  {
    id: 'moroni',
    name: 'Moroni',
    subtitle: 'Book of Moroni',
    books: ['Moroni'],
  },
];

export const OT_WRITER_GROUPS: WriterGroup[] = [
  {
    id: 'moses',
    name: 'Moses',
    subtitle: 'Genesis – Deuteronomy',
    books: ['Genesis', 'Exodus', 'Leviticus', 'Numbers', 'Deuteronomy'],
  },
  {
    id: 'joshua',
    name: 'Joshua',
    subtitle: 'Book of Joshua',
    books: ['Joshua'],
  },
  {
    id: 'judges',
    name: 'Judges',
    subtitle: 'Book of Judges',
    books: ['Judges'],
  },
  {
    id: 'ruth',
    name: 'Ruth',
    subtitle: 'Book of Ruth',
    books: ['Ruth'],
  },
  {
    id: 'samuel',
    name: 'Samuel',
    subtitle: '1 & 2 Samuel',
    books: ['1 Samuel', '2 Samuel'],
  },
  {
    id: 'kings',
    name: 'Kings',
    subtitle: '1 & 2 Kings',
    books: ['1 Kings', '2 Kings'],
  },
  {
    id: 'chronicles',
    name: 'Chronicles',
    subtitle: '1 & 2 Chronicles',
    books: ['1 Chronicles', '2 Chronicles'],
  },
  {
    id: 'ezra',
    name: 'Ezra',
    subtitle: 'Book of Ezra',
    books: ['Ezra'],
  },
  {
    id: 'nehemiah',
    name: 'Nehemiah',
    subtitle: 'Book of Nehemiah',
    books: ['Nehemiah'],
  },
  {
    id: 'esther',
    name: 'Esther',
    subtitle: 'Book of Esther',
    books: ['Esther'],
  },
  {
    id: 'job',
    name: 'Job',
    subtitle: 'Book of Job',
    books: ['Job'],
  },
  {
    id: 'psalms',
    name: 'David & Psalmists',
    subtitle: 'Book of Psalms',
    books: ['Psalms'],
  },
  {
    id: 'solomon',
    name: 'Solomon',
    subtitle: 'Proverbs, Ecclesiastes & Song of Solomon',
    books: ['Proverbs', 'Ecclesiastes', 'Song of Solomon'],
  },
  {
    id: 'isaiah',
    name: 'Isaiah',
    subtitle: 'Book of Isaiah',
    books: ['Isaiah'],
  },
  {
    id: 'jeremiah',
    name: 'Jeremiah',
    subtitle: 'Jeremiah & Lamentations',
    books: ['Jeremiah', 'Lamentations'],
  },
  {
    id: 'ezekiel',
    name: 'Ezekiel',
    subtitle: 'Book of Ezekiel',
    books: ['Ezekiel'],
  },
  {
    id: 'daniel',
    name: 'Daniel',
    subtitle: 'Book of Daniel',
    books: ['Daniel'],
  },
  {
    id: 'hosea',
    name: 'Hosea',
    subtitle: 'Book of Hosea',
    books: ['Hosea'],
  },
  {
    id: 'joel',
    name: 'Joel',
    subtitle: 'Book of Joel',
    books: ['Joel'],
  },
  {
    id: 'amos',
    name: 'Amos',
    subtitle: 'Book of Amos',
    books: ['Amos'],
  },
  {
    id: 'obadiah',
    name: 'Obadiah',
    subtitle: 'Book of Obadiah',
    books: ['Obadiah'],
  },
  {
    id: 'jonah',
    name: 'Jonah',
    subtitle: 'Book of Jonah',
    books: ['Jonah'],
  },
  {
    id: 'micah',
    name: 'Micah',
    subtitle: 'Book of Micah',
    books: ['Micah'],
  },
  {
    id: 'nahum',
    name: 'Nahum',
    subtitle: 'Book of Nahum',
    books: ['Nahum'],
  },
  {
    id: 'habakkuk',
    name: 'Habakkuk',
    subtitle: 'Book of Habakkuk',
    books: ['Habakkuk'],
  },
  {
    id: 'zephaniah',
    name: 'Zephaniah',
    subtitle: 'Book of Zephaniah',
    books: ['Zephaniah'],
  },
  {
    id: 'haggai',
    name: 'Haggai',
    subtitle: 'Book of Haggai',
    books: ['Haggai'],
  },
  {
    id: 'zechariah',
    name: 'Zechariah',
    subtitle: 'Book of Zechariah',
    books: ['Zechariah'],
  },
  {
    id: 'malachi',
    name: 'Malachi',
    subtitle: 'Book of Malachi',
    books: ['Malachi'],
  },
];

export const BIBLE_TRADITION_GROUPS: WriterGroup[] = [
  ...OT_WRITER_GROUPS,
  ...WRITER_GROUPS,
];

export const ALL_SCRIPTURES_GROUPS: WriterGroup[] = [
  ...OT_WRITER_GROUPS,
  ...WRITER_GROUPS,
  ...BOM_WRITER_GROUPS,
];

export type ScopeVolumeCategory = 'nt' | 'ot' | 'bom' | 'bible' | 'bible-bom';

/**
 * Resolves the canonical volume category represented by a scope preset,
 * including single-book, multi-book (`books:...`), and guided lens scopes.
 */
export function getScopeVolumeCategory(scope: ScopePreset): ScopeVolumeCategory {
  if (scope === 'bom') return 'bom';
  if (scope === 'ot') return 'ot';
  if (scope === 'bible') return 'bible';
  if (scope === 'bible-bom') return 'bible-bom';
  if (scope.startsWith('lens:')) {
    const lens = GUIDED_PASSAGE_LENSES.find((l) => l.id === scope.slice(5));
    if (lens?.volume === 'bom') return 'bom';
    if (lens?.volume === 'ot') return 'ot';
    return 'nt';
  }
  if (scope.startsWith('book:')) {
    const book = scope.slice(5);
    if (BOM_BOOK_SET.has(book)) return 'bom';
    if (OT_BOOK_SET.has(book)) return 'ot';
    return 'nt';
  }
  if (scope.startsWith('books:')) {
    const names = parseBooksScope(scope);
    const hasOt = names.some((n) => OT_BOOK_SET.has(n));
    const hasNt = names.some((n) => NT_BOOK_SET.has(n));
    const hasBom = names.some((n) => BOM_BOOK_SET.has(n));
    if (hasBom && (hasOt || hasNt)) return 'bible-bom';
    if (hasBom) return 'bom';
    if (hasOt && hasNt) return 'bible';
    if (hasOt) return 'ot';
  }
  return 'nt';
}

const COMPARISON_GROUPS_BY_VOLUME: Record<
  ScopeVolumeCategory,
  { title: string; groups: WriterGroup[] }
> = {
  nt: {
    title: 'Compare Across New Testament Authors',
    groups: WRITER_GROUPS,
  },
  ot: {
    title: 'Compare Across Old Testament Authors',
    groups: OT_WRITER_GROUPS,
  },
  bom: {
    title: 'Compare Across Book of Mormon Authors',
    groups: BOM_WRITER_GROUPS,
  },
  bible: {
    title: 'Compare Across All Bible Authors',
    groups: BIBLE_TRADITION_GROUPS,
  },
  'bible-bom': {
    title: 'Compare Across Bible & Book of Mormon Authors',
    groups: ALL_SCRIPTURES_GROUPS,
  },
};

export function getComparisonGroupsForScope(scope: ScopePreset): {
  title: string;
  groups: WriterGroup[];
} {
  return COMPARISON_GROUPS_BY_VOLUME[getScopeVolumeCategory(scope)];
}

export interface CrossBookStudySet {
  id: string;
  label: string;
  books: string[];
  suggestedWord: string;
}

export const CROSS_BOOK_STUDY_SETS: CrossBookStudySet[] = [
  {
    id: 'isaiah-2nephi',
    label: 'Isaiah + 2 Nephi',
    books: ['Isaiah', '2 Nephi'],
    suggestedWord: 'lord',
  },
  {
    id: 'johannine',
    label: 'John + 1–3 John',
    books: ['John', '1 John', '2 John', '3 John'],
    suggestedWord: 'love',
  },
  {
    id: 'luke-acts',
    label: 'Luke + Acts',
    books: ['Luke', 'Acts'],
    suggestedWord: 'spirit',
  },
  {
    id: 'romans-hebrews',
    label: 'Romans + Hebrews',
    books: ['Romans', 'Hebrews'],
    suggestedWord: 'faith',
  },
];

export function parseBooksScope(scope: ScopePreset): string[] {
  if (!scope.startsWith('books:')) return [];
  return scope
    .slice(6)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export function scopeRequiresVolumes(scope: ScopePreset): {
  needsOt: boolean;
  needsBom: boolean;
} {
  if (scope === 'bible' || scope === 'ot') return { needsOt: true, needsBom: false };
  if (scope === 'bom') return { needsOt: false, needsBom: true };
  if (scope === 'bible-bom') return { needsOt: true, needsBom: true };
  if (scope.startsWith('book:')) {
    const name = scope.slice(5);
    return {
      needsOt: OT_BOOK_SET.has(name),
      needsBom: BOM_BOOK_SET.has(name),
    };
  }
  if (scope.startsWith('books:')) {
    const names = parseBooksScope(scope);
    return {
      needsOt: names.some((n) => OT_BOOK_SET.has(n)),
      needsBom: names.some((n) => BOM_BOOK_SET.has(n)),
    };
  }
  if (scope.startsWith('lens:')) {
    const lens = GUIDED_PASSAGE_LENSES.find((l) => l.id === scope.slice(5));
    return {
      needsOt: lens?.volume === 'ot',
      needsBom: lens?.volume === 'bom',
    };
  }
  return { needsOt: false, needsBom: false };
}

export const SUGGESTED_WORDS_BY_SCOPE: Record<string, string[]> = {
  all: ['jesus', 'christ', 'love', 'faith', 'grace', 'spirit', 'truth', 'kingdom', 'light', 'peace'],
  bible: ['lord', 'god', 'jesus', 'christ', 'israel', 'covenant', 'faith', 'mercy', 'spirit', 'heart'],
  ot: ['lord', 'god', 'israel', 'david', 'covenant', 'king', 'mercy', 'heart', 'law', 'holy'],
  bom: ['lord', 'god', 'christ', 'jesus', 'nephi', 'faith', 'spirit', 'repent', 'grace', 'charity'],
  'bible-bom': ['lord', 'god', 'christ', 'jesus', 'faith', 'covenant', 'spirit', 'mercy', 'love', 'truth'],
  gospels: ['jesus', 'kingdom', 'heaven', 'father', 'disciples', 'faith', 'love', 'light', 'truth', 'shepherd'],
  acts: ['spirit', 'jesus', 'paul', 'peter', 'jerusalem', 'church', 'grace', 'witness', 'word', 'baptized'],
  pauline: ['christ', 'grace', 'faith', 'law', 'spirit', 'flesh', 'love', 'righteousness', 'peace', 'hope'],
  general: ['faith', 'love', 'works', 'lamb', 'throne', 'glory', 'truth', 'patience', 'blood', 'heaven'],
  custom: [],
};

export function getVerseAuthorLabel(
  bookName: string,
  chapter: number | undefined,
  verse: number | undefined,
  bibleAuthors: BibleAuthorsData | null,
  bomAuthors: BomAuthorsData | null
): string | undefined {
  if (!chapter) return undefined;

  const bibleChapAuthors = bibleAuthors?.chapters[bookName];
  if (bibleChapAuthors) {
    return bibleChapAuthors[chapter - 1];
  }

  if (verse && bomAuthors?.books[bookName]) {
    const entry = bomAuthors.books[bookName][chapter - 1]?.[verse - 1];
    if (!entry) return undefined;
    if (typeof entry === 'string') return entry;
    const writer = entry[0];
    const second = entry[1];
    if (typeof second === 'string') {
      return writer === second ? writer : `${writer} · ${second}`;
    }
    const speakers = [...new Set(second.map(([spk]) => spk))];
    if (speakers.length === 1 && speakers[0] === writer) return writer;
    const filtered = speakers.filter((s) => s !== writer);
    if (filtered.length === 0) return writer;
    return `${writer} · ${filtered.slice(0, 2).join(', ')}${filtered.length > 2 ? '…' : ''}`;
  }

  return undefined;
}

export function attachAuthorsToSegments(
  segments: CorpusSegment[],
  bibleAuthors: BibleAuthorsData | null,
  bomAuthors: BomAuthorsData | null
): CorpusSegment[] {
  if (!bibleAuthors && !bomAuthors) return segments;
  return segments.map((seg) => {
    const author = getVerseAuthorLabel(
      seg.bookName,
      seg.chapter,
      seg.verse,
      bibleAuthors,
      bomAuthors
    );
    return author ? { ...seg, author } : seg;
  });
}

export interface AuthorBucket {
  id: string;
  name: string;
  subtitle: string;
  volume: 'Bible' | 'Book of Mormon';
  wordCountEstimate: number;
  segments: CorpusSegment[];
}

function summarizeBookChapters(bookChapterCounts: Map<string, number>, fullBookChapterTotals: Map<string, number>): string {
  const parts: string[] = [];
  for (const [bName, count] of bookChapterCounts.entries()) {
    const total = fullBookChapterTotals.get(bName) ?? count;
    if (count === total) {
      parts.push(bName);
    } else {
      parts.push(`${bName} (${count} ch)`);
    }
  }
  if (parts.length <= 3) return parts.join(', ');
  return `${parts[0]} – ${parts[parts.length - 1]} (${parts.length} books)`;
}

function resolveScopedCorpusBooks(
  books: BibleBook[],
  scope: ScopePreset
): { scopedBooks: BibleBook[]; lensChapterMap: Map<string, Set<number>> | null } {
  if (scope.startsWith('lens:')) {
    const lens = GUIDED_PASSAGE_LENSES.find((l) => l.id === scope.slice(5));
    if (lens) {
      const lensChapterMap = new Map<string, Set<number>>();
      for (const r of lens.ranges) {
        const set = lensChapterMap.get(r.book) ?? new Set<number>();
        for (const ch of r.chapters) set.add(ch);
        lensChapterMap.set(r.book, set);
      }
      return {
        scopedBooks: books.filter((b) => lensChapterMap.has(b.name)),
        lensChapterMap,
      };
    }
  }
  return {
    scopedBooks: filterBooksByScope(books, scope),
    lensChapterMap: null,
  };
}

export function buildAuthorBuckets(
  books: BibleBook[],
  scope: ScopePreset,
  bibleAuthors: BibleAuthorsData | null,
  bomAuthors: BomAuthorsData | null,
  bomAuthorMode: BomAuthorMode = 'speakers'
): { title: string; buckets: AuthorBucket[]; hasBom: boolean } {
  const { scopedBooks, lensChapterMap } = resolveScopedCorpusBooks(books, scope);

  const isChapterAllowed = (bookName: string, chNum: number): boolean =>
    !lensChapterMap || (lensChapterMap.get(bookName)?.has(chNum) ?? false);

  const activeBom = scopedBooks.some((b) => BOM_BOOK_SET.has(b.name));
  const activeBible = scopedBooks.some((b) => OT_BOOK_SET.has(b.name) || NT_BOOK_SET.has(b.name));
  const fullBookChapterTotals = new Map(books.map((b) => [b.name, b.chapters.length]));

  const buckets: AuthorBucket[] = [];

  // 1. Bible chapter-level authorship from Bible authors.csv + part 2.csv
  if (activeBible) {
    const bibleBooks = scopedBooks.filter(
      (b) => OT_BOOK_SET.has(b.name) || NT_BOOK_SET.has(b.name)
    );

    if (bibleAuthors) {
      const byAuthor = new Map<
        string,
        { segments: CorpusSegment[]; bookChapters: Map<string, number> }
      >();

      for (const book of bibleBooks) {
        const chAuthors = bibleAuthors.chapters[book.name];
        for (let chIdx = 0; chIdx < book.chapters.length; chIdx++) {
          const chNum = chIdx + 1;
          if (!isChapterAllowed(book.name, chNum)) continue;
          const author = chAuthors?.[chIdx] ?? book.name;
          let acc = byAuthor.get(author);
          if (!acc) {
            acc = { segments: [], bookChapters: new Map() };
            byAuthor.set(author, acc);
          }
          acc.bookChapters.set(book.name, (acc.bookChapters.get(book.name) ?? 0) + 1);

          const verses = book.chapters[chIdx];
          for (let vIdx = 0; vIdx < verses.length; vIdx++) {
            const vNum = vIdx + 1;
            acc.segments.push({
              id: `${book.name}:${chNum}:${vNum}`,
              reference: `${book.name} ${chNum}:${vNum}`,
              bookName: book.name,
              chapter: chNum,
              verse: vNum,
              author,
              text: verses[vIdx],
            });
          }
        }
      }

      const orderedAuthors = bibleAuthors.writers.filter((w) => byAuthor.has(w));
      for (const w of byAuthor.keys()) {
        if (!orderedAuthors.includes(w)) orderedAuthors.push(w);
      }

      for (const author of orderedAuthors) {
        const data = byAuthor.get(author)!;
        const wordCountEstimate = data.segments.reduce(
          (sum, s) => sum + s.text.split(/\s+/).length,
          0
        );
        buckets.push({
          id: `bible:${author}`,
          name: author,
          subtitle: summarizeBookChapters(data.bookChapters, fullBookChapterTotals),
          volume: 'Bible',
          wordCountEstimate,
          segments: data.segments,
        });
      }
    } else {
      // Fallback to structural groups if bible-authors.json hasn't loaded yet
      const hasScopedOt = bibleBooks.some((b) => OT_BOOK_SET.has(b.name));
      const hasScopedNt = bibleBooks.some((b) => NT_BOOK_SET.has(b.name));
      const fallbackGroups =
        hasScopedOt && hasScopedNt
          ? BIBLE_TRADITION_GROUPS
          : hasScopedOt
            ? OT_WRITER_GROUPS
            : WRITER_GROUPS;
      const bookMap = new Map(bibleBooks.map((b) => [b.name, b]));
      for (const g of fallbackGroups) {
        const gBooks = g.books.map((n) => bookMap.get(n)).filter((b): b is BibleBook => !!b);
        if (gBooks.length === 0) continue;
        const segs = bibleBooksToSegments(gBooks, lensChapterMap);
        buckets.push({
          id: `bible:${g.id}`,
          name: g.name,
          subtitle: g.subtitle,
          volume: 'Bible',
          wordCountEstimate: segs.reduce((sum, s) => sum + s.text.split(/\s+/).length, 0),
          segments: segs,
        });
      }
    }
  }

  // 2. Book of Mormon span-level / plate-writer authorship from uploaded DOCX
  if (activeBom) {
    const bomBooks = scopedBooks.filter((b) => BOM_BOOK_SET.has(b.name));
    if (bomAuthors) {
      const byAuthor = new Map<
        string,
        { segments: CorpusSegment[]; booksSet: Set<string>; wordCount: number }
      >();

      const pushSegment = (author: string, seg: CorpusSegment) => {
        let acc = byAuthor.get(author);
        if (!acc) {
          acc = { segments: [], booksSet: new Set(), wordCount: 0 };
          byAuthor.set(author, acc);
        }
        acc.segments.push(seg);
        acc.booksSet.add(seg.bookName);
        acc.wordCount += seg.text.split(/\s+/).length;
      };

      for (const book of bomBooks) {
        const bookAuth = bomAuthors.books[book.name];
        for (let chIdx = 0; chIdx < book.chapters.length; chIdx++) {
          const chNum = chIdx + 1;
          if (!isChapterAllowed(book.name, chNum)) continue;
          const verses = book.chapters[chIdx];
          for (let vIdx = 0; vIdx < verses.length; vIdx++) {
            const vNum = vIdx + 1;
            const verseText = verses[vIdx];
            const entry = bookAuth?.[chIdx]?.[vIdx];

            if (!entry) {
              pushSegment(book.name, {
                id: `${book.name}:${chNum}:${vNum}`,
                reference: `${book.name} ${chNum}:${vNum}`,
                bookName: book.name,
                chapter: chNum,
                verse: vNum,
                author: book.name,
                text: verseText,
              });
              continue;
            }

            if (bomAuthorMode === 'plateWriters') {
              const writer = typeof entry === 'string' ? entry : entry[0];
              pushSegment(writer, {
                id: `${book.name}:${chNum}:${vNum}`,
                reference: `${book.name} ${chNum}:${vNum}`,
                bookName: book.name,
                chapter: chNum,
                verse: vNum,
                author: writer,
                text: verseText,
              });
            } else {
              // Exact speaker/author spans
              if (typeof entry === 'string') {
                pushSegment(entry, {
                  id: `${book.name}:${chNum}:${vNum}`,
                  reference: `${book.name} ${chNum}:${vNum}`,
                  bookName: book.name,
                  chapter: chNum,
                  verse: vNum,
                  author: entry,
                  text: verseText,
                });
              } else if (typeof entry[1] === 'string') {
                const speaker = entry[1];
                pushSegment(speaker, {
                  id: `${book.name}:${chNum}:${vNum}`,
                  reference: `${book.name} ${chNum}:${vNum}`,
                  bookName: book.name,
                  chapter: chNum,
                  verse: vNum,
                  author: speaker,
                  text: verseText,
                });
              } else {
                const spans = entry[1];
                spans.forEach(([speaker, spanText], spanIdx) => {
                  if (!spanText.trim()) return;
                  const contextPrefix = spans
                    .slice(0, spanIdx)
                    .map(([, t]) => t.trim())
                    .filter(Boolean)
                    .join(' ');
                  const contextSuffix = spans
                    .slice(spanIdx + 1)
                    .map(([, t]) => t.trim())
                    .filter(Boolean)
                    .join(' ');
                  pushSegment(speaker, {
                    id: `${book.name}:${chNum}:${vNum}:s${spanIdx}`,
                    reference: `${book.name} ${chNum}:${vNum}`,
                    bookName: book.name,
                    chapter: chNum,
                    verse: vNum,
                    author: speaker,
                    text: spanText,
                    contextPrefix: contextPrefix || undefined,
                    contextSuffix: contextSuffix || undefined,
                  });
                });
              }
            }
          }
        }
      }

      const orderedBomAuthors =
        bomAuthorMode === 'plateWriters' ? bomAuthors.plateWriters : bomAuthors.speakers;
      const orderedSet = new Set(orderedBomAuthors);
      const finalBomOrder = [
        ...orderedBomAuthors.filter((a) => byAuthor.has(a)),
        ...[...byAuthor.keys()].filter((a) => !orderedSet.has(a)),
      ];

      for (const author of finalBomOrder) {
        const data = byAuthor.get(author)!;
        const bookList = [...data.booksSet];
        const subtitle =
          bookList.length <= 2
            ? bookList.join(', ')
            : `${bookList[0]} – ${bookList[bookList.length - 1]} (${bookList.length} books)`;
        buckets.push({
          id: `bom:${author}`,
          name: author,
          subtitle,
          volume: 'Book of Mormon',
          wordCountEstimate: data.wordCount,
          segments: data.segments,
        });
      }
    } else {
      const bookMap = new Map(bomBooks.map((b) => [b.name, b]));
      for (const g of BOM_WRITER_GROUPS) {
        const gBooks = g.books.map((n) => bookMap.get(n)).filter((b): b is BibleBook => !!b);
        if (gBooks.length === 0) continue;
        const segs = bibleBooksToSegments(gBooks, lensChapterMap);
        buckets.push({
          id: `bom:${g.id}`,
          name: g.name,
          subtitle: g.subtitle,
          volume: 'Book of Mormon',
          wordCountEstimate: segs.reduce((sum, s) => sum + s.text.split(/\s+/).length, 0),
          segments: segs,
        });
      }
    }
  }

  const hasOt = scopedBooks.some((b) => OT_BOOK_SET.has(b.name));
  const hasNt = scopedBooks.some((b) => NT_BOOK_SET.has(b.name));

  let title = 'Compare Across Scripture Authors';
  if (activeBom && activeBible) {
    title = 'Compare Bible & Book of Mormon Authors';
  } else if (activeBom) {
    title =
      bomAuthorMode === 'speakers'
        ? 'Compare Book of Mormon Speakers & Authors'
        : 'Compare Book of Mormon Plate Writers';
  } else if (hasOt && hasNt) {
    title = 'Compare Across All Bible Authors';
  } else if (hasOt) {
    title = 'Compare Across Old Testament Authors';
  } else if (hasNt) {
    title = 'Compare Across New Testament Authors';
  }

  return { title, buckets, hasBom: activeBom };
}

export function buildDivisionBuckets(
  books: BibleBook[],
  scope: ScopePreset,
  bibleAuthors: BibleAuthorsData | null,
  bomAuthors: BomAuthorsData | null
): AuthorBucket[] {
  if (scope === 'custom' || books.length === 0) return [];
  const { scopedBooks, lensChapterMap } = resolveScopedCorpusBooks(books, scope);
  if (scopedBooks.length === 0) return [];

  const bookMap = new Map(scopedBooks.map((b) => [b.name, b]));

  const fullBookChapterTotals = new Map(books.map((b) => [b.name, b.chapters.length]));

  const makeBucket = (
    id: string,
    name: string,
    subtitle: string,
    volume: 'Bible' | 'Book of Mormon',
    bookNames: readonly string[]
  ): AuthorBucket | null => {
    const selected = bookNames
      .map((n) => bookMap.get(n))
      .filter((b): b is BibleBook => Boolean(b));
    if (selected.length === 0) return null;

    const rawSegs = bibleBooksToSegments(selected, lensChapterMap);
    if (rawSegs.length === 0) return null;

    const segments = attachAuthorsToSegments(rawSegs, bibleAuthors, bomAuthors);
    const wordCountEstimate = segments.reduce(
      (sum, s) => sum + s.text.split(/\s+/).length,
      0
    );

    let effectiveSubtitle = subtitle;
    if (selected.length < bookNames.length || lensChapterMap !== null) {
      const chaptersByBook = new Map<string, Set<number>>();
      for (const seg of rawSegs) {
        if (seg.chapter === undefined) continue;
        let chSet = chaptersByBook.get(seg.bookName);
        if (!chSet) {
          chSet = new Set<number>();
          chaptersByBook.set(seg.bookName, chSet);
        }
        chSet.add(seg.chapter);
      }
      const bookChapterCounts = new Map<string, number>();
      for (const [bName, chSet] of chaptersByBook.entries()) {
        bookChapterCounts.set(bName, chSet.size);
      }
      if (bookChapterCounts.size > 0) {
        effectiveSubtitle = summarizeBookChapters(bookChapterCounts, fullBookChapterTotals);
      }
    }

    return { id, name, subtitle: effectiveSubtitle, volume, wordCountEstimate, segments };
  };

  let specs: Array<[string, string, string, 'Bible' | 'Book of Mormon', readonly string[]]>;

  const lensVolume = scope.startsWith('lens:')
    ? GUIDED_PASSAGE_LENSES.find((l) => l.id === scope.slice(5))?.volume
    : undefined;
  const hasOt = scopedBooks.some((b) => OT_BOOK_SET.has(b.name));
  const hasNt = scopedBooks.some((b) => NT_BOOK_SET.has(b.name));
  const hasBom = scopedBooks.some((b) => BOM_BOOK_SET.has(b.name));

  if (scope === 'bible-bom' || ((hasOt || hasNt) && hasBom)) {
    specs = [
      ['div:ot', 'Old Testament', '39 Books (Genesis–Malachi)', 'Bible', OT_BOOK_NAMES],
      ['div:nt', 'New Testament', '27 Books (Matthew–Revelation)', 'Bible', NT_BOOK_NAMES],
      ['div:bom', 'Book of Mormon', '15 Books (1 Nephi–Moroni)', 'Book of Mormon', BOM_BOOK_NAMES],
    ];
  } else if (scope === 'bible' || (hasOt && hasNt)) {
    specs = [
      ['div:ot-law-hist', 'Law & History', 'Genesis–Esther (17 books)', 'Bible', OT_BOOK_NAMES.slice(0, 17)],
      ['div:ot-wisdom', 'Poetry & Wisdom', 'Job–Song of Solomon (5 books)', 'Bible', OT_BOOK_NAMES.slice(17, 22)],
      ['div:ot-prophets', 'Old Testament Prophets', 'Isaiah–Malachi (17 books)', 'Bible', OT_BOOK_NAMES.slice(22)],
      ['div:nt-gospels-acts', 'Gospels & Acts', 'Matthew–Acts (5 books)', 'Bible', ['Matthew', 'Mark', 'Luke', 'John', 'Acts']],
      ['div:nt-epistles', 'Epistles & Revelation', 'Romans–Revelation (22 books)', 'Bible', NT_BOOK_NAMES.slice(5)],
    ];
  } else if (scope === 'ot' || lensVolume === 'ot' || (hasOt && !hasNt && !hasBom)) {
    specs = [
      ['div:ot-law', 'Law of Moses', 'Genesis–Deuteronomy', 'Bible', OT_BOOK_NAMES.slice(0, 5)],
      ['div:ot-history', 'Historical Books', 'Joshua–Esther', 'Bible', OT_BOOK_NAMES.slice(5, 17)],
      ['div:ot-wisdom', 'Poetry & Wisdom', 'Job–Song of Solomon', 'Bible', OT_BOOK_NAMES.slice(17, 22)],
      ['div:ot-major', 'Major Prophets', 'Isaiah–Daniel', 'Bible', OT_BOOK_NAMES.slice(22, 27)],
      ['div:ot-minor', 'Minor Prophets', 'Hosea–Malachi', 'Bible', OT_BOOK_NAMES.slice(27)],
    ];
  } else if (scope === 'bom' || lensVolume === 'bom' || (hasBom && !hasOt && !hasNt)) {
    specs = [
      ['div:bom-small', 'Small Plates', '1 Nephi–Words of Mormon', 'Book of Mormon', BOM_BOOK_NAMES.slice(0, 7)],
      ['div:bom-abridged', 'Mosiah – Helaman', 'Abridged from Large Plates', 'Book of Mormon', ['Mosiah', 'Alma', 'Helaman']],
      ['div:bom-climax', '3 Nephi – Moroni', 'Ministry in Bountiful & Jaredites', 'Book of Mormon', ['3 Nephi', '4 Nephi', 'Mormon', 'Ether', 'Moroni']],
    ];
  } else {
    specs = [
      ['div:nt-gospels', 'The Gospels', 'Matthew–John (4 books)', 'Bible', ['Matthew', 'Mark', 'Luke', 'John']],
      ['div:nt-acts', 'Acts of the Apostles', 'Early Church History', 'Bible', ['Acts']],
      ['div:nt-paul', 'Pauline Epistles', 'Romans–Philemon (13 books)', 'Bible', [...PAULINE_BOOKS]],
      ['div:nt-general', 'General Epistles & Revelation', 'Hebrews–Revelation (9 books)', 'Bible', [...GENERAL_BOOKS]],
    ];
  }

  return specs
    .map(([id, name, subtitle, vol, names]) => makeBucket(id, name, subtitle, vol, names))
    .filter((b): b is AuthorBucket => Boolean(b));
}

export function getActiveVolumeBooks(
  ntBooks: BibleBook[],
  otBooks: BibleBook[] | null,
  bomBooks: BibleBook[] | null,
  scope: ScopePreset
): BibleBook[] {
  if (scope === 'bible') return [...(otBooks ?? []), ...ntBooks];
  if (scope === 'ot') return otBooks ?? [];
  if (scope === 'bom') return bomBooks ?? [];
  if (scope === 'bible-bom') return [...(otBooks ?? []), ...ntBooks, ...(bomBooks ?? [])];
  if (scope.startsWith('book:')) {
    const name = scope.slice(5);
    if (OT_BOOK_SET.has(name)) return otBooks ?? [];
    if (BOM_BOOK_SET.has(name)) return bomBooks ?? [];
    return ntBooks;
  }
  if (scope.startsWith('books:')) {
    const nameSet = new Set(parseBooksScope(scope));
    return [...(otBooks ?? []), ...ntBooks, ...(bomBooks ?? [])].filter((b) =>
      nameSet.has(b.name)
    );
  }
  if (scope.startsWith('lens:')) {
    const lens = GUIDED_PASSAGE_LENSES.find((l) => l.id === scope.slice(5));
    if (lens?.volume === 'ot') return otBooks ?? [];
    if (lens?.volume === 'bom') return bomBooks ?? [];
    return ntBooks;
  }
  return ntBooks;
}

export function filterBooksByScope(books: BibleBook[], scope: ScopePreset): BibleBook[] {
  if (scope === 'all') return books.filter((b) => NT_BOOK_SET.has(b.name));
  if (scope === 'bible') return books.filter((b) => OT_BOOK_SET.has(b.name) || NT_BOOK_SET.has(b.name));
  if (scope === 'ot') return books.filter((b) => OT_BOOK_SET.has(b.name));
  if (scope === 'bom') return books.filter((b) => BOM_BOOK_SET.has(b.name));
  if (scope === 'bible-bom') return books;
  if (scope === 'gospels') return books.filter((b) => GOSPEL_BOOKS.has(b.name));
  if (scope === 'acts') return books.filter((b) => ACTS_BOOKS.has(b.name));
  if (scope === 'pauline') return books.filter((b) => PAULINE_BOOKS.has(b.name));
  if (scope === 'general') return books.filter((b) => GENERAL_BOOKS.has(b.name));
  if (scope.startsWith('book:')) {
    const targetName = scope.slice(5);
    return books.filter((b) => b.name === targetName);
  }
  if (scope.startsWith('books:')) {
    const nameSet = new Set(parseBooksScope(scope));
    return books.filter((b) => nameSet.has(b.name));
  }
  if (scope.startsWith('lens:')) {
    const lens = GUIDED_PASSAGE_LENSES.find((l) => l.id === scope.slice(5));
    if (!lens) return [];
    const lensBooks = new Set(lens.ranges.map((r) => r.book));
    return books.filter((b) => lensBooks.has(b.name));
  }
  return [];
}

export function bibleBooksToSegments(
  books: BibleBook[],
  lensChapterMap?: Map<string, Set<number>> | null
): CorpusSegment[] {
  const segments: CorpusSegment[] = [];
  for (const book of books) {
    const allowedChapters = lensChapterMap?.get(book.name);
    for (let chIdx = 0; chIdx < book.chapters.length; chIdx++) {
      const chapter = chIdx + 1;
      if (allowedChapters && !allowedChapters.has(chapter)) continue;
      const verses = book.chapters[chIdx];
      for (let vIdx = 0; vIdx < verses.length; vIdx++) {
        const verse = vIdx + 1;
        segments.push({
          id: `${book.name}:${chapter}:${verse}`,
          reference: `${book.name} ${chapter}:${verse}`,
          bookName: book.name,
          chapter,
          verse,
          text: verses[vIdx],
        });
      }
    }
  }
  return segments;
}

export function getSegmentsForScope(
  books: BibleBook[],
  scope: ScopePreset,
  customText: string,
  customTitle: string
): CorpusSegment[] {
  if (scope === 'custom') {
    return parseCustomTextToSegments(customText, customTitle);
  }

  if (scope.startsWith('lens:')) {
    const lensId = scope.slice(5);
    const lens = GUIDED_PASSAGE_LENSES.find((l) => l.id === lensId);
    if (!lens) return [];

    const bookMap = new Map(books.map((b) => [b.name, b]));
    const segments: CorpusSegment[] = [];
    for (const range of lens.ranges) {
      const book = bookMap.get(range.book);
      if (!book) continue;
      for (const chapterNum of range.chapters) {
        const verses = book.chapters[chapterNum - 1];
        if (!verses) continue;
        for (let vIdx = 0; vIdx < verses.length; vIdx++) {
          const verseNum = vIdx + 1;
          segments.push({
            id: `${book.name}:${chapterNum}:${verseNum}`,
            reference: `${book.name} ${chapterNum}:${verseNum}`,
            bookName: book.name,
            chapter: chapterNum,
            verse: verseNum,
            text: verses[vIdx],
          });
        }
      }
    }
    return segments;
  }

  return bibleBooksToSegments(filterBooksByScope(books, scope));
}

export function getSurroundingVerses(
  books: BibleBook[],
  bookName: string,
  chapter: number,
  verse: number,
  radius = 2,
  endVerse?: number
): Array<{ verse: number; text: string; isTarget: boolean }> {
  const book = books.find((b) => b.name === bookName);
  if (!book) return [];
  const chVerses = book.chapters[chapter - 1];
  if (!chVerses) return [];

  const targetEnd = endVerse && endVerse >= verse ? endVerse : verse;
  const startIdx = Math.max(0, verse - 1 - radius);
  const endIdx = Math.min(chVerses.length - 1, targetEnd - 1 + radius);
  const out: Array<{ verse: number; text: string; isTarget: boolean }> = [];

  for (let i = startIdx; i <= endIdx; i++) {
    const vNum = i + 1;
    out.push({
      verse: vNum,
      text: chVerses[i],
      isTarget: vNum >= verse && vNum <= targetEnd,
    });
  }
  return out;
}

export function getChapterVerses(
  books: BibleBook[],
  bookName: string,
  chapter: number,
  targetStart?: number,
  targetEnd?: number
): Array<{ verse: number; text: string; isTarget: boolean }> {
  const book = books.find((b) => b.name === bookName);
  if (!book) return [];
  const chVerses = book.chapters[chapter - 1];
  if (!chVerses) return [];

  const endNum = targetEnd && targetStart && targetEnd >= targetStart ? targetEnd : targetStart;
  return chVerses.map((text, idx) => {
    const vNum = idx + 1;
    return {
      verse: vNum,
      text,
      isTarget:
        targetStart !== undefined && endNum !== undefined
          ? vNum >= targetStart && vNum <= endNum
          : false,
    };
  });
}

/**
 * Splits arbitrary user-pasted or uploaded text into readable segments
 * (paragraphs, lines, or sentence chunks) while preserving exact text.
 */
export function parseCustomTextToSegments(rawText: string, sourceTitle = 'Custom Text'): CorpusSegment[] {
  const cleanTitle = sourceTitle.trim() || 'Custom Text';
  const cleaned = rawText.replace(/\r\n/g, '\n').trim();
  if (!cleaned) return [];

  let rawBlocks = cleaned
    .split(/\n\s*\n+/)
    .map((block) => block.trim())
    .filter(Boolean);

  if (rawBlocks.length === 1) {
    const lineBlocks = cleaned
      .split(/\n+/)
      .map((line) => line.trim())
      .filter(Boolean);

    if (lineBlocks.length > 1) {
      rawBlocks = lineBlocks;
    } else if (cleaned.length > 500) {
      const sentences = cleaned.match(/[^.!?]+[.!?]+(?:\s+|$)|[^.!?]+$/g) ?? [cleaned];
      const chunks: string[] = [];
      let current = '';
      for (const sentence of sentences) {
        if ((current + ' ' + sentence).trim().length > 380 && current.trim().length > 0) {
          chunks.push(current.trim());
          current = sentence;
        } else {
          current = (current + ' ' + sentence).trim();
        }
      }
      if (current.trim()) chunks.push(current.trim());
      rawBlocks = chunks;
    }
  }

  return rawBlocks.map((text, idx) => ({
    id: `custom:${idx + 1}`,
    reference: `${cleanTitle} · Section ${idx + 1}`,
    bookName: cleanTitle,
    chapter: 1,
    verse: idx + 1,
    text,
  }));
}
