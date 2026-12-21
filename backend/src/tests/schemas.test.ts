import { expect, test } from "vitest";
import { z } from "zod";

import * as articles from "@/schemas/articles";
import * as clients from "@/schemas/clients";
import * as common from "@/schemas/common";
import * as documents from "@/schemas/documents";
import * as orders from "@/schemas/orders";
import * as sql from "@/schemas/sql";
import * as users from "@/schemas/users";

/** Query and route parameter schemas, where blank strings are not stored. */
const notBodySchemas: unknown[] = [common.numericId];

/** Returns the paths of string schemas that are not the shared, non-blank `text` schema. */
function findPlainStrings(schema: z.ZodType, path: string): string[] {
  if (schema instanceof z.ZodString) return schema === common.text ? [] : [path];

  const def = schema._zod.def as unknown as Record<string, unknown>;
  const children: [z.ZodType, string][] = [];
  if (schema instanceof z.ZodObject) {
    for (const [key, child] of Object.entries(schema.shape)) {
      children.push([child as z.ZodType, `${path}.${key}`]);
    }
  } else if (schema instanceof z.ZodArray) {
    children.push([schema.element as z.ZodType, `${path}[]`]);
  } else if (schema instanceof z.ZodUnion) {
    schema.options.forEach((option, index) =>
      children.push([option as z.ZodType, `${path}|${index}`]),
    );
  } else if (schema instanceof z.ZodPipe) {
    // `.transform()` pipes into a transform, so check its input. Otherwise check the output:
    // only that reaches the handler, e.g. after a JSON form field is parsed.
    const next = def.out instanceof z.ZodTransform ? def.in : def.out;
    children.push([next as z.ZodType, path]);
  } else if ("innerType" in def) {
    // optional, nullable, default, ...
    children.push([def.innerType as z.ZodType, path]);
  }
  return children.flatMap(([child, childPath]) => findPlainStrings(child, childPath));
}

test("body schemas use the non-blank text schema for every string", () => {
  const modules = { articles, clients, common, documents, orders, sql, users };
  const plainStrings = Object.entries(modules).flatMap(([moduleName, module]) =>
    Object.entries(module as Record<string, unknown>)
      .filter(([name, value]) => value instanceof z.ZodType && !name.endsWith("Query"))
      .filter(([, value]) => !notBodySchemas.includes(value))
      .flatMap(([name, value]) => findPlainStrings(value as z.ZodType, `${moduleName}.${name}`)),
  );
  expect(plainStrings).toEqual([]);
});

test("the check finds plain strings", () => {
  const schema = z.strictObject({
    ok: common.optionalText,
    nested: z.array(z.strictObject({ plain: z.string().nullable() })),
  });
  expect(findPlainStrings(schema, "schema")).toEqual(["schema.nested[].plain"]);
  const transformed = z.strictObject({ plain: z.string() }).transform((value) => value);
  expect(findPlainStrings(transformed, "transformed")).toEqual(["transformed.plain"]);
});

test("business dates accept calendar dates but reject timestamps and invalid dates", () => {
  for (const value of ["2020-12-31", "2024-02-29"]) expect(common.isIsoDate(value)).toBe(true);
  for (const value of [
    "2020-12-31T12:30:00.000Z",
    "2020-12-31T00:00:00Z",
    "2024-02-30",
    "2023-02-29",
    20201231,
    null,
  ]) {
    expect(common.isIsoDate(value)).toBe(false);
  }
});
