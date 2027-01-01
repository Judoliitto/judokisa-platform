import { readdirSync, readFileSync } from "node:fs";
import { LAMBDA_HANDLER, lambdaPackage, STATIC_FILES } from "@judokisa/web/lambda-package";
import { CachePolicy } from "@pulumi/aws/cloudfront/cachePolicy.js";
import { Distribution } from "@pulumi/aws/cloudfront/distribution.js";
import { Function as CloudFrontFunction } from "@pulumi/aws/cloudfront/function.js";
import { OriginAccessControl } from "@pulumi/aws/cloudfront/originAccessControl.js";
import { ResponseHeadersPolicy } from "@pulumi/aws/cloudfront/responseHeadersPolicy.js";
import type { LogGroup } from "@pulumi/aws/cloudwatch/logGroup.js";
import { RolePolicy } from "@pulumi/aws/iam/rolePolicy.js";
import { Bucket } from "@pulumi/aws/s3/bucket.js";
import { BucketPolicy } from "@pulumi/aws/s3/bucketPolicy.js";
import { BucketPublicAccessBlock } from "@pulumi/aws/s3/bucketPublicAccessBlock.js";
import { interpolate, jsonStringify, type Output } from "@pulumi/pulumi";
import { functionRole } from "./database-functions.ts";
import { mockSignInKey } from "./mock-sign-in.ts";
import { createAddress, createServer } from "./public-address.ts";

/** Environments whose every answer asks search engines to leave it out. */
const testSites: readonly string[] = ["staging"];

/** AWS's own policy "AllViewerExceptHostHeader". API Gateway needs its own host name. */
const ALL_EXCEPT_HOST = "b689b0a8-53d0-40ab-baf2-68738e2966ac";

const DAY = 86_400;

/** The addresses of the static files: `/assets/*`, and each file beside that folder. */
const staticPaths = () =>
  readdirSync(STATIC_FILES, { withFileTypes: true })
    .map((entry) => (entry.isDirectory() ? `/${entry.name}/*` : `/${entry.name}`))
    .sort();

/** API Gateway gives an address such as https://abc.execute-api.eu-north-1.amazonaws.com/. */
const origin = (address: Output<string>) => address.apply((url) => new URL(url).origin);
const host = (address: Output<string>) => address.apply((url) => new URL(url).host);

/** The pages on Lambda. Returns the address that CloudFront reads them from. */
function createPages(
  stack: string,
  accountId: string,
  apiAddress: Output<string>,
  logs: LogGroup,
): Output<string> {
  const role = functionRole(stack, accountId, "web");
  const rights = new RolePolicy("web", {
    role: role.name,
    policy: jsonStringify({
      Version: "2012-10-17",
      Statement: [
        {
          Effect: "Allow",
          Action: ["logs:CreateLogStream", "logs:PutLogEvents"],
          Resource: interpolate`${logs.arn}:*`,
        },
      ],
    }),
  });
  const handler = createServer(
    stack,
    "web",
    {
      role: role.arn,
      handler: LAMBDA_HANDLER,
      files: lambdaPackage(),
      logs,
      variables: {
        API_ORIGIN: origin(apiAddress),
        ...(mockSignInKey(stack) && { JUDOKISA_MOCK_SIGN_IN: "on" }),
      },
    },
    { dependsOn: rights },
  );
  return createAddress(stack, "web", handler).invokeUrl;
}

/**
 * The whole site at one address: pages from Lambda, static files from a private bucket and `/api/`
 * from the API. The deploy uploads the static files (functions/upload-website.sh).
 */
export function createWebsite(
  stack: string,
  accountId: string,
  apiAddress: Output<string>,
  logs: LogGroup,
) {
  const name = `judokisa-${stack}`;
  const pagesAddress = createPages(stack, accountId, apiAddress, logs);

  const bucket = new Bucket("web", { bucket: `judokisa-web-${stack}-${accountId}` });
  const blocked = new BucketPublicAccessBlock("web", {
    bucket: bucket.id,
    blockPublicAcls: true,
    blockPublicPolicy: true,
    ignorePublicAcls: true,
    restrictPublicBuckets: true,
  });
  const signed = new OriginAccessControl("web", {
    name,
    originAccessControlOriginType: "s3",
    signingBehavior: "always",
    signingProtocol: "sigv4",
  });

  const compressed = { enableAcceptEncodingBrotli: true, enableAcceptEncodingGzip: true };
  const files = new CachePolicy("files", {
    name: `${name}-files`,
    comment: "Static files: as long as the file says",
    minTtl: 0,
    defaultTtl: DAY,
    maxTtl: 365 * DAY,
    parametersInCacheKeyAndForwardedToOrigin: {
      ...compressed,
      cookiesConfig: { cookieBehavior: "none" },
      headersConfig: { headerBehavior: "none" },
      queryStringsConfig: { queryStringBehavior: "none" },
    },
  });
  // Conventions §10: the answer's own Cache-Control decides, and without one nothing is kept.
  const answers = new CachePolicy("answers", {
    name: `${name}-answers`,
    comment: "Pages and the API: only what the answer allows, and never with a key or a session",
    minTtl: 0,
    defaultTtl: 0,
    maxTtl: DAY,
    parametersInCacheKeyAndForwardedToOrigin: {
      ...compressed,
      cookiesConfig: { cookieBehavior: "none" },
      headersConfig: {
        headerBehavior: "whitelist",
        // CloudFront passes Authorization on only when it is a part of the cache key.
        headers: { items: ["authorization", "x-judokisa-uncached"] },
      },
      queryStringsConfig: { queryStringBehavior: "all" },
    },
  });
  const viewerRequest = new CloudFrontFunction("viewer-request", {
    name: `${name}-viewer-request`,
    comment: "The visitor's host name, and no shared cache with a key or a session",
    runtime: "cloudfront-js-2.0",
    publish: true,
    code: readFileSync(new URL("viewer-request.js", import.meta.url), "utf8"),
  });
  const noindex = testSites.includes(stack)
    ? new ResponseHeadersPolicy("noindex", {
        name: `${name}-noindex`,
        customHeadersConfig: {
          items: [{ header: "X-Robots-Tag", value: "noindex, nofollow", override: true }],
        },
      })
    : undefined;

  const common = {
    viewerProtocolPolicy: "redirect-to-https",
    cachedMethods: ["GET", "HEAD"],
    compress: true,
    ...(noindex && { responseHeadersPolicyId: noindex.id }),
  };
  const fromServer = {
    ...common,
    allowedMethods: ["DELETE", "GET", "HEAD", "OPTIONS", "PATCH", "POST", "PUT"],
    cachePolicyId: answers.id,
    originRequestPolicyId: ALL_EXCEPT_HOST,
    functionAssociations: [{ eventType: "viewer-request", functionArn: viewerRequest.arn }],
  };
  const server = (originId: string, address: Output<string>) => ({
    originId,
    domainName: host(address),
    customOriginConfig: {
      httpPort: 80,
      httpsPort: 443,
      originProtocolPolicy: "https-only",
      originSslProtocols: ["TLSv1.2"],
    },
  });

  const distribution = new Distribution(
    "web",
    {
      enabled: true,
      comment: name,
      httpVersion: "http2and3",
      isIpv6Enabled: true,
      // Edge locations in Europe and North America, the cheapest class.
      priceClass: "PriceClass_100",
      origins: [
        server("pages", pagesAddress),
        server("api", apiAddress),
        {
          originId: "files",
          domainName: bucket.bucketRegionalDomainName,
          originAccessControlId: signed.id,
        },
      ],
      orderedCacheBehaviors: [
        // Not "/api*": /api-docs is a page.
        { ...fromServer, pathPattern: "/api/*", targetOriginId: "api" },
        ...staticPaths().map((pathPattern) => ({
          ...common,
          pathPattern,
          targetOriginId: "files",
          allowedMethods: ["GET", "HEAD"],
          cachePolicyId: files.id,
        })),
      ],
      defaultCacheBehavior: { ...fromServer, targetOriginId: "pages" },
      // Without these, CloudFront keeps an error for 10 seconds, also one that says no-store.
      customErrorResponses: [400, 403, 404, 405, 414, 416, 500, 501, 502, 503, 504].map(
        (errorCode) => ({ errorCode, errorCachingMinTtl: 0 }),
      ),
      restrictions: { geoRestriction: { restrictionType: "none" } },
      viewerCertificate: { cloudfrontDefaultCertificate: true },
      tags: { Name: name },
    },
    // A new distribution would get a new address.
    { protect: true },
  );
  new BucketPolicy(
    "web",
    {
      bucket: bucket.id,
      policy: jsonStringify({
        Version: "2012-10-17",
        Statement: [
          {
            Effect: "Allow",
            Principal: { Service: "cloudfront.amazonaws.com" },
            Action: "s3:GetObject",
            Resource: interpolate`${bucket.arn}/*`,
            Condition: { StringEquals: { "AWS:SourceArn": distribution.arn } },
          },
        ],
      }),
    },
    { dependsOn: blocked },
  );

  return {
    address: interpolate`https://${distribution.domainName}`,
    pagesAddress,
    bucket: bucket.bucket,
  };
}
