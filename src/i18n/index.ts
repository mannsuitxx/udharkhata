import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import gu from './locales/gu.json';
import hi from './locales/hi.json';
import en from './locales/en.json';
import mr from './locales/mr.json';

export const SUPPORTED_LANGUAGES = [
  { code: 'gu', short: 'ગુ', label: 'ગુજરાતી', speechLang: 'gu-IN' },
  { code: 'hi', short: 'हि', label: 'हिन्दी', speechLang: 'hi-IN' },
  { code: 'en', short: 'EN', label: 'English', speechLang: 'en-IN' },
  { code: 'mr', short: 'मा', label: 'मराठी', speechLang: 'mr-IN' }
] as const;

export type AppLanguage = (typeof SUPPORTED_LANGUAGES)[number]['code'];

const STORAGE_LANG_KEY = 'udhaar_khata_lang';

const savedLang =
  typeof window !== 'undefined' ? window.localStorage.getItem(STORAGE_LANG_KEY) : null;

const initialLang: AppLanguage =
  savedLang === 'gu' || savedLang === 'hi' || savedLang === 'en' || savedLang === 'mr'
    ? savedLang
    : 'gu';

i18n.use(initReactI18next).init({
  resources: {
    gu: { translation: gu },
    hi: { translation: hi },
    en: { translation: en },
    mr: { translation: mr }
  },
  lng: initialLang,
  fallbackLng: 'gu',
  interpolation: {
    escapeValue: false
  }
});

i18n.on('languageChanged', (lng) => {
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(STORAGE_LANG_KEY, lng);
    document.documentElement.lang = lng;
  }
});

if (typeof document !== 'undefined') {
  document.documentElement.lang = initialLang;
}

export function getSpeechLang(code: string): string {
  return SUPPORTED_LANGUAGES.find((l) => l.code === code)?.speechLang ?? 'gu-IN';
}

export default i18n;
