import { isAppErrorCode } from "@/backendClient";
import { ErrorCode } from "@/global/types/backendTypes";

export function getInvoiceValidationMessage(error: unknown): string | undefined {
  if (isAppErrorCode(error, ErrorCode.INVALID_DATE)) {
    return "Die Datumsangaben der Rechnung sind unvollständig oder ungültig. Bitte überprüfen Sie Rechnungsdatum, Zahlungsziel und Leistungsdaten.";
  }
  if (isAppErrorCode(error, ErrorCode.INVALID_INVOICE)) {
    return "Die Rechnungsdaten sind unvollständig oder ungültig. Bitte überprüfen Sie die Rechnung und die Kundendaten.";
  }
  return undefined;
}
