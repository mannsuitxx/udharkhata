import i18next from 'i18next';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import en from '../../i18n/locales/en.json';
import gu from '../../i18n/locales/gu.json';
import hi from '../../i18n/locales/hi.json';
import mr from '../../i18n/locales/mr.json';
import {
  buildSpokenConfirmationText,
  buildVisualSaveToast,
  transliterateToLatin
} from '../confirmation';
import { selectVoiceForLanguage, speakWithVoiceSelection } from '../speak';

const i18nInstance = i18next.createInstance();

beforeAll(async () => {
  await i18nInstance.init({
    resources: {
      gu: { translation: gu },
      hi: { translation: hi },
      en: { translation: en },
      mr: { translation: mr }
    },
    lng: 'gu',
    interpolation: { escapeValue: false }
  });
});

describe('buildSpokenConfirmationText', () => {
  it('builds gave & received confirmations in all 4 languages without commas or ₹', () => {
    const langs = ['gu', 'hi', 'en', 'mr'] as const;
    for (const lng of langs) {
      const t = i18nInstance.getFixedT(lng);

      const gaveText = buildSpokenConfirmationText({
        type: 'gave',
        amount: 1500,
        customerName: 'Ramesh Bhai',
        updatedPending: 2500,
        includeBalance: true,
        t
      });
      expect(gaveText).toContain('1500');
      expect(gaveText).toContain('2500');
      expect(gaveText).toContain('Ramesh Bhai');
      expect(gaveText).not.toContain('₹');
      expect(gaveText).not.toContain('1,500');

      const recText = buildSpokenConfirmationText({
        type: 'received',
        amount: 1000,
        customerName: 'Geeta Ben',
        updatedPending: 0,
        includeBalance: false,
        t
      });
      expect(recText).toContain('1000');
      expect(recText).toContain('Geeta Ben');
      expect(recText).not.toContain('₹');
    }
  });

  it('preserves names with special characters cleanly without escaping', () => {
    const t = i18nInstance.getFixedT('en');
    const names = ["O'Connor & Sons", 'Patel Kirana #2', 'રમેશ-ભાઈ (Shop 4)'];

    for (const name of names) {
      const msg = buildSpokenConfirmationText({
        type: 'gave',
        amount: 500,
        customerName: name,
        updatedPending: 500,
        includeBalance: false,
        t
      });
      expect(msg).toBe(`500 rupees added to ${name}'s khata successfully`);
    }
  });

  it('builds phonetic Gujarati/Hindi/Marathi text when device lacks a native Indic voice', () => {
    const guT = i18nInstance.getFixedT('gu');
    const guMsg = buildSpokenConfirmationText({
      type: 'gave',
      amount: 500,
      customerName: 'રમેશ ભાઈ',
      updatedPending: 1500,
      includeBalance: true,
      t: guT,
      usePhoneticFallback: true
    });
    expect(guMsg).toContain('naa khaataa maa 500 rupiyaa umeraayaa');
    expect(guMsg).toContain('Kul baakee 1500 rupiyaa chhe');
    expect(guMsg).not.toContain('ર');

    const hiT = i18nInstance.getFixedT('hi');
    const hiMsg = buildSpokenConfirmationText({
      type: 'received',
      amount: 200,
      customerName: 'गीता',
      updatedPending: 0,
      includeBalance: true,
      t: hiT,
      usePhoneticFallback: true
    });
    expect(hiMsg).toContain('200 rupaye mile');
    expect(hiMsg).toContain('Hisaab poora ho gaya hai');
  });

  it('uses English template with transliterated Indic name when falling back to English voice', () => {
    const t = i18nInstance.getFixedT('gu');
    const msg = buildSpokenConfirmationText({
      type: 'received',
      amount: 500,
      customerName: 'રમેશ ભાઈ',
      updatedPending: 1200,
      includeBalance: true,
      t,
      useEnglishFallback: true
    });
    expect(msg).toMatch(/500 rupees received from .* successfully\. Total pending is 1200 rupees/);
    expect(msg).not.toContain('ર');
  });

  it('transliterates Gujarati and Devanagari names legibly', () => {
    expect(transliterateToLatin('રમેશ').toLowerCase()).toBe('ramesh');
    expect(transliterateToLatin('गीता').toLowerCase()).toBe('geeta');
  });

  it('builds formatted visual toast with ₹ symbol', () => {
    const t = i18nInstance.getFixedT('en');
    expect(buildVisualSaveToast('gave', 1500, 'Ramesh Bhai', t)).toBe(
      'Added ₹1,500 to Ramesh Bhai'
    );
    expect(buildVisualSaveToast('received', 500, 'Ramesh Bhai', t)).toBe(
      'Received ₹500 from Ramesh Bhai'
    );
  });
});

describe('selectVoiceForLanguage', () => {
  const mkVoice = (lang: string, localService = true, name = lang): SpeechSynthesisVoice =>
    ({ lang, name, default: false, localService, voiceURI: name }) as SpeechSynthesisVoice;

  it('matches exact BCP-47, then language family, then Hindi/English fallback, preferring local voices', () => {
    const voices = [mkVoice('en-US', false, 'Google US'), mkVoice('en-US', true, 'Local US'), mkVoice('hi-IN', true, 'Local HI')];
    expect(selectVoiceForLanguage('hi', voices).tier).toBe('exact');
    const enSel = selectVoiceForLanguage('en', voices);
    expect(enSel.tier).toBe('family');
    expect(enSel.voice?.name).toBe('Local US');
    expect(selectVoiceForLanguage('gu', voices).tier).toBe('fallback');
    expect(selectVoiceForLanguage('gu', voices).lang).toBe('hi-IN');
    expect(selectVoiceForLanguage('gu', [mkVoice('gu_IN', false, 'Android GU')]).tier).toBe('exact');
    expect(selectVoiceForLanguage('gu', []).tier).toBe('none');
  });
});

describe('speakWithVoiceSelection', () => {
  it('calls onEnd when the speech utterance finishes', async () => {
    class MockUtterance {
      lang = '';
      voice: SpeechSynthesisVoice | null = null;
      rate = 1;
      volume = 1;
      onerror: ((event: SpeechSynthesisErrorEvent) => void) | null = null;
      onend: ((event: SpeechSynthesisEvent) => void) | null = null;

      constructor(readonly text: string) {}
    }

    const utterances: MockUtterance[] = [];
    const speechSynthesis = {
      paused: false,
      speaking: false,
      pending: false,
      getVoices: () => [
        {
          lang: 'en-US',
          name: 'Local English',
          default: true,
          localService: true,
          voiceURI: 'local-en'
        } as SpeechSynthesisVoice
      ],
      speak: (utterance: MockUtterance) => utterances.push(utterance),
      cancel: () => {},
      resume: () => {}
    };
    const onEnd = vi.fn();

    vi.stubGlobal('window', { speechSynthesis });
    vi.stubGlobal('SpeechSynthesisUtterance', MockUtterance);

    try {
      await speakWithVoiceSelection('en', () => 'Entry saved', { onEnd });
      expect(utterances).toHaveLength(1);
      utterances[0].onend?.({} as SpeechSynthesisEvent);
      expect(onEnd).toHaveBeenCalledOnce();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

it('rebuilds a Gujarati received message for a local voice after native speech fails', async () => {
  class Utterance {
    lang = '';
    onerror?: (e: { error: string }) => void;
    constructor(readonly text: string) {}
  }
  const calls: Utterance[] = [];
  const synth = {
    getVoices: () => [
      { lang: 'gu-IN', name: 'Gujarati', localService: false },
      { lang: 'en-IN', name: 'English', localService: true }
    ],
    speak: (u: Utterance) => calls.push(u)
  };
  vi.stubGlobal('window', { speechSynthesis: synth });
  vi.stubGlobal('SpeechSynthesisUtterance', Utterance);
  const warning = vi.spyOn(console,'warn').mockImplementation(() => {});
  try {
    const onError = vi.fn();
    await speakWithVoiceSelection('gu', sel => buildSpokenConfirmationText({
      type: 'received', amount: 40, customerName: 'રમેશ', updatedPending: 0,
      includeBalance: false, t: i18nInstance.getFixedT('gu'),
      usePhoneticFallback: sel.tier === 'fallback'
    }), { onError });
    expect(calls[0].text).toContain('મળ્યા');
    calls[0].onerror?.({ error: 'network' });
    expect(calls[1].lang).toBe('en-IN');
    expect(calls[1].text).toContain('40 rupiyaa malyaa');
    calls[1].onerror?.({ error: 'audio-busy' });
    expect(onError).toHaveBeenCalledOnce();
  } finally {
    warning.mockRestore();
    vi.unstubAllGlobals();
  }
});
