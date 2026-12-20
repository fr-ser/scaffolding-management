import {
  ArticleKind,
  ClientSalutation,
  DocumentKind,
  OfferStatus,
  OrderStatus,
  OverdueNoticeLevel,
  OverdueNoticePaymentStatus,
  PaymentStatus,
} from "@/global/types/appTypes";
import { i18n } from "@/i18n";
import type { MessageSchema } from "@/i18n/messageSchema";

// The values of these enums are stored in the database and printed on the documents, so they stay
// German. The web interface shows them in its language, by the name of the enum member.
const ENUMS = {
  articleKind: ArticleKind,
  clientSalutation: ClientSalutation,
  documentKind: DocumentKind,
  offerStatus: OfferStatus,
  orderStatus: OrderStatus,
  overdueNoticeLevel: OverdueNoticeLevel,
  overdueNoticePaymentStatus: OverdueNoticePaymentStatus,
  paymentStatus: PaymentStatus,
} satisfies { [Name in keyof MessageSchema["enums"]]: Record<string, string> };

export type TranslatedEnum = keyof typeof ENUMS;

/**
 * The label of an enum value in the language of the web interface.
 * A value that is not part of the enum (e.g. from before a change of the enum) is shown as it is.
 */
export function getEnumLabel(enumName: TranslatedEnum, value: string): string {
  const memberName = Object.entries(ENUMS[enumName]).find(
    ([, enumValue]) => enumValue === value,
  )?.[0];
  // an empty value (e.g. no salutation) has no text to translate
  if (memberName === undefined || value === "") return value;
  return i18n.global.t(`enums.${enumName}.${memberName}`);
}

/** The options of a select for an enum: the stored value with the translated label. */
export function getEnumOptions(enumName: TranslatedEnum): { label: string; value: string }[] {
  return Object.values(ENUMS[enumName]).map((value: string) => ({
    label: getEnumLabel(enumName, value),
    value,
  }));
}
