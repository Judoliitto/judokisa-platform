// A query that reads `delegations` without its type and age would give a coach a guardian's
// rights, or a guardian rights over an adult (hard rule 4). So outside src/delegations, each
// read takes its condition from `effectiveDelegation` for guardians, the only type with rights
// (Q135), without an OR beside it, and nothing writes the table.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { it } from "node:test";

/** Each mention of the table in SQL that is not a read followed by the shared condition. */
function unsafeMentions(source: string): string[] {
  const mentions = source.matchAll(
    /(\bDELETE\s+FROM|\b(?:FROM|JOIN|INTO|UPDATE|USING)|,)\s+(?:ONLY\s+)?"?delegations\b"?/gi,
  );
  return [...mentions].flatMap((mention) => {
    // Up to the end of this table's own conditions.
    const rest = source.slice(mention.index + mention[0].length);
    const own = /^[^`]*?(?=\b(?:JOIN|SELECT|UNION)\b|`|$)/s.exec(rest)?.[0] ?? "";
    const reads = /^(FROM|JOIN)$/i.test(mention[1] ?? "");
    const guarded = /\b(?:WHERE|ON|AND)\s+\$\{effectiveDelegation\(\s*"guardian"/.test(own);
    return reads && guarded && !/\bOR\b/i.test(own) ? [] : [mention[0]];
  });
}

it("hard rule 4: every query outside src/delegations reads only effective delegations", () => {
  const src = join(import.meta.dirname, "../src");
  const files = readdirSync(src, { recursive: true, encoding: "utf8" }).filter(
    (file) => file.endsWith(".ts") && !/^delegations[\\/]/.test(file),
  );
  assert.ok(files.length > 50);
  for (const file of files)
    assert.deepEqual(unsafeMentions(readFileSync(join(src, file), "utf8")), [], file);
});

it("the check finds a read without the condition or with a weaker one, and a write", () => {
  const condition = '${effectiveDelegation("guardian", names)}';
  assert.deepEqual(unsafeMentions(`\`SELECT 1 FROM delegations d WHERE ${condition}\``), []);
  for (const sql of [
    "`SELECT 1 FROM delegations d WHERE d.status = 'active'`",
    `\`SELECT 1 FROM delegations d JOIN persons p ON true JOIN delegations e ON ${condition}\``,
    "`UPDATE delegations SET status = 'active'`",
    `"DELETE FROM delegations"; \`${condition}\``,
    `\`DELETE FROM delegations d WHERE ${condition}\``,
    `\`UPDATE delegations d SET type = 'guardian' WHERE ${condition}\``,
    `\`SELECT 1 FROM delegations d WHERE ${condition} OR d.status = 'active'\``,
    `\`SELECT 1 FROM delegations d WHERE d.type = 'coach' OR ${condition}\``,
    `\`SELECT 1 FROM delegations d WHERE NOT ${condition}\``,
    '`SELECT 1 FROM delegations d WHERE ${effectiveDelegation("coach", names)}`',
  ])
    assert.equal(unsafeMentions(sql).length, 1, sql);
});
