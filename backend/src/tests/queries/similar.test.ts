import { describe, expect, test } from "vitest";

import { createSimilarSearch, foldText, getEditDistance, phoneticCode } from "@/queries/similar";

test.each([
  ["Müller-Weiß", ["mueller", "weiss"]],
  ["Mu\u0308ller", ["mueller"]], // a separate mark for the dots
  ["ÜBER", ["ueber"]],
  ["René", ["rene"]],
  [" -/ ", []],
])("%j is split into plain words", (text, words) => {
  expect(foldText(text).words).toEqual(words);
});

test.each([
  ["mueller", "657"],
  ["muellerluedenscheidt", "65752682"],
  ["breschnew", "17863"],
  ["wikipedia", "3412"],
])("%s has the phonetic code %s", (word, code) => {
  expect(phoneticCode(word)).toBe(code);
});

test.each([
  ["", "abc", 3],
  ["same", "same", 0],
  ["kitten", "sitting", 3],
])("the distance from %j to %j is %d", (from, to, distance) => {
  expect(getEditDistance(from, to)).toBe(distance);
});

describe("the similar search", () => {
  const find = (search: string, texts: string[], options = {}) =>
    createSimilarSearch(texts, (text) => text)(search, { limit: 5, ...options });

  const names = ["Eugen Kruschinski", "Anna Schmidt", "Olga Mayer", "Jörg Müller"];
  test.each([
    ["Krushinski", ["Eugen Kruschinski"]],
    ["Schmitt", ["Anna Schmidt"]],
    ["Meier", ["Olga Mayer"]],
    ["Joerg Mueller", ["Jörg Müller"]],
    ["Fischer", []],
    ["", []],
  ])("finds the name %j", (search, found) => {
    expect(find(search, names)).toEqual(found);
  });

  const titles = [
    "Gerüstbau",
    "Dachdeckerfangnetz",
    "Gitterträger",
    "Hauptstraße 12",
    "Fahrkosten",
  ];
  test.each([
    ["Dach Decker Fangnetz", ["Dachdeckerfangnetz"]],
    ["Gittertreger", ["Gitterträger"]],
    ["Hauptstrasse 12", ["Hauptstraße 12"]],
    ["12", ["Hauptstraße 12"]],
    ["1", []], // another number, not a typing mistake
  ])("finds the title %j", (search, found) => {
    expect(find(search, titles)).toEqual(found);
  });

  test("limits the matches, and returns only good ones beside those that are found", () => {
    expect(find("Schmidt", ["Schmidt", "Schmitt", "Schmied"], { limit: 2 })).toEqual([
      "Schmidt",
      "Schmitt",
    ]);
    const partialMatches = ["Anna Weber", "Schmitt"];
    expect(find("Annemarie Weber", partialMatches)).toEqual([]);
    expect(find("Hannah Weber", ["Anna Weber"])).toEqual(["Anna Weber"]);
    expect(find("Otto Weberknecht", ["Weberknecht"])).toEqual(["Weberknecht"]);
    expect(find("Otto Weberknecht", ["Weberknecht"], { besideFound: true })).toEqual([]);
  });

  test("can be used several times", () => {
    const findTitle = createSimilarSearch(titles, (title) => title);
    for (const search of ["Geruestbau", "Farkosten", "Geruestbau"]) {
      expect(findTitle(search, { limit: 1 })).toHaveLength(1);
    }
  });
});
