import { describeApi, readContract, type Contract } from "../api-description.ts";
import { defineRoute, type Route } from "../route.ts";

/**
 * `getApiDescription`. The contract is read when the route table is built, that is at start-up.
 * `builtRoutes` is the whole table, this route included, so it is asked for only when called.
 */
export function apiDescriptionRoutes(builtRoutes: () => readonly Route[]): readonly Route[] {
  const contract = readContract();
  let description: Contract | undefined;
  return [
    defineRoute({
      operationId: "getApiDescription",
      method: "get",
      path: "/openapi.json",
      permission: "api_description.view",
      cache: "public-slow",
      handler: () =>
        Promise.resolve({ body: (description ??= describeApi(contract, builtRoutes())) }),
    }),
  ];
}
