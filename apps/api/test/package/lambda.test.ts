// The API's Lambda package in AWS's own container image, against the local stack's database, with
// the settings of staging (ADR-0008 "Test loop"). Needs the containers of `pnpm bootstrap`.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, before, describe, it } from "node:test";
import { setTimeout as wait } from "node:timers/promises";
import { createPool } from "@judokisa/db";
import { LAMBDA_HANDLER, lambdaPackage } from "../../bundle/lambda-package.ts";

// Lambda's Node.js 24, pinned: the list of the images for amd64 and arm64.
const IMAGE =
  "public.ecr.aws/lambda/nodejs:24@sha256:7614fb6a59bdd56e29b23f0fc05cf6a260e5553f7359ca38961e267d8aa01525";
/** The database connections of the package have this name, so that the test finds them. */
const APPLICATION = `lambda-package-${String(process.pid)}`;
const cli = process.env["JUDOKISA_CONTAINER_CLI"] ?? "docker";
const run = (...args: string[]) =>
  execFileSync(cli, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

interface Answer {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
}

describe("the API's Lambda package", () => {
  const folder = mkdtempSync(join(tmpdir(), "judokisa-lambda-"));
  const db = createPool(process.env, 1);
  let container = "";
  let address = "";

  /** Sends a request as API Gateway does (payload format 2.0). */
  async function get(path: string): Promise<Answer> {
    const [rawPath = "", rawQueryString = ""] = path.split("?");
    const response = await fetch(address, {
      method: "POST",
      signal: AbortSignal.timeout(20_000),
      body: JSON.stringify({
        version: "2.0",
        routeKey: "$default",
        rawPath,
        rawQueryString,
        headers: { host: "api.example.test" },
        requestContext: {
          domainName: "api.example.test",
          http: { method: "GET", path: rawPath, protocol: "HTTP/1.1", sourceIp: "192.0.2.1" },
        },
        isBase64Encoded: false,
      }),
    });
    return (await response.json()) as Answer;
  }

  before(async () => {
    for (const [path, content] of Object.entries(await lambdaPackage())) {
      mkdirSync(dirname(join(folder, path)), { recursive: true });
      writeFileSync(join(folder, path), content);
    }
    // Inside the network of compose.yaml the database has its own name and port.
    const database = new URL(process.env["DATABASE_URL"] ?? "");
    database.hostname = "postgres";
    database.port = "5432";
    database.searchParams.set("application_name", APPLICATION);
    const settings = {
      JUDOKISA_ENV: "staging",
      JUDOKISA_API_ACCESS: "open",
      NODE_OPTIONS: "--enable-source-maps",
      DATABASE_URL: database.href,
    };
    container = run(
      ...["run", "--detach", "--network", "judokisa_default", "--publish", "127.0.0.1::8080"],
      ...["--volume", `${folder}:/var/task:ro`],
      ...Object.entries(settings).flatMap(([name, value]) => ["--env", `${name}=${value}`]),
      ...[IMAGE, LAMBDA_HANDLER],
    );
    const port = run("port", container, "8080/tcp").split("\n")[0]?.split(":").at(-1) ?? "";
    address = `http://127.0.0.1:${port}/2015-03-31/functions/function/invocations`;
    for (let attempt = 1; ; attempt++) {
      try {
        await get("/api/v1/openapi.json");
        return;
      } catch (error) {
        if (attempt === 20) throw error;
        await wait(500);
      }
    }
  });

  after(async () => {
    if (container) run("rm", "--force", container);
    rmSync(folder, { recursive: true, force: true });
    await db.end();
  });

  it("answers with the API description, so openapi.yaml is in the package", async () => {
    const { statusCode, body } = await get("/api/v1/openapi.json");
    assert.equal(statusCode, 200);
    assert.ok((JSON.parse(body) as { openapi: string }).openapi.startsWith("3."));
  });

  it("AC-OPS-010: answers the health check", async () => {
    const { statusCode, headers, body } = await get("/api/v1/health");
    assert.equal(statusCode, 200, body);
    assert.equal(headers["cache-control"], "private, no-store");
    assert.equal(body, "");
  });

  it("answers with rows from the database", async () => {
    const { statusCode, headers, body } = await get("/api/v1/competitions?limit=1");
    assert.equal(statusCode, 200, body);
    assert.equal(headers["content-type"], "application/json");
    assert.equal((JSON.parse(body) as { items: unknown[] }).items.length, 1);
  });

  it("answers after its database connection broke while the process was frozen", async () => {
    assert.equal((await get("/api/v1/competitions?limit=1")).statusCode, 200);
    // Lambda freezes the process between requests in the same way.
    run("pause", container);
    const { rowCount } = await db.query(
      "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE application_name = $1",
      [APPLICATION],
    );
    run("unpause", container);
    assert.ok(rowCount, "The package had no open connection to break.");

    assert.equal((await get("/api/v1/competitions?limit=1")).statusCode, 200);
    const starts = run("logs", container).match(/"api\.started"/g) ?? [];
    assert.equal(starts.length, 1, "The process was started again.");
  });
});
