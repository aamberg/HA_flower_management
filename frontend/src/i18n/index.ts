import type { Language } from "../api/types";
import { de } from "./de";
import { en, type TranslationKey } from "./en";

const DICTIONARIES: Record<Language, Record<TranslationKey, string>> = {
  en,
  de,
};

export function normalizeLanguage(raw: string | undefined): Language {
  if (raw && raw.toLowerCase().startsWith("de")) {
    return "de";
  }
  return "en";
}

export function translate(
  language: Language,
  key: TranslationKey,
  params?: Record<string, string | number>,
): string {
  const dict = DICTIONARIES[language] ?? DICTIONARIES.en;
  let value = dict[key] ?? DICTIONARIES.en[key] ?? key;
  if (params) {
    for (const [paramKey, paramValue] of Object.entries(params)) {
      value = value.replaceAll(`{${paramKey}}`, String(paramValue));
    }
  }
  return value;
}

export function createTranslator(language: Language) {
  return (
    key: TranslationKey,
    params?: Record<string, string | number>,
  ): string => translate(language, key, params);
}

export type Translator = ReturnType<typeof createTranslator>;
export type { TranslationKey };
