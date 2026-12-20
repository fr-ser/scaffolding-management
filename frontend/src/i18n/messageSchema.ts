import type de from "@/i18n/locales/de";

/** The messages of a language: German defines them, every other language must match. */
export type MessageSchema = typeof de;

// lets editors complete the message keys of `t()` and `$t()`;
// it does not reject unknown keys, `__tests__/i18n.spec.ts` checks them instead
declare module "vue-i18n" {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  export interface DefineLocaleMessage extends MessageSchema {}
}
