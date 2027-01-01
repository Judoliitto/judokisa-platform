import { DESCRIPTION_PATH, describeApi, type Contract } from "../api-description.ts";
import type { ApiAccess } from "../config.ts";
import { readContract } from "../contract-source.ts";
import { defineRoute, type Route } from "../route.ts";

/**
 * `getApiDescription`. The contract is read when the route table is built, that is at start-up.
 * `builtRoutes` is the whole table, this route included, so it is asked for only when called.
 */
export function apiDescriptionRoutes(builtRoutes: () => readonly Route[]): readonly Route[] {
  const contract = readContract();
  const descriptions = new Map<ApiAccess, Contract>();
  return [
    defineRoute({
      operationId: "getApiDescription",
      method: "get",
      path: DESCRIPTION_PATH,
      permission: "api_description.view",
      cache: "public-slow",
      handler: ({ access }) => {
        let description = descriptions.get(access);
        if (!description) {
          description = describeApi(contract, builtRoutes(), { keyRequired: access === "closed" });
          descriptions.set(access, description);
        }
        return Promise.resolve({ body: description });
      },
    }),
  ];
}
