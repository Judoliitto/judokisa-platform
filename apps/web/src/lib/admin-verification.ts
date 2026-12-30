import type { components } from "@judokisa/api-client";

export type VerificationCheck = components["schemas"]["VerificationCheck"];
export type VerificationMethod = NonNullable<VerificationCheck["check"]>;

export const MAX_CHECK_NOTE = 1000;
export const VERIFICATION_METHODS = ["club", "phone", "in_person", "other"] as const;

export interface VerificationInput {
  method: VerificationMethod | "";
  note: string;
}

export type VerificationError = "method" | "note";

export function verificationCheck({
  method,
  note,
}: VerificationInput): { body: VerificationCheck } | { field: VerificationError } {
  if (!method) return { field: "method" };
  const trimmed = note.trim();
  if (method === "other" && !trimmed) return { field: "note" };
  return { body: { check: method, ...(trimmed && { checkNote: trimmed }) } };
}
