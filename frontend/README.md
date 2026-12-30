# Frontend

The frontend uses Vue 3 `<script setup>` SFCs, check out the [script setup docs](https://v3.vuejs.org/api/sfc-script-setup.html#sfc-script-setup) to learn more.

Run `npm run dev` to start the development server and `npm run test` to run all tests.

## Translations

The texts of the web interface are in `src/i18n/locales/`, one file per language, and shown with [vue-i18n](https://vue-i18n.intlify.dev/).
German (`de.ts`) is the language everyone sees and defines the message keys; English (`en.ts`) is kept complete but cannot be chosen yet.
The type check fails if another language misses a key or has one too many, and `src/__tests__/i18n.spec.ts` fails if the code uses a key that does not exist.
vue-i18n treats `{`, `}`, `@`, `$` and `|` in a message as syntax, so write them as a literal such as `{'|'}`.

- A new text gets a key in every language file and is shown with `t("…")` from `useI18n()` in components, or with `i18n.global.t` from `@/i18n` elsewhere.
- Enum values (e.g. the order status) are stored in German: show them with `getEnumLabel` and `getEnumOptions` from `@/i18n/enums`, which translate them by the name of the enum member.
- A new language needs its file in `src/i18n/locales/`, an entry in `SupportedLocale` and the messages of `src/i18n/index.ts`, and its PrimeVue texts from `primelocale` in `getPrimeVueLocale`.
- Letting users choose the language would set `i18n.global.locale` and the PrimeVue locale of the app (`$primevue.config.locale`); today both are fixed to German.
- The preview of a document (`src/components/documents/`, except the email dialog) and the defaults of the document emails are not translated, as the clients receive them (see "Languages" in the main README).

Numbers and dates keep the German format in every language.

## Lists

The search of a list and the number of loaded entries are kept in the URL (`isKeptInUrl` of `usePaginatedList`), so they are still there after opening an entry and going back.
A button that returns to a list uses `getReturnPath`, so that it leads to the list as the user left it.
Opening the list from the navigation starts it anew.

## Forms

What users see of unsaved changes and drafts is described in the main README (see "Unsaved changes and drafts").

- Every form calls `useUnsavedChanges` with the values the user edits, and `markSaved` after a loaded entry is filled in and after each successful save.
- A button or dialog that closes a form awaits `confirmClosingForms()` first; the router asks by itself for every other navigation.
- After deleting the edited entry, call `discardOpenForms()`, as there is nothing left to save.
- A form for new entries with more than a few fields also calls `useDraft`, passes the result as `draft` to `useUnsavedChanges` and shows a `DraftBanner`.
  A new kind of draft needs an entry in `DraftType` (`src/helpers/draftStorage.ts`).
- After creating an entry, the form keeps its ID, so that saving again updates the entry instead of creating a second one.

Drafts are in the `localStorage` under `draft:<type>:<login name>`.
A form must work without them, as the storage can be full or blocked.

## PrimeVue Version

PrimeVue stays on version 4, together with `@primeuix/themes` 2 and `primeicons` 7.
From PrimeVue 5, `@primeuix/themes` 3 and `primeicons` 8 on, these packages are under the commercial [PrimeUI license](https://primeui.dev/licenses) instead of MIT.
Without a license key, PrimeVue 5 shows an "Invalid PrimeUI License" banner on every page.
