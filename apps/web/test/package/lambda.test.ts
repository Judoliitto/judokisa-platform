// The website's Lambda package in AWS's own container image, with the settings of staging and an
// API that reads the local stack's database (ADR-0008 "Test loop"). Needs `pnpm bootstrap`.
import assert from "node:assert/strict";
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { generateKeyPairSync } from "node:crypto";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer as createHttpServer } from "node:http";
import { createServer, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { setTimeout as wait } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { LAMBDA_HANDLER, lambdaPackage, STATIC_FILES } from "../../bundle/lambda-package.ts";

// The same image as in apps/api/test/package/lambda.test.ts.
const IMAGE =
  "public.ecr.aws/lambda/nodejs:24@sha256:7614fb6a59bdd56e29b23f0fc05cf6a260e5553f7359ca38961e267d8aa01525";
const api = fileURLToPath(new URL("../../../api", import.meta.url));
const cli = process.env["JUDOKISA_CONTAINER_CLI"] ?? "docker";
const run = (...args: string[]) =>
  execFileSync(cli, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

interface Answer {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
  cookies?: string[];
  isBase64Encoded: boolean;
}

interface Sent {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
}

async function freePort(): Promise<number> {
  const server = createServer().listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  const { port } = server.address() as AddressInfo;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

async function retry<T>(attempt: () => Promise<T>): Promise<T> {
  for (let count = 1; ; count++) {
    try {
      return await attempt();
    } catch (error) {
      if (count === 40) throw error;
      await wait(250);
    }
  }
}

describe("the website's Lambda package", () => {
  const folder = mkdtempSync(join(tmpdir(), "judokisa-web-lambda-"));
  let container = "";
  let address = "";
  let server: ChildProcess | undefined;
  /** Stands in for AWS Parameter Store, which has the key of mock sign-in. */
  const parameterStore = createHttpServer((_, response) => {
    const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const Value = privateKey.export({ type: "pkcs8", format: "pem" });
    response.end(JSON.stringify({ Parameter: { Value } }));
  });
  let files: Record<string, string> = {};

  /** Sends a request as API Gateway does (payload format 2.0). */
  async function open(path: string, { method = "GET", headers = {}, body }: Sent = {}) {
    const [rawPath = "", rawQueryString = ""] = path.split("?");
    const response = await fetch(address, {
      method: "POST",
      signal: AbortSignal.timeout(20_000),
      body: JSON.stringify({
        version: "2.0",
        routeKey: "$default",
        rawPath,
        rawQueryString,
        headers: { host: "gateway.example.test", ...headers },
        requestContext: {
          domainName: "gateway.example.test",
          http: { method, path: rawPath, protocol: "HTTP/1.1", sourceIp: "192.0.2.1" },
        },
        ...(body === undefined ? {} : { body: Buffer.from(body).toString("base64") }),
        isBase64Encoded: body !== undefined,
      }),
    });
    const answer = (await response.json()) as Answer;
    const text = answer.isBase64Encoded
      ? Buffer.from(answer.body, "base64").toString()
      : answer.body;
    return { ...answer, text: text.replaceAll("<!-- -->", "") };
  }

  before(async () => {
    files = await lambdaPackage();
    const port = await freePort();
    await new Promise<void>((resolve) => parameterStore.listen(0, "127.0.0.1", resolve));
    const { port: storePort } = parameterStore.address() as AddressInfo;
    // Not "local", so that it listens on every interface and the container can reach it.
    server = spawn(process.execPath, ["src/main.ts"], {
      cwd: api,
      stdio: "ignore",
      env: {
        PATH: process.env["PATH"] ?? "",
        DATABASE_URL: process.env["DATABASE_URL"] ?? "",
        JUDOKISA_ENV: "staging",
        JUDOKISA_API_ACCESS: "open",
        JUDOKISA_MOCK_SIGN_IN: "on",
        JUDOKISA_MOCK_SIGN_IN_KEY: "/judokisa/staging/mock-sign-in-key",
        AWS_REGION: "eu-north-1",
        AWS_ACCESS_KEY_ID: "made-up",
        AWS_SECRET_ACCESS_KEY: "made-up",
        AWS_ENDPOINT_URL_SSM: `http://127.0.0.1:${String(storePort)}`,
        PORT: String(port),
      },
    });
    for (const [path, content] of Object.entries(files)) writeFileSync(join(folder, path), content);
    const settings = {
      JUDOKISA_ENV: "staging",
      JUDOKISA_MOCK_SIGN_IN: "on",
      API_ORIGIN: `http://host.docker.internal:${String(port)}`,
      NODE_OPTIONS: "--enable-source-maps",
    };
    container = run(
      ...["run", "--detach", "--publish", "127.0.0.1::8080"],
      ...["--add-host", "host.docker.internal:host-gateway"],
      ...["--volume", `${folder}:/var/task:ro`],
      ...Object.entries(settings).flatMap(([name, value]) => ["--env", `${name}=${value}`]),
      ...[IMAGE, LAMBDA_HANDLER],
    );
    const published = run("port", container, "8080/tcp").split("\n")[0]?.split(":").at(-1) ?? "";
    address = `http://127.0.0.1:${published}/2015-03-31/functions/function/invocations`;
    await retry(async () => {
      const response = await fetch(`http://127.0.0.1:${String(port)}/api/v1/competitions?limit=1`);
      assert.equal(response.status, 200);
    });
    await retry(() => open("/omat"));
  });

  after(() => {
    if (container) run("rm", "--force", container);
    server?.kill();
    parameterStore.close();
    rmSync(folder, { recursive: true, force: true });
  });

  it("shows the calendar from the API in Finnish and English", async () => {
    for (const [path, lang, heading] of [
      ["/?menneet=1", "fi", "Menneet kilpailut"],
      ["/en?menneet=1", "en", "Past competitions"],
    ] as const) {
      const { statusCode, headers, text } = await open(path);
      assert.equal(statusCode, 200);
      assert.equal(headers["content-type"], "text/html");
      assert.ok(text.includes(`<html lang="${lang}"`));
      assert.ok(text.includes(heading));
      assert.ok(text.includes("Savon Judo 2026"));
    }
  });

  it("AC-DEV-009: the sign-in page asks people to use made-up details", async () => {
    for (const [path, title, person] of [
      ["/kirjaudu", "Käytä keksittyjä tietoja.", "Sanna Lehtinen"],
      ["/en/kirjaudu", "Use made-up details.", "Sanna Lehtinen"],
    ] as const) {
      const { statusCode, text } = await open(path);
      assert.equal(statusCode, 200);
      assert.ok(text.includes(title));
      assert.ok(text.includes(person));
    }
  });

  it("names static files that the build has, and doesn't have them itself", async () => {
    const { text } = await open("/");
    const names = [...text.matchAll(/(?:href|src)="(\/(?:assets\/|favicon)[^"]+)"/g)];
    assert.ok(names.length > 3);
    for (const [, path = ""] of names) assert.ok(existsSync(join(STATIC_FILES, path)), path);
    assert.equal((await open(names[0]?.[1] ?? "")).statusCode, 404);
  });

  it("leaves out the API documentation's viewer, which only a browser loads", async () => {
    // The package had 17 MB with it. A big package starts slowly.
    assert.ok((files["lambda.mjs"]?.length ?? 0) < 4_000_000);
    assert.equal((await open("/api-docs")).statusCode, 200);
  });

  it("searches with a posted form, as without JavaScript behind CloudFront", async () => {
    const form = {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        origin: "https://site.example.test",
        "x-forwarded-host": "site.example.test",
      },
      body: "q=lahden",
    };
    const { statusCode, text } = await open("/haku", form);
    assert.equal(statusCode, 200);
    assert.ok(text.includes("Lahden Marraskuun Judo 2026"));

    const fromAnother = { ...form, headers: { ...form.headers, origin: "https://other.test" } };
    assert.equal((await open("/haku", fromAnother)).statusCode, 400);
  });

  it("redirects, answers 404, and gives the page's cache time", async () => {
    const redirect = await open("/fi/seurat?q=judo");
    assert.equal(redirect.statusCode, 301);
    assert.equal(redirect.headers["location"], "/seurat?q=judo");

    assert.equal((await open("/ei/ole/olemassa")).statusCode, 404);
    const missing = await open("/kilpailijat/0193a5c0-0000-7000-8000-00000000ffff");
    assert.equal(missing.statusCode, 404);
    assert.equal(missing.headers["cache-control"], "private, no-store");
    assert.equal(missing.headers["x-robots-tag"], undefined);
  });

  it("sets no cookies, so that a page is the same for everybody", async () => {
    const { cookies, headers } = await open("/", { headers: { cookie: "session=made-up" } });
    assert.equal(cookies?.length ?? 0, 0);
    assert.equal(headers["set-cookie"], undefined);
  });

  it("logs an error without the address, the search text or the message", async () => {
    server?.kill();
    await open("/kilpailut/salainen-osoite?q=salainen-kysely");
    await open("/haku", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: "q=salainen-haku",
    });
    const logs = execFileSync("sh", ["-c", `"$0" logs "$1" 2>&1`, cli, container], {
      encoding: "utf8",
    });
    assert.match(logs, /"web\.started"/);
    assert.match(logs, /"web\.unhandled_error"/);
    assert.ok(!logs.includes("salainen"), logs);
    assert.ok(!logs.includes("fetch failed"), logs);
  });
});
