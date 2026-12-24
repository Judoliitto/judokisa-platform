// Shared helpers for the local stack scripts (specs/developer-experience.md §4, §5.1).
// Plain Node.js with no dependencies, so they run on a clean clone before `pnpm install`.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:net";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";

export const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const envFile = join(root, ".env.local");

/** Local addresses and ports; each can be changed in .env.local. */
export const ports = [
  { key: "JUDOKISA_WEB_PORT", default: 5173, what: "web" },
  { key: "JUDOKISA_API_PORT", default: 3000, what: "API" },
  { key: "JUDOKISA_PG_PORT", default: 5432, what: "PostgreSQL", service: "postgres" },
  { key: "JUDOKISA_SMTP_PORT", default: 1025, what: "Mailpit SMTP", service: "mailpit" },
  { key: "JUDOKISA_MAILPIT_PORT", default: 8025, what: "Mailpit inbox", service: "mailpit" },
];

export function fail(message) {
  console.error(`\n✗ ${message}`);
  process.exit(1);
}

export function readEnvLocal() {
  return existsSync(envFile) ? parseEnv(readFileSync(envFile, "utf8")) : {};
}

/** Values from .env.local, overridden by the shell's environment. */
export function localEnv() {
  return { ...readEnvLocal(), ...process.env };
}

/**
 * DATABASE_URL, SMTP_URL and JUDOKISA_MAILPIT_URL, built from the parts in `env`. Pass the same merged environment
 * that Compose gets (localEnv), so that a port set in the shell reaches the addresses too.
 */
export function derivedUrls(env) {
  const user = env.JUDOKISA_PG_USER ?? "judokisa";
  const password = env.JUDOKISA_PG_PASSWORD ?? "judokisa-local";
  const database = env.JUDOKISA_PG_DB ?? "judokisa";
  return {
    DATABASE_URL: `postgres://${user}:${password}@localhost:${String(port(env, "JUDOKISA_PG_PORT"))}/${database}`,
    SMTP_URL: `smtp://localhost:${String(port(env, "JUDOKISA_SMTP_PORT"))}`,
    JUDOKISA_MAILPIT_URL: `http://localhost:${String(port(env, "JUDOKISA_MAILPIT_PORT"))}`,
  };
}

export function port(env, key) {
  const entry = ports.find((p) => p.key === key);
  return Number(env[key] ?? entry?.default);
}

/**
 * The container runtime's compose command: `docker compose` (Docker Desktop, OrbStack,
 * Docker Engine) or `podman compose`. JUDOKISA_CONTAINER_CLI=podman picks Podman when both exist.
 */
export function findCompose() {
  const preferred = process.env.JUDOKISA_CONTAINER_CLI;
  const candidates = preferred ? [preferred] : ["docker", "podman"];
  for (const cli of candidates) {
    const result = spawnSync(cli, ["compose", "version", "--short"], { encoding: "utf8" });
    if (result.status === 0) {
      return { cli, version: result.stdout.trim() };
    }
  }
  return null;
}

/** Runs `<cli> compose --env-file .env.local <args>` in the repository root. */
export function compose(cli, args, options = {}) {
  return spawnSync(cli, ["compose", "--env-file", envFile, ...args], {
    cwd: root,
    stdio: options.capture ? ["ignore", "pipe", "pipe"] : "inherit",
    encoding: "utf8",
  });
}

/** Names of the compose services that are running. */
export function runningServices(cli) {
  const result = compose(cli, ["ps", "--status", "running", "--services"], { capture: true });
  if (result.status !== 0) return new Set();
  return new Set(result.stdout.split("\n").filter(Boolean));
}

function canListen(portNumber, host) {
  return new Promise((resolve) => {
    const server = createServer();
    server.once("error", () => {
      resolve(false);
    });
    server.listen({ port: portNumber, host, exclusive: true }, () => {
      server.close(() => {
        resolve(true);
      });
    });
  });
}

/**
 * True if nothing listens on the port. Both the loopback and the wildcard address are
 * tried, because on macOS a loopback bind can succeed next to a wildcard listener.
 */
export async function portIsFree(portNumber) {
  return (await canListen(portNumber, "127.0.0.1")) && (await canListen(portNumber, "0.0.0.0"));
}

/** Fails with the port and how to change it if a container's port is taken (§11). */
export async function checkContainerPorts(cli, env) {
  const running = runningServices(cli);
  for (const entry of ports) {
    if (!entry.service || running.has(entry.service)) continue;
    const value = port(env, entry.key);
    if (!(await portIsFree(value))) {
      fail(
        `Port ${String(value)} (${entry.what}) is already in use on this machine.\n` +
          `  Stop what uses it, or set another port in .env.local, e.g. ${entry.key}=${String(value + 10000)},\n` +
          `  then run \`pnpm bootstrap\` again.`,
      );
    }
  }
}

/** Starts the containers and waits until their health checks pass. */
export function startContainers(cli) {
  const result = compose(cli, ["up", "--detach", "--wait"]);
  if (result.status !== 0) {
    fail(`The containers did not start. See the output above, or run "${cli} compose logs".`);
  }
}

export function printAddresses(env) {
  const host = "http://localhost";
  console.log(`  Mailpit inbox  ${host}:${String(port(env, "JUDOKISA_MAILPIT_PORT"))}`);
  console.log(
    `  PostgreSQL     localhost:${String(port(env, "JUDOKISA_PG_PORT"))} (DATABASE_URL in .env.local)`,
  );
}
