import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { subOrderMessages } from "@/composables/useSubOrderForm";
import { ArticleKind, ClientSalutation, OrderStatus } from "@/global/types/appTypes";
import { i18n } from "@/i18n";
import { getEnumLabel, getEnumOptions } from "@/i18n/enums";
import de from "@/i18n/locales/de";

const SOURCE_DIR = path.resolve(__dirname, "..");

function getSourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const entryPath = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "__tests__" ? [] : getSourceFiles(entryPath);
    return /\.(ts|vue)$/.test(entry.name) ? [entryPath] : [];
  });
}

function getMessage(key: string): unknown {
  return key
    .split(".")
    .reduce<unknown>((messages, part) => (messages as Record<string, unknown>)?.[part], de);
}

describe("i18n", () => {
  afterEach(() => {
    i18n.global.locale.value = "de";
  });

  it("has a German message for every static key in the source", () => {
    // the types of vue-i18n accept any key, so a typo would only show the key in the browser
    const missingKeys = getSourceFiles(SOURCE_DIR).flatMap((file) => {
      const source = readFileSync(file, "utf8");
      const keys = [...source.matchAll(/\bt\(\s*["']([\w.-]+)["']/g)].map((match) => match[1]);
      return keys
        .filter((key) => typeof getMessage(key) !== "string")
        .map((key) => `${path.relative(SOURCE_DIR, file)}: ${key}`);
    });
    expect(missingKeys).toEqual([]);
  });

  it("has all messages of the sub-order forms, which share their code", () => {
    const names = ["save", "delete", "deleteConfirmation", "deleted", "deleteHasDocuments"];
    names.push("deleteFailed", "saveFailed", "created", "updated");
    for (const part of Object.values(subOrderMessages)) {
      for (const name of names) expect(getMessage(`${part}.${name}`), name).toBeTypeOf("string");
    }
  });

  it("finds the static keys of the source", () => {
    // guards the test above against a regular expression that matches nothing
    const navigationBar = readFileSync(
      path.join(SOURCE_DIR, "components/NavigationBar.vue"),
      "utf8",
    );
    expect(navigationBar).toContain('t("navigation.clients")');
  });

  it("shows German to everyone", () => {
    expect(i18n.global.locale.value).toBe("de");
    expect(i18n.global.t("navigation.clients")).toBe("Kunden");
  });

  it("translates the labels of enums but keeps their stored values", () => {
    i18n.global.locale.value = "en";

    expect(getEnumLabel("orderStatus", OrderStatus.preparation)).toBe("Set up");
    expect(getEnumOptions("articleKind")).toEqual([
      { label: "Article", value: ArticleKind.item },
      { label: "Note", value: ArticleKind.heading },
    ]);
  });

  it("shows enum values without a label as they are", () => {
    i18n.global.locale.value = "en";

    expect(getEnumLabel("paymentStatus", "Unbekannt")).toBe("Unbekannt");
    expect(getEnumLabel("clientSalutation", ClientSalutation.empty)).toBe("");
  });
});
