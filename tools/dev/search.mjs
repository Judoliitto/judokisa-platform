// Fixed-string search. Use the same Git output for full and targeted measurements.
import { Buffer } from "node:buffer";
import { execFileSync, spawnSync } from "node:child_process";
import { argv, stdout } from "node:process";
import { parseArgs } from "node:util";

function matches(term, paths, revision) {
  const args = [
    "grep",
    "--no-color",
    "--no-column",
    "--no-heading",
    "-n",
    "-I",
    "-F",
    "-z",
    "-e",
    term,
  ];
  if (revision) args.push(revision);
  const result = spawnSync("git", [...args, "--", ...paths], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  if (result.error) throw result.error;
  if (result.status === 1) return [];
  if (result.status !== 0) throw new Error(result.stderr);
  // -z separates path, line number and text even when a path contains a colon.
  return Array.from(
    result.stdout.matchAll(/([^\0]+)\0(\d+)\0([^\n]*)\n/g),
    ([, path, number, text]) => ({
      path: revision ? path.slice(revision.length + 1) : path,
      number,
      text,
    }),
  );
}

function preview(text, term) {
  if (text.length <= 180) return text;
  const start = Math.max(0, text.indexOf(term) - 60);
  const end = start + 180;
  return (start ? "…" : "") + text.slice(start, end) + (text.length > end ? "…" : "");
}

const defaultLimit = 40;

function targeted(rows) {
  return rows.filter(
    ({ path }) =>
      !/^specs\/design\/Judokisa[^/]*\.html$/.test(path) &&
      path !== "packages/api-client/src/schema.ts",
  );
}
export function search(rows, term, { all = false, limit = defaultLimit } = {}) {
  const included = all ? rows : targeted(rows);
  const shown = included.slice(0, limit);
  const lines = shown.map(({ path, number, text }) => `${path}:${number}:${preview(text, term)}`);
  if (shown.length < rows.length) {
    lines.push(
      `Shown ${shown.length}/${rows.length} matching lines. Excluded ${rows.length - included.length} (--all), limited ${included.length - shown.length} (--limit).`,
    );
  }
  return lines.length ? lines.join("\n") + "\n" : "";
}

function measure(ref) {
  const revision = execFileSync(
    "git",
    ["rev-parse", "--verify", "--end-of-options", ref + "^{commit}"],
    { encoding: "utf8" },
  ).trim();
  console.log(revision);
  console.log("term\tlines\tfull_bytes\texcluded\tfiltered_bytes\tlimited\tpreview_bytes");
  for (const term of ["Button", "Kilpailut", "AC-RES-001"]) {
    const rows = matches(term, [], revision);
    const raw = (items) =>
      Buffer.byteLength(
        items.map(({ path, number, text }) => `${path}:${number}:${text}\n`).join(""),
      );
    const filtered = targeted(rows);
    console.log(
      [
        term,
        rows.length,
        raw(rows),
        rows.length - filtered.length,
        raw(filtered),
        Math.max(0, filtered.length - defaultLimit),
        Buffer.byteLength(search(rows, term)),
      ].join("\t"),
    );
  }
}

if (import.meta.main) {
  const {
    values,
    positionals: [term, ...paths],
  } = parseArgs({
    args: argv.slice(2),
    allowPositionals: true,
    options: {
      all: { type: "boolean" },
      limit: { type: "string", default: String(defaultLimit) },
      measure: { type: "string" },
    },
  });
  const limit = Number(values.limit);
  if (values.measure && !term) measure(values.measure);
  else if (
    !values.measure &&
    term &&
    !term.includes("\n") &&
    Number.isSafeInteger(limit) &&
    limit > 0
  ) {
    stdout.write(search(matches(term, paths), term, { all: values.all, limit }));
  } else
    throw new Error(
      "Usage: node tools/dev/search.mjs [--all] [--limit N] TERM [PATH ...] or --measure REV",
    );
}
