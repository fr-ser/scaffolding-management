import fs from "node:fs";
import path from "node:path";

// Production builds leave out the placeholder images, so the server has to provide them.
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
