import fs from "node:fs";
import https from "node:https";
import { AddressInfo } from "node:net";

import {
  DB_PATH,
  HTTPS_CA_PATH,
  HTTPS_CERT_PATH,
  HTTPS_KEY_PATH,
  HTTPS_PORT,
  HTTP_PORT,
  REQUIRE_REAL_IMAGES,
  STATIC_FILE_ROOT,
  USE_HTTPS,
} from "@/config";
import { closeDatabase, initializeAppDataSource } from "@/db";
import { assertRealImages } from "@/helpers/brandingImages";
import { log } from "@/helpers/logging";
import { getApp } from "@/main";

async function main() {
  log("Starting application");
  if (REQUIRE_REAL_IMAGES) {
    assertRealImages(STATIC_FILE_ROOT);
  }

  const app = getApp({ requestLogging: true });

  await initializeAppDataSource(DB_PATH);
  log(`Initialized database at ${DB_PATH}`);

  if (USE_HTTPS) {
    const httpsServer = https
      .createServer(
        {
          key: fs.readFileSync(HTTPS_KEY_PATH as string),
          cert: fs.readFileSync(HTTPS_CERT_PATH as string),
          ca: fs.readFileSync(HTTPS_CA_PATH as string),
        },
        app,
      )
      .listen(HTTPS_PORT, (error?: Error) => {
        if (error) throw error;
        log(`HTTPS app started on port ${(httpsServer.address() as AddressInfo).port}`);
      });
  }

  const httpServer = app.listen(HTTP_PORT, (error?: Error) => {
    if (error) throw error;
    log(`HTTP app started on port ${(httpServer.address() as AddressInfo).port}`);
  });
}

main().catch((err) => {
  log(`Closing due to error: ${err}`);
  process.exitCode = 1;
  return closeDatabase();
});
