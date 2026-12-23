import type { Customer, TransactionType } from '../types/ledger';

export interface VoiceMatchCandidate {
  customerId: string;
  name: string;
  score: number;
}

export interface VoiceDraft {
  rawText: string;
  amount: string;
  type: TransactionType;
  customerId: string | null;
  customerName: string;
  /** Top 3 fuzzy matches sorted descending by score */
  matches: VoiceMatchCandidate[];
  /** True when top match is clearly strong and unambiguous */
  hasStrongMatch: boolean;
  note: string;
}

const GUJARATI_DIGITS = '૦૧૨૩૪૫૬૭૮૯';
const DEVANAGARI_DIGITS = '०१२३४५६७८९';

export function normalizeDigits(text: string): string {
  return text
    .replace(/[૦-૯]/g, (d) => String(GUJARATI_DIGITS.indexOf(d)))
    .replace(/[०-९]/g, (d) => String(DEVANAGARI_DIGITS.indexOf(d)));
}

const RECEIVED_KEYWORDS = [
  'received',
  'receive',
  'got',
  'paid',
  'payment',
  'return',
  'returned',
  'mila',
  'mile',
  'milya',
  'malya',
  'malyu',
  'jama',
  'aaya',
  'aaye',
  'aavi',
  'wapas',
  'vapas',
  'pachha',
  'pacha',
  'મળ્યા',
  'મળ્યો',
  'મળ્યું',
  'મળી',
  'જમા',
  'પાછા',
  'मिले',
  'मिला',
  'जमा',
  'वापस',
  'आए',
  'मिळाले',
  'मिळाला',
  'परत'
];

const GAVE_KEYWORDS = [
  'gave',
  'give',
  'given',
  'udhaar',
  'udhar',
  'baki',
  'diya',
  'diye',
  'dile',
  'aapya',
  'aapyo',
  'આપ્યા',
  'ઉધાર',
  'બાકી',
  'दिए',
  'दिया',
  'उधार',
  'बाकी',
  'दिले',
  'दिला'
];

const HONORIFIC_WORDS = new Set([
  'bhai',
  'ben',
  'bhen',
  'behen',
  'bhabhi',
  'bhau',
  'kaka',
  'uncle',
  'ji',
  'sir',
  'madam',
  'saheb',
  'seth',
  'dada',
  'mama',
  'ભાઈ',
  'ભાઇ',
  'બેન',
  'બહેન',
  'ભાભી',
  'કાકા',
  'અંકલ',
  'જી',
  'સર',
  'મેડમ',
  'भाई',
  'बहन',
  'बेन',
  'भाभी',
  'काका',
  'अंकल',
  'जी',
  'सर',
  'मैडम',
  'भाऊ',
  'ताई'
]);

const STOP_WORDS = new Set([
  'rs',
  'inr',
  'rupees',
  'rupee',
  'rupya',
  'rupiya',
  'rupiye',
  'rupaye',
  'rupaya',
  'rupay',
  'rupa',
  'rp',
  'ko',
  'ne',
  'ni',
  'na',
  'thi',
  'se',
  'ka',
  'ke',
  'ki',
  'to',
  'from',
  'for',
  'by',
  'la',
  'cha',
  'che',
  'chi',
  'and',
  'rupiyaa',
  'રૂપિયા',
  'રૂપિયો',
  'રપિયા',
  'रुपये',
  'रुपया',
  'रुपए',
  'કો',
  'ને',
  'થી',
  'को',
  'ने',
  'से',
  'ला',
  'चा',
  'चे',
  'ची',
  ...HONORIFIC_WORDS,
  ...RECEIVED_KEYWORDS,
  ...GAVE_KEYWORDS
]);

// Spoken number words across English, Hindi/Hinglish, Gujarati, Marathi
const NUMBER_UNITS: Record<string, number> = {
  zero: 0, shunya: 0,
  one: 1, ek: 1, એક: 1, एक: 1,
  two: 2, be: 2, do: 2, don: 2, બે: 2, दो: 2, दोन: 2,
  // Phonetic mishearing of "baso" (200) -> "bus so" / "bas so"
  bus: 2, bas: 2,
  three: 3, tran: 3, teen: 3, tin: 3, ત્રણ: 3, तीन: 3,
  four: 4, char: 4, chaar: 4, ચાર: 4, चार: 4,
  five: 5, paanch: 5, panch: 5, paach: 5, pach: 5, પાંચ: 5, पांच: 5, पाँच: 5,
  six: 6, chha: 6, chhah: 6, chhe: 6, saha: 6, છ: 6, छह: 6, सहा: 6,
  seven: 7, saat: 7, sat: 7, સાત: 7, सात: 7,
  eight: 8, aath: 8, ath: 8, આઠ: 8, आठ: 8,
  nine: 9, nau: 9, nav: 9, નવ: 9, नौ: 9, नऊ: 9,
  ten: 10, das: 10, dus: 10, દસ: 10, दस: 10, दहा: 10,
  eleven: 11, agiyar: 11, gyarah: 11, અગિયાર: 11, ग्यारह: 11,
  twelve: 12, baar: 12, barah: 12, બાર: 12, बारह: 12,
  thirteen: 13, ter: 13, terah: 13, તેર: 13, तेरह: 13,
  fourteen: 14, chaud: 14, chaudah: 14, ચૌદ: 14, चौदह: 14,
  fifteen: 15, pandar: 15, pandrah: 15, પંદર: 15, पंद्रह: 15,
  sixteen: 16, sol: 16, solah: 16, સોળ: 16, सोलह: 16,
  seventeen: 17, satrah: 17, સત્તર: 17, सत्रह: 17,
  eighteen: 18, adhar: 18, atharah: 18, અઢાર: 18, अठारह: 18,
  nineteen: 19, ognis: 19, unnis: 19, ઓગણીસ: 19, उन्नीस: 19,
  twenty: 20, bees: 20, bis: 20, vis: 20, વીસ: 20, बीस: 20, वीस: 20,
  pachis: 25, pachchis: 25, પચીસ: 25, पच्चीस: 25,
  thirty: 30, tees: 30, tis: 30, tris: 30, ત્રીસ: 30, तीस: 30,
  forty: 40, chalis: 40, ચાલીસ: 40, चालीस: 40,
  fifty: 50, pachaas: 50, pachas: 50, પચાસ: 50, पचास: 50, पन्नास: 50,
  sixty: 60, saath: 60, sath: 60, સાઠ: 60, साठ: 60,
  seventy: 70, satter: 70, sittar: 70, sattar: 70, સિત્તેર: 70, सत्तर: 70,
  eighty: 80, assi: 80, ensi: 80, એંસી: 80, अस्सी: 80,
  ninety: 90, nabbe: 90, nevu: 90, નેવું: 90, नब्बे: 90,
  // Common compound words (Gujarati / Hindi)
  ekso: 100, એકસો: 100,
  savaso: 125, સવાસો: 125,
  dedhso: 150, dodhso: 150, દોઢસો: 150, ડેઢસો: 150,
  ponabaso: 175, પોણાબસો: 175,
  baso: 200, basso: 200, besso: 200, બસો: 200,
  savabaso: 225, સવાબસો: 225,
  adhiso: 250, અઢીસો: 250,
  ponatranaso: 275, પોણાત્રણસો: 275,
  transo: 300, ત્રણસો: 300,
  savatranso: 325, સવાત્રણસો: 325,
  sadatranaso: 350, સાડાત્રણસો: 350,
  ponacharso: 375, પોણાચારસો: 375,
  charso: 400, ચારસો: 400,
  savacharso: 425, સવાચારસો: 425,
  sadacharso: 450, સાડાચારસો: 450,
  ponapanchso: 475, પોણાપાંચસો: 475,
  panchso: 500, paanchso: 500, પાંચસો: 500,
  savapanchso: 525, સવાપાંચસો: 525,
  sadapanchso: 550, સાડાપાંચસો: 550,
  ponachhaso: 575, પોણાછસો: 575,
  chhaso: 600, chhasso: 600, છસો: 600, છસ્સો: 600,
  savachhaso: 625, સવાછસો: 625,
  sadachhaso: 650, સાડાછસો: 650,
  ponasatso: 675, પોણાસાતસો: 675,
  satso: 700, saatso: 700, સાતસો: 700,
  savasatso: 725, સવાસાતસો: 725,
  sadasatso: 750, સાડાસાતસો: 750,
  ponaathso: 775, પોણાઆઠસો: 775,
  athso: 800, aathso: 800, આઠસો: 800,
  savaaathso: 825, સવાઆઠસો: 825,
  sadaaathso: 850, સાડાઆઠસો: 850,
  ponanavso: 875, પોણાનવસો: 875,
  navso: 900, નવસો: 900,
  savannavso: 925, સવાંનવસો: 925,
  sadanavso: 950, સાડાનવસો: 950,
  ponahajar: 975, પોણાહજાર: 975
};

const SAADE_WORDS = new Set(['saade', 'sade', 'saada', 'sada', 'સાડા', 'સાડે', 'साढ़े', 'साडे']);
const DEDH_WORDS = new Set(['dedh', 'dodh', 'ડેઢ', 'દોઢ', 'डेढ़']);
const DHAI_WORDS = new Set(['dhai', 'adhi', 'અઢી', 'ढाई']);
const SAVA_WORDS = new Set(['sava', 'savaa', 'sawa', 'સવા', 'सवा']);
const PONA_WORDS = new Set(['pona', 'pauna', 'paune', 'pouna', 'પોણા', 'પોણે', 'पौना', 'पौने']);

const HUNDRED_WORDS = new Set(['hundred', 'sau', 'so', 'saw', 'sao', 'sow', 'સો', 'सौ', 'शंभर']);
const THOUSAND_WORDS = new Set([
  'thousand',
  'hazaar',
  'hajar',
  'hajaar',
  'hazar',
  'હજાર',
  'हजार',
  'हज़ार'
]);
const LAKH_WORDS = new Set(['lakh', 'laakh', 'lac', 'લાખ', 'लाख']);

function isMultiplierWord(token: string): boolean {
  return HUNDRED_WORDS.has(token) || THOUSAND_WORDS.has(token) || LAKH_WORDS.has(token);
}

function isNumberTokenAt(tokens: string[], idx: number): boolean {
  const t = tokens[idx];
  // Only treat "bus" / "bas" as 2 when followed by a multiplier like "so" / "sau" / "hazaar"
  if (t === 'bus' || t === 'bas') {
    const next = tokens[idx + 1];
    return Boolean(next && isMultiplierWord(next));
  }
  return (
    t in NUMBER_UNITS ||
    SAADE_WORDS.has(t) ||
    DEDH_WORDS.has(t) ||
    DHAI_WORDS.has(t) ||
    SAVA_WORDS.has(t) ||
    PONA_WORDS.has(t) ||
    isMultiplierWord(t)
  );
}

/**
 * Extracts spoken number words (e.g. "bus so" -> 200, "saade teen sau" -> 350,
 * "paanch sau" -> 500, "sau" -> 100) and returns remaining non-number tokens.
 */
function extractSpokenAmount(tokens: string[]): { amount: string; remainingTokens: string[] } {
  let startIdx = -1;
  let endIdx = -1;

  for (let i = 0; i < tokens.length; i++) {
    if (isNumberTokenAt(tokens, i)) {
      if (startIdx === -1) startIdx = i;
      endIdx = i;
    } else if (startIdx !== -1) {
      break;
    }
  }

  if (startIdx === -1) {
    return { amount: '', remainingTokens: tokens };
  }

  const numTokens = tokens.slice(startIdx, endIdx + 1);
  let total = 0;
  let current = 0;

  for (let i = 0; i < numTokens.length; i++) {
    const t = numTokens[i];

    if (SAADE_WORDS.has(t)) {
      const next = numTokens[i + 1];
      if (next && next in NUMBER_UNITS) {
        const base = NUMBER_UNITS[next];
        current += base + (base >= 100 ? 50 : 0.5);
        i++;
      } else if (next && isMultiplierWord(next)) {
        current += 1.5;
      } else {
        current += 0.5;
      }
    } else if (DEDH_WORDS.has(t)) {
      current += 1.5;
    } else if (DHAI_WORDS.has(t)) {
      current += 2.5;
    } else if (SAVA_WORDS.has(t)) {
      const next = numTokens[i + 1];
      if (next && next in NUMBER_UNITS) {
        const base = NUMBER_UNITS[next];
        current += base + (base >= 100 ? 25 : 0.25);
        i++;
      } else {
        current += 1.25;
      }
    } else if (PONA_WORDS.has(t)) {
      const next = numTokens[i + 1];
      if (next && next in NUMBER_UNITS) {
        const base = NUMBER_UNITS[next];
        current += base - (base >= 100 ? 25 : 0.25);
        i++;
      } else {
        current += 0.75;
      }
    } else if (t in NUMBER_UNITS) {
      current += NUMBER_UNITS[t];
    } else if (HUNDRED_WORDS.has(t)) {
      current = (current === 0 ? 1 : current) * 100;
    } else if (THOUSAND_WORDS.has(t)) {
      total += (current === 0 ? 1 : current) * 1000;
      current = 0;
    } else if (LAKH_WORDS.has(t)) {
      total += (current === 0 ? 1 : current) * 100000;
      current = 0;
    }
  }

  total += current;
  if (total <= 0) {
    return { amount: '', remainingTokens: tokens };
  }

  const rounded = Math.round(total * 100) / 100;
  const remainingTokens = [...tokens.slice(0, startIdx), ...tokens.slice(endIdx + 1)];
  return { amount: String(rounded), remainingTokens };
}

function stripHonorificSuffix(token: string): string {
  const suffixes = [
    'bhai',
    'bhen',
    'behen',
    'ben',
    'bhabhi',
    'bhau',
    'kaka',
    'uncle',
    'madam',
    'sir',
    'ji',
    'ભાઈ',
    'ભાઇ',
    'બહેન',
    'બેન',
    'ભાભી',
    'કાકા',
    'જી',
    'भाई',
    'बहन',
    'बेन',
    'भाभी',
    'काका',
    'जी',
    'भाऊ'
  ];
  for (const s of suffixes) {
    if (token.length > s.length + 1 && token.endsWith(s)) {
      return token.slice(0, -s.length);
    }
  }
  return token;
}

function normalizeText(str: string): string {
  return str
    .toLowerCase()
    .replace(/[₹,._\-/|!?'"()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanCustomerTokens(tokens: string[]): string[] {
  return tokens
    .map((t) => stripHonorificSuffix(t))
    .filter((t) => t.length > 0 && !STOP_WORDS.has(t) && !HONORIFIC_WORDS.has(t));
}

// Indic consonant/vowel skeleton mapping for transliteration-tolerant matching
const INDIC_TO_LATIN: Record<string, string> = {
  // Gujarati
  અ: 'a', આ: 'a', ઇ: 'i', ઈ: 'i', ઉ: 'u', ઊ: 'u', એ: 'e', ઐ: 'ai', ઓ: 'o', ઔ: 'au',
  'ા': 'a', 'િ': 'i', 'ી': 'i', 'ુ': 'u', 'ૂ': 'u', 'ે': 'e', 'ૈ': 'ai', 'ો': 'o', 'ૌ': 'au', 'ં': 'n', '્': '',
  ક: 'k', ખ: 'k', ગ: 'g', ઘ: 'g', ચ: 'ch', છ: 'ch', જ: 'j', ઝ: 'j',
  ટ: 't', ઠ: 't', ડ: 'd', ઢ: 'd', ણ: 'n', ત: 't', થ: 't', દ: 'd', ધ: 'd', ન: 'n',
  પ: 'p', ફ: 'f', બ: 'b', ભ: 'b', મ: 'm', ય: 'y', ર: 'r', લ: 'l', ળ: 'l', વ: 'v',
  શ: 's', ષ: 's', સ: 's', હ: 'h',
  // Devanagari
  अ: 'a', आ: 'a', इ: 'i', ई: 'i', उ: 'u', ऊ: 'u', ए: 'e', ऐ: 'ai', ओ: 'o', औ: 'au',
  'ा': 'a', 'ि': 'i', 'ी': 'i', 'ु': 'u', 'ू': 'u', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au', 'ं': 'n', '्': '',
  क: 'k', ख: 'k', ग: 'g', घ: 'g', च: 'ch', छ: 'ch', ज: 'j', झ: 'j',
  ट: 't', ठ: 't', ड: 'd', ढ: 'd', ण: 'n', त: 't', थ: 't', द: 'd', ध: 'd', न: 'n',
  प: 'p', फ: 'f', ब: 'b', भ: 'b', म: 'm', य: 'y', र: 'r', ल: 'l', ळ: 'l', व: 'v',
  श: 's', ष: 's', स: 's', ह: 'h'
};

/**
 * Converts Indic scripts & English phonetic spellings into a simplified comparable key
 * (e.g. "રમેશ" -> "rams", "Ramesh" -> "rms", "Geeta" -> "gt", "ગીતા" -> "gt").
 */
export function toPhoneticKey(input: string): string {
  let out = '';
  for (const ch of input.toLowerCase()) {
    if (ch in INDIC_TO_LATIN) {
      out += INDIC_TO_LATIN[ch];
    } else if (/[a-z0-9 ]/.test(ch)) {
      out += ch;
    }
  }
  return out
    .replace(/ph/g, 'f')
    .replace(/sh/g, 's')
    .replace(/([kgtdpb])h/g, '$1')
    .replace(/ee/g, 'i')
    .replace(/oo/g, 'u')
    .replace(/aa/g, 'a')
    .replace(/w/g, 'v')
    .replace(/(.)\1+/g, '$1')
    // Drop short medial vowels after first char for Indic/Roman consonant alignment
    .split(' ')
    .map((word) =>
      word.length > 2 ? word[0] + word.slice(1).replace(/[aeiou]/g, '') : word
    )
    .join(' ')
    .trim();
}

function levenshteinSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const m = a.length;
  const n = b.length;
  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j);

  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return 1 - dp[n] / Math.max(m, n);
}

function trigramSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (a.includes(b) || b.includes(a)) return 0.88;
  const padded = (s: string) => `  ${s} `;
  const trigrams = (s: string) => {
    const p = padded(s);
    const set = new Set<string>();
    for (let i = 0; i <= p.length - 3; i++) {
      set.add(p.slice(i, i + 3));
    }
    return set;
  };
  const setA = trigrams(a);
  const setB = trigrams(b);
  let hits = 0;
  for (const tg of setA) {
    if (setB.has(tg)) hits++;
  }
  return (2 * hits) / (setA.size + setB.size);
}

function scoreNameMatch(queryTokens: string[], customerName: string): number {
  const custTokens = cleanCustomerTokens(normalizeText(customerName).split(' '));
  if (custTokens.length === 0 || queryTokens.length === 0) return 0;

  const qRaw = queryTokens.join(' ');
  const cRaw = custTokens.join(' ');
  const qPhon = toPhoneticKey(qRaw);
  const cPhon = toPhoneticKey(cRaw);

  let best = Math.max(
    levenshteinSimilarity(qRaw, cRaw),
    trigramSimilarity(qRaw, cRaw),
    levenshteinSimilarity(qPhon, cPhon) * 0.96,
    trigramSimilarity(qPhon, cPhon) * 0.96
  );

  // Also compare individual tokens (handles "Ramesh" matching "રમેશ ભાઈ (Ramesh Bhai)")
  for (const qt of queryTokens) {
    if (qt.length < 2) continue;
    const qtPhon = toPhoneticKey(qt);
    for (const ct of custTokens) {
      const ctPhon = toPhoneticKey(ct);
      const tokenScore = Math.max(
        levenshteinSimilarity(qt, ct),
        trigramSimilarity(qt, ct),
        levenshteinSimilarity(qtPhon, ctPhon) * 0.95
      );
      best = Math.max(best, tokenScore * 0.96);
    }
  }

  return Math.round(best * 1000) / 1000;
}

export function parseVoiceTranscript(transcript: string, customers: Customer[]): VoiceDraft {
  const normalized = normalizeDigits(transcript).trim();
  const lower = normalized.toLowerCase();

  // Detect transaction type: default to "gave", switch to "received" on matching keywords
  let type: TransactionType = 'gave';
  if (RECEIVED_KEYWORDS.some((kw) => lower.includes(kw))) {
    type = 'received';
  } else if (GAVE_KEYWORDS.some((kw) => lower.includes(kw))) {
    type = 'gave';
  }

  // 1. Try numeric digits first (supports e.g. "1200", "1,500", "500")
  const amountMatch = normalized.match(/(?:₹|rs\.?|inr)?\s*(\d[\d,]*(?:\.\d{1,2})?)/i);
  let amount = amountMatch ? amountMatch[1].replace(/,/g, '') : '';
  let numericFractionalPrefix = '';
  if (amountMatch) {
    const precedingTokens = normalizeText(normalized.slice(0, amountMatch.index))
      .split(' ')
      .filter(Boolean);
    const prefix = precedingTokens[precedingTokens.length - 1];
    if (prefix && (SAVA_WORDS.has(prefix) || PONA_WORDS.has(prefix))) {
      const base = Number(amount);
      const quarterUnit = base >= 100000 ? 100000 : base >= 1000 ? 1000 : base >= 100 ? 100 : 1;
      const adjustment = quarterUnit / 4;
      const adjusted = SAVA_WORDS.has(prefix) ? base + adjustment : base - adjustment;
      amount = String(Math.round(adjusted * 100) / 100);
      numericFractionalPrefix = prefix;
    }
  }

  const withoutDigits = amountMatch ? normalized.replace(amountMatch[0], ' ') : normalized;
  let rawTokens = normalizeText(withoutDigits)
    .split(' ')
    .filter((t) => t.length > 0);
  if (numericFractionalPrefix) {
    const prefixIndex = rawTokens.lastIndexOf(numericFractionalPrefix);
    if (prefixIndex !== -1) rawTokens.splice(prefixIndex, 1);
  }

  // 2. If no digits found, parse spoken number words (including "bus so" -> 200, "saade teen sau" -> 350, "sau" -> 100)
  if (!amount) {
    const spoken = extractSpokenAmount(rawTokens);
    amount = spoken.amount;
    rawTokens = spoken.remainingTokens;
  }

  const tokens = cleanCustomerTokens(rawTokens);
  const candidateName = tokens.join(' ').trim();

  const scored: VoiceMatchCandidate[] = [];
  if (tokens.length > 0) {
    for (const c of customers) {
      const score = scoreNameMatch(tokens, c.name);
      if (score >= 0.58) {
        scored.push({ customerId: c.id, name: c.name, score });
      }
    }
    scored.sort((a, b) => b.score - a.score);
  }

  const top3 = scored.slice(0, 3);
  const top = top3[0];
  const second = top3[1];
  const hasStrongMatch = Boolean(
    top && (top.score >= 0.78 && (!second || top.score - second.score >= 0.12))
  );

  return {
    rawText: transcript,
    amount,
    type,
    customerId: top ? top.customerId : null,
    customerName: top
      ? top.name
      : candidateName
        ? candidateName
            .split(' ')
            .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
            .join(' ')
        : '',
    matches: top3,
    hasStrongMatch,
    note: ''
  };
}

/**
 * Builds an initial prompt for an offline Whisper STT adapter containing
 * the shop's customer names and sample Udhaar Khata phrases.
 */
export function buildWhisperInitialPrompt(customers: Customer[]): string {
  const names = customers
    .slice(0, 30)
    .map((c) => c.name.trim())
    .filter(Boolean);
  const samples = [
    'Ramesh bhai 500 rupees udhaar',
    'Suresh bhai 200 rupiya mila',
    'Geeta ben 1200 diya'
  ];
  return [...names, ...samples].join(', ');
}
