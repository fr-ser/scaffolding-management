import { DocumentKind } from "@/global/types/appTypes";

export function getDocumentPdfFilename(id: string, kind: DocumentKind): string {
  return `${id}${kind === DocumentKind.invoice ? "_ZUGFeRD" : ""}.pdf`;
}
