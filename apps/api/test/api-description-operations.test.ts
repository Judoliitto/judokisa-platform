// AC-API-007: every operation offered to outside apps is fully described (features/open-api.md).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { Ajv2020 } from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { describeApi, readContract, type Contract } from "../src/api-description.ts";
import { API_BASE, createApp } from "../src/app.ts";
import { routes } from "../src/routes/index.ts";
import { testServices } from "./services.ts";

/**
 * Offered with a key from issue #774 on, and described already. Until openapi.yaml marks them
 * `app-key` they are added to the description here.
 */
const OFFERED_NEXT = ["getClassResults", "searchCompetitors"];

/** Status and codes of each error that an operation can answer. */
const KEY = {
  401: ["unauthenticated"],
  429: ["rate_limited"],
  500: ["internal_error"],
  // A request with a key that can't be counted (src/app.ts).
  503: ["service_unavailable"],
};
const PLAIN = { ...KEY, 400: ["multiple_credentials"] };
const RECORD = { ...PLAIN, 404: ["not_found"] };
const PAGED = { ...KEY, 400: ["malformed_request", "multiple_credentials"] };
const ERRORS: Record<string, Record<string, string[]>> = {
  getApiDescription: PLAIN,
  listCompetitions: PAGED,
  getCompetition: RECORD,
  listCompetitionCategories: RECORD,
  getCompetitionVideo: RECORD,
  listClubs: PAGED,
  listPublicCompetitors: RECORD,
  getCompetitorPage: RECORD,
  listCompetitionResults: RECORD,
  getClubMedals: RECORD,
  getClassResults: RECORD,
  searchCompetitors: {
    ...PAGED,
    413: ["payload_too_large"],
    415: ["unsupported_media_type"],
    422: ["unknown_field", "validation_failed"],
  },
};

/** What an outside developer can't follow: IDs of our specs, their sections and their files. */
const INTERNAL = [
  /\b(?:BR|AC|NTF)-[A-Z]+-\d+/,
  /\bADR-\d+/,
  /\bQ\d{1,3}\b/,
  /§/,
  /#\d+/,
  /[\w-]\.(?:md|ya?ml)\b/,
  /\b(?:features|specs)\//,
];

interface Media {
  schema?: object;
  example?: unknown;
}
interface Response_ {
  description?: string;
  content?: Record<string, Media>;
}
interface Described {
  operationId: string;
  summary?: string;
  description?: string;
  requestBody?: { content: Record<string, Media> };
  responses: Record<string, Response_ | { $ref: string }>;
}

const contract = readContract();
const withNext = structuredClone(contract);
for (const item of Object.values(withNext.paths)) {
  for (const operation of Object.values(item) as Described[]) {
    if (OFFERED_NEXT.includes(operation.operationId)) {
      Object.assign(operation, { "x-public-api": "app-key" });
    }
  }
}

const description = describeApi(withNext, routes);
const operations = Object.values(description.paths).flatMap((item) =>
  Object.entries(item)
    .filter(([method]) => method !== "parameters")
    .map(([, operation]) => operation as Described),
);

function resolve(response: Response_ | { $ref: string }): Response_ {
  if (!("$ref" in response)) return response;
  const name = response.$ref.split("/").at(-1) ?? "";
  return description.components?.["responses"]?.[name] as Response_;
}

const ajv = new Ajv2020({ strict: false, allErrors: true });
addFormats.default(ajv);

function assertFits(media: Media | undefined, where: string): void {
  assert.ok(media?.schema, `${where} has no schema`);
  assert.ok(media.example !== undefined, `${where} has no example`);
  const validate = ajv.compile({ ...media.schema, components: description.components });
  assert.ok(validate(media.example), `${where}: ${ajv.errorsText(validate.errors)}`);
}

/** Every string under a node, with where it is. */
function strings(node: unknown, at = ""): [string, string][] {
  if (typeof node === "string") return [[at, node]];
  if (typeof node !== "object" || node === null) return [];
  return Object.entries(node).flatMap(([key, value]) => strings(value, `${at}/${key}`));
}

function assertNoInternalTexts(document: Contract): void {
  const found = strings(document).filter(([, text]) =>
    INTERNAL.some((pattern) => pattern.test(text)),
  );
  assert.deepEqual(found, []);
}

describe("AC-API-007: every offered operation is fully described", () => {
  it("covers the offered operations", () => {
    assert.deepEqual(
      operations.map((one) => one.operationId).toSorted(),
      Object.keys(ERRORS).sort(),
    );
  });

  for (const operation of operations) {
    const id = operation.operationId;

    it(`${id} has its texts, error codes and an example answer`, () => {
      assert.ok(operation.summary?.trim(), "summary");
      assert.ok(operation.description?.trim(), "description");

      const errors: Record<string, string[]> = {};
      let answers = 0;
      for (const [status, declared] of Object.entries(operation.responses)) {
        const response = resolve(declared);
        if (status.startsWith("2")) {
          answers += 1;
          assertFits(response.content?.["application/json"], `${id} ${status}`);
        } else if (!status.startsWith("3")) {
          assert.deepEqual(Object.keys(response.content ?? {}), ["application/problem+json"]);
          errors[status] = [...(response.description ?? "").matchAll(/^- `([a-z_]+)`:/gm)]
            .map((match) => match[1] ?? "")
            .sort();
        }
      }
      assert.ok(answers > 0, "no successful answer");
      assert.deepEqual(errors, ERRORS[id]);

      if (operation.requestBody) {
        assertFits(operation.requestBody.content["application/json"], `${id} request`);
      }
    });
  }

  it("uses only made-up people and the clubs of sample-data.md in its examples", () => {
    const known = ["sample-data.md", "appendix-clubs.md"]
      .map((file) => readFileSync(new URL(`../../../specs/${file}`, import.meta.url), "utf8"))
      .join("\n");
    const words = new Set(known.match(/[\p{L}\d][\p{L}\d:-]*/gu));
    const named = new Set([
      "firstName",
      "lastName",
      "name",
      "competitionName",
      "venueName",
      "club",
    ]);
    const examples = operations.flatMap((operation) =>
      Object.values(operation.responses).flatMap((response) =>
        Object.values(resolve(response).content ?? {}).map((media) => media.example),
      ),
    );
    const unknown = strings(examples)
      // A class is named by its category and weight, and a category's name is under `name/fi`.
      .filter(([at]) => named.has(at.split("/").at(-1) ?? ""))
      .flatMap(([, text]) => text.match(/[\p{L}\d][\p{L}\d:-]*/gu) ?? [])
      .filter((word) => !words.has(word) && !/^[A-Z]\d{2}-\d+$/.test(word));
    assert.deepEqual(unknown, []);
  });

  it("has no ID or file name of the specs in any text, open or closed", async () => {
    assertNoInternalTexts(description);
    assertNoInternalTexts(describeApi(withNext, routes, { keyRequired: true }));

    // And in what is really served.
    const app = createApp({
      routes,
      services: testServices("2026-11-20T10:00:00Z"),
      logSink: () => undefined,
    });
    const response = await app.request(`http://localhost${API_BASE}/openapi.json`);
    assert.equal(response.status, 200);
    assertNoInternalTexts((await response.json()) as Contract);
  });
});
