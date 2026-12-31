import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { systemClock } from "@judokisa/db/clock";
import {
  CATALOGUE_SETTING,
  ConfigError,
  MOCK_SIGN_IN_SETTING,
  readWebConfig,
} from "./dev-features.ts";

const app = fileURLToPath(new URL("../../", import.meta.url));
const serverBuild = `${app}build/server/index.js`;
const apiOrigin = "http://localhost:3999";

/** Starts the built web server; resolves with its exit code, or "started" once it listens. */
function startServer(settings: Record<string, string>) {
  const env = { API_ORIGIN: apiOrigin, ...settings };
  return new Promise<{ outcome: number | "started"; output: string }>((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [`${app}node_modules/@react-router/serve/bin.cjs`, serverBuild],
      { cwd: app, env: { PATH: process.env["PATH"] ?? "", PORT: "0", ...env } },
    );
    let output = "";
    const collect = (chunk: Buffer) => {
      output += chunk.toString();
      if (output.includes("[react-router-serve]")) {
        child.kill();
        resolve({ outcome: "started", output });
      }
    };
    child.stdout.on("data", collect);
    child.stderr.on("data", collect);
    child.on("error", reject);
    child.on("exit", (code) => {
      resolve({ outcome: code ?? -1, output });
    });
  });
}

describe("AC-UI-007: catalogue only in development", () => {
  it("start-up fails in staging with the catalogue enabled, naming the setting", async () => {
    assert.ok(
      existsSync(serverBuild),
      "build the web app first (pnpm --filter @judokisa/web build)",
    );
    const { outcome, output } = await startServer({
      JUDOKISA_ENV: "staging",
      [CATALOGUE_SETTING]: "on",
    });
    assert.notEqual(outcome, "started");
    assert.notEqual(outcome, 0);
    assert.match(output, new RegExp(`ConfigError: ${CATALOGUE_SETTING} `));
  });

  it("the same server starts in staging without the catalogue", async () => {
    const { outcome } = await startServer({ JUDOKISA_ENV: "staging" });
    assert.equal(outcome, "started");
  });

  it("refuses the catalogue in staging and production", () => {
    for (const environment of ["staging", "production"]) {
      assert.throws(
        () =>
          readWebConfig(
            { JUDOKISA_ENV: environment, [CATALOGUE_SETTING]: "on" },
            { devServer: false },
          ),
        (error: unknown) =>
          error instanceof ConfigError &&
          error.message.startsWith(CATALOGUE_SETTING) &&
          error.message.includes(environment),
      );
    }
  });

  it("turns the catalogue off in staging and production when it is not set", () => {
    for (const environment of ["staging", "production"]) {
      const config = readWebConfig(
        { JUDOKISA_ENV: environment, API_ORIGIN: apiOrigin },
        { devServer: false },
      );
      assert.equal(config.devUiCatalogue, false);
    }
  });

  it("turns the catalogue on locally and in preview stacks unless set off", () => {
    assert.equal(readWebConfig({}, { devServer: true }).devUiCatalogue, true);
    assert.equal(
      readWebConfig({ JUDOKISA_ENV: "preview", API_ORIGIN: apiOrigin }, { devServer: false })
        .devUiCatalogue,
      true,
    );
    assert.equal(
      readWebConfig({ JUDOKISA_ENV: "local", [CATALOGUE_SETTING]: "off" }, { devServer: true })
        .devUiCatalogue,
      false,
    );
  });

  it("treats a built server with no JUDOKISA_ENV as production", () => {
    const config = readWebConfig({ API_ORIGIN: apiOrigin }, { devServer: false });
    assert.deepEqual(config, {
      environment: "production",
      devUiCatalogue: false,
      mockSignIn: false,
      testSite: false,
      apiOrigin,
      clock: systemClock,
    });
    assert.throws(
      () => readWebConfig({ [CATALOGUE_SETTING]: "on" }, { devServer: false }),
      ConfigError,
    );
  });

  it("refuses unknown values, naming the setting", () => {
    assert.throws(
      () => readWebConfig({ JUDOKISA_ENV: "prod" }, { devServer: false }),
      /^ConfigError: JUDOKISA_ENV /,
    );
    assert.throws(
      () => readWebConfig({ [CATALOGUE_SETTING]: "yes" }, { devServer: true }),
      new RegExp(`^ConfigError: ${CATALOGUE_SETTING} `),
    );
  });
});

describe("BR-DEV-005: mock sign-in", () => {
  const read = (environment: string, value?: string) =>
    readWebConfig(
      { JUDOKISA_ENV: environment, API_ORIGIN: apiOrigin, [MOCK_SIGN_IN_SETTING]: value },
      { devServer: false },
    ).mockSignIn;

  it("AC-DEV-009: is on in staging only when its setting says so, and always on locally", () => {
    assert.equal(read("staging", "on"), true);
    assert.equal(read("staging"), false);
    assert.equal(read("staging", "off"), false);
    assert.equal(read("local"), true);
  });

  it("AC-DEV-010: is refused in production and preview stacks, naming the setting", async () => {
    for (const environment of ["production", "preview"]) {
      assert.throws(
        () => read(environment, "on"),
        new RegExp(`^ConfigError: ${MOCK_SIGN_IN_SETTING} `),
      );
      assert.equal(read(environment), false);
    }
    const { outcome, output } = await startServer({
      JUDOKISA_ENV: "production",
      [MOCK_SIGN_IN_SETTING]: "on",
    });
    assert.notEqual(outcome, "started");
    assert.match(output, new RegExp(`ConfigError: ${MOCK_SIGN_IN_SETTING} `));
  });

  it("refuses an unknown value", () => {
    assert.throws(
      () => read("staging", "yes"),
      new RegExp(`^ConfigError: ${MOCK_SIGN_IN_SETTING} `),
    );
  });
});

describe("BR-DEV-005: the settable clock", () => {
  const JUDOKISA_CLOCK = "2026-11-22T10:00:00+02:00";

  it("starts at JUDOKISA_CLOCK locally, so the web tells the same time as the API", () => {
    const { clock } = readWebConfig({ JUDOKISA_CLOCK }, { devServer: true });
    assert.equal(clock.now().toISOString().slice(0, 10), "2026-11-22");
  });

  it("is refused by a server in staging or production", () => {
    for (const environment of ["staging", "production"]) {
      assert.throws(
        () =>
          readWebConfig(
            { JUDOKISA_ENV: environment, API_ORIGIN: apiOrigin, JUDOKISA_CLOCK },
            { devServer: false },
          ),
        /JUDOKISA_CLOCK .*BR-DEV-005/,
      );
    }
  });
});

describe("API_ORIGIN (#17)", () => {
  it("is required by a built server, so that it never calls itself", async () => {
    assert.throws(
      () => readWebConfig({ JUDOKISA_ENV: "local" }, { devServer: false }),
      /^ConfigError: API_ORIGIN /,
    );
    const { outcome, output } = await startServer({ API_ORIGIN: "" });
    assert.notEqual(outcome, "started");
    assert.match(output, /ConfigError: API_ORIGIN /);
  });

  it("defaults to the local API in the dev server", () => {
    assert.equal(readWebConfig({}, { devServer: true }).apiOrigin, "http://localhost:3000");
  });
});
