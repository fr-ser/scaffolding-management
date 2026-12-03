import { describe, expect, test } from "vitest";

import { getDocumentPdfFilename } from "@/global/documentFilename";
import { DocumentKind } from "@/global/types/appTypes";

describe("document PDF filenames", () => {
  test("marks invoices as ZUGFeRD and leaves other documents unmarked", () => {
    expect(getDocumentPdfFilename("invoice-1", DocumentKind.invoice)).toBe("invoice-1_ZUGFeRD.pdf");
    expect(getDocumentPdfFilename("offer-1", DocumentKind.offer)).toBe("offer-1.pdf");
    expect(getDocumentPdfFilename("credit-1", DocumentKind.creditNote)).toBe(
      "credit-1_ZUGFeRD.pdf",
    );
    expect(getDocumentPdfFilename("credit-1", DocumentKind.creditNote, false)).toBe("credit-1.pdf");
  });
});
