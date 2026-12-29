import { getSpeechLang, type AppLanguage } from '../i18n';

export interface SpeakOptions {
  rate?: number;
  volume?: number;
  onError?: (reason: string) => void;
  onEnd?: () => void;
}

export type VoiceMatchTier = 'exact' | 'family' | 'fallback' | 'none';

export interface VoiceSelection {
  voice: SpeechSynthesisVoice | null;
  tier: VoiceMatchTier;
  lang: string;
}

export function isSpeechSynthesisSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof SpeechSynthesisUtterance !== 'undefined'
  );
}

let cachedVoices: SpeechSynthesisVoice[] = [];

function refreshCachedVoices(): SpeechSynthesisVoice[] {
  if (!isSpeechSynthesisSupported()) return [];
  const voices = window.speechSynthesis.getVoices();
  if (voices.length > 0) {
    cachedVoices = voices;
  }
  return cachedVoices;
}

// Preload voices immediately so Save/Test Voice handlers can speak synchronously
if (isSpeechSynthesisSupported()) {
  refreshCachedVoices();
  window.speechSynthesis.addEventListener?.('voiceschanged', () => {
    refreshCachedVoices();
  });
}

export function getLoadedVoices(): SpeechSynthesisVoice[] {
  return refreshCachedVoices();
}

/**
 * Waits for browser speechSynthesis voices to populate (listening for `voiceschanged`
 * with a 1500 ms timeout). Returns immediately if voices are already loaded.
 */
export function waitForVoices(timeoutMs = 1500): Promise<SpeechSynthesisVoice[]> {
  if (!isSpeechSynthesisSupported()) {
    return Promise.resolve([]);
  }

  const existing = refreshCachedVoices();
  if (existing.length > 0) {
    return Promise.resolve(existing);
  }

  return new Promise((resolve) => {
    const synth = window.speechSynthesis;
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      synth.removeEventListener?.('voiceschanged', onVoicesChanged);
      resolve(refreshCachedVoices());
    };

    const onVoicesChanged = () => {
      if (synth.getVoices().length > 0) {
        window.clearTimeout(timer);
        finish();
      }
    };

    const timer = window.setTimeout(finish, timeoutMs);
    synth.addEventListener?.('voiceschanged', onVoicesChanged);
  });
}

function pickBest(matches: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  if (matches.length === 0) return null;
  // Prefer local OS voices first (remote Google voices fail offline or hang on some platforms)
  return matches.find((v) => v.localService) ?? matches[0];
}

export function selectVoiceForLanguage(
  langCode: AppLanguage,
  voices: SpeechSynthesisVoice[]
): VoiceSelection {
  const targetBcp = getSpeechLang(langCode);
  const targetLower = targetBcp.toLowerCase();
  const baseLang = langCode.toLowerCase();
  const normLang = (l: string) => l.replace('_', '-').toLowerCase();

  // 1. Exact BCP-47 match (e.g. gu-IN or gu_IN)
  const exact = pickBest(voices.filter((v) => normLang(v.lang) === targetLower));
  if (exact) {
    return { voice: exact, tier: 'exact', lang: exact.lang };
  }

  // 2. Same language family (e.g. gu, en-US, hi)
  const family = pickBest(
    voices.filter((v) => {
      const vl = normLang(v.lang);
      return vl === baseLang || vl.startsWith(`${baseLang}-`);
    })
  );
  if (family) {
    return { voice: family, tier: 'family', lang: family.lang };
  }

  // 3. Fallback to Hindi or English voice
  const hindiFallback = pickBest(
    voices.filter((v) => {
      const vl = normLang(v.lang);
      return vl === 'hi-in' || vl === 'hi' || vl.startsWith('hi-');
    })
  );
  if (hindiFallback) {
    return { voice: hindiFallback, tier: 'fallback', lang: hindiFallback.lang };
  }

  const englishFallback = pickBest(
    voices.filter((v) => {
      const vl = normLang(v.lang);
      return vl === 'en-in' || vl === 'en' || vl.startsWith('en-');
    })
  );
  if (englishFallback) {
    return { voice: englishFallback, tier: 'fallback', lang: englishFallback.lang };
  }

  // 4. Last-resort default voice if any exists
  const anyDefault = voices.find((v) => v.default) ?? voices[0] ?? null;
  if (anyDefault) {
    return { voice: anyDefault, tier: 'fallback', lang: anyDefault.lang };
  }

  return { voice: null, tier: 'none', lang: targetBcp };
}

export async function checkLanguageVoiceInstalled(langCode: AppLanguage): Promise<boolean> {
  const voices = await waitForVoices(1500);
  if (voices.length === 0) return false;
  const sel = selectVoiceForLanguage(langCode, voices);
  return sel.tier === 'exact' || sel.tier === 'family';
}

function dispatchUtterance(
  text: string,
  langCode: AppLanguage,
  voices: SpeechSynthesisVoice[],
  rate: number,
  volume: number,
  options: Pick<SpeakOptions, 'onError' | 'onEnd'> = {},
  rebuild?: (selection:VoiceSelection)=>string
): VoiceMatchTier {
  const synth = window.speechSynthesis;
  const selection = selectVoiceForLanguage(langCode, voices);

  const speakWith = (voice: SpeechSynthesisVoice | null, lang: string, allowRetry: boolean) => {
    const spoken=!allowRetry && rebuild && voice ? rebuild(selectVoiceForLanguage(langCode,[voice])) : text;
    const utterance = new SpeechSynthesisUtterance(spoken);
    utterance.lang = lang;
    if (voice) {
      utterance.voice = voice;
    }
    utterance.rate = Math.min(1.5, Math.max(0.5, rate));
    utterance.volume = Math.min(1, Math.max(0, volume));

    utterance.onerror = (ev) => {
      console.warn('[TTS] SpeechSynthesis error:', ev.error, { lang, voice: voice?.name });
      // If a remote/selected voice fails, retry once with default OS voice
      if (allowRetry && !['canceled','interrupted'].includes(ev.error)) {
        const localFallback = selectVoiceForLanguage(langCode, voices.filter(v => v.localService && v !== voice)).voice;
        if (localFallback && localFallback !== voice) {
          speakWith(localFallback, localFallback.lang, false);
          return;
        }
      }
      options.onError?.(ev.error || 'synthesis-failed');
    };
    utterance.onend = () => options.onEnd?.();

    // Unstick paused Chromium speechSynthesis queues before speaking
    if (synth.paused) {
      synth.resume();
    }
    synth.speak(utterance);
  };

  const runSpeak = () => {
    speakWith(selection.voice, selection.voice ? selection.lang : getSpeechLang(langCode), true);
  };

  // Only cancel if something is actively speaking/queued; give Chromium 40ms to flush cancel()
  if (synth.speaking || synth.pending) {
    synth.cancel();
    window.setTimeout(runSpeak, 40);
  } else {
    runSpeak();
  }

  return selection.voice ? selection.tier : 'none';
}

/**
 * Resolves voices first (synchronously if loaded, or via 1.5s voiceschanged wait),
 * calls `buildText(selection)` so native vs phonetic fallback text is chosen accurately,
 * and speaks the utterance.
 */
export function speakWithVoiceSelection(
  langCode: AppLanguage,
  buildText: (selection: VoiceSelection) => string,
  options: SpeakOptions = {}
): Promise<VoiceMatchTier> {
  const rate = options.rate ?? 0.9;
  const volume = options.volume ?? 1;

  if (volume <= 0 || !isSpeechSynthesisSupported()) {
    return Promise.resolve('none');
  }

  try {
    const loaded = refreshCachedVoices();
    if (loaded.length > 0) {
      const sel = selectVoiceForLanguage(langCode, loaded);
      const text = buildText(sel);
      if (!text.trim()) return Promise.resolve('none');
      const tier = dispatchUtterance(text, langCode, loaded, rate, volume, options, buildText);
      return Promise.resolve(tier);
    }

    return waitForVoices(1500).then((voices) => {
      try {
        const sel = selectVoiceForLanguage(langCode, voices);
        const text = buildText(sel);
        if (!text.trim()) return 'none';
        return dispatchUtterance(text, langCode, voices, rate, volume, options, buildText);
      } catch (err) {
        console.warn('[TTS] Speech failed:', err);
        options.onError?.('synthesis-failed');
        return 'none';
      }
    });
  } catch (err) {
    console.warn('[TTS] Speech failed:', err);
        options.onError?.('synthesis-failed');
    return Promise.resolve('none');
  }
}

/**
 * Speaks text synchronously when voices are already loaded (preserving browser user-gesture
 * activation), or waits up to 1.5s for `voiceschanged` on first use.
 */
export function speak(
  text: string,
  langCode: AppLanguage,
  options: SpeakOptions = {}
): Promise<VoiceMatchTier> {
  if (!text.trim()) return Promise.resolve('none');
  return speakWithVoiceSelection(langCode, () => text, options);
}
