// Finds texts in spite of typing and hearing mistakes, for the assistants of users who dictate.
// All records are compared in memory for each search: the company only has about a thousand of each kind.
// So each different word is compared only once, and nothing is kept after the search.

const LETTERS: Record<string, string> = { ä: "ae", ö: "oe", ü: "ue", ß: "ss" };

interface FoldedText {
  words: string[];
  /** All words without the spaces, as "Dach Gerüst" is also written "Dachgerüst" */
  joined: string;
}

/** The words in lower case and in the letters a to z and digits, without punctuation. */
export function foldText(text: string): FoldedText {
  const words = text
    .normalize("NFC")
    .toLowerCase()
    .replace(/[äöüß]/g, (letter) => LETTERS[letter])
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  return { words, joined: words.join("") };
}

/** Cologne phonetics (Kölner Phonetik): German words that sound alike get the same code. */
export function phoneticCode(word: string): string {
  let code = "";
  let last = "";
  for (let index = 0; index < word.length; index++) {
    const digit = getPhoneticDigit(word, index);
    if (digit === last || digit === "") continue;
    // vowels only count at the start
    if (digit !== "0" || index === 0) code += digit;
    last = digit;
  }
  return code;
}

function getPhoneticDigit(word: string, index: number): string {
  const letter = word[index];
  const before = word[index - 1] ?? "";
  const after = word[index + 1] ?? "";
  const isOneOf = (letters: string, other: string) => other !== "" && letters.includes(other);

  if ("aeijouy".includes(letter)) return "0";
  if (letter === "h") return "";
  if (letter === "b") return "1";
  if (letter === "p") return after === "h" ? "3" : "1";
  if (letter === "d" || letter === "t") return isOneOf("csz", after) ? "8" : "2";
  if ("fvw".includes(letter)) return "3";
  if ("gkq".includes(letter)) return "4";
  if (letter === "c") {
    if (isOneOf("sz", before)) return "8";
    return isOneOf(index === 0 ? "ahkloqrux" : "ahkoqux", after) ? "4" : "8";
  }
  if (letter === "x") return isOneOf("ckq", before) ? "8" : "48";
  if (letter === "l") return "5";
  if (letter === "m" || letter === "n") return "6";
  if (letter === "r") return "7";
  if (letter === "s" || letter === "z") return "8";
  return ""; // digits
}

/** The number of letters to add, remove or replace to get from one text to the other. */
export function getEditDistance(from: string, to: string): number {
  let previous = Array.from({ length: to.length + 1 }, (_, index) => index);
  for (let row = 1; row <= from.length; row++) {
    const current = [row];
    for (let column = 1; column <= to.length; column++) {
      current.push(
        Math.min(
          previous[column] + 1,
          current[column - 1] + 1,
          previous[column - 1] + (from[row - 1] === to[column - 1] ? 0 : 1),
        ),
      );
    }
    previous = current;
  }
  return previous[to.length];
}

interface Word {
  text: string;
  hasDigit: boolean;
  code?: string;
}
const toWord = (text: string): Word => ({ text, hasDigit: /\d/.test(text) });
const getCode = (word: Word) => (word.code ??= phoneticCode(word.text));

/** From 0 (different) to 1 (the same). */
function getWordSimilarity(searched: Word, word: Word): number {
  const [from, to] = [searched.text, word.text];
  if (from === to) return 1;
  // numbers are either the same or something else, e.g. the number of a house
  if (searched.hasDigit || word.hasDigit) return 0;
  const isPart = from.length >= 3 ? to.includes(from) : to.startsWith(from) || to.endsWith(from);
  if (isPart) return 0.9;
  if (to.length >= 4 && from.includes(to)) return 0.75;

  const longer = Math.max(from.length, to.length);
  const sameLength = Math.min(from.length, to.length) / longer;
  if (sameLength < 0.5) return 0;
  const soundsAlike = getCode(searched).length >= 2 && getCode(searched) === getCode(word);
  // the letters cannot match better than the lengths, and comparing them is slow
  if (!soundsAlike && sameLength < 0.75) return 0;
  const sameLetters = 1 - getEditDistance(from, to) / longer;
  if (soundsAlike && sameLetters >= 0.5) return 0.8;
  return sameLetters >= 0.75 ? sameLetters * 0.85 : 0;
}

// at least most of the searched words have to be found
const MIN_SIMILARITY = 0.6;
// worse matches are only of use if there are no better ones
const MAX_DISTANCE_TO_BEST = 0.25;

interface FindOptions {
  limit: number;
  /** Whether the normal search has found records already, so that only good matches are of use. */
  besideFound?: boolean;
}

/** Prepares records for one or more searches; the searches return the best matches first, else in the given order. */
export function createSimilarSearch<Item>(items: Item[], getText: (item: Item) => string) {
  // the same words come up again and again, so the records only refer to them by their index
  const words: Word[] = [];
  const indexes = new Map<string, number>();
  const entries = items.map((item) => {
    const text = foldText(getText(item));
    const wordIndexes = text.words.map((word) => {
      let index = indexes.get(word);
      if (index === undefined) {
        index = words.push(toWord(word)) - 1;
        indexes.set(word, index);
      }
      return index;
    });
    return { item, joined: text.joined, wordIndexes };
  });

  /** From 0 (different) to 1 (all words found) for each entry. */
  function getScores(search: string): number[] {
    const searched = foldText(search);
    const scores = entries.map(() => 0);
    if (searched.joined === "") return scores;
    for (const text of searched.words) {
      const searchedWord = toWord(text);
      const similarities = words.map((word) => getWordSimilarity(searchedWord, word));
      entries.forEach(({ joined, wordIndexes }, index) => {
        let best = 0;
        for (const word of wordIndexes) best = Math.max(best, similarities[word]);
        if (best < 0.9 && !searchedWord.hasDigit && text.length >= 4 && joined.includes(text)) {
          best = 0.9;
        }
        scores[index] += best * text.length;
      });
    }
    return entries.map(({ joined }, index) =>
      joined === searched.joined ? 1 : scores[index] / searched.joined.length,
    );
  }

  return function find(search: string, { limit, besideFound = false }: FindOptions): Item[] {
    const scores = getScores(search);
    const scored = entries
      // rounded, so that the given order decides between about the same matches
      .map(({ item }, index) => ({ item, score: Math.round(scores[index] * 10) / 10 }))
      .filter(({ score }) => score >= MIN_SIMILARITY);
    const best = besideFound ? 1 : Math.max(0, ...scored.map(({ score }) => score));
    return scored
      .filter(({ score }) => score >= best - MAX_DISTANCE_TO_BEST)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map(({ item }) => item);
  };
}
