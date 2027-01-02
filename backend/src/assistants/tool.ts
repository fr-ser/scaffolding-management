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
  /** The user needs this permission, like for the same data in the API. */
  permission: UserPermissions;
}

/** Without the limits of safe integers, which zod adds to the schema and assistants do not need. */
export const integer = () => z.int().meta({ minimum: undefined, maximum: undefined });
export const positiveInteger = () => z.int().min(1).meta({ maximum: undefined });
/** Without the long pattern that zod adds to the schema, as the "format" says the same; the value is still checked. */
export const date = z.iso.date().meta({ pattern: undefined });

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
