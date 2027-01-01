import { matchRoutes, type RouteObject } from "react-router";

/** What this file reads of the route list that React Router puts on every page. */
export interface RouteList {
  routes: Record<
    string,
    {
      id: string;
      parentId?: string | undefined;
      path?: string | undefined;
      index?: boolean | undefined;
      imports?: string[] | undefined;
    }
  >;
}

/** The files that the scripts of the page at `pathname` import, and theirs. */
export function pageScripts({ routes }: RouteList, pathname: string): string[] {
  const list = Object.values(routes);
  const childrenOf = (parentId: string | undefined): RouteObject[] =>
    list
      .filter((route) => route.parentId === parentId)
      .map(({ id, path, index }) => ({
        id,
        ...(path !== undefined && { path }),
        ...(index ? { index: true } : { children: childrenOf(id) }),
      }));
  const matches = matchRoutes(childrenOf(undefined), pathname) ?? [];
  return [...new Set(matches.flatMap(({ route }) => routes[route.id ?? ""]?.imports ?? []))];
}
