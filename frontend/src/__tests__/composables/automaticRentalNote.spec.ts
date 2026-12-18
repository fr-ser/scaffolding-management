import { describe, expect, it } from "vitest";

import { getAutomaticRentalNote } from "@/composables/useOrderLogic";
import { ArticleKind } from "@/global/types/appTypes";

describe("automatic rental note", () => {
  it("is a heading without amount or price", () => {
    const note = getAutomaticRentalNote(500);
    expect(note.kind).toBe(ArticleKind.heading);
    expect(note.title).toBe("Hinweis Standmiete");
    expect(note).not.toHaveProperty("price");
    expect(note).not.toHaveProperty("amount");
  });

  it.each([
    [0, "10"],
    [1000, "10"],
    [1000.01, "5"],
    [25000, "5"],
  ])("states the weekly rent for a net sum of %d as %s%%", (netSum, percentage) => {
    expect(getAutomaticRentalNote(netSum).description).toBe(
      `Bei Verlängerung über vier Wochen berechnen wir ${percentage}% von der Nettosumme pro KW.`,
    );
  });
});
