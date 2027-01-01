// AC-API-006: the API's own description (specs/features/open-api.md), made from openapi.yaml.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Validator } from "@seriousme/openapi-schema-validator";
import { describeApi, type Contract } from "../src/api-description.ts";
import { API_BASE, createApp } from "../src/app.ts";
import { readContract } from "../src/contract-source.ts";
import { routes } from "../src/routes/index.ts";
import { testServices } from "./services.ts";

/** Every `$ref` under a node. */
function refs(node: unknown): string[] {
  if (typeof node !== "object" || node === null) return [];
  return Object.entries(node).flatMap(([key, value]) =>
    key === "$ref" ? [String(value)] : refs(value),
  );
}

function componentRefs(description: Contract): string[] {
  return Object.entries(description.components ?? {}).flatMap(([type, section]) =>
    type === "securitySchemes"
      ? []
      : Object.keys(section ?? {}).map((name) => `#/components/${type}/${name}`),
  );
}

async function assertValid(description: Contract): Promise<void> {
  const validator = new Validator();
  const result = await validator.validate(structuredClone(description));
  assert.equal(result.valid, true, JSON.stringify(result.errors));
  assert.equal(validator.version, "3.1");
}

/** `method path` of each operation, with its `security`. */
function operations(description: Contract): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(description.paths).flatMap(([path, item]) =>
      Object.entries(item)
        .filter(([method]) => method !== "parameters")
        .map(([method, operation]) => [
          `${method} ${path}`,
          (operation as { security: unknown }).security,
        ]),
    ),
  );
}

const OPTIONAL = [{}, { appKey: [] }];
const REQUIRED = [{ appKey: [] }];

describe("GET /openapi.json", () => {
  async function get(): Promise<{ response: Response; description: Contract }> {
    const app = createApp({
      routes,
      services: testServices("2026-11-20T10:00:00Z"),
      logSink: () => undefined,
    });
    const response = await app.request(`http://localhost${API_BASE}/openapi.json`);
    return { response, description: (await response.json()) as Contract };
  }

  it("AC-API-006: lists the built operations offered to outside apps, as valid OpenAPI 3.1", async () => {
    const { response, description } = await get();
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("content-type"), "application/json");
    assert.equal(
      response.headers.get("cache-control"),
      "public, max-age=60, stale-while-revalidate=300",
    );
    assert.equal(response.headers.get("access-control-allow-origin"), "*");
    await assertValid(description);

    const contract = readContract();
    const offered = routes
      .filter((route) => {
        const operation = contract.paths[route.path]?.[route.method] as Record<string, unknown>;
        return ["public-read", "app-key"].includes(String(operation["x-public-api"]));
      })
      .map((route) => `${route.method} ${route.path}`);
    const listed = Object.keys(operations(description));
    assert.deepEqual(listed.toSorted(), offered.toSorted());
    assert.ok(listed.includes("get /openapi.json"));
    assert.ok(listed.includes("get /competitions"));
    assert.ok(!listed.includes("post /competitions"), "first-party");
    assert.ok(!listed.includes("post /competitions/search"), "first-party");
    assert.ok(!listed.includes("get /persons/{personId}/record"), "first-party");

    // No shared part that no listed operation uses, and no reference to a missing one.
    const used = new Set([...refs(description.paths), ...refs(description.components)]);
    assert.deepEqual(
      componentRefs(description).filter((ref) => !used.has(ref)),
      [],
    );
    assert.deepEqual(
      [...used].filter((ref) => !componentRefs(description).includes(ref)),
      [],
    );
    assert.deepEqual(Object.keys(description.components?.["securitySchemes"] ?? {}), ["appKey"]);
  });

  it("BR-API-014: shows the key as optional by default, but not where only a key gives access", async () => {
    const { description } = await get();
    for (const [operation, security] of Object.entries(operations(description))) {
      const keyOnly = [
        "get /competitions/{competitionId}/results/{classKey}",
        "post /competitors/search",
      ].includes(operation);
      assert.deepEqual(security, keyOnly ? REQUIRED : OPTIONAL, operation);
    }
  });
});

describe("describeApi", () => {
  const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
  const answer = (schema: string) => ({
    "200": { description: "Ok.", content: { "application/json": { schema: ref(schema) } } },
  });
  const operation = (operationId: string, offer: string, schema: string, tag = "shown") => ({
    operationId,
    tags: [tag],
    "x-public-api": offer,
    security: [{ accountToken: [] }],
    responses: answer(schema),
  });
  const contract: Contract = {
    openapi: "3.1.0",
    info: {
      title: "Test",
      version: "1",
      description: "For everyone.",
      "x-description-for-apps": "For apps.",
    },
    tags: [{ name: "shown" }, { name: "hidden" }],
    paths: {
      "/things/{id}": {
        parameters: [{ $ref: "#/components/parameters/Id" }],
        get: operation("getThing", "public-read", "Thing"),
        put: operation("replaceThing", "first-party", "Secret", "hidden"),
      },
      "/keyed": { get: operation("getKeyed", "app-key", "Part") },
      "/own": { get: operation("getOwn", "first-party", "Secret", "hidden") },
      "/later": { get: operation("getLater", "public-read", "Secret", "hidden") },
    },
    components: {
      securitySchemes: {
        accountToken: { type: "http", scheme: "bearer" },
        appKey: { type: "apiKey", in: "header", name: "Judokisa-App-Key" },
      },
      parameters: { Id: { name: "id", in: "path", required: true, schema: ref("Id") } },
      schemas: {
        Thing: { type: "object", properties: { parts: { type: "array", items: ref("Part") } } },
        // Refers back to itself through Thing.
        Part: { type: "object", properties: { thing: ref("Thing") } },
        Id: { type: "string" },
        Secret: { type: "object" },
      },
    },
  };
  const built = [
    { method: "get", path: "/things/{id}" },
    { method: "put", path: "/things/{id}" },
    { method: "get", path: "/keyed" },
    { method: "get", path: "/own" },
  ] as const;

  it("lists public-read and app-key operations that have a route, with what they use", async () => {
    const description = describeApi(contract, built);
    assert.deepEqual(operations(description), {
      "get /things/{id}": OPTIONAL,
      // Offered only with a key, also where the API is open.
      "get /keyed": REQUIRED,
    });
    assert.deepEqual(componentRefs(description).toSorted(), [
      "#/components/parameters/Id",
      "#/components/schemas/Id",
      "#/components/schemas/Part",
      "#/components/schemas/Thing",
    ]);
    assert.deepEqual(description.tags, [{ name: "shown" }]);
    assert.deepEqual(description.info, { title: "Test", version: "1", description: "For apps." });
    assert.ok(description.paths["/things/{id}"]?.["parameters"]);
    await assertValid(description);
  });

  it("BR-API-014: requires the key on every operation where the API is closed", async () => {
    const description = describeApi(contract, built, { keyRequired: true });
    assert.deepEqual(operations(description), {
      "get /things/{id}": REQUIRED,
      "get /keyed": REQUIRED,
    });
    const scheme = description.components?.["securitySchemes"]?.["appKey"] as {
      description: string;
    };
    assert.match(
      scheme.description,
      /`Judokisa-App-Key`.*Every request needs a key, except reading this description\./,
    );
    await assertValid(description);
  });

  it("BR-API-014: reading the description never requires the key", () => {
    const description = describeApi(
      {
        ...contract,
        paths: { "/openapi.json": { get: operation("getApiDescription", "public-read", "Id") } },
      },
      [{ method: "get", path: "/openapi.json" }],
      { keyRequired: true },
    );
    assert.deepEqual(operations(description), { "get /openapi.json": OPTIONAL });
  });

  it("refuses a reference that leads nowhere", () => {
    const broken: Contract = {
      ...contract,
      paths: { "/keyed": { get: operation("getKeyed", "app-key", "Missing") } },
    };
    assert.throws(() => describeApi(broken, built), /leads nowhere/);
  });
});
