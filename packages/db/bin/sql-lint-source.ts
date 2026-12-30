// The SQL subset lint for application code: the SQL in the string literals of TypeScript files,
// against the rules in sql-lint.ts. Apart from that file, because this one needs the TypeScript
// compiler, which only checks need and the migration runner must not load.
//
// It sees what is written out. SQL built from variables, and what only happens when it runs (two
// DDL statements or DDL with data changes in one transaction, more than 3,000 changed rows), is
// left to tests on DSQL (developer-experience.md §6.1).
import ts from "typescript";
import { lintStatement, splitStatements, type LintIssue } from "../src/sql-lint.ts";

/** How a statement starts, so that ordinary text like "Do not retry" isn't read as SQL. */
const sqlStart =
  /^(CREATE|ALTER|DROP|SELECT|INSERT|UPDATE|DELETE|MERGE|WITH|TRUNCATE|SET|BEGIN|START)\b|^DO (\$|LANGUAGE\b)|^CALL [\w.]+ ?\(/i;

/** An isolation level set in a setting or a connection option, where no statement says so. */
const isolationSetting = /transaction_isolation[\s=']*(?:to\s+)?[\s=']*(?:read\\*\s|serializable)/i;

/** The text of a literal, or of literals joined with +; undefined for anything else. */
function literalText(node: ts.Node): string | undefined {
  if (ts.isStringLiteralLike(node)) return node.text;
  // A value put into the text stands as a name.
  if (ts.isTemplateExpression(node)) {
    return node.head.text + node.templateSpans.map((span) => `x${span.literal.text}`).join("");
  }
  if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
    const left = literalText(node.left);
    const right = literalText(node.right);
    if (left === undefined && right === undefined) return undefined;
    return (left ?? "x") + (right ?? "x");
  }
  return undefined;
}

/** Lints one TypeScript file's SQL. */
export function lintSource(fileName: string, source: string): LintIssue[] {
  const file = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true);
  const issues: LintIssue[] = [];
  const visit = (node: ts.Node): void => {
    const text = literalText(node);
    if (text === undefined) {
      ts.forEachChild(node, visit);
      return;
    }
    const line = file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1;
    for (const statement of splitStatements(text)) {
      if (!sqlStart.test(statement.code.replace(/\s+/g, " "))) continue;
      issues.push(...lintStatement({ code: statement.code, line }, "code"));
    }
    if (isolationSetting.test(text)) {
      issues.push({
        rule: "no-isolation-level",
        message: "DSQL runs every transaction at REPEATABLE READ (ADR-0003)",
        line,
      });
    }
  };
  visit(file);
  return issues;
}
