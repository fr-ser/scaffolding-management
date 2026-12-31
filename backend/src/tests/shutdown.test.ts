import { createServer } from "node:http";
import { connect } from "node:net";

import { afterEach, beforeEach, expect, test, vi } from "vitest";

import * as logging from "@/helpers/logging";
import { registerShutdown } from "@/helpers/shutdown";
import { getBaseUrl } from "@/tests/api-utils";

const events: string[] = [];
let sendSignal: (signal: string) => void;

/** Sends the signal and waits until the app exits. */
async function stop(signal: string) {
  sendSignal(signal);
  await vi.waitFor(() => expect(events.at(-1)).toBe("exit 0"));
}

function closeApp() {
  events.push("closed");
  return Promise.resolve();
}

/** Starts a server whose `/slow` request is answered when `finish` is called. */
async function startServer(options: { timeout?: number; close?: () => Promise<void> } = {}) {
  let finish = () => {};
  const server = createServer((req, res) => {
    if (req.url !== "/slow") {
      res.end("fast");
      return;
    }
    events.push("request started");
    finish = () => {
      events.push("request finished");
      res.end("saved");
    };
  });
  const close = options.close ?? closeApp;
  registerShutdown([server], close, options.timeout);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  return { url: getBaseUrl(server), server, finish: () => finish() };
}

beforeEach(() => {
  events.length = 0;
  // collect the handler instead of registering it on the process of the test runner
  vi.spyOn(process, "on").mockImplementation(((_event: string, handler: typeof sendSignal) => {
    sendSignal = handler;
    return process;
  }) as typeof process.on);
  vi.spyOn(process, "exit").mockImplementation(((code: number) => {
    events.push(`exit ${code}`);
  }) as typeof process.exit);
});

afterEach(() => {
  vi.restoreAllMocks();
});

test("stops on the signals of PM2, the terminal and the system", async () => {
  await startServer();
  expect(vi.mocked(process.on).mock.calls.map(([event]) => event)).toEqual(["SIGINT", "SIGTERM"]);
});

test("finishes the running requests, then closes the app, then exits", async () => {
  const { url, finish } = await startServer();
  const response = fetch(`${url}/slow`);
  await vi.waitFor(() => expect(events).toEqual(["request started"]));

  sendSignal("SIGINT");
  await expect(fetch(url)).rejects.toThrow();
  expect(events).toEqual(["request started"]);

  finish();
  expect(await (await response).text()).toBe("saved");
  await vi.waitFor(() => expect(events.at(-1)).toBe("exit 0"));
  expect(events).toEqual(["request started", "request finished", "closed", "exit 0"]);
});

test("does not wait for connections without a request", async () => {
  const { server } = await startServer();
  const socket = connect((server.address() as { port: number }).port);
  await new Promise((resolve) => socket.once("connect", resolve));
  const disconnected = new Promise((resolve) => socket.once("close", resolve));

  await stop("SIGTERM");

  expect(events).toEqual(["closed", "exit 0"]);
  await disconnected;
});

test("gives up on a request that takes too long", async () => {
  const logWarn = vi.spyOn(logging, "logWarn");
  const { url } = await startServer({ timeout: 50 });
  const response = fetch(`${url}/slow`).catch(() => "aborted");
  await vi.waitFor(() => expect(events).toEqual(["request started"]));

  await stop("SIGINT");

  expect(events).toEqual(["request started", "closed", "exit 0"]);
  expect(await response).toBe("aborted");
  expect(logWarn).toHaveBeenCalledWith("Stopping with unfinished requests: 1");
});

test("closes only once when it gets several signals", async () => {
  await startServer();
  sendSignal("SIGINT");
  await stop("SIGINT");
  expect(events).toEqual(["closed", "exit 0"]);
});

test("exits also when closing fails", async () => {
  const logError = vi.spyOn(logging, "logError").mockImplementation(() => {});
  const error = new Error("busy");
  await startServer({ close: () => Promise.reject(error) });
  await stop("SIGINT");
  expect(logError).toHaveBeenCalledWith("Closing the app failed", error);
  expect(events).toEqual(["exit 0"]);
});
