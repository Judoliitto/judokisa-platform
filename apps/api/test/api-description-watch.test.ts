// The dev server (`node --watch`) restarts when openapi.yaml changes, although it is not imported.
// `watchInDev` uses Node's own message to the watcher, so this fails if a Node upgrade changes it.
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";

describe("watchInDev", () => {
  it("makes node --watch restart when the file changes", { timeout: 30_000 }, async (t) => {
    const folder = mkdtempSync(join(tmpdir(), "judokisa-watch-"));
    const watched = join(folder, "contract.yaml");
    const script = join(folder, "main.mjs");
    const module = new URL("../src/contract-source.ts", import.meta.url);
    writeFileSync(watched, "a: 1\n");
    writeFileSync(
      script,
      `import { watchInDev } from ${JSON.stringify(module.href)};
       watchInDev(${JSON.stringify(watched)});
       console.log("started");
       setInterval(() => {}, 1000);`,
    );
    // Not the test runner's own IPC or options.
    const env = { ...process.env };
    delete env["NODE_TEST_CONTEXT"];
    const child = spawn(process.execPath, ["--watch", "--watch-preserve-output", script], { env });
    let edits: NodeJS.Timeout | undefined;
    t.after(() => {
      clearInterval(edits);
      child.kill();
      rmSync(folder, { recursive: true, force: true });
    });

    await new Promise<void>((resolve) => {
      let output = "";
      child.stdout.on("data", (chunk) => {
        output += String(chunk);
        const starts = output.split("started").length - 1;
        // Edited again until it is noticed: the watcher may still be setting up.
        if (starts === 1)
          edits ??= setInterval(() => {
            writeFileSync(watched, "a: 2\n");
          }, 1000);
        if (starts > 1) resolve();
      });
    });
  });
});
