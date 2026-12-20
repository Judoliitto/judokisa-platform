// Generated authorization tests for every route in the route table, plus the harness run on
// sample routes so it is proven before the first domain operation arrives.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { defineRoute } from "../src/route.ts";
import { routes } from "../src/routes/index.ts";
import { describeRouteAuthorization } from "./authorization-harness.ts";

describe("generated authorization tests: every route", () => {
  it("runs for every route in the table", () => {
    assert.ok(Array.isArray(routes));
  });
  describeRouteAuthorization(routes);
});

describe("generated authorization tests: the harness on sample routes", () => {
  const ok = () => Promise.resolve({ body: {} });
  describeRouteAuthorization([
    defineRoute({
      operationId: "sampleListCompetitions",
      method: "get",
      path: "/sample/competitions",
      permission: "competition.view_public",
      cache: "public-slow",
      handler: ok,
    }),
    defineRoute({
      operationId: "sampleUpdateCompetition",
      method: "patch",
      path: "/sample/competitions/{competitionId}",
      permission: "competition.edit_settings",
      deniedStatus: 403,
      handler: ok,
    }),
    defineRoute({
      operationId: "sampleCreateRegistration",
      method: "post",
      path: "/sample/competitions/{competitionId}/registrations",
      permission: "registration.create",
      handler: ok,
    }),
    defineRoute({
      operationId: "sampleGetRegistration",
      method: "get",
      path: "/sample/registrations/{registrationId}",
      permission: "registration.view",
      cache: "private",
      handler: ok,
    }),
    defineRoute({
      operationId: "sampleUploadResults",
      method: "post",
      path: "/sample/competitions/{competitionId}/results",
      permission: "results.upload",
      handler: ok,
    }),
  ]);
});
