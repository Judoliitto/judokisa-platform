import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { STATIC_FILES } from "@judokisa/web/lambda-package";
import { offlineStack } from "./support/offline-stack.ts";

process.env["AWS_ACCOUNT_ID"] = "000000000000";
process.env["COST_ALERT_EMAIL"] = "alerts@example.com";

interface Behavior {
  pathPattern?: string;
  targetOriginId: string;
  cachePolicyId: string;
  allowedMethods: string[];
  viewerProtocolPolicy: string;
  functionAssociations?: { eventType: string; functionArn: string }[];
}
interface Headers {
  [name: string]: { value: string };
}

const resources = await offlineStack("staging");
const named = (type: string, name: string) => {
  const found = resources.find((resource) => resource.type === type && resource.name === name);
  assert.ok(found, `${type} ${name} is missing.`);
  return found;
};
const distribution = named("aws:cloudfront/distribution:Distribution", "web");
const ordered = distribution.props.orderedCacheBehaviors as Behavior[];
const pages = distribution.props.defaultCacheBehavior as Behavior;

/** What CloudFront does: the first pattern that fits, or else the default. */
function originOf(path: string): string {
  const fits = ({ pathPattern = "" }: Behavior) =>
    pathPattern.endsWith("*") ? path.startsWith(pathPattern.slice(0, -1)) : path === pathPattern;
  return (ordered.find(fits) ?? pages).targetOriginId;
}

test("only addresses under /api/ go to the API, and files come from the bucket", () => {
  assert.equal(originOf("/api/v1/competitions"), "api");
  for (const page of ["/", "/en", "/api-docs", "/api", "/en/api-docs", "/kilpailut/x"]) {
    assert.equal(originOf(page), "pages", page);
  }
  for (const entry of readdirSync(STATIC_FILES, { withFileTypes: true })) {
    assert.equal(originOf(`/${entry.name}${entry.isDirectory() ? "/x.js" : ""}`), "files");
  }
  assert.ok(existsSync(`${STATIC_FILES}/assets`));
  for (const { viewerProtocolPolicy } of [pages, ...ordered]) {
    assert.equal(viewerProtocolPolicy, "redirect-to-https");
  }
});

test("only our distribution reads the bucket, and only its files", () => {
  const { policy } = named("aws:s3/bucketPolicy:BucketPolicy", "web").props;
  assert.deepEqual((JSON.parse(String(policy)) as { Statement: unknown }).Statement, [
    {
      Effect: "Allow",
      Principal: { Service: "cloudfront.amazonaws.com" },
      Action: "s3:GetObject",
      Resource: "arn:aws:s3/bucket:Bucket:web/*",
      Condition: {
        StringEquals: { "AWS:SourceArn": "arn:aws:cloudfront/distribution:Distribution:web" },
      },
    },
  ]);
});

test("the answer decides how long it is kept, and nothing is kept without its word", () => {
  const answers = named("aws:cloudfront/cachePolicy:CachePolicy", "answers");
  const {
    minTtl,
    defaultTtl,
    parametersInCacheKeyAndForwardedToOrigin: key,
  } = answers.props as {
    minTtl: number;
    defaultTtl: number;
    parametersInCacheKeyAndForwardedToOrigin: Record<string, unknown>;
  };
  assert.deepEqual([minTtl, defaultTtl], [0, 0]);
  assert.deepEqual(key["queryStringsConfig"], { queryStringBehavior: "all" });
  assert.deepEqual(key["headersConfig"], {
    headerBehavior: "whitelist",
    headers: { items: ["authorization", "x-judokisa-uncached"] },
  });

  const servers = [pages, ...ordered.filter(({ targetOriginId }) => targetOriginId !== "files")];
  assert.equal(servers.length, 2);
  for (const behavior of servers) {
    assert.equal(behavior.cachePolicyId, "answers");
    assert.deepEqual(behavior.functionAssociations, [
      {
        eventType: "viewer-request",
        functionArn: "arn:aws:cloudfront/function:Function:viewer-request",
      },
    ]);
  }
  const errors = distribution.props.customErrorResponses as { errorCachingMinTtl: number }[];
  assert.ok(
    errors.length > 0 && errors.every(({ errorCachingMinTtl }) => errorCachingMinTtl === 0),
  );
});

test("staging asks search engines to leave out every answer", () => {
  for (const behavior of [pages, ...ordered]) {
    assert.equal(
      (behavior as { responseHeadersPolicyId?: string }).responseHeadersPolicyId,
      "noindex",
    );
  }
});

/** Runs the function as CloudFront does, and returns the headers that it sends on. */
function sentOn(headers: Headers, cookies: Headers = {}): Headers {
  const code = readFileSync(new URL("../src/viewer-request.js", import.meta.url), "utf8");
  const event = {
    context: { requestId: "request-1" },
    request: { headers: { host: { value: "site.test" }, ...headers }, cookies },
  };
  const { headers: sent } = runInNewContext(`${code}; handler(event)`, { event }) as {
    headers: Headers;
  };
  return sent;
}

test("a request with an app key or a session never shares a cached answer (BR-API-026)", () => {
  assert.equal(sentOn({})["x-judokisa-uncached"], undefined);
  for (const sent of [
    sentOn({ "judokisa-app-key": { value: "x" } }),
    sentOn({ authorization: { value: "Bearer x" } }),
    sentOn({}, { session: { value: "x" } }),
  ]) {
    assert.equal(sent["x-judokisa-uncached"]?.value, "request-1");
  }
  // A visitor can't choose the value.
  assert.equal(sentOn({ "x-judokisa-uncached": { value: "y" } })["x-judokisa-uncached"], undefined);
});

test("the website gets the visitor's host name, not one that the visitor sends", () => {
  const sent = sentOn({ "x-forwarded-host": { value: "other.test" } });
  assert.equal(sent["x-forwarded-host"]?.value, "site.test");
});
