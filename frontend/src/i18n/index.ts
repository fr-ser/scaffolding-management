import { de as primeVueDe } from "primelocale/js/de.js";
import { en as primeVueEn } from "primelocale/js/en.js";
import { createI18n } from "vue-i18n";

import de from "@/i18n/locales/de";
import en from "@/i18n/locales/en";
import type { MessageSchema } from "@/i18n/messageSchema";

// The language of the web interface only: documents, their PDFs and the emails to clients stay German.
// Everyone sees German for now; the English messages are kept complete for a later language selection.

export type SupportedLocale = "de" | "en";

const DEFAULT_LOCALE: SupportedLocale = "de";

export const i18n = createI18n<[MessageSchema], SupportedLocale, false>({
  legacy: false,
  locale: DEFAULT_LOCALE,
  fallbackLocale: DEFAULT_LOCALE,
  messages: { de, en },
});

/**
 * The texts of PrimeVue's own components (e.g. the date picker), see `PrimeVueConfiguration.locale`.
 * The weeks start on Monday in every language, as in Germany.
 */
export function getPrimeVueLocale(locale: SupportedLocale) {
  const primeVueLocale = locale === "de" ? primeVueDe : primeVueEn;
  return { ...primeVueLocale, firstDayOfWeek: 1 };
}
