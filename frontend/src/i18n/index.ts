import { de as primeVueDe } from "primelocale/js/de.js";
import { en as primeVueEn } from "primelocale/js/en.js";
import { watch } from "vue";
import { createI18n } from "vue-i18n";

import de from "@/i18n/locales/de";
import en from "@/i18n/locales/en";
import type { MessageSchema } from "@/i18n/messageSchema";

// The language of the web interface only: documents, their PDFs and the emails to clients stay German.

export const SUPPORTED_LOCALES = ["de", "en"] as const;
export type SupportedLocale = (typeof SUPPORTED_LOCALES)[number];

/** Each language in its own words, for the language selection. */
export const LOCALE_NAMES: Record<SupportedLocale, string> = {
  de: "Deutsch",
  en: "English",
};

const DEFAULT_LOCALE: SupportedLocale = "de";
const LOCALE_STORAGE_KEY = "locale";

function isSupportedLocale(value: unknown): value is SupportedLocale {
  return SUPPORTED_LOCALES.includes(value as SupportedLocale);
}

/** The language chosen in this browser before, or German. */
function getInitialLocale(): SupportedLocale {
  // without a browser (e.g. in the tests of the backend client) there is no stored choice
  const storedLocale = globalThis.localStorage?.getItem(LOCALE_STORAGE_KEY);
  return isSupportedLocale(storedLocale) ? storedLocale : DEFAULT_LOCALE;
}

export const i18n = createI18n<[MessageSchema], SupportedLocale, false>({
  legacy: false,
  locale: getInitialLocale(),
  fallbackLocale: DEFAULT_LOCALE,
  messages: { de, en },
});

/** Shows the web interface in another language and remembers the choice in this browser. */
export function setLocale(locale: SupportedLocale) {
  i18n.global.locale.value = locale;
  globalThis.localStorage?.setItem(LOCALE_STORAGE_KEY, locale);
}

export function getLocale(): SupportedLocale {
  return i18n.global.locale.value;
}

// screen readers and the browser's spell check use the language of the page
watch(
  i18n.global.locale,
  (locale) => {
    if (typeof document !== "undefined") document.documentElement.lang = locale;
  },
  { immediate: true, flush: "sync" },
);

/**
 * The texts of PrimeVue's own components (e.g. the date picker), see `PrimeVueConfiguration.locale`.
 * The weeks start on Monday in every language, as in Germany.
 */
export function getPrimeVueLocale(locale: SupportedLocale) {
  const primeVueLocale = locale === "de" ? primeVueDe : primeVueEn;
  return { ...primeVueLocale, firstDayOfWeek: 1 };
}
