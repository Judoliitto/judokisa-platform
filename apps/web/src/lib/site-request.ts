/** A host name with an optional port, and nothing else that a URL could have. */
const HOST = /^[a-z0-9.-]+(:\d{1,5})?$/i;

/**
 * The request with the address that the visitor's browser used. Behind CloudFront the server is
 * called by another host name, and React Router refuses a posted form whose page is on another
 * site than the request (CSRF). CloudFront writes the name into `x-forwarded-host`. Another site's
 * form can't set a header, so a browser can't be made to lie in it.
 */
export function siteRequest(request: Request): Request {
  const host = request.headers.get("x-forwarded-host");
  if (!host || !HOST.test(host)) return request;
  const url = new URL(request.url);
  return new Request(`https://${host}${url.pathname}${url.search}`, request);
}
