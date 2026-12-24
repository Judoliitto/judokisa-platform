// AC-DEV-004: development features refuse to start in staging (BR-DEV-005).
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { connect, createServer } from "node:net";
import { fileURLToPath } from "node:url";
import { describe, it } from "node:test";
import { createApp } from "../src/app.ts";
import { ConfigError, devFeatures, readApiConfig } from "../src/config.ts";
import type { Services } from "../src/route.ts";
import { routes } from "../src/routes/index.ts";
import { testServices } from "./services.ts";

const main = fileURLToPath(new URL("../src/main.ts", import.meta.url));

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close(() => {
        if (address && typeof address === "object") resolve(address.port);
        else reject(new Error("no port"));
      });
    });
  });
}

function startApi(env: Record<string, string>): Promise<{ code: number | null; output: string }> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [main], {
      env: { PATH: process.env["PATH"] ?? "", ...env },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let output = "";
    child.stdout.on("data", (chunk: Buffer) => {
      output += chunk.toString();
    });
    child.stderr.on("data", (chunk: Buffer) => {
      output += chunk.toString();
    });
    const timer = setTimeout(() => child.kill("SIGKILL"), 10_000);
    child.on("exit", (code) => {
      clearTimeout(timer);
      resolve({ code, output });
    });
  });
}

function isListening(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect(port, "127.0.0.1");
    socket.once("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.once("error", () => {
      resolve(false);
    });
  });
}

describe("AC-DEV-004: development features refuse to start in staging", () => {
  it("AC-DEV-004: the API configured for staging with the settable clock fails start-up, naming the setting, and serves nothing", async () => {
    const port = await freePort();
    const result = await startApi({
      JUDOKISA_ENV: "staging",
      JUDOKISA_CLOCK: "2027-03-01T23:59:00+02:00",
      PORT: String(port),
    });
    assert.notEqual(result.code, 0, "start-up must fail");
    assert.match(result.output, /JUDOKISA_CLOCK/);
    assert.match(result.output, /api\.start_refused/);
    assert.doesNotMatch(result.output, /api\.started/);
    assert.equal(await isListening(port), false, "no request may be served");
  });

  for (const feature of devFeatures) {
    for (const environment of ["staging", "production"]) {
      it(`AC-DEV-004: ${feature.setting} is refused in ${environment}`, () => {
        assert.throws(
          () =>
            readApiConfig({
              JUDOKISA_ENV: environment,
              [feature.setting]:
                feature.setting === "JUDOKISA_CLOCK" ? "2027-03-01T23:59:00+02:00" : "entry.create",
            }),
          (error: unknown) =>
            error instanceof ConfigError && error.message.includes(feature.setting),
        );
      });
    }
  }

  for (const environment of ["preview", "staging", "production"]) {
    it(`AC-NTF-010: the API refuses to start in ${environment} with the Mailpit address set`, async () => {
      const port = await freePort();
      const result = await startApi({
        JUDOKISA_ENV: environment,
        JUDOKISA_MAILPIT_URL: "http://localhost:8025",
        DATABASE_URL: "postgres://localhost:1/none",
        PORT: String(port),
      });
      assert.notEqual(result.code, 0);
      assert.match(result.output, /JUDOKISA_MAILPIT_URL/);
      assert.doesNotMatch(result.output, /api\.started/);
    });
  }

  it("AC-DEV-004: a missing JUDOKISA_ENV counts as production", () => {
    assert.throws(
      () => readApiConfig({ JUDOKISA_CLOCK: "2027-03-01T23:59:00+02:00" }),
      /JUDOKISA_CLOCK.*production/,
    );
  });

  it("the settable clock and forced conflicts are allowed locally and in preview", () => {
    for (const environment of ["local", "preview"]) {
      const config = readApiConfig({
        JUDOKISA_ENV: environment,
        JUDOKISA_CLOCK: "2027-03-01T23:59:00+02:00",
        JUDOKISA_FORCE_CONFLICTS: "entry.create",
      });
      assert.equal(config.clock.now().getUTCFullYear(), 2027);
      assert.deepEqual(config.forcedConflicts, ["entry.create"]);
    }
  });

  it("starts in production without development features", () => {
    const config = readApiConfig({ JUDOKISA_ENV: "production", PORT: "3000" });
    assert.equal(config.environment, "production");
    assert.equal(config.port, 3000);
  });

  it("an unknown JUDOKISA_ENV refuses to start", () => {
    assert.throws(() => readApiConfig({ JUDOKISA_ENV: "prod" }), ConfigError);
  });
});

describe("API dependency wiring", () => {
  for (const [dependency, expected] of [
    ["transactions", "transactions.write"],
    ["notifications", "notifications.notify"],
  ] as const) {
    it(`refuses to start without ${expected}`, () => {
      const services: Partial<Services> = testServices("2026-11-22T10:00:00Z");
      const incomplete = { ...services, [dependency]: undefined };
      // Exercise invalid runtime input that TypeScript callers cannot pass.
      assert.throws(() => createApp({ routes, services: incomplete as Services }), {
        message: `Missing API dependency: ${expected}`,
      });
    });
  }

  it("requires the local identity adapter for account signup even with a runner", async () => {
    const api = createApp({
      routes,
      services: testServices("2026-11-22T10:00:00Z"),
      resolvePrincipal: () => Promise.resolve({ kind: "new_identity", subject: "test-subject" }),
      logSink: () => undefined,
    });

    const response = await api.request("/api/v1/accounts", { method: "POST" });
    assert.equal(response.status, 404);
    assert.equal(((await response.json()) as { code: string }).code, "not_found");
  });
});
