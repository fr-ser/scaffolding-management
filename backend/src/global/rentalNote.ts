import { ArticleKind } from "@/global/types/appTypes";

export const RENTAL_NOTE_TITLE = "Hinweis Standmiete";

/**
 * The "Hinweis Standmiete" heading (German in every language of the web interface, as it is printed on the documents) that new offers and invoices get as their last position.
 * It only informs the client about the rent for extensions beyond four weeks and charges nothing:
 * 5 % of the net sum per calendar week above 1000 € net, 10 % up to and including 1000 €.
 * It is computed from the current items while the sub-order is new and stored as a plain heading on save,
 * so editing a saved offer or invoice does not update the percentage.
 */
export function getAutomaticRentalNote(netSum: number) {
  const percentage = netSum > 1000 ? "5" : "10";
  return {
    kind: ArticleKind.heading,
    title: RENTAL_NOTE_TITLE,
    description: `Bei Verlängerung über vier Wochen berechnen wir ${percentage}% von der Nettosumme pro KW.`,
  };
}
