import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

// The PNGs in `frontend/public/` are placeholders (see `deployment/README.md`, "Images").
// Production builds leave them out and the server keeps the real ones.
// Keep these hashes in sync with the placeholder files (a unit test checks this).
export const PLACEHOLDER_IMAGE_HASHES: Record<string, string> = {
  "favicon.png": "af1ed7e4cd788dcb0e841592d89b96f417ea932f407da1d68c3234b1ba465619",
  "logo_pdf.png": "48ec8d70107926058435f7fd8417a9b8f9f30c9043c3715ab1fa7487a97471c2",
};

function sha256(filePath: string): string {
  return createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
}

/** Returns one message per required image that is missing or still a placeholder. */
export function findImageProblems(staticRoot: string): string[] {
  const problems: string[] = [];

  for (const [fileName, placeholderHash] of Object.entries(PLACEHOLDER_IMAGE_HASHES)) {
    const filePath = path.resolve(staticRoot, fileName);

    if (!fs.existsSync(filePath)) {
      problems.push(`missing image: ${filePath}`);
    } else if (sha256(filePath) === placeholderHash) {
      problems.push(`placeholder image instead of the real one: ${filePath}`);
    }
  }

  return problems;
}

export function assertRealImages(staticRoot: string) {
  const problems = findImageProblems(staticRoot);

  if (problems.length > 0) {
    throw new Error(
      `${problems.join("; ")}. Copy the real images there (see deployment/README.md, "Images").`,
    );
  }
}
