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
      });
      assert.equal(contractMismatches([route], other).length, 2);
    });
  });
});
