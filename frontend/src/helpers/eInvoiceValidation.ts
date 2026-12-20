import { isAppErrorCode } from "@/backendClient";
import { ErrorCode } from "@/global/types/backendTypes";
import { i18n } from "@/i18n";

export function getEInvoiceValidationMessage(error: unknown): string | undefined {
  const { t } = i18n.global;
  if (isAppErrorCode(error, ErrorCode.INVALID_DATE)) {
    return t("documents.eInvoice.invalidDate");
  }
  if (isAppErrorCode(error, ErrorCode.INVALID_INVOICE)) {
    return t("documents.eInvoice.invalidInvoice");
  }
  if (isAppErrorCode(error, ErrorCode.CREDIT_NOTE_INVOICE_NOT_FOUND)) {
    return t("documents.eInvoice.creditNoteInvoiceNotFound");
  }
  if (isAppErrorCode(error, ErrorCode.INVALID_CREDIT_NOTE)) {
    return t("documents.eInvoice.invalidCreditNote");
  }
  return undefined;
}
