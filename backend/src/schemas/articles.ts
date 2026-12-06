import { z } from "zod";

import { ArticleKind } from "@/global/types/appTypes";

import {
  Payload,
  checkItemUnit,
  omitServerManagedFields,
  serverManagedFields,
  text,
} from "./common";

const articleFields = {
  kind: z.enum(ArticleKind),
  title: text,
  description: text,
  unit: text.nullable().optional(),
  price: z.number().nullable().optional(),
};

export const articleCreatePayload = z
  .strictObject({ ...serverManagedFields, ...articleFields })
  .superRefine(checkItemUnit)
  .transform(omitServerManagedFields);
export type ArticleCreatePayload = Payload<typeof articleCreatePayload>;

/** The unit rule needs the stored article as well, so the route checks it. */
export const articleUpdatePayload = z
  .strictObject({ ...serverManagedFields, ...z.object(articleFields).partial().shape })
  .transform(omitServerManagedFields);
export type ArticleUpdatePayload = Payload<typeof articleUpdatePayload>;
