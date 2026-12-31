// Structured JSON logging that carries no personal data (AGENTS.md hard rule 2,
// specs/privacy-and-data.md §8, BR-PRV-010).
//
// A log line may hold only:
// - record IDs (UUIDs), made with `logId()`;
// - codes written in the source code (event names, action IDs, reason codes,
//   outcomes), made with `code()`;
// - numbers (durations, counts), booleans and null.
//
// A plain `string` is never accepted, so free text from a request or a record
// (a name, an email, a request body) can't reach a log line without a compile
// error. The runtime checks below are a second line of defence for values that
// get past the types through `any` or a cast: they drop the value and count it
// in `rejectedFields`, and never write it out.
//
// Field keys are deliberately conservative: any occurrence of name, email,
// phone, birth, address, password or contact is rejected, regardless of value.
// This also rejects benign keys such as hostname, filename, rename, routeName,
// macAddress, contactCount and contactId. Use keys without those fragments
// (for example hostCode, fileCode, routeCode or relatedCount). Record references
// must still use logId(); keys do not make personal values safe to log.

import { randomUUID } from "node:crypto";

declare const brand: unique symbol;

/** A record ID (UUID) that may be logged. Make one with `logId()`. */
export type LogId = string & { readonly [brand]: "LogId" };

/** A code from the source code (action ID, reason code, outcome). Make one with `code()`. */
export type LogCode = string & { readonly [brand]: "LogCode" };

/** Every value a log field may hold. */
export type LogValue = LogId | LogCode | number | boolean | null;

/** Log fields: written-out keys, safe values. */
export type LogFields = Readonly<Record<string, LogValue | undefined>>;

export type LogLevel = "debug" | "info" | "warn" | "error";

/** Only a string literal type, never `string` itself. */
type Literal<T extends string> = T & (string extends T ? never : unknown);

/** Only an object type with written-out keys, never an index signature. */
type LiteralKeys<F> = F & (string extends keyof F ? never : unknown);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** Lower-case words joined by `_` or `.`: `registration.create`, `capacity_full`. */
const CODE = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)*$/;
const CODE_MAX = 64;
/** Error class names such as `TypeError`. */
const ERROR_TYPE = /^[A-Z][A-Za-z0-9]{0,63}$/;
/**
 * What PostgreSQL calls an error: five characters. Each has a digit, so no name can pass for one.
 * None starts with E, as Node.js's own codes do (E2BIG).
 */
const SQL_STATE = /^(?!E)(?=.*\d)[0-9A-Z]{5}$/;
/** A stack location reduced to `file.ts:12:5`. */
const LOCATION = /^[A-Za-z0-9_.-]{1,100}:\d{1,6}:\d{1,6}$/;
/** A line of a stack trace that has a place. */
const FRAME = /^\s+at .*?([^/\\():\s]+):(\d+):(\d+)\)?$/;
/**
 * Places that don't tell which code failed: libraries, Node.js itself, and the two wrappers in
 * packages/db that every query goes through.
 */
const PASSED_THROUGH =
  /[/\\]node_modules[/\\]|\bnode:|[/\\]packages[/\\]db[/\\]src[/\\](?:transaction|reads)\.ts:/;
/** Field names: camelCase, written in the source code. */
const KEY = /^[a-z][a-zA-Z0-9]{0,63}$/;

/** Words that mark a field as personal data whatever its value (privacy-and-data.md §8). */
const PERSONAL_KEY_WORDS = new Set([
  "name",
  "names",
  "email",
  "mail",
  "phone",
  "mobile",
  "birth",
  "birthday",
  "dob",
  "address",
  "street",
  "token",
  "password",
  "secret",
  "cookie",
  "otp",
  "body",
  "query",
  "ip",
  "hetu",
  "ssn",
  "contact",
]);

/**
 * Personal words long enough to find inside a key written as one word
 * (`firstname`, `emailaddress`). Short ones (`ip`, `dob`) would hit ordinary words.
 */
const PERSONAL_KEY_PARTS = ["name", "email", "phone", "birth", "address", "password", "contact"];

const RESERVED_KEYS = new Set(["time", "level", "event", "requestId", "rejectedFields"]);

/** Written in place of an ID or code that failed its check. Never the input itself. */
export const INVALID_ID = "invalid_id" as LogId;
export const INVALID_CODE = "invalid_code" as LogCode;

/**
 * Marks a record ID as loggable. Only a UUID passes; anything else becomes
 * `invalid_id`, so a name or email given by mistake is never written.
 */
export function logId(value: string): LogId {
  const lower = value.toLowerCase();
  return UUID.test(lower) ? (lower as LogId) : INVALID_ID;
}

/**
 * Marks a code written in the source code as loggable. The argument must be a
 * string literal (`code("capacity_full")`); a `string` from a request or a
 * record is a compile error.
 */
export function code<const T extends string>(value: Literal<T>): LogCode {
  return isCode(value) ? (value as string as LogCode) : INVALID_CODE;
}

export type ErrorFields = {
  readonly errorType: LogCode;
  /** Only for a database error: `sqlstate_42p01` means that a table is missing. */
  readonly sqlState?: LogCode;
  readonly errorAt: LogCode | null;
};

/**
 * The error's class name, a database error's code, and the place in our own code. Never its
 * message or other fields, which can hold request data.
 */
export function errorFields(error: unknown): ErrorFields {
  if (!(error instanceof Error)) return { errorType: "NonError" as LogCode, errorAt: null };
  const given = "code" in error && typeof error.code === "string" ? error.code : "";
  const fromDatabase = SQL_STATE.test(given);
  // The name of PostgreSQL's own errors is "error", which says nothing.
  const unnamed = fromDatabase ? "DatabaseError" : "UnknownError";
  return {
    errorType: (ERROR_TYPE.test(error.name) ? error.name : unnamed) as LogCode,
    ...(fromDatabase ? { sqlState: `sqlstate_${given.toLowerCase()}` as LogCode } : {}),
    errorAt: errorPlace(typeof error.stack === "string" ? error.stack : ""),
  };
}

export interface Logger {
  readonly requestId: LogId;
  debug<E extends string, F extends LogFields>(event: Literal<E>, fields?: LiteralKeys<F>): void;
  info<E extends string, F extends LogFields>(event: Literal<E>, fields?: LiteralKeys<F>): void;
  warn<E extends string, F extends LogFields>(event: Literal<E>, fields?: LiteralKeys<F>): void;
  error<E extends string, F extends LogFields>(event: Literal<E>, fields?: LiteralKeys<F>): void;
  /** A logger that adds `fields` to every line, e.g. the signed-in account's ID. */
  child<F extends LogFields>(fields: LiteralKeys<F>): Logger;
}

export interface LoggerOptions {
  /**
   * The request ID, e.g. from the incoming `x-request-id` header or the Lambda
   * request ID. Used only if it is a UUID; otherwise a new one is made.
   */
  requestId?: string | undefined;
  /** Lowest level written. Default `info`. */
  level?: LogLevel | undefined;
  /** Where each JSON line goes. Default: standard output (CloudWatch on Lambda). */
  sink?: ((line: string) => void) | undefined;
  /** Clock, for tests. */
  now?: (() => Date) | undefined;
}

const LEVELS: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40 };

/** One logger per request: every line it writes carries the same `requestId`. */
export function createLogger(options: LoggerOptions = {}): Logger {
  const given = options.requestId?.toLowerCase();
  const requestId = (given !== undefined && UUID.test(given) ? given : randomUUID()) as LogId;
  const settings: Settings = {
    requestId,
    minLevel: LEVELS[options.level ?? "info"],
    sink: options.sink ?? ((line) => process.stdout.write(line + "\n")),
    now: options.now ?? (() => new Date()),
  };
  return makeLogger(settings, {});
}

interface Settings {
  requestId: LogId;
  minLevel: number;
  sink: (line: string) => void;
  now: () => Date;
}

function makeLogger(settings: Settings, base: LogFields): Logger {
  const write = (level: LogLevel, event: string, fields: LogFields | undefined): void => {
    if (LEVELS[level] < settings.minLevel) return;
    const line: Record<string, string | number | boolean | null> = {
      time: settings.now().toISOString(),
      level,
      event: isCode(event) ? event : INVALID_CODE,
      requestId: settings.requestId,
    };
    let rejected = 0;
    for (const source of [base, fields ?? {}]) {
      for (const [key, value] of Object.entries(source as Record<string, unknown>)) {
        if (value === undefined) continue;
        if (RESERVED_KEYS.has(key) || !isSafeKey(key) || !isSafeValue(key, value)) {
          rejected++;
          continue;
        }
        line[key] = value;
      }
    }
    if (rejected > 0) line["rejectedFields"] = rejected;
    try {
      settings.sink(JSON.stringify(line));
    } catch {
      // Logging must never break the request it describes.
    }
  };
  return {
    requestId: settings.requestId,
    debug: (event, fields) => {
      write("debug", event, fields);
    },
    info: (event, fields) => {
      write("info", event, fields);
    },
    warn: (event, fields) => {
      write("warn", event, fields);
    },
    error: (event, fields) => {
      write("error", event, fields);
    },
    child: (fields) => makeLogger(settings, { ...base, ...(fields as LogFields) }),
  };
}

function isCode(value: string): boolean {
  return value.length <= CODE_MAX && CODE.test(value);
}

function isSafeKey(key: string): boolean {
  if (!KEY.test(key)) return false;
  const lower = key.toLowerCase();
  if (PERSONAL_KEY_PARTS.some((part) => lower.includes(part))) return false;
  // A run of capitals is one word: `clientIP` is `client` + `ip`, `IPv4` counts as `ip`.
  const words = key.replace(/IPv[46]/g, "Ip").split(/(?<![A-Z])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])/);
  return !words.some((word) => PERSONAL_KEY_WORDS.has(word.toLowerCase()));
}

function isSafeValue(key: string, value: unknown): value is LogValue {
  switch (typeof value) {
    case "number":
      return Number.isFinite(value);
    case "boolean":
      return true;
    case "string":
      if (key === "errorType") return ERROR_TYPE.test(value);
      if (key === "errorAt") return LOCATION.test(value);
      return UUID.test(value) || isCode(value);
    case "object":
      return value === null;
    default:
      return false;
  }
}

/**
 * `at fn (/path/to/file.ts:12:5)` → `file.ts:12:5`; only the file name, no directories. The first
 * place in our own code after the database wrappers, or the very first one if there is none.
 */
function errorPlace(stack: string): LogCode | null {
  const frames = stack.split("\n").filter((line) => FRAME.test(line));
  const frame = frames.find((line) => !PASSED_THROUGH.test(line)) ?? frames[0] ?? "";
  const [, file = "", line = "", column = ""] = FRAME.exec(frame) ?? [];
  const location = `${file}:${line}:${column}`;
  return LOCATION.test(location) ? (location as LogCode) : null;
}
