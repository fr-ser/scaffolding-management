import { getDocumentPdfFilename as backendFilename } from "../../../backend/src/global/documentFilename";
import { expect, test } from "vitest";

import { getDocumentPdfFilename as frontendFilename } from "@/global/documentFilename";

test("the frontend global alias uses the backend module", () => {
  expect(frontendFilename).toBe(backendFilename);
});
