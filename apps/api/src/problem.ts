// Error responses: RFC 9457 Problem Details (specs/api/conventions.md §5).
//
// A problem body never carries personal data, stack traces or internal paths (BR-API-002,
// hard rule 2). It is built only from:
// - a code and a title/detail written in the source code (string literals, never request data);
// - params and field issues whose values are numbers, booleans, null, record IDs (UUIDs) or
//   codes written in the source code;
// - the request ID as `traceId`.
// As with @judokisa/log, the types are the main guard and the runtime checks below a second
// line of defence for values that get past them through `any` or a cast: such values are
// dropped, never sent.

declare const brand: unique symbol;

/** A record ID that may appear in a problem. Make one with `problemId()`. */
export type ProblemId = string & { readonly [brand]: "ProblemId" };
/** A code or allowed value written in the source code. Make one with `problemCode()`. */
export type ProblemCode = string & { readonly [brand]: "ProblemCode" };

export type ProblemValue = ProblemId | ProblemCode | number | boolean | null;
export type ProblemParams = Readonly<Record<string, ProblemValue | readonly ProblemValue[]>>;

/** Only a string literal type, never `string` itself. */
type Literal<T extends string> = T & (string extends T ? never : unknown);

export interface FieldIssue {
  /** JSON Pointer into the request body, e.g. `/weightClass` or `/participants/0`. */
  readonly pointer: string;
  readonly code: ProblemCode;
  readonly params?: ProblemParams;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** Codes and allowed values: lower case, digits and `_ . + -`, e.g. `age_ineligible`, `-44`. */
const VALUE = /^[a-z0-9_.+-]{1,64}$/;
/** A date or time could be a date of birth; never sent as a plain value. */
const DATE_LIKE = /\d{4}-\d{2}-\d{2}|\d{1,2}\.\d{1,2}\.\d{4}/;
const PROBLEM_CODE = /^[a-z][a-z0-9_]{0,63}$/;
/** Field names written in the source code (camelCase) or array indexes. */
const POINTER_SEGMENT = /^(?:[a-z][a-zA-Z0-9]{0,63}|\d{1,6})$/;
const PARAM_KEY = /^[a-z][a-zA-Z0-9]{0,63}$/;

export function problemId(value: string): ProblemId {
  const lower = value.toLowerCase();
  if (!UUID.test(lower)) throw new TypeError("problemId() takes a UUID");
  return lower as ProblemId;
}

export function problemCode<const T extends string>(value: Literal<T>): ProblemCode {
  if (!isSafeValue(value)) throw new TypeError("problemCode() takes a lower-case code");
  return value as string as ProblemCode;
}

/** Titles and developer details of the shared codes (openapi.yaml ProblemCode). */
const SHARED: Record<string, { title: string; detail: string }> = {
  malformed_request: { title: "Malformed request", detail: "The request could not be parsed." },
  multiple_credentials: {
    title: "Multiple credentials",
    detail: "Send at most one credential per request.",
  },
  if_match_required: { title: "If-Match required", detail: "Send the If-Match header." },
  unauthenticated: {
    title: "Unauthenticated",
    detail: "A valid credential is needed for this operation.",
  },
  forbidden: { title: "Forbidden", detail: "The caller may not do this action." },
  operation_not_offered: {
    title: "Operation not offered",
    detail: "The key is valid, but this operation is not offered to outside apps.",
  },
  not_found: { title: "Not found", detail: "The resource does not exist or is not visible." },
  conflict: { title: "Conflict", detail: "The request conflicts with the current state." },
  idempotency_key_reused: {
    title: "Idempotency key reused",
    detail: "The same Idempotency-Key was used with a different body.",
  },
  version_mismatch: { title: "Version mismatch", detail: "If-Match does not match." },
  payload_too_large: { title: "Payload too large", detail: "The request body is over 1 MB." },
  unsupported_media_type: {
    title: "Unsupported media type",
    detail: "The operation does not take a body of this Content-Type.",
  },
  validation_failed: { title: "Validation failed", detail: "One or more fields are invalid." },
  unknown_field: {
    title: "Unknown field",
    detail: "The request has a field the operation does not define.",
  },
  rate_limited: { title: "Rate limited", detail: "Too many requests; see Retry-After." },
  internal_error: { title: "Internal error", detail: "The server failed; quote the traceId." },
  service_unavailable: { title: "Service unavailable", detail: "Try again later." },
};

export interface ProblemOptions {
  readonly params?: ProblemParams;
  readonly errors?: readonly FieldIssue[];
  readonly headers?: Readonly<Record<string, string>>;
}

/**
 * A problem answer. Handlers throw one made with `problem()`; the router turns it into the
 * response. Its message is the code only, so a logged or rethrown problem carries no data.
 */
export class ApiProblem extends Error {
  override name = "ApiProblem";
  readonly status: number;
  readonly code: string;
  readonly options: ProblemOptions;

  /** Use `problem()`, which takes the code only as a string literal. */
  constructor(status: number, problemCode: string, options: ProblemOptions = {}) {
    const safeCode = PROBLEM_CODE.test(problemCode) ? problemCode : "internal_error";
    super(safeCode);
    this.status = status >= 400 && status <= 599 ? status : 500;
    this.code = safeCode;
    this.options = options;
  }
}

/**
 * Makes a problem to throw: `throw problem(422, "validation_failed", { errors })`. The code is
 * a string literal: a shared code from openapi.yaml or the feature's own (`registration_closed`).
 */
export function problem<const C extends string>(
  status: number,
  problemCode: Literal<C>,
  options: ProblemOptions = {},
): ApiProblem {
  return new ApiProblem(status, problemCode, options);
}

export interface ProblemBody {
  type: string;
  title: string;
  status: number;
  code: string;
  detail?: string;
  params?: Record<string, unknown>;
  errors?: { pointer: string; code: string; params?: Record<string, unknown> }[];
  traceId: string;
}

/** The response body for a problem, with every value checked again at runtime. */
export function problemBody(problem: ApiProblem, traceId: string): ProblemBody {
  const shared = SHARED[problem.code];
  const body: ProblemBody = {
    type: `https://judokisa.fi/api/problems/${problem.code.replaceAll("_", "-")}`,
    title: shared?.title ?? problem.code,
    status: problem.status,
    code: problem.code,
    traceId,
  };
  if (shared) body.detail = shared.detail;
  const params = safeParams(problem.options.params);
  if (params) body.params = params;
  if (problem.options.errors) {
    body.errors = problem.options.errors.map((issue) => {
      const item: { pointer: string; code: string; params?: Record<string, unknown> } = {
        pointer: safePointer(issue.pointer),
        code: isSafeValue(issue.code) ? issue.code : "invalid",
      };
      const issueParams = safeParams(issue.params);
      if (issueParams) item.params = issueParams;
      return item;
    });
  }
  return body;
}

function isSafeValue(value: unknown): boolean {
  if (value === null || typeof value === "boolean") return true;
  if (typeof value === "number") return Number.isFinite(value);
  if (typeof value !== "string") return false;
  if (UUID.test(value)) return true;
  return VALUE.test(value) && !DATE_LIKE.test(value);
}

function safeParams(params: unknown): Record<string, unknown> | undefined {
  if (params === undefined || params === null || typeof params !== "object") return undefined;
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(params)) {
    if (!PARAM_KEY.test(key)) continue;
    if (Array.isArray(value)) {
      const safe = (value as unknown[]).filter(isSafeValue);
      if (safe.length === value.length) result[key] = safe;
    } else if (isSafeValue(value)) {
      result[key] = value;
    }
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

/** A pointer whose segments are not field names or indexes becomes the root (""). */
function safePointer(pointer: unknown): string {
  if (typeof pointer !== "string" || pointer === "") return "";
  const segments = pointer.split("/");
  if (segments[0] !== "") return "";
  return segments.slice(1).every((segment) => POINTER_SEGMENT.test(segment)) ? pointer : "";
}
