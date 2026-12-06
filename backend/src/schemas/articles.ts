import { z } from "zod";

import { ArticleKind } from "@/global/types/appTypes";

import { Payload, omitServerManagedFields, serverManagedFields, text } from "./common";

const articleFields = {
  kind: z.enum(ArticleKind),
  title: text,
  description: text,
  unit: text.nullable().optional(),
  price: z.number().nullable().optional(),
};

export const articleCreatePayload = z
  .strictObject({ ...serverManagedFields, ...articleFields })
  .transform(omitServerManagedFields);
export type ArticleCreatePayload = Payload<typeof articleCreatePayload>;

export const articleUpdatePayload = z
  .strictObject({ ...serverManagedFields, ...z.object(articleFields).partial().shape })
  .transform(omitServerManagedFields);
export type ArticleUpdatePayload = Payload<typeof articleUpdatePayload>;
