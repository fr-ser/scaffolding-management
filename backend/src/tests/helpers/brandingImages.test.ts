import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, test } from "vitest";

import {
  PLACEHOLDER_IMAGE_HASHES,
  assertRealImages,
  findImageProblems,
} from "@/helpers/brandingImages";

const FRONTEND_PUBLIC = path.resolve(__dirname, "../../../../frontend/public");

describe("branding images", () => {
  let staticRoot: string;

  beforeEach(() => {
    staticRoot = fs.mkdtempSync(path.join(os.tmpdir(), "static-"));
  });

  afterEach(() => {
    fs.rmSync(staticRoot, { recursive: true, force: true });
  });

  test("placeholder hashes match all PNGs in frontend/public", () => {
    const publicPngs = fs.readdirSync(FRONTEND_PUBLIC).filter((name) => name.endsWith(".png"));
    expect(Object.keys(PLACEHOLDER_IMAGE_HASHES).sort()).toEqual(publicPngs.sort());

    for (const fileName of publicPngs) {
      fs.copyFileSync(path.join(FRONTEND_PUBLIC, fileName), path.join(staticRoot, fileName));
    }
    const problems = findImageProblems(staticRoot);
    expect(problems).toHaveLength(publicPngs.length);
    expect(problems.every((problem) => problem.startsWith("placeholder image"))).toBe(true);
  });

  test("reports missing images", () => {
    expect(findImageProblems(staticRoot)).toEqual(
      Object.keys(PLACEHOLDER_IMAGE_HASHES).map(
        (fileName) => `missing image: ${path.join(staticRoot, fileName)}`,
      ),
    );
    expect(() => assertRealImages(staticRoot)).toThrow(/missing image/);
  });

  test("accepts real images", () => {
    for (const fileName of Object.keys(PLACEHOLDER_IMAGE_HASHES)) {
      fs.writeFileSync(path.join(staticRoot, fileName), "real image");
    }
    expect(findImageProblems(staticRoot)).toEqual([]);
    expect(() => assertRealImages(staticRoot)).not.toThrow();
  });
});
