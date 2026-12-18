import type { TFunction } from 'i18next';
import type { AppLanguage } from '../i18n';
import type { TransactionType } from '../types/ledger';
import { formatINR } from '../utils/format';

// Readable vowel-preserving Indic -> Latin transliteration for English fallback TTS
const CONSONANTS: Record<string, string> = {
  // Gujarati
  ક: 'k', ખ: 'kh', ગ: 'g', ઘ: 'gh', ચ: 'ch', છ: 'chh', જ: 'j', ઝ: 'jh',
  ટ: 't', ઠ: 'th', ડ: 'd', ઢ: 'dh', ણ: 'n', ત: 't', થ: 'th', દ: 'd', ધ: 'dh', ન: 'n',
  પ: 'p', ફ: 'ph', બ: 'b', ભ: 'bh', મ: 'm', ય: 'y', ર: 'r', લ: 'l', ળ: 'l', વ: 'v',
  શ: 'sh', ષ: 'sh', સ: 's', હ: 'h',
  // Devanagari
  क: 'k', ख: 'kh', ग: 'g', घ: 'gh', च: 'ch', छ: 'chh', ज: 'j', झ: 'jh',
  ट: 't', ठ: 'th', ड: 'd', ढ: 'dh', ण: 'n', त: 't', थ: 'th', द: 'd', ध: 'dh', न: 'n',
  प: 'p', फ: 'ph', ब: 'b', भ: 'bh', म: 'm', य: 'y', र: 'r', ल: 'l', ळ: 'l', व: 'v',
  श: 'sh', ष: 'sh', स: 's', ह: 'h'
};

const INDEP_VOWELS: Record<string, string> = {
  અ: 'a', આ: 'aa', ઇ: 'i', ઈ: 'ee', ઉ: 'u', ઊ: 'oo', એ: 'e', ઐ: 'ai', ઓ: 'o', ઔ: 'au',
  अ: 'a', आ: 'aa', इ: 'i', ई: 'ee', उ: 'u', ऊ: 'oo', ए: 'e', ऐ: 'ai', ओ: 'o', औ: 'au'
};

const MATRAS: Record<string, string> = {
  'ા': 'a', 'િ': 'i', 'ી': 'ee', 'ુ': 'u', 'ૂ': 'oo', 'ે': 'e', 'ૈ': 'ai', 'ો': 'o', 'ૌ': 'au',
  'ा': 'a', 'ि': 'i', 'ी': 'ee', 'ु': 'u', 'ू': 'oo', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au',
  'ં': 'n', 'ं': 'n'
};

const VIRAMA = new Set(['્', '्']);

/**
 * Transliterates Gujarati / Devanagari text into readable Latin characters
 * for English TTS fallback when no Indic voice is installed.
 */
export function transliterateToLatin(input: string): string {
  const chars = Array.from(input);
  let out = '';

  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (ch in CONSONANTS) {
      out += CONSONANTS[ch];
      const next = chars[i + 1];
      if (next && VIRAMA.has(next)) {
        i++; // suppress inherent 'a'
      } else if (next && next in MATRAS) {
        out += MATRAS[next];
        i++;
      } else if (next && next !== ' ' && !(next in CONSONANTS && i + 2 >= chars.length)) {
        out += 'a';
      }
    } else if (ch in INDEP_VOWELS) {
      out += INDEP_VOWELS[ch];
    } else if (ch in MATRAS) {
      out += MATRAS[ch];
    } else if (!VIRAMA.has(ch)) {
      out += ch;
    }
  }

  return out.replace(/\s+/g, ' ').trim();
}

export function formatPlainSpokenAmount(amount: number): string {
  const rounded = Math.round(Math.abs(amount) * 100) / 100;
  return String(rounded);
}

export interface BuildConfirmationInput {
  type: TransactionType;
  amount: number;
  customerName: string;
  updatedPending: number;
  includeBalance: boolean;
  t: TFunction;
  /** When true (device lacks native Indic voice), speaks selected language phonetically in Latin script */
  usePhoneticFallback?: boolean;
  /** When true, forces English template + transliterated name */
  useEnglishFallback?: boolean;
}

export function buildSpokenConfirmationText({
  type,
  amount,
  customerName,
  updatedPending,
  includeBalance,
  t,
  usePhoneticFallback = false,
  useEnglishFallback = false
}: BuildConfirmationInput): string {
  const plainAmount = formatPlainSpokenAmount(amount);
  const plainPending = formatPlainSpokenAmount(updatedPending);

  if (useEnglishFallback) {
    const latinName = transliterateToLatin(customerName) || customerName;
    const base =
      type === 'gave'
        ? `${plainAmount} rupees added to ${latinName}'s khata successfully`
        : `${plainAmount} rupees received from ${latinName} successfully`;

    if (!includeBalance) return base;
    if (updatedPending > 0) {
      return `${base}. Total pending is ${plainPending} rupees`;
    }
    return `${base}. Account is settled`;
  }

  if (usePhoneticFallback) {
    const latinName = transliterateToLatin(customerName) || customerName;
    const base =
      type === 'gave'
        ? t('tts.gavePhonetic', { amount: plainAmount, name: latinName })
        : t('tts.receivedPhonetic', { amount: plainAmount, name: latinName });

    if (!includeBalance) return base;
    if (updatedPending > 0) {
      return `${base}. ${t('tts.pendingPhonetic', { amount: plainPending })}`;
    }
    return `${base}. ${t('tts.settledPhonetic')}`;
  }

  const base =
    type === 'gave'
      ? t('tts.gaveMessage', { amount: plainAmount, name: customerName })
      : t('tts.receivedMessage', { amount: plainAmount, name: customerName });

  if (!includeBalance) return base;

  if (updatedPending > 0) {
    return `${base}. ${t('tts.pendingSuffix', { amount: plainPending })}`;
  }
  return `${base}. ${t('tts.settledSuffix')}`;
}

export function buildVisualSaveToast(
  type: TransactionType,
  amount: number,
  customerName: string,
  t: TFunction
): string {
  const formatted = formatINR(amount).replace('₹', '');
  return type === 'gave'
    ? t('tts.toastGave', { amount: formatted, name: customerName })
    : t('tts.toastReceived', { amount: formatted, name: customerName });
}

export function getLanguageDisplayName(lang: AppLanguage): string {
  switch (lang) {
    case 'gu':
      return 'Gujarati';
    case 'hi':
      return 'Hindi';
    case 'mr':
      return 'Marathi';
    default:
      return 'English';
  }
}
