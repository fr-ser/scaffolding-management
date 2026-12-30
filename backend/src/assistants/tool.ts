import { z } from "zod";

import { DocumentKind } from "@/global/types/appTypes";
import { ErrorCode, UserPermissions } from "@/global/types/backendTypes";
import { ApiError } from "@/helpers/apiErrors";

// What the tools that read data and those that change it have in common.

export interface ToolConfig<Input extends z.ZodRawShape> {
  /** Shown to the user, so in German. */
  title: string;
  description: string;
  input: Input;
  /** The user needs this permission, like for the same data in the API; without it, every user may read the data. */
  permission?: UserPermissions;
}

/** Never blank, like in the schemas of the API. */
export const text = z.string().trim().min(1);
// never blank: an empty filter would return the records of all clients
export const id = z.string().trim().min(1);
export const clientId = id.describe('The id of the client, e.g. "K12"');
export const orderId = id.describe('The id of the order, e.g. "A12"');
export const documentKind = z
  .enum(DocumentKind)
  .describe(
    "Angebot = offer, Rechnung = invoice, Mahnung = overdue notice, Gutschrift = credit note",
  );

export function assertFound<Entity>(entity: Entity | null | undefined, detail?: string): Entity {
  if (!entity) throw new ApiError(ErrorCode.ENTITY_NOT_FOUND, 400, detail);
  return entity;
}

/**
 * Lets the user decide about a new record that may exist already.
 * The existing ones are only for the assistant, not for the log, as they are personal data.
 */
export class PossibleDuplicateError extends ApiError {
  constructor(
    reason: string,
    readonly existing: object[],
  ) {
    super(
      ErrorCode.POSSIBLE_DUPLICATE,
      409,
      `Not saved, as this may be a duplicate. ${reason} Else repeat the call with confirmed_new.`,
    );
  }
}

export function reject(detail: string): never {
  throw new ApiError(ErrorCode.INVALID_PAYLOAD, 400, detail);
}
