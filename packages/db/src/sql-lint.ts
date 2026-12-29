// SQL subset lint for migrations (ADR-0003, operations.md §5.2 and §6). A migration step is one
// file with exactly one DDL statement, using only SQL that both Aurora DSQL and ordinary
// PostgreSQL accept: no triggers, extensions, stored procedures or sequences. What DSQL refuses was tried on
// a cluster (#907).
//
// The rules match statement text with comments and string contents blanked out, so a word in
// a comment or a default value can't trigger or hide a finding.

export interface LintIssue {
  rule: string;
  message: string;
  /** 1-based line in the file where the statement starts. */
  line: number;
}

export interface Statement {
  /** The statement's code: comments removed, string and identifier contents blanked. */
  code: string;
  line: number;
}

/** File names: a four-digit step number, a dash and a lower-case kebab-case name. */
export const migrationFilePattern = /^(\d{4})-[a-z0-9]+(?:-[a-z0-9]+)*\.sql$/;

/**
 * Splits SQL into statements at top-level semicolons, understanding `--` and nested `/* *\/`
 * comments, '...' and E'...' strings, "..." identifiers and $tag$...$tag$ bodies.
 */
export function splitStatements(sql: string): Statement[] {
  const statements: Statement[] = [];
  let code = "";
  let line = 1;
  let startLine: number | undefined;
  let i = 0;

  const add = (text: string) => {
    if (startLine === undefined && /\S/.test(text)) startLine = line;
    code += text;
  };
  const advance = (text: string) => {
    for (const char of text) if (char === "\n") line += 1;
  };
  const finish = () => {
    if (code.trim() !== "") statements.push({ code: code.trim(), line: startLine ?? line });
    code = "";
    startLine = undefined;
  };

  while (i < sql.length) {
    const char = sql[i] ?? "";
    const rest = sql.slice(i);

    if (rest.startsWith("--")) {
      const end = sql.indexOf("\n", i);
      const stop = end === -1 ? sql.length : end;
      add(" ");
      advance(sql.slice(i, stop));
      i = stop;
      continue;
    }
    if (rest.startsWith("/*")) {
      let depth = 0;
      let j = i;
      while (j < sql.length) {
        if (sql.startsWith("/*", j)) {
          depth += 1;
          j += 2;
        } else if (sql.startsWith("*/", j)) {
          depth -= 1;
          j += 2;
          if (depth === 0) break;
        } else j += 1;
      }
      add(" ");
      advance(sql.slice(i, j));
      i = j;
      continue;
    }
    const dollar = /^\$([A-Za-z_][A-Za-z0-9_]*)?\$/.exec(rest);
    if (dollar && !/[A-Za-z0-9_]/.test(sql[i - 1] ?? "")) {
      const tag = dollar[0];
      const end = sql.indexOf(tag, i + tag.length);
      const stop = end === -1 ? sql.length : end + tag.length;
      add(`${tag}…${tag}`);
      advance(sql.slice(i, stop));
      i = stop;
      continue;
    }
    if (char === "'" || char === '"') {
      const backslashEscapes = char === "'" && /[eE]/.test(sql[i - 1] ?? "");
      let j = i + 1;
      while (j < sql.length) {
        if (backslashEscapes && sql[j] === "\\") j += 2;
        else if (sql[j] === char && sql[j + 1] === char) j += 2;
        else if (sql[j] === char) break;
        else j += 1;
      }
      add(`${char}…${char}`);
      advance(sql.slice(i, j + 1));
      i = j + 1;
      continue;
    }
    if (char === ";") {
      finish();
      i += 1;
      continue;
    }
    add(char);
    advance(char);
    i += 1;
  }
  finish();
  return statements;
}

interface Rule {
  rule: string;
  pattern: RegExp;
  message: string;
}

const rules: Rule[] = [
  {
    rule: "no-trigger",
    pattern: /\bCREATE\s+(OR\s+REPLACE\s+)?(CONSTRAINT\s+|EVENT\s+)?TRIGGER\b/,
    message: "Triggers are not in the SQL subset; put the logic in the backend (ADR-0003)",
  },
  {
    rule: "no-extension",
    pattern: /\b(CREATE|ALTER)\s+EXTENSION\b/,
    message: "Extensions are not in the SQL subset (ADR-0003)",
  },
  {
    rule: "no-stored-procedure",
    pattern: /\b(CREATE\s+(OR\s+REPLACE\s+)?(FUNCTION|PROCEDURE|AGGREGATE)|^DO\b|^CALL\b)/,
    message: "Stored procedures, functions and DO blocks are not in the SQL subset (ADR-0003)",
  },
  {
    rule: "no-sequence",
    pattern:
      /\b(CREATE|ALTER)\s+SEQUENCE\b|\b(SMALL|BIG)?SERIAL[248]?\b|\bNEXTVAL\s*\(|\bGENERATED\s+(ALWAYS|BY\s+DEFAULT)\s+AS\s+IDENTITY\b/,
    message:
      "Sequences, SERIAL and identity columns are not used; IDs are UUIDv7 from the application (ADR-0003)",
  },
  {
    rule: "no-index",
    pattern: /^CREATE (UNIQUE )?INDEX\b/,
    message:
      "DSQL makes indexes only with ASYNC, which PostgreSQL refuses; use UNIQUE in CREATE TABLE (ADR-0003)",
  },
  {
    rule: "no-array-column",
    pattern:
      /^CREATE TABLE\b.*[(,] ?\S+ [A-Z]+( ?\([\d, ]+\))? ?\[|^ALTER TABLE\b.*\bADD (COLUMN )?\S+ [A-Z]+( ?\([\d, ]+\))? ?\[/,
    message: "DSQL has no array columns; use a child table or JSON (ADR-0003)",
  },
  {
    rule: "no-temporary-or-copied-table",
    pattern: /^CREATE (GLOBAL |LOCAL )?(TEMP|TEMPORARY|UNLOGGED)\b|^CREATE TABLE [^(]+ AS\b/,
    message: "DSQL has no temporary tables and no CREATE TABLE … AS (ADR-0003)",
  },
  {
    rule: "not-valid",
    pattern: /^ALTER TABLE\b.*\bADD (CONSTRAINT \S+ )?(CHECK|FOREIGN KEY)\b(?!.*\bNOT VALID\b)/,
    message: "DSQL adds a CHECK or a foreign key to a table only with NOT VALID (ADR-0003)",
  },
  {
    rule: "no-transaction-control",
    pattern: /^(BEGIN|COMMIT|ROLLBACK|END|ABORT|START\s+TRANSACTION|SAVEPOINT|RELEASE)\b/,
    message: "The migration runner owns the transaction; leave out BEGIN and COMMIT",
  },
  {
    rule: "ddl-only",
    pattern: /^(INSERT|UPDATE|DELETE|MERGE|TRUNCATE|COPY|SELECT|WITH|VALUES|TABLE)\b/,
    message:
      "A migration step is one DDL statement; data changes run as batched, idempotent jobs (operations.md §5.2)",
  },
];

/** Lints one migration file's text. */
export function lintMigration(sql: string): LintIssue[] {
  const statements = splitStatements(sql);
  const issues: LintIssue[] = [];
  if (statements.length === 0) {
    issues.push({ rule: "one-statement", message: "The migration has no statement", line: 1 });
  }
  if (statements.length > 1) {
    issues.push({
      rule: "one-statement",
      message: `A migration step has exactly one DDL statement; this has ${String(statements.length)} (ADR-0003)`,
      line: statements[1]?.line ?? 1,
    });
  }
  for (const statement of statements) {
    const code = statement.code.toUpperCase().replace(/\s+/g, " ");
    for (const { rule, pattern, message } of rules) {
      if (pattern.test(code)) issues.push({ rule, message, line: statement.line });
    }
  }
  return issues;
}

export interface FileIssue extends LintIssue {
  file: string;
}

/** Lints a migrations folder: file names, step numbers and each file's SQL. */
export function lintMigrationFiles(files: { name: string; sql: string }[]): FileIssue[] {
  const issues: FileIssue[] = [];
  const steps = new Map<string, string>();
  for (const { name, sql } of files) {
    const match = migrationFilePattern.exec(name);
    if (!match) {
      issues.push({
        file: name,
        rule: "file-name",
        message: 'Name migrations like "0001-create-competitions.sql"',
        line: 1,
      });
    } else {
      const step = match[1] ?? "";
      const other = steps.get(step);
      if (other !== undefined) {
        issues.push({
          file: name,
          rule: "unique-step",
          message: `Step ${step} is also used by ${other}`,
          line: 1,
        });
      }
      steps.set(step, name);
    }
    for (const issue of lintMigration(sql)) issues.push({ file: name, ...issue });
  }
  return issues;
}
