/**
 * Curated KJV-aware lemmatizer and concept mapper that preserves readable
 * English base words (never truncating words into artificial stems like "jesu" or "merci").
 */

const IRREGULAR_AND_CURATED_LEMMAS: Record<string, string> = {
  // Verbs & KJV inflections
  abideth: 'abide',
  abidest: 'abide',
  abiding: 'abide',
  abode: 'abide',
  abides: 'abide',

  arose: 'arise',
  arisen: 'arise',
  ariseth: 'arise',
  arising: 'arise',

  baptized: 'baptize',
  baptizeth: 'baptize',
  baptizing: 'baptize',
  baptisms: 'baptism',

  beareth: 'bear',
  bearing: 'bear',
  bare: 'bear',
  borne: 'bear',

  beateth: 'beat',
  beating: 'beat',
  beaten: 'beat',

  begat: 'beget',
  begotten: 'beget',
  begetteth: 'beget',

  believed: 'believe',
  believeth: 'believe',
  believest: 'believe',
  believing: 'believe',
  believes: 'believe',
  believer: 'believer',
  believers: 'believer',

  besought: 'beseech',
  beseecheth: 'beseech',
  beseeching: 'beseech',

  blessed: 'bless',
  blesseth: 'bless',
  blessing: 'bless',
  blessings: 'bless',
  blesses: 'bless',

  bought: 'buy',
  buyeth: 'buy',
  buying: 'buy',

  brake: 'break',
  broken: 'break',
  breaketh: 'break',
  breaking: 'break',

  brought: 'bring',
  bringeth: 'bring',
  bringing: 'bring',

  built: 'build',
  buildeth: 'build',
  building: 'build',
  builded: 'build',

  burned: 'burn',
  burnt: 'burn',
  burneth: 'burn',
  burning: 'burn',

  called: 'call',
  calleth: 'call',
  calling: 'call',
  calls: 'call',

  cared: 'care',
  carest: 'care',
  careth: 'care',
  caring: 'care',
  cares: 'care',

  caught: 'catch',
  catcheth: 'catch',
  catching: 'catch',

  casteth: 'cast',
  casting: 'cast',

  chosen: 'choose',
  chose: 'choose',
  chooseth: 'choose',

  clothed: 'clothe',
  clotheth: 'clothe',
  clothing: 'clothe',

  commanded: 'command',
  commandeth: 'command',
  commanding: 'command',
  commands: 'command',
  commandments: 'commandment',

  cometh: 'come',
  comest: 'come',
  coming: 'come',
  comings: 'come',

  crucified: 'crucify',
  crucifieth: 'crucify',
  crucifying: 'crucify',

  dealt: 'deal',
  dealeth: 'deal',
  dealing: 'deal',

  died: 'die',
  dieth: 'die',
  dying: 'die',

  drew: 'draw',
  drawn: 'draw',
  draweth: 'draw',
  drawing: 'draw',

  driven: 'drive',
  driveth: 'drive',
  driving: 'drive',

  drank: 'drink',
  drunk: 'drink',
  drinketh: 'drink',
  drinking: 'drink',

  dwelt: 'dwell',
  dwelleth: 'dwell',
  dwelling: 'dwell',

  ate: 'eat',
  eaten: 'eat',
  eateth: 'eat',
  eating: 'eat',

  entered: 'enter',
  entereth: 'enter',
  entering: 'enter',

  fallen: 'fall',
  fell: 'fall',
  falleth: 'fall',
  falling: 'fall',

  fought: 'fight',
  fighteth: 'fight',
  fighting: 'fight',

  fed: 'feed',
  feedeth: 'feed',
  feeding: 'feed',

  fled: 'flee',
  fleeth: 'flee',
  fleeing: 'flee',

  forbad: 'forbid',
  forbade: 'forbid',
  forbiddeth: 'forbid',

  forgave: 'forgive',
  forgiven: 'forgive',
  forgiveth: 'forgive',
  forgiving: 'forgive',
  forgiveness: 'forgive',

  forsook: 'forsake',
  forsaken: 'forsake',
  forsaketh: 'forsake',

  forgot: 'forget',
  forgotten: 'forget',
  forgetteth: 'forget',
  forgettest: 'forget',

  found: 'find',
  findeth: 'find',
  finding: 'find',

  fulfilled: 'fulfill',
  fulfil: 'fulfill',
  fulfilleth: 'fulfill',
  fulfilling: 'fulfill',

  gave: 'give',
  given: 'give',
  giveth: 'give',
  givest: 'give',
  giving: 'give',

  gat: 'get',
  gotten: 'get',
  getteth: 'get',

  grew: 'grow',
  grown: 'grow',
  groweth: 'grow',
  growing: 'grow',

  hid: 'hide',
  hidden: 'hide',
  hideth: 'hide',
  hiding: 'hide',

  glorified: 'glorify',
  glorifieth: 'glorify',
  glorifying: 'glorify',

  heard: 'hear',
  heareth: 'hear',
  hearest: 'hear',
  hearing: 'hear',

  held: 'hold',
  holden: 'hold',
  holdeth: 'hold',
  holding: 'hold',

  humbled: 'humble',
  humbleth: 'humble',
  humbling: 'humble',

  justified: 'justify',
  justifieth: 'justify',
  justifying: 'justify',

  kept: 'keep',
  keepeth: 'keep',
  keepest: 'keep',
  keeping: 'keep',

  knew: 'know',
  known: 'know',
  knoweth: 'know',
  knowest: 'know',
  knowing: 'know',

  laid: 'lay',
  layeth: 'lay',
  laying: 'lay',

  led: 'lead',
  leadeth: 'lead',
  leading: 'lead',

  lieth: 'lie',
  lying: 'lie',

  lived: 'live',
  liveth: 'live',
  livest: 'live',
  living: 'live',
  lives: 'live',

  loved: 'love',
  loveth: 'love',
  lovest: 'love',
  loving: 'love',
  loves: 'love',
  lover: 'lover',
  lovers: 'lover',

  opened: 'open',
  openeth: 'open',
  opening: 'open',

  overcame: 'overcome',
  overcometh: 'overcome',
  overcoming: 'overcome',

  prayed: 'pray',
  prayeth: 'pray',
  prayest: 'pray',
  praying: 'pray',
  prays: 'pray',
  prayers: 'prayer',

  preached: 'preach',
  preacheth: 'preach',
  preaching: 'preach',

  prophesied: 'prophesy',
  prophesieth: 'prophesy',
  prophesying: 'prophesy',
  prophecies: 'prophecy',

  received: 'receive',
  receiveth: 'receive',
  receivest: 'receive',
  receiving: 'receive',

  rejoiced: 'rejoice',
  rejoiceth: 'rejoice',
  rejoicing: 'rejoice',

  repented: 'repent',
  repenteth: 'repent',
  repenting: 'repent',

  risen: 'rise',
  rose: 'rise',
  riseth: 'rise',
  rising: 'rise',

  sanctified: 'sanctify',
  sanctifieth: 'sanctify',
  sanctifying: 'sanctify',

  saved: 'save',
  saveth: 'save',
  saving: 'save',
  saves: 'save',

  seen: 'see',
  saw: 'see',
  seeth: 'see',
  seest: 'see',
  seeing: 'see',

  sought: 'seek',
  seeketh: 'seek',
  seekest: 'seek',
  seeking: 'seek',

  sent: 'send',
  sendeth: 'send',
  sending: 'send',

  served: 'serve',
  serveth: 'serve',
  serving: 'serve',
  servants: 'servant',

  shewed: 'shew',
  sheweth: 'shew',
  shewing: 'shew',
  shewn: 'shew',
  showed: 'show',
  showeth: 'show',
  showing: 'show',
  shown: 'show',

  shook: 'shake',
  shaken: 'shake',
  shaketh: 'shake',
  shaking: 'shake',

  slept: 'sleep',
  sleepeth: 'sleep',
  sleeping: 'sleep',

  sowed: 'sow',
  sown: 'sow',
  soweth: 'sow',
  sowing: 'sow',

  spent: 'spend',
  spendeth: 'spend',
  spending: 'spend',

  stole: 'steal',
  stolen: 'steal',
  stealeth: 'steal',
  stealing: 'steal',

  swept: 'sweep',
  sweepeth: 'sweep',

  sinned: 'sin',
  sinneth: 'sin',
  sinning: 'sin',
  sins: 'sin',
  sinners: 'sinner',

  slain: 'slay',
  slew: 'slay',
  slayeth: 'slay',

  smote: 'smite',
  smitten: 'smite',
  smiteth: 'smite',

  sat: 'sit',
  sitteth: 'sit',
  sitting: 'sit',

  spake: 'speak',
  spoke: 'speak',
  spoken: 'speak',
  speaketh: 'speak',
  speakest: 'speak',
  speaking: 'speak',

  stood: 'stand',
  standeth: 'stand',
  standing: 'stand',

  suffered: 'suffer',
  suffereth: 'suffer',
  suffering: 'suffer',
  sufferings: 'suffer',

  sware: 'swear',
  sworn: 'swear',
  sweareth: 'swear',
  swearing: 'swear',

  taught: 'teach',
  teacheth: 'teach',
  teachest: 'teach',
  teaching: 'teach',
  teachers: 'teacher',

  testified: 'testify',
  testifieth: 'testify',
  testifying: 'testify',

  torn: 'tear',
  teareth: 'tear',
  tearing: 'tear',

  threw: 'throw',
  thrown: 'throw',
  throweth: 'throw',
  throwing: 'throw',

  took: 'take',
  taken: 'take',
  taketh: 'take',
  taking: 'take',

  trod: 'tread',
  trodden: 'tread',
  treadeth: 'tread',

  walked: 'walk',
  walketh: 'walk',
  walkest: 'walk',
  walking: 'walk',

  wept: 'weep',
  weepeth: 'weep',
  weeping: 'weep',

  worked: 'work',
  worketh: 'work',
  working: 'work',
  works: 'work',
  wrought: 'work',

  worshipped: 'worship',
  worshippeth: 'worship',
  worshipping: 'worship',

  wrote: 'write',
  written: 'write',
  writeth: 'write',
  writing: 'write',

  // Common biblical irregular/regular plurals
  angels: 'angel',
  apostles: 'apostle',
  brethren: 'brother',
  brothers: 'brother',
  calves: 'calf',
  carcases: 'carcase',
  children: 'child',
  churches: 'church',
  cities: 'city',
  disciples: 'disciple',
  enemies: 'enemy',
  eyes: 'eye',
  fathers: 'father',
  feet: 'foot',
  gifts: 'gift',
  gods: 'god',
  hands: 'hand',
  hearts: 'heart',
  heavens: 'heaven',
  kings: 'king',
  kingdoms: 'kingdom',
  lords: 'lord',
  loaves: 'loaf',
  men: 'man',
  miracles: 'miracle',
  nations: 'nation',
  oxen: 'ox',
  parables: 'parable',
  prophets: 'prophet',
  saints: 'saint',
  scribes: 'scribe',
  scriptures: 'scripture',
  sheaves: 'sheaf',
  shepherds: 'shepherd',
  signs: 'sign',
  sons: 'son',
  souls: 'soul',
  spirits: 'spirit',
  staves: 'staff',
  teeth: 'tooth',
  temples: 'temple',
  thieves: 'thief',
  tongues: 'tongue',
  wives: 'wife',
  wolves: 'wolf',
  women: 'woman',
  words: 'word',
};

const KJV_CONCEPT_SYNONYMS: Record<string, string> = {
  charity: 'love',
  ghost: 'spirit',
  shew: 'show',
  shewed: 'show',
  sheweth: 'show',
  shewing: 'show',
  shewn: 'show',
  saviour: 'savior',
  neighbour: 'neighbor',
  neighbours: 'neighbor',
  honour: 'honor',
  honoured: 'honor',
  honoureth: 'honor',
  favour: 'favor',
  favoured: 'favor',
  labour: 'labor',
  laboured: 'labor',
  laboureth: 'labor',
  labours: 'labor',
  judgement: 'judgment',
};

const PROTECTED_WORDS = new Set([
  'jesus',
  'christ',
  'moses',
  'paul',
  'peter',
  'john',
  'james',
  'david',
  'abraham',
  'israel',
  'jerusalem',
  'galilee',
  'barnabas',
  'thomas',
  'judas',
  'silas',
  'titus',
  'timothy',
  'stephen',
  'pilate',
  'herod',
  'caesar',
  'jonas',
  'joses',
  'annas',
  'zered',
  'shared',
  'jared',
  'hareth',
  'zereth',
  'heled',
  'enos',
  'ammon',
  'amulek',
  'abinadi',
  'alma',
  'moroni',
  'mormon',
  'mosiah',
  'nephi',
  'lehi',
  'helaman',
  'ether',
  'zarahemla',
  'lachoneus',
  'morning',
  'evening',
  'beginning',
  'understanding',
  'offering',
  'offspring',
  'nothing',
  'something',
  'everything',
  'anything',
  'king',
  'ring',
  'sing',
  'bring',
  'thing',
  'wing',
  'spring',
  'righteous',
  'precious',
  'gracious',
  'glorious',
  'merciful',
  'faithful',
  'darkness',
  'witness',
  'goodness',
  'wicked',
  'hundred',
  'kindred',
  'hatred',
  'naked',
  'sacred',
  'united',
  'seed',
  'need',
  'feed',
  'reed',
  'deed',
  'exceed',
  'proceed',
  'creed',
  'speed',
  'indeed',
  'priest',
  'twentieth',
  'thirtieth',
  'fortieth',
  'fiftieth',
  'sixtieth',
  'seventieth',
  'eightieth',
  'ninetieth',
]);

/**
 * Resolves a normalized token to a readable canonical root when word-form
 * grouping and/or KJV concept unification are enabled.
 * Uses curated lemmas first, then safe vocabulary-verified suffix folding.
 */
export function resolveCanonicalWord(
  normalized: string,
  options: {
    groupWordForms: boolean;
    groupKjvConcepts: boolean;
    knownVocab?: ReadonlySet<string>;
  }
): string {
  let word = normalized;
  if (!word) return word;

  if (options.groupKjvConcepts) {
    const concept = KJV_CONCEPT_SYNONYMS[word];
    if (concept) word = concept;
  }

  if (!options.groupWordForms) {
    return word;
  }

  const curated = IRREGULAR_AND_CURATED_LEMMAS[word];
  if (curated) {
    return options.groupKjvConcepts ? (KJV_CONCEPT_SYNONYMS[curated] ?? curated) : curated;
  }

  if (PROTECTED_WORDS.has(word) || word.length < 4) {
    return word;
  }

  const known = options.knownVocab;
  if (!known) {
    return word;
  }

  const tryBase = (candidate: string): string | null => {
    if (candidate.length >= 3 && known.has(candidate)) {
      const resolved = IRREGULAR_AND_CURATED_LEMMAS[candidate] ?? candidate;
      return options.groupKjvConcepts
        ? (KJV_CONCEPT_SYNONYMS[resolved] ?? resolved)
        : resolved;
    }
    return null;
  };

  const tryStemVariants = (stem: string): string | null =>
    tryBase(stem) ??
    tryBase(`${stem}e`) ??
    (stem.length >= 4 && stem[stem.length - 1] === stem[stem.length - 2]
      ? tryBase(stem.slice(0, -1))
      : null);

  // Safe KJV archaic verb endings (-ieth/-iest -> -y, -eth/-est including doubled consonants)
  if ((word.endsWith('ieth') || word.endsWith('iest')) && word.length > 5) {
    const match = tryBase(`${word.slice(0, -4)}y`);
    if (match) return match;
  }
  if ((word.endsWith('eth') || word.endsWith('est')) && word.length > 5) {
    const match = tryStemVariants(word.slice(0, -3));
    if (match) return match;
  }

  // -ied / -ies -> -y (e.g., cried -> cry, mercies -> mercy)
  if ((word.endsWith('ied') || word.endsWith('ies')) && word.length > 4) {
    const match = tryBase(`${word.slice(0, -3)}y`);
    if (match) return match;
  }

  // -ed (e.g., healed -> heal, saved -> save, stopped -> stop)
  if (word.endsWith('ed') && word.length > 4) {
    const match = tryStemVariants(word.slice(0, -2));
    if (match) return match;
  }

  // -ing (e.g., healing -> heal, loving -> love, running -> run)
  if (word.endsWith('ing') && word.length > 5) {
    const match = tryStemVariants(word.slice(0, -3));
    if (match) return match;
  }

  // Safe plural -es / -s (never strip after s, u, i to protect jesus, righteous, this, darkness)
  if (word.endsWith('es') && word.length > 4 && /(sh|ch|x|z|s)es$/.test(word)) {
    const match = tryBase(word.slice(0, -2));
    if (match) return match;
  }

  if (
    word.endsWith('s') &&
    word.length > 4 &&
    !word.endsWith('ss') &&
    !word.endsWith('us') &&
    !word.endsWith('is') &&
    !word.endsWith('ous')
  ) {
    const match = tryBase(word.slice(0, -1));
    if (match) return match;
  }

  return word;
}
