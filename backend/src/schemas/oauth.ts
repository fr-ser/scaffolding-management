import { z } from "zod";

import { text } from "./common";

// The names are those of the OAuth specifications (RFC 6749, 7591, 7636 and 8707).
// Unlike the other body schemas these are not strict, as OAuth requires to ignore unknown parameters,
// and accept blank optional values, which are not stored.

export const registerClientPayload = z.object({
  redirect_uris: z.array(text.max(300)).min(1).max(10),
  client_name: z.string().max(200).optional(),
});
export type RegisterClientPayload = z.output<typeof registerClientPayload>;

/** The request that brings the user to the page which asks to allow the access. */
export const authorizationPayload = z.object({
  response_type: z.literal("code"),
  client_id: text,
  redirect_uri: text,
  code_challenge_method: z.literal("S256"),
  // a SHA-256 hash in base64url
  code_challenge: text.regex(/^[\w-]{43}$/),
  state: z.string().max(2000).optional(),
  resource: z.string().optional(),
});
export type AuthorizationPayload = z.output<typeof authorizationPayload>;

/** The answer of the user: the request again and, as the only field that is not of OAuth, their choice. */
export const approvalPayload = authorizationPayload.extend({
  // a boolean, so that a query parameter of the assistant, which is always a string, cannot make the choice
  allow_write: z.boolean().default(false),
});
export type ApprovalPayload = z.output<typeof approvalPayload>;

const codePayload = z.object({
  grant_type: z.literal("authorization_code"),
  client_id: text,
  code: text,
  redirect_uri: text,
  code_verifier: text,
  resource: z.string().optional(),
});
export type CodePayload = z.output<typeof codePayload>;

const refreshPayload = z.object({
  grant_type: z.literal("refresh_token"),
  client_id: text,
  refresh_token: text,
  resource: z.string().optional(),
});
export type RefreshPayload = z.output<typeof refreshPayload>;

export const tokenPayload = z.discriminatedUnion("grant_type", [codePayload, refreshPayload]);
export type TokenPayload = z.output<typeof tokenPayload>;
