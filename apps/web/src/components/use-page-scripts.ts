import { useEffect } from "react";
import { preloadModule } from "react-dom";
import { pageScripts, type RouteList } from "../lib/page-scripts";

declare global {
  interface Window {
    /** Set by React Router's own script on the page. Not a part of its API, so it may be missing. */
    __reactRouterManifest?: RouteList;
  }
}

/**
 * Asks for all the scripts of the page that is being opened at once. React Router asks for the
 * page's own, and the browser finds the files that it imports only when it has arrived, then
 * theirs: a round trip for each level. Without the route list the page opens as well, but later.
 */
export function usePageScripts(opening: string | undefined): void {
  useEffect(() => {
    const list = window.__reactRouterManifest;
    if (opening === undefined || !list) return;
    for (const file of pageScripts(list, opening)) preloadModule(file);
  }, [opening]);
}
