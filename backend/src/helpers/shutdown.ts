import { Server, ServerResponse } from "node:http";
import { setTimeout as wait } from "node:timers/promises";

import { logError, logInfo, logWarn } from "@/helpers/logging";

/** In milliseconds; `kill_timeout` of the PM2 configs must be longer, as PM2 kills the app after it. */
export const SHUTDOWN_TIMEOUT = 10_000;

/**
 * Stops the app without interrupting its work when PM2 (e.g. for a deployment) or the terminal asks it to:
 * the running requests are finished and the database is closed first. Without this, Node.js exits at once,
 * also in the middle of a write.
 */
export function registerShutdown(
  servers: Server[],
  close: () => Promise<void>,
  timeout = SHUTDOWN_TIMEOUT,
) {
  // the requests and not the connections, as browsers keep unused connections open
  const running = new Set<ServerResponse>();
  let isStopping = false;
  let onIdle = () => {};

  for (const server of servers) {
    // before the listener of the app, which may answer right away
    server.prependListener("request", (_req, res: ServerResponse) => {
      running.add(res);
      if (isStopping) res.setHeader("Connection", "close");
      res.once("close", () => {
        running.delete(res);
        if (running.size === 0) onIdle();
      });
    });
  }

  async function shutDown(signal: NodeJS.Signals) {
    if (isStopping) return;
    isStopping = true;
    logInfo(`Stopping after ${signal}, running requests: ${running.size}`);

    for (const server of servers) server.close();
    if (running.size > 0) {
      for (const res of running) {
        // so that the browser does not send its next request on this connection
        if (!res.headersSent) res.setHeader("Connection", "close");
      }
      const idle = new Promise<void>((resolve) => {
        onIdle = resolve;
      });
      await Promise.race([idle, wait(timeout)]);
      if (running.size > 0) logWarn(`Stopping with unfinished requests: ${running.size}`);
    }
    for (const server of servers) server.closeAllConnections();

    try {
      await close();
    } catch (error) {
      logError("Closing the app failed", error);
    }
    process.exit(0);
  }

  process.on("SIGINT", (signal) => void shutDown(signal));
  process.on("SIGTERM", (signal) => void shutDown(signal));
}
