// `pnpm dev`: starts every workspace package that has a `dev` script (the API, the web app,
// the job runner and the token issuer as they are built), with .env.local in their environment,
// and prints the local addresses (developer-experience.md §5.1).
//
// Each process gets JUDOKISA_INSPECT_PORT; a package's dev script passes it to
// `node --inspect=127.0.0.1:$JUDOKISA_INSPECT_PORT` so the editor can attach (§5.2, .vscode/launch.json).
// The web app's dev server also gets WEB_PORT and API_ORIGIN (apps/web/README.md), and every
// process PORT for its own address.
import { spawn } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  checkContainerPorts,
  envFile,
  fail,
  findCompose,
  localEnv,
  port,
  printAddresses,
  root,
  runningServices,
  startContainers,
} from "./lib.mjs";

/** Known processes: their address and the debugger port the launch configurations attach to. */
const known = {
  "@judokisa/web": {
    label: "web",
    inspect: 9229,
    port: "JUDOKISA_WEB_PORT",
    address: (env) => `http://localhost:${String(port(env, "JUDOKISA_WEB_PORT"))}`,
  },
  "@judokisa/api": {
    label: "api",
    inspect: 9230,
    port: "JUDOKISA_API_PORT",
    address: (env) => `http://localhost:${String(port(env, "JUDOKISA_API_PORT"))}`,
  },
  "@judokisa/jobs": { label: "jobs", inspect: 9231 },
  "@judokisa/token-issuer": { label: "token-issuer", inspect: 9232 },
};

if (!existsSync(envFile)) fail("No .env.local found. Run `pnpm bootstrap` first.");

const runtime = findCompose();
if (!runtime)
  fail("No container runtime with Compose was found. Start it, or run `pnpm bootstrap`.");
const env = localEnv();
const running = runningServices(runtime.cli);
if (!running.has("postgres") || !running.has("mailpit")) {
  console.log("▶ Starting containers");
  await checkContainerPorts(runtime.cli, env);
  startContainers(runtime.cli);
}

// Workspace packages with a dev script, from the globs in pnpm-workspace.yaml ("dir/*" only).
const globs = readFileSync(join(root, "pnpm-workspace.yaml"), "utf8")
  .split("\n")
  .map((line) => /^\s*-\s*["']?([^"'\s]+)\/\*["']?\s*$/.exec(line)?.[1])
  .filter(Boolean);
const packages = [];
for (const dir of globs) {
  const base = join(root, dir);
  if (!existsSync(base)) continue;
  for (const name of readdirSync(base).sort()) {
    const file = join(base, name, "package.json");
    if (!existsSync(file)) continue;
    const pkg = JSON.parse(readFileSync(file, "utf8"));
    if (pkg.scripts?.dev) {
      packages.push({ name: pkg.name, dir: join(base, name), scripts: pkg.scripts });
    }
  }
}

console.log("\nLocal addresses:");
let nextInspect = 9240;
const processes = packages.map((pkg) => {
  const info = known[pkg.name] ?? { label: pkg.name.replace(/^@judokisa\//, "") };
  const inspect = info.inspect ?? nextInspect++;
  const address = info.address?.(env);
  // The debugger listens only if the dev script passes JUDOKISA_INSPECT_PORT to node --inspect.
  const debug = pkg.scripts.dev.includes("JUDOKISA_INSPECT_PORT")
    ? `debugger 127.0.0.1:${String(inspect)}`
    : "no debugger in its dev script";
  console.log(`  ${info.label.padEnd(14)} ${address ?? "(no address)"}  ${debug}`);
  const ownPort = info.port ? { PORT: String(port(env, info.port)) } : {};
  return { ...pkg, label: info.label, inspect, ownPort };
});
printAddresses(env);

if (processes.length === 0) {
  console.log(
    "\nNo workspace package has a `dev` script yet, so only the containers run.\n" +
      "The API, web app and job runner start here once they exist.",
  );
  process.exit(0);
}
console.log("");

const width = Math.max(...processes.map((p) => p.label.length));
const children = processes.map((p) => {
  const child = spawn("pnpm", ["run", "dev"], {
    cwd: p.dir,
    env: {
      ...env,
      WEB_PORT: String(port(env, "JUDOKISA_WEB_PORT")),
      API_ORIGIN: `http://localhost:${String(port(env, "JUDOKISA_API_PORT"))}`,
      ...p.ownPort,
      JUDOKISA_INSPECT_PORT: String(p.inspect),
      FORCE_COLOR: env.FORCE_COLOR ?? "1",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const prefix = `[${p.label.padEnd(width)}] `;
  for (const stream of [child.stdout, child.stderr]) {
    let rest = "";
    stream.setEncoding("utf8");
    stream.on("data", (chunk) => {
      const lines = (rest + chunk).split("\n");
      rest = lines.pop() ?? "";
      for (const line of lines) process.stdout.write(prefix + line + "\n");
    });
    stream.on("end", () => {
      if (rest) process.stdout.write(prefix + rest + "\n");
    });
  }
  return { ...p, child };
});

let stopping = false;
const stopAll = (code) => {
  if (stopping) return;
  stopping = true;
  for (const { child } of children) {
    if (child.exitCode === null) child.kill("SIGTERM");
  }
  process.exitCode = code;
};
process.on("SIGINT", () => {
  stopAll(0);
});
process.on("SIGTERM", () => {
  stopAll(0);
});
for (const { child, label } of children) {
  child.on("exit", (code, signal) => {
    if (stopping) return;
    console.error(
      `\n✗ ${label} stopped (${signal ?? `exit code ${String(code)}`}); stopping the others.`,
    );
    stopAll(code || 1);
  });
}
