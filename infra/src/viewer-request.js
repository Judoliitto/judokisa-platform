// Runs in CloudFront before each page and API request (CloudFront Functions, runtime 2.0, which
// knows only a part of today's JavaScript).
// eslint-disable-next-line no-unused-vars -- CloudFront calls it by this name
function handler(event) {
  var request = event.request;
  var headers = request.headers;

  // The website checks a posted form against the visitor's host name (apps/web/src/lib/site-request.ts).
  headers["x-forwarded-host"] = { value: headers.host.value };

  // An answer in the shared cache is for visitors without a key or a session. The header is a part
  // of the cache key, so a value of its own means that the request always goes to our server.
  delete headers["x-judokisa-uncached"];
  if (
    headers["judokisa-app-key"] ||
    headers.authorization ||
    Object.keys(request.cookies).length > 0
  ) {
    headers["x-judokisa-uncached"] = { value: event.context.requestId };
  }
  return request;
}
