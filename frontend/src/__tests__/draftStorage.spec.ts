import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { type Draft, readDraft, removeOutdatedDrafts, writeDraft } from "@/helpers/draftStorage";

const DAY_MS = 24 * 60 * 60 * 1000;

function getDraft(override: Partial<Draft> = {}): Draft {
  return { savedAt: Date.now(), label: "the-title", values: { title: "the-title" }, ...override };
}

describe("draft storage", () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("restores dates as the same calendar dates, also in lists", () => {
    const values = {
      // shortly after midnight is the previous day in UTC
      date: new Date(2026, 11, 16, 0, 30),
      dates: [new Date(2026, 0, 1), new Date(2026, 1, 28, 23, 59)],
      text: "2026-12-16",
      cleared: null,
    };
    writeDraft("admin", "invoice", getDraft({ values }));

    expect(readDraft("admin", "invoice")?.values).toEqual({
      date: new Date(2026, 11, 16),
      dates: [new Date(2026, 0, 1), new Date(2026, 1, 28)],
      text: "2026-12-16",
      cleared: null,
    });
  });

  it("keeps the drafts of the users and types apart", () => {
    writeDraft("admin", "client", getDraft({ label: "client of admin" }));
    writeDraft("partner", "client", getDraft({ label: "client of partner" }));

    expect(readDraft("admin", "client")?.label).toBe("client of admin");
    expect(readDraft("partner", "client")?.label).toBe("client of partner");
    expect(readDraft("admin", "order")).toBeUndefined();
  });

  it("ignores drafts older than 3 days and deletes them when the app starts", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    writeDraft("admin", "client", getDraft({ savedAt: Date.now() - 3 * DAY_MS }));
    writeDraft("partner", "order", getDraft({ savedAt: Date.now() - 3 * DAY_MS - 1 }));
    localStorage.setItem("another-key", "stays");

    expect(readDraft("admin", "client")).toBeDefined();
    expect(readDraft("partner", "order")).toBeUndefined();
    expect(localStorage).toHaveLength(3);
    removeOutdatedDrafts();

    expect(readDraft("admin", "client")).toBeDefined();
    expect(localStorage.getItem("another-key")).toBe("stays");
    expect(localStorage).toHaveLength(2);
  });

  it.each(["{not json", "null", '"text"', "{}", '{"savedAt":"1","label":"a","values":{}}'])(
    "ignores the unreadable draft %s and deletes it when the app starts",
    (data) => {
      writeDraft("admin", "client", getDraft());
      const key = localStorage.key(0)!;
      localStorage.setItem(key, data);

      expect(readDraft("admin", "client")).toBeUndefined();
      removeOutdatedDrafts();
      expect(localStorage.getItem(key)).toBeNull();
    },
  );

  it("does not fail if the storage is full", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    expect(writeDraft("admin", "client", getDraft())).toBe(false);
  });

  it("does not fail if the storage is blocked", () => {
    vi.spyOn(window, "localStorage", "get").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    expect(writeDraft("admin", "client", getDraft())).toBe(false);
    expect(readDraft("admin", "client")).toBeUndefined();
    expect(removeOutdatedDrafts).not.toThrow();
  });
});
