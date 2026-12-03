export interface LanguageMeta {
  code: string;
  englishName: string;
  nativeName: string;
  rtl: boolean;
}

export const SUPPORTED_LANGUAGES: LanguageMeta[] = [
  { code: 'en', englishName: 'English', nativeName: 'English', rtl: false },
  { code: 'de', englishName: 'German', nativeName: 'Deutsch', rtl: false },
  { code: 'tr', englishName: 'Turkish', nativeName: 'Türkçe', rtl: false },
  { code: 'fr', englishName: 'French', nativeName: 'Français', rtl: false },
  { code: 'es', englishName: 'Spanish', nativeName: 'Español', rtl: false },
  { code: 'it', englishName: 'Italian', nativeName: 'Italiano', rtl: false },
  { code: 'pt', englishName: 'Portuguese', nativeName: 'Português', rtl: false },
  { code: 'pt-BR', englishName: 'Brazilian Portuguese', nativeName: 'Português (Brasil)', rtl: false },
  { code: 'nl', englishName: 'Dutch', nativeName: 'Nederlands', rtl: false },
  { code: 'ar', englishName: 'Arabic', nativeName: 'العربية', rtl: true },
  { code: 'fa', englishName: 'Persian', nativeName: 'فارسی', rtl: true },
  { code: 'ku', englishName: 'Kurdish Kurmanji', nativeName: 'Kurdî (Kurmancî)', rtl: false },
  { code: 'ckb', englishName: 'Kurdish Sorani', nativeName: 'کوردی (سۆرانی)', rtl: true },
  { code: 'ru', englishName: 'Russian', nativeName: 'Русский', rtl: false },
  { code: 'uk', englishName: 'Ukrainian', nativeName: 'Українська', rtl: false },
  { code: 'pl', englishName: 'Polish', nativeName: 'Polski', rtl: false },
  { code: 'ro', englishName: 'Romanian', nativeName: 'Română', rtl: false },
  { code: 'el', englishName: 'Greek', nativeName: 'Ελληνικά', rtl: false },
  { code: 'sv', englishName: 'Swedish', nativeName: 'Svenska', rtl: false },
  { code: 'nb', englishName: 'Norwegian', nativeName: 'Norsk', rtl: false },
  { code: 'da', englishName: 'Danish', nativeName: 'Dansk', rtl: false },
  { code: 'fi', englishName: 'Finnish', nativeName: 'Suomi', rtl: false },
  { code: 'zh-CN', englishName: 'Simplified Chinese', nativeName: '简体中文', rtl: false },
  { code: 'zh-TW', englishName: 'Traditional Chinese', nativeName: '繁體中文', rtl: false },
  { code: 'ja', englishName: 'Japanese', nativeName: '日本語', rtl: false },
  { code: 'ko', englishName: 'Korean', nativeName: '한국어', rtl: false },
  { code: 'hi', englishName: 'Hindi', nativeName: 'हिन्दी', rtl: false },
  { code: 'ur', englishName: 'Urdu', nativeName: 'اردو', rtl: true },
  { code: 'bn', englishName: 'Bengali', nativeName: 'বাংলা', rtl: false },
  { code: 'id', englishName: 'Indonesian', nativeName: 'Bahasa Indonesia', rtl: false },
  { code: 'ms', englishName: 'Malay', nativeName: 'Bahasa Melayu', rtl: false },
  { code: 'th', englishName: 'Thai', nativeName: 'ไทย', rtl: false },
  { code: 'vi', englishName: 'Vietnamese', nativeName: 'Tiếng Việt', rtl: false },
  { code: 'he', englishName: 'Hebrew', nativeName: 'עברית', rtl: true },
  { code: 'sq', englishName: 'Albanian', nativeName: 'Shqip', rtl: false },
  { code: 'sr', englishName: 'Serbian', nativeName: 'Српски', rtl: false },
  { code: 'hr', englishName: 'Croatian', nativeName: 'Hrvatski', rtl: false },
  { code: 'bg', englishName: 'Bulgarian', nativeName: 'Български', rtl: false },
  { code: 'cs', englishName: 'Czech', nativeName: 'Čeština', rtl: false },
  { code: 'hu', englishName: 'Hungarian', nativeName: 'Magyar', rtl: false },
  { code: 'sk', englishName: 'Slovak', nativeName: 'Slovenčina', rtl: false },
  { code: 'sl', englishName: 'Slovenian', nativeName: 'Slovenščina', rtl: false },
  { code: 'lt', englishName: 'Lithuanian', nativeName: 'Lietuvių', rtl: false },
  { code: 'lv', englishName: 'Latvian', nativeName: 'Latviešu', rtl: false },
  { code: 'et', englishName: 'Estonian', nativeName: 'Eesti', rtl: false },
  { code: 'sw', englishName: 'Swahili', nativeName: 'Kiswahili', rtl: false },
  { code: 'am', englishName: 'Amharic', nativeName: 'አማርኛ', rtl: false },
  { code: 'hy', englishName: 'Armenian', nativeName: 'Հայերեն', rtl: false },
  { code: 'ka', englishName: 'Georgian', nativeName: 'ქართული', rtl: false },
  { code: 'az', englishName: 'Azerbaijani', nativeName: 'Azərbaycan dili', rtl: false },
];

export function detectBrowserLanguage(): string {
  if (typeof navigator === 'undefined') return 'en';
  const candidates = [...(navigator.languages || []), navigator.language].filter(Boolean);
  for (const raw of candidates) {
    const exact = SUPPORTED_LANGUAGES.find((l) => l.code.toLowerCase() === raw.toLowerCase());
    if (exact) return exact.code;
    const base = raw.split('-')[0].toLowerCase();
    if (base === 'zh') {
      return raw.toLowerCase().includes('tw') || raw.toLowerCase().includes('hk') ? 'zh-TW' : 'zh-CN';
    }
    const partial = SUPPORTED_LANGUAGES.find((l) => l.code.toLowerCase() === base);
    if (partial) return partial.code;
  }
  return 'en';
}

export function getLanguageMeta(code: string): LanguageMeta {
  return SUPPORTED_LANGUAGES.find((l) => l.code === code) || SUPPORTED_LANGUAGES[0];
}
