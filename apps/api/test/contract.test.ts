// Every route is in specs/api/openapi.yaml with the same operationId and x-permission
// (hard rule 1, operations.md §6, authorization.md §11).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { defineRoute, type Route } from "../src/route.ts";
import { routes } from "../src/routes/index.ts";
import { contractMismatches, readContract, type OpenApiDocument } from "./contract.ts";

describe("OpenAPI contract and x-permission", () => {
  it("every route is in specs/api/openapi.yaml with the same operationId, x-permission and x-cache", () => {
    assert.deepEqual(contractMismatches(routes, readContract()), []);
  });

  describe("the check itself", () => {
    const route: Route = defineRoute({
      operationId: "listCompetitions",
      method: "get",
      path: "/competitions",
      permission: "competition.view_public",
      cache: "public-slow",
      handler: () => Promise.resolve({ body: { items: [], nextCursor: null } }),
    });
    const spec = (operation: object): OpenApiDocument => ({
      paths: { "/competitions": { get: operation } },
    });

    it("passes when the route matches", () => {
      const matching = spec({
        operationId: "listCompetitions",
        "x-permission": "competition.view_public",
        "x-cache": "public-slow",
        "x-public-api": "public-read",
      });
      assert.deepEqual(contractMismatches([route], matching), []);
    });

    it("fails when the route is missing from openapi.yaml", () => {
      assert.match(
        contractMismatches([route], { paths: {} })[0] ?? "",
        /not in specs\/api\/openapi\.yaml/,
      );
      assert.equal(
        contractMismatches([route], { paths: { "/competitions": { post: {} } } }).length,
        1,
      );
    });

    it("fails when the permission differs", () => {
      const other = spec({
        operationId: "listCompetitions",
        "x-permission": "competition.view_manage",
        "x-cache": "public-slow",
        "x-public-api": "public-read",
      });
      assert.match(
        contractMismatches([route], other).join("\n"),
        /x-permission competition\.view_manage/,
      );
    });

    it("fails when the operationId or x-cache differs", () => {
      const other = spec({
        operationId: "getCompetitions",
        "x-permission": "competition.view_public",
        "x-cache": "private",
        "x-public-api": "public-read",
      });
      assert.equal(contractMismatches([route], other).length, 2);
    });

    it("fails when a public read is open to other sites and shouldn't be, or the reverse", () => {
      const operation = {
        operationId: "listCompetitions",
        "x-permission": "competition.view_public",
        "x-cache": "public-slow",
      };
      const firstParty = spec({ ...operation, "x-public-api": "first-party" });
      const publicRead = spec({ ...operation, "x-public-api": "public-read" });
      const closed = { ...route, publicApi: "first-party" } as Route;
      assert.match(contractMismatches([route], firstParty).join("\n"), /is open to other sites/);
      assert.match(contractMismatches([closed], publicRead).join("\n"), /is first-party, but not/);
      assert.deepEqual(contractMismatches([closed], firstParty), []);

      const appKey = spec({ ...operation, "x-public-api": "app-key" });
      const keyed = { ...route, publicApi: "app-key" } as Route;
      assert.match(contractMismatches([route], appKey).join("\n"), /is open to other sites/);
      assert.match(contractMismatches([keyed], publicRead).join("\n"), /is app-key, but not/);
      assert.match(
        contractMismatches([keyed], firstParty).join("\n"),
        /is offered to outside apps/,
      );
      assert.match(contractMismatches([closed], appKey).join("\n"), /is not offered to outside/);
      assert.deepEqual(contractMismatches([keyed], appKey), []);
    });

    it("BR-API-017: fails when an operation is offered to outside apps on one side only", () => {
      const operation = {
        operationId: "listCompetitions",
        "x-permission": "competition.view_public",
        "x-cache": "private",
      };
      const kept = { ...route, cache: "private" } as Route;
      const offered = spec({ ...operation, "x-public-api": "public-read" });
      assert.match(
        contractMismatches([kept], offered).join("\n"),
        /is not offered to outside apps/,
      );
      const firstParty = spec({ ...operation, "x-cache": "public-slow" });
      assert.match(
        contractMismatches([route], firstParty).join("\n"),
        /is offered to outside apps/,
      );
    });
  });
});
