// How the server draws a page: React Router's own default, except for what it logs. The default
// writes whole errors, and they can hold what a visitor typed (hard rule 2, BR-PRV-010).
import { PassThrough } from "node:stream";
import { createReadableStreamFromReadable } from "@react-router/node";
import { createLogger, errorFields } from "@judokisa/log";
import { isbot } from "isbot";
import { renderToPipeableStream } from "react-dom/server";
import {
  isRouteErrorResponse,
  ServerRouter,
  type EntryContext,
  type HandleDataRequestFunction,
  type HandleErrorFunction,
} from "react-router";
import { guardCache } from "./lib/cache";
import { webConfig } from "./lib/config.server";

export const streamTimeout = 5_000;

const log = createLogger();

function logError(error: unknown): void {
  // Locally all data is made up, and the whole error helps.
  // eslint-disable-next-line no-console -- only on the local stack; elsewhere the logger is used
  if (webConfig.environment === "local") console.error(error);
  else log.error("web.unhandled_error", errorFields(error));
}

export const handleError: HandleErrorFunction = (error, { request }) => {
  if (request.signal.aborted) return;
  // An address that doesn't exist, or a method that a page doesn't have, is the visitor's error.
  if (isRouteErrorResponse(error) && error.status < 500) return;
  logError(error);
};

/** The data that React Router fetches on a move between pages is cached as the page is. */
export const handleDataRequest: HandleDataRequestFunction = (response, { request }) => {
  guardCache(request, response.status, response.headers);
  return response;
};

export default function handleRequest(
  request: Request,
  status: number,
  headers: Headers,
  context: EntryContext,
): Response | Promise<Response> {
  if (request.method.toUpperCase() === "HEAD") {
    guardCache(request, status, headers);
    return new Response(null, { status, headers });
  }

  return new Promise((resolve, reject) => {
    let responseStatus = status;
    let isStarted = false;
    const userAgent = request.headers.get("user-agent");
    const { pipe, abort } = renderToPipeableStream(
      <ServerRouter context={context} url={request.url} />,
      {
        // A search engine gets the whole page at once.
        [userAgent && isbot(userAgent) ? "onAllReady" : "onShellReady"]() {
          isStarted = true;
          const body = new PassThrough({
            final(callback) {
              clearTimeout(timer);
              callback();
            },
          });
          headers.set("Content-Type", "text/html");
          guardCache(request, responseStatus, headers);
          pipe(body);
          resolve(
            new Response(createReadableStreamFromReadable(body), {
              headers,
              status: responseStatus,
            }),
          );
        },
        onShellError: reject,
        onError(error: unknown) {
          responseStatus = 500;
          // An earlier error rejects the promise, and handleError logs it.
          if (isStarted) logError(error);
        },
      },
    );
    // A little later than the data's own limit, so that the page can say what didn't arrive.
    const timer = setTimeout(abort, streamTimeout + 1_000);
  });
}
