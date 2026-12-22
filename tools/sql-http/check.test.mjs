import assert from "node:assert/strict";
import test from "node:test";
import { findSql, matchAllowances } from "./check.mjs";

test("finds direct queries in handlers and adapters", () => {
  const source = `
// db.query("SELECT ignored")
const handler = () => services.db.query("SELECT id FROM persons");
const adapter = () => tx.query(\`UPDATE persons SET name = \${name}\`);
const other = () => repository.load(id);
`;
  assert.equal(findSql(source, "example-http.ts").length, 2);
});

test("legacy allowances are limited by file, query and count", () => {
  const source = 'db.query("SELECT 1")';
  const [original] = findSql(source, "routes/a.ts");
  const legacy = { [original.filename + "#" + original.fingerprint]: 1 };
  const findings = [
    ...findSql(source, "routes/a.ts"),
    ...findSql(source, "routes/a.ts"),
    ...findSql(source, "routes/b.ts"),
    ...findSql('db.query("SELECT 2")', "routes/a.ts"),
  ];
  assert.equal(matchAllowances(findings, legacy).unexpected.length, 3);
});

test("reports unused allowances and partially consumed counts", () => {
  const findings = findSql('db.query("SELECT 1")', "routes/a.ts");
  const key = findings[0].filename + "#" + findings[0].fingerprint;
  const legacy = { [key]: 2, "routes/b.ts#old": 1 };
  assert.deepEqual(matchAllowances(findings, legacy), {
    unexpected: [],
    stale: [
      [key, 1],
      ["routes/b.ts#old", 1],
    ],
  });
  assert.deepEqual(matchAllowances(findings, { [key]: 1 }).stale, []);
});
