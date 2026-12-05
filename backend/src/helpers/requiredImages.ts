import fs from "node:fs";
import path from "node:path";

// Development and test builds ship placeholders; production builds leave them out and the server provides the real ones.
// See `deployment/README.md`, "Images".
const REQUIRED_IMAGES = ["favicon.png", "logo_pdf.png"];

export function assertRequiredImages(staticRoot: string) {
  const missing = REQUIRED_IMAGES.map((fileName) => path.resolve(staticRoot, fileName)).filter(
    (filePath) => !fs.existsSync(filePath),
  );

  if (missing.length > 0) {
    throw new Error(
      `missing images: ${missing.join(", ")}. Copy them there (see deployment/README.md, "Images").`,
    );
  }
}
