import { parseISO } from "date-fns";

import { formatDateToIsoString } from "@/helpers/utils";

/** The entities whose new entries are kept as a draft, see `useDraft`. */
export type DraftType = "client" | "order" | "offer" | "invoice" | "creditNote" | "overdueNotice";

export interface Draft {
  /** Unix time in milliseconds. */
  savedAt: number;
  /** What the user recognizes the draft by, e.g. the title. */
  label: string;
  /** The order of an offer, invoice, credit note or overdue notice: the draft belongs only there. */
  orderId?: string;
  values: Record<string, unknown>;
}

const KEY_PREFIX = "draft:";
/** Drafts can contain personal data, so they are not kept for long. */
const MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000;

function getKey(userName: string, type: DraftType) {
  return `${KEY_PREFIX}${type}:${userName}`;
}

/**
 * JSON with dates as `{ $date: "YYYY-MM-DD" }`, so that `parseFormValues` returns them as dates.
 * The forms have only calendar dates, whose time of day means nothing.
 */
export function serializeFormValues(values: unknown): string {
  return JSON.stringify(values, function (this: Record<string, unknown>, key, value) {
    // the value itself is already a string here, as JSON.stringify calls Date.toJSON first
    const original = this[key];
    if (!(original instanceof Date)) return value;
    return isNaN(original.getTime()) ? null : { $date: formatDateToIsoString(original) };
  });
}

export function parseFormValues(json: string): unknown {
  return JSON.parse(json, (_key, value) =>
    typeof value?.$date === "string" ? parseISO(value.$date) : value,
  );
}

function isDraft(data: unknown): data is Draft {
  const draft = data as Partial<Draft> | null;
  return (
    typeof draft?.savedAt === "number" &&
    typeof draft.label === "string" &&
    typeof draft.values === "object" &&
    draft.values !== null
  );
}

/** Undefined for a missing, unreadable or expired draft. */
function parseDraft(json: string | null): Draft | undefined {
  if (json === null) return undefined;
  let data: unknown;
  try {
    data = parseFormValues(json);
  } catch {
    return undefined;
  }
  if (!isDraft(data)) return undefined;
  // a time in the future comes from a wrong clock: such a draft would never expire
  return Math.abs(Date.now() - data.savedAt) <= MAX_AGE_MS ? data : undefined;
}

// Every access to the storage can fail: it can be blocked by the browser settings or be full.
// The forms must keep working then, only without drafts.

export function readDraft(userName: string, type: DraftType): Draft | undefined {
  try {
    return parseDraft(localStorage.getItem(getKey(userName, type)));
  } catch {
    return undefined;
  }
}

/** Returns whether the draft was stored. */
export function writeDraft(userName: string, type: DraftType, draft: Draft): boolean {
  try {
    localStorage.setItem(getKey(userName, type), serializeFormValues(draft));
    return true;
  } catch {
    return false;
  }
}

export function removeDraft(userName: string, type: DraftType) {
  try {
    localStorage.removeItem(getKey(userName, type));
  } catch {
    // without a storage there is no draft either
  }
}

/** Deletes the expired and unreadable drafts of all users of this browser. */
export function removeOutdatedDrafts() {
  try {
    const keys = Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index));
    for (const key of keys) {
      if (key?.startsWith(KEY_PREFIX) && !parseDraft(localStorage.getItem(key))) {
        localStorage.removeItem(key);
      }
    }
  } catch {
    // without a storage there are no drafts either
  }
}
