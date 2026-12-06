import { z } from "zod";

import { ClientSalutation } from "@/global/types/appTypes";

import {
  Payload,
  isoDate,
  omitServerManagedFields,
  optionalText,
  serverManagedFields,
  text,
} from "./common";

/** Used for both creation and partial updates: every client field is optional. */
export const clientPayload = z
  .strictObject({
    ...serverManagedFields,
    salutation: z.enum(ClientSalutation).nullable().optional(),
    email: optionalText,
    landline_phone: optionalText,
    company_name: optionalText,
    birthday: isoDate.nullable().optional(),
    comment: optionalText,
    mobile_phone: optionalText,
    first_name: optionalText,
    last_name: optionalText,
    postal_code: optionalText,
    city: optionalText,
    street_and_number: optionalText,
    country: text.optional(),
    reverse_vat: z.boolean().optional(),
    vat_id: optionalText,
  })
  .transform(omitServerManagedFields);
export type ClientPayload = Payload<typeof clientPayload>;
