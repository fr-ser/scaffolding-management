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
  if (isAppErrorCode(error, ErrorCode.OVERDUE_NOTICE_INVOICE_NOT_FOUND)) {
    return "Mindestens eine der zugehörigen Rechnungen dieser Mahnung gehört nicht zu diesem Auftrag. Bitte passen Sie die zugehörigen Rechnungen an.";
  }
  if (isAppErrorCode(error, ErrorCode.INVALID_OVERDUE_NOTICE)) {
    return "Die Mahnung hat keine zugehörige Rechnung. Bitte fügen Sie mindestens ein Rechnungsdokument hinzu und speichern Sie die Mahnung.";
  }
  return undefined;
}
