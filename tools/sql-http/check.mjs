import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const root = fileURLToPath(new URL("../../", import.meta.url));

export function findSql(source, filename) {
  const tree = ts.createSourceFile(filename, source, ts.ScriptTarget.Latest, true);
  const findings = [];
  function visit(node) {
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.name.text === "query"
    ) {
      const first = node.arguments[0];
      const receiver = node.expression.expression.getText(tree);
      const literal = first && (ts.isStringLiteralLike(first) || ts.isTemplateExpression(first));
      if (
        /(^|\.)db$/.test(receiver) ||
        (literal && /^\s*(select|insert|update|delete|with)\b/i.test(first.text ?? first.head.text))
      ) {
        const fingerprint = createHash("sha256")
          .update(node.getText(tree))
          .digest("hex")
          .slice(0, 16);
        const line = tree.getLineAndCharacterOfPosition(node.getStart(tree)).line + 1;
        findings.push({ filename, line, fingerprint });
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(tree);
  return findings;
}

function files(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? files(path) : path.endsWith(".ts") ? [path] : [];
  });
}

export function scan(base) {
  return files(join(base, "apps/api/src"))
    .filter((path) => /\/routes\/.*\.ts$|-http\.ts$/.test(path))
    .flatMap((path) => findSql(readFileSync(path, "utf8"), relative(base, path)));
}

export function unexpected(findings, legacy) {
  const remaining = new Map(Object.entries(legacy));
  return findings.filter(({ filename, fingerprint }) => {
    const key = filename + "#" + fingerprint;
    const count = remaining.get(key) ?? 0;
    if (count > 0) {
      remaining.set(key, count - 1);
      return false;
    }
    return true;
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const legacy = JSON.parse(readFileSync(new URL("./legacy.json", import.meta.url), "utf8"));
  const newFindings = unexpected(scan(root), legacy);
  for (const finding of newFindings)
    console.error(finding.filename + ":" + finding.line + " direct SQL in HTTP code");
  if (newFindings.length) process.exitCode = 1;
  else console.log("No new direct SQL in HTTP code.");
}
