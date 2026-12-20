// Tests for the logging helper. Test data from specs/sample-data.md only.
//
// The `@ts-expect-error` lines are the build half of AC-PRV-005: if the helper
// ever starts accepting a Person object, an email address or a request body,
// the directive becomes unused and `pnpm typecheck` fails.
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { code, createLogger, errorFields, INVALID_ID, logId, type Logger } from "./index.ts";

/** Eetu Lehtinen, sample-data.md §1: a child registered by his guardian Sanna. */
const eetu = {
  id: "0194a3c2-7b1e-7c3a-9f00-000000000101",
  firstName: "Eetu",
  lastName: "Lehtinen",
  dateOfBirth: "2017-03-14",
  club: "Vantaan Jukara",
  contactName: "Sanna Lehtinen",
  contactEmail: "sanna.lehtinen@example.com",
  contactPhone: "040 000 0001",
};
const competitionId = "0194a3c2-7b1e-7c3a-9f00-000000000201";
const requestId = "0194a3c2-7b1e-7c3a-9f00-0000000000aa";

const PERSONAL = [
  "Eetu",
  "Lehtinen",
  "Sanna",
  "Vantaan",
  "2017-03-14",
  "14.3.2017",
  "sanna.lehtinen@example.com",
  "040 000 0001",
  "0400000001",
];

function capture(options: { level?: "debug" | "info" } = {}): {
  log: Logger;
  lines: () => Record<string, unknown>[];
  raw: string[];
} {
  const raw: string[] = [];
  const log = createLogger({
    requestId,
    level: options.level,
    sink: (line) => raw.push(line),
    now: () => new Date("2027-03-01T10:00:00.000Z"),
  });
  return {
    log,
    raw,
    lines: () => raw.map((line) => JSON.parse(line) as Record<string, unknown>),
  };
}

function assertNoPersonalData(raw: string[]): void {
  for (const line of raw) {
    for (const value of PERSONAL) {
      assert.ok(!line.includes(value), `log line contains "${value}": ${line}`);
    }
  }
}

/** A stand-in for the registration handler until it is built (slice 1, #32). */
function processRegistration(log: Logger, person: typeof eetu): void {
  const started = 0;
  const entryId = logId("0194a3c2-7b1e-7c3a-9f00-000000000301");
  log.info("request.received", { actionId: code("registration.create") });
  log.info("registration.created", {
    actionId: code("registration.create"),
    personId: logId(person.id),
    competitionId: logId(competitionId),
    entryId,
    outcome: code("accepted"),
    durationMs: 12 - started,
  });
}

describe("AC-PRV-005 Logs carry no personal data", () => {
  it("AC-PRV-005: the helper refuses a Person object, an email address or a request body", () => {
    const { log, raw, lines } = capture();
    const requestBody: unknown = { firstName: eetu.firstName, email: eetu.contactEmail };

    // Build-time refusal.
    // @ts-expect-error A Person object is not log fields.
    log.info("registration.created", eetu);
    // @ts-expect-error An email address is not a log value.
    log.info("registration.created", { contact: eetu.contactEmail });
    // @ts-expect-error A request body (unknown) is not log fields.
    log.info("registration.created", requestBody);
    // @ts-expect-error A request body is not a log value either.
    log.info("registration.created", { payload: requestBody });
    // @ts-expect-error Free text is not a code.
    log.info("registration.created", { outcome: code(eetu.firstName) });
    // @ts-expect-error Free text is not an event name.
    log.info(eetu.contactEmail);
    // @ts-expect-error Keys taken from data (an index signature) are refused.
    log.info("registration.created", { [eetu.lastName]: 1 } as Record<string, number>);

    // Run-time refusal of whatever gets past the types through a cast.
    const bypass = log as unknown as { info: (event: string, fields?: unknown) => void };
    bypass.info("registration.created", eetu);
    bypass.info("registration.created", { contact: eetu.contactEmail });
    bypass.info("registration.created", requestBody);
    bypass.info("registration.created", { payload: requestBody });
    bypass.info("registration.created", { reason: "Eetu Lehtinen" });
    bypass.info("registration.created", { reason: eetu.contactPhone });
    bypass.info("registration.created", { reason: eetu.dateOfBirth });
    bypass.info(eetu.contactEmail);

    assertNoPersonalData(raw);
    // Eetu's own `id` is a UUID under a neutral key, so it is the one field kept.
    assert.deepEqual(lines()[7], { ...lines()[7], id: eetu.id, rejectedFields: 7 });
    assert.equal(lines().at(-1)?.["event"], "invalid_code");
    for (const line of lines().slice(8, -1)) {
      assert.ok(Number(line["rejectedFields"]) >= 1, JSON.stringify(line));
    }
  });

  it("AC-PRV-005: a registration request's log lines contain only IDs, the action ID and the outcome", () => {
    const { log, raw, lines } = capture();

    processRegistration(log, eetu);

    assertNoPersonalData(raw);
    assert.equal(lines().length, 2);
    for (const line of lines()) {
      assert.equal(line["requestId"], requestId);
      assert.equal(line["actionId"], "registration.create");
      assert.equal(line["rejectedFields"], undefined);
      for (const [key, value] of Object.entries(line)) {
        if (key === "time" || key === "level" || key === "event") continue;
        assert.ok(
          key === "requestId" || key.endsWith("Id")
            ? /^[0-9a-f-]{36}$/.test(String(value)) || key === "actionId"
            : key === "outcome" || key === "durationMs",
          `unexpected field ${key}`,
        );
      }
    }
    assert.deepEqual(lines()[1], {
      time: "2027-03-01T10:00:00.000Z",
      level: "info",
      event: "registration.created",
      requestId,
      actionId: "registration.create",
      personId: eetu.id,
      competitionId,
      entryId: "0194a3c2-7b1e-7c3a-9f00-000000000301",
      outcome: "accepted",
      durationMs: 12,
    });
  });
});

describe("logging helper", () => {
  it("logId() accepts only UUIDs", () => {
    assert.equal(logId(eetu.id.toUpperCase()), eetu.id);
    assert.equal(logId(eetu.contactEmail), INVALID_ID);
    assert.equal(logId("Eetu Lehtinen"), INVALID_ID);
  });

  it("refuses fields whose names mark personal data, whatever the value", () => {
    const { log, lines } = capture();
    const id = logId(eetu.id);
    log.info("person.viewed", { firstName: id, contactEmail: id, ipAddress: id, personId: id });
    assert.deepEqual(lines()[0], { ...lines()[0], personId: eetu.id, rejectedFields: 3 });
    assert.equal(lines()[0]?.["firstName"], undefined);
  });

  it("keeps requestId, time, level and event from being overwritten", () => {
    const { log, lines } = capture();
    const bypass = log as unknown as { info: (event: string, fields?: unknown) => void };
    bypass.info("request.received", { requestId: eetu.id, level: "error" });
    assert.equal(lines()[0]?.["requestId"], requestId);
    assert.equal(lines()[0]?.["level"], "info");
    assert.equal(lines()[0]?.["rejectedFields"], 2);
  });

  it("makes a new request ID when the given one is not a UUID", () => {
    const raw: string[] = [];
    const log = createLogger({ requestId: eetu.contactEmail, sink: (line) => raw.push(line) });
    log.info("request.received");
    assert.match(log.requestId, /^[0-9a-f-]{36}$/);
    assertNoPersonalData(raw);
  });

  it("child loggers add their fields to every line", () => {
    const { log, lines } = capture();
    const child = log.child({ accountId: logId(eetu.id) });
    child.warn("registration.rejected", { reasonCode: code("capacity_full"), count: 3 });
    assert.equal(lines()[0]?.["accountId"], eetu.id);
    assert.equal(lines()[0]?.["reasonCode"], "capacity_full");
    assert.equal(lines()[0]?.["level"], "warn");
  });

  it("drops lines below the minimum level", () => {
    const { log, lines } = capture();
    log.debug("cache.miss");
    log.info("cache.hit");
    assert.deepEqual(
      lines().map((line) => line["event"]),
      ["cache.hit"],
    );
  });

  it("errorFields() gives the error type and file location, never the message", () => {
    const { log, raw, lines } = capture();
    const error = new TypeError(`duplicate key: ${eetu.contactEmail}`);
    log.error("request.failed", { ...errorFields(error), entryId: logId(eetu.id) });
    assertNoPersonalData(raw);
    assert.equal(lines()[0]?.["errorType"], "TypeError");
    assert.match(String(lines()[0]?.["errorAt"]), /^index\.test\.ts:\d+:\d+$/);
    assert.equal(lines()[0]?.["rejectedFields"], undefined);
  });

  it("errorFields() handles values that are not errors", () => {
    assert.deepEqual(errorFields(eetu.contactEmail), { errorType: "NonError", errorAt: null });
  });

  it("never throws when the sink fails", () => {
    const log = createLogger({
      sink: () => {
        throw new Error("sink down");
      },
    });
    assert.doesNotThrow(() => {
      log.error("request.failed");
    });
  });
});

describe("personal field names (BR-PRV-010)", () => {
  const rejected = (key: string): boolean => {
    const { log, lines } = capture();
    const bypass = log as unknown as { info: (event: string, fields: unknown) => void };
    bypass.info("registration.created", { [key]: 1 });
    return lines()[0]?.["rejectedFields"] === 1;
  };

  it("drops lower-case compounds and upper-case acronyms", () => {
    for (const key of [
      "firstname",
      "lastname",
      "emailaddress",
      "phonenumber",
      "dateofbirth",
      "clientIP",
      "clientIPv4",
      "ipAddress",
      "memberDOB",
      "userSSN",
      "contactInfo",
    ]) {
      assert.ok(rejected(key), key);
    }
  });

  it("keeps ordinary field names", () => {
    for (const key of ["personId", "durationMs", "recipientCount", "skipped", "lastAttempt"]) {
      assert.ok(!rejected(key), key);
    }
  });
});
