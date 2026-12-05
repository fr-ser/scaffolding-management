import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, test } from "vitest";

import { assertRequiredImages } from "@/helpers/requiredImages";

describe("assertRequiredImages", () => {
  let staticRoot: string;

  beforeEach(() => {
    staticRoot = fs.mkdtempSync(path.join(os.tmpdir(), "static-"));
  });

  afterEach(() => {
    fs.rmSync(staticRoot, { recursive: true, force: true });
  });

  test("throws when an image is missing", () => {
    fs.writeFileSync(path.join(staticRoot, "favicon.png"), "image");
    expect(() => assertRequiredImages(staticRoot)).toThrow(
      `missing images: ${path.join(staticRoot, "logo_pdf.png")}.`,
    );
  });

  test("passes when all images exist", () => {
    fs.writeFileSync(path.join(staticRoot, "favicon.png"), "image");
    fs.writeFileSync(path.join(staticRoot, "logo_pdf.png"), "image");
    expect(() => assertRequiredImages(staticRoot)).not.toThrow();
  });
});
