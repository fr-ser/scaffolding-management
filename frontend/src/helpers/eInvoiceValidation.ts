import { isAppErrorCode } from "@/backendClient";
import { ErrorCode } from "@/global/types/backendTypes";

export function getEInvoiceValidationMessage(error: unknown): string | undefined {
  if (isAppErrorCode(error, ErrorCode.INVALID_DATE)) {
    return "Die Datumsangaben der Rechnung sind unvollständig oder ungültig. Bitte überprüfen Sie Rechnungsdatum, Zahlungsziel und Leistungsdaten.";
  }
  if (isAppErrorCode(error, ErrorCode.INVALID_INVOICE)) {
    return "Die Rechnungsdaten sind unvollständig oder ungültig. Bitte überprüfen Sie die Rechnung und die Kundendaten.";
  }
  if (isAppErrorCode(error, ErrorCode.CREDIT_NOTE_INVOICE_NOT_FOUND)) {
    return "Mindestens eine der zugehörigen Rechnungen dieser Gutschrift existiert nicht mehr. Bitte passen Sie die zugehörigen Rechnungen an.";
  }
  if (isAppErrorCode(error, ErrorCode.INVALID_CREDIT_NOTE)) {
    return "Die Gutschriftsdaten sind ungültig. Bitte wählen Sie mindestens eine zugehörige Rechnung und überprüfen Sie Positionen und Kundendaten.";
  }
  return undefined;
}
