import {
  CreditNoteDocument,
  InvoiceDocument,
  OfferDocument,
  OverdueNoticeDocument,
} from "@/global/types/entities";

type AnyDocumentRecord =
  | OfferDocument
  | InvoiceDocument
  | OverdueNoticeDocument
  | CreditNoteDocument;

export function mergeSortedDocuments(
  ...args: [...AnyDocumentRecord[][], { isAscending: boolean; maxItems: number }]
) {
  const options = args[args.length - 1] as { isAscending: boolean; maxItems: number };
  const arrays = args.slice(0, -1) as AnyDocumentRecord[][];
  const { isAscending, maxItems } = options;

  // Merge all pre-sorted arrays using a pointer-based n-way merge
  const pointers = arrays.map(() => 0);
  const mergedArray: AnyDocumentRecord[] = [];
  const totalItems = arrays.reduce((sum, arr) => sum + arr.length, 0);

  while (mergedArray.length < totalItems) {
    let bestIndex = -1;
    let bestValue: AnyDocumentRecord | null = null;

    for (let i = 0; i < arrays.length; i++) {
      if (pointers[i] >= arrays[i].length) continue;
      const candidate = arrays[i][pointers[i]];
      if (
        bestValue === null ||
        (isAscending
          ? candidate.created_at < bestValue.created_at
          : candidate.created_at > bestValue.created_at)
      ) {
        bestIndex = i;
        bestValue = candidate;
      }
    }

    if (bestIndex === -1) break;

    mergedArray.push(bestValue!);
    pointers[bestIndex]++;

    if (maxItems != null && mergedArray.length >= maxItems) {
      return mergedArray;
    }
  }

  return mergedArray;
}

/**
 * Use on any filename built from user-controllable input (e.g. an email attachment name)
 * before it is written into an HTTP header or filesystem path.
 * Strips characters that could cause header injection (quotes, CR/LF) or path traversal
 * (slashes, "..") by replacing anything outside [A-Za-z0-9._-] with "_".
 * Not needed for filenames derived only from server-generated values (e.g. internal document IDs).
 */
export function sanitizeFilename(filename: string): string {
  return filename.replace(/[^A-Za-z0-9._-]/g, "_");
}
