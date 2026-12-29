import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Signs data that is handed out and comes back later, so that nobody can change or invent it.
 * The content is only signed, not encrypted: whoever has the token can read it.
 */
export function signToken(content: object, key: string): string {
  const encoded = Buffer.from(JSON.stringify(content)).toString("base64url");
  return `${encoded}.${getSignature(encoded, key)}`;
}

/** The content of the token, or undefined if it was not signed with the key. */
export function readToken<Content extends object>(token: string, key: string): Content | undefined {
  const [encoded, signature, ...rest] = token.split(".");
  if (!signature || rest.length > 0) return undefined;
  if (!safeCompare(signature, getSignature(encoded, key))) return undefined;
  return JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as Content;
}

/** Compares without revealing through the time taken how much of the values is equal. */
export function safeCompare(a: string, b: string): boolean {
  const [bufferA, bufferB] = [Buffer.from(a), Buffer.from(b)];
  return bufferA.length === bufferB.length && timingSafeEqual(bufferA, bufferB);
}

function getSignature(encoded: string, key: string): string {
  return createHmac("sha256", key).update(encoded).digest("base64url");
}
