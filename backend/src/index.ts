import fs from "node:fs";
import { Server } from "node:http";
import https from "node:https";
import { AddressInfo } from "node:net";

import {
  DB_PATH,
  HTTPS_CA_PATH,
  HTTPS_CERT_PATH,
  HTTPS_KEY_PATH,
  HTTPS_PORT,
  HTTP_PORT,
  STATIC_FILE_ROOT,
  USE_HTTPS,
} from "@/config";
import { closeDatabase, initializeAppDataSource } from "@/db";
import { logError, logInfo, logUncaughtExceptions } from "@/helpers/logging";
import { assertRequiredImages } from "@/helpers/requiredImages";
import { registerShutdown } from "@/helpers/shutdown";
import { getApp } from "@/main";

logUncaughtExceptions();

async function main() {
  logInfo("Starting application");
  assertRequiredImages(STATIC_FILE_ROOT);

  const app = getApp({
    requestLogging: true,
    httpsRedirectPort: USE_HTTPS ? HTTPS_PORT : undefined,
  });

  await initializeAppDataSource(DB_PATH);
  logInfo(`Initialized database at ${DB_PATH}`);

  const servers: Server[] = [];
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
        logInfo(`HTTPS app started on port ${(httpsServer.address() as AddressInfo).port}`);
      });
    servers.push(httpsServer);
  }

  const httpServer = app.listen(HTTP_PORT, (error?: Error) => {
    if (error) throw error;
    logInfo(`HTTP app started on port ${(httpServer.address() as AddressInfo).port}`);
  });
  servers.push(httpServer);

  registerShutdown(servers, closeDatabase);
}

main().catch((err) => {
  logError("Closing due to an error", err);
  process.exitCode = 1;
  return closeDatabase();
});
