import { z } from "zod";

import { DocumentKind } from "@/global/types/appTypes";
import { ErrorCode } from "@/global/types/backendTypes";

import { Payload, listQuery } from "./common";

/**
 * The list merges documents from several tables, so it cannot skip and shows more by default.
 */
export const documentListQuery = listQuery.omit({ skip: true }).extend({
  take: listQuery.shape.take.default(300),
});
export type DocumentListQuery = Payload<typeof documentListQuery>;

export const pdfDownloadPayload = z.array(
  z.strictObject({ kind: z.enum(DocumentKind), id: z.string() }),
);
export type PdfDownloadPayload = Payload<typeof pdfDownloadPayload>;

const sendEmailFields = z.strictObject({
  kind: z.enum(DocumentKind),
  id: z.string(),
  recipient: z.string(),
  subject: z.string(),
  message: z.string(),
  attachmentName: z.string(),
});

/** The send-email form sends its payload as a JSON string next to the attached files. */
export const sendEmailPayload = z
  .string()
  .transform((value, context) => {
    try {
      return JSON.parse(value) as unknown;
    } catch {
      context.issues.push({ code: "custom", message: "must be valid JSON", input: value });
      return z.NEVER;
    }
  })
  .pipe(sendEmailFields);
export type SendEmailPayload = Payload<typeof sendEmailPayload>;

/**
 * A single path segment of a Dropbox path, e.g. an order ID or an attachment name.
 * It must not be able to reach other folders.
 */
export const pathSegment = z.custom<string>(
  (value) =>
    typeof value === "string" &&
    value.length > 0 &&
    value !== "." &&
    value !== ".." &&
    !/[/\\]/.test(value),
  {
    message: "must be a plain file or folder name",
    params: { errorCode: ErrorCode.INVALID_FILE_NAME },
  },
);
