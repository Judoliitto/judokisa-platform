// searchUsers (features/admin.md BR-ADM-001 to BR-ADM-003): an Administrator finds a person, with
// or without an account. The search text is personal data: it arrives in the body, goes only into
// query parameters, and is never logged or written into the cursor.
import { createHash } from "node:crypto";
import { roles, type FederationRoleId } from "@judokisa/authz";
import { isUuidV7 } from "@judokisa/db";
import { object } from "../competitions/edit-input.ts";
import { badRequest, cursorParam, encodeCursor } from "../paging.ts";
import { problem, problemCode } from "../problem.ts";
import type { ApiResult, Database, RequestContext } from "../route.ts";
import { finnishOrderSql, fold, foldSql, isStorableText } from "../search.ts";

export const PAGE_SIZE = 50;

const FEDERATION_ROLES = (Object.keys(roles) as (keyof typeof roles)[]).filter(
  (role): role is FederationRoleId => roles[role].kind === "federation",
);
const ACCOUNT_STATUSES = ["active", "deactivated", "blacklisted"] as const;
type AccountStatus = (typeof ACCOUNT_STATUSES)[number];

interface UserSearch {
  /** Trimmed; empty without a text. */
  q: string;
  role: FederationRoleId | null;
  accountStatus: AccountStatus | null;
  hasLogin: boolean | null;
}

export interface UserSearchResult {
  personId: string;
  name: string;
  birthYear: number | null;
  clubName: string | null;
  loginStatus: "none" | AccountStatus;
  federationRoles: FederationRoleId[];
}

function field(pointer: string, code: "required" | "invalid_value" | "too_short" | "too_long") {
  return problem(422, "validation_failed", { errors: [{ pointer, code: problemCode(code) }] });
}

function oneOf<T extends string>(value: unknown, pointer: string, values: readonly T[]): T | null {
  if (value === undefined) return null;
  const known = values.find((candidate) => candidate === value);
  if (known === undefined) throw field(pointer, "invalid_value");
  return known;
}

function parseSearch(body: unknown): UserSearch {
  const input = object(body ?? {}, ["q", "role", "accountStatus", "hasLogin", "cursor"]);
  const { q = "", hasLogin } = input;
  if (typeof q !== "string" || !isStorableText(q)) throw field("/q", "invalid_value");
  const text = q.normalize("NFC").trim();
  const length = Array.from(text).length;
  if (length > 200) throw field("/q", "too_long");
  if (hasLogin !== undefined && typeof hasLogin !== "boolean") {
    throw field("/hasLogin", "invalid_value");
  }
  const search = {
    q: text,
    role: oneOf(input["role"], "/role", FEDERATION_ROLES),
    accountStatus: oneOf(input["accountStatus"], "/accountStatus", ACCOUNT_STATUSES),
    hasLogin: hasLogin ?? null,
  };
  // BR-ADM-002: never the whole register. "Active" and "has a login" only narrow another choice.
  const shutOut = search.accountStatus === "deactivated" || search.accountStatus === "blacklisted";
  if (length < 2 && search.role === null && !shutOut) {
    throw field("/q", length === 0 ? "required" : "too_short");
  }
  return search;
}

/** Binds a value to the cursor to the search it was issued for, without the text being readable. */
function searchKey({ q, role, accountStatus, hasLogin }: UserSearch): string {
  const json = JSON.stringify([q.toLowerCase(), role, accountStatus, hasLogin]);
  return createHash("sha256").update(json).digest("base64url");
}

/** The person ID of the previous page's last item, or null on the first page. */
function cursorPersonId(body: unknown, key: string, now: Date): string | null {
  const cursor = (body as { cursor?: unknown }).cursor;
  if (cursor === undefined || cursor === null) return null;
  if (typeof cursor !== "string") throw field("/cursor", "invalid_value");
  const id = cursorParam(new URLSearchParams({ cursor }), [key], 1, now)?.[0];
  // Cursors aren't signed: a hand-made ID must not reach the query.
  if (id !== undefined && !isUuidV7(id)) throw badRequest();
  return id ?? null;
}

const lastName = finnishOrderSql("p.last_name");
const firstName = finnishOrderSql("p.first_name");

/** One page, and one more row when there are further results. */
async function findPeople(db: Database, search: UserSearch, after: string | null) {
  const params: unknown[] = [];
  const param = (value: unknown) => `$${String(params.push(value))}`;
  // BR-ADM-001. A person merged away can't exist before slice 9c.
  const where = ["p.erased_at IS NULL"];
  if (search.q.includes("@")) {
    const email = param(search.q.toLowerCase());
    where.push(`(lower(i.email) = ${email} OR lower(p.email) = ${email})`);
  } else {
    const name = foldSql("p.first_name || ' ' || p.last_name");
    for (const word of fold(search.q).split(/\s+/).filter(Boolean)) {
      where.push(`strpos(${name}, ${param(word)}) > 0`);
    }
  }
  if (search.role !== null) {
    where.push(
      `EXISTS (SELECT 1 FROM federation_roles r WHERE r.account_id = a.id AND r.role = ${param(search.role)})`,
    );
  }
  if (search.accountStatus !== null) where.push(`a.status = ${param(search.accountStatus)}`);
  if (search.hasLogin !== null) where.push(`a.id IS ${search.hasLogin ? "NOT NULL" : "NULL"}`);
  if (after !== null) {
    // The cursor has no names: the sort key is read again from the person it points at.
    const { rows } = await db.query<{ first_name: string; last_name: string }>(
      "SELECT first_name, last_name FROM persons WHERE id = $1",
      [after],
    );
    const anchor = rows[0];
    if (!anchor) throw badRequest();
    const last = finnishOrderSql(`${param(anchor.last_name)}::text`);
    const first = finnishOrderSql(`${param(anchor.first_name)}::text`);
    where.push(
      `(${lastName} > ${last} OR (${lastName} = ${last} AND ` +
        `(${firstName} > ${first} OR (${firstName} = ${first} AND p.id > ${param(after)}))))`,
    );
  }
  // BR-ADM-003: nothing else about the person is read.
  const { rows } = await db.query<{
    person_id: string;
    account_id: string | null;
    status: AccountStatus | null;
    first_name: string;
    last_name: string;
    birth_year: number | null;
    club_name: string | null;
  }>(
    `SELECT p.id AS person_id, a.id AS account_id, a.status, p.first_name, p.last_name,
            EXTRACT(YEAR FROM p.date_of_birth)::integer AS birth_year,
            (SELECT min(c.display_name) FROM club_memberships m JOIN clubs c ON c.id = m.club_id
              WHERE m.person_id = p.id AND m.status = 'confirmed') AS club_name
       FROM persons p
       LEFT JOIN accounts a ON a.person_id = p.id
       LEFT JOIN local_identities i ON i.id = a.local_subject
      WHERE ${where.join(" AND ")}
      ORDER BY ${lastName}, ${firstName}, p.id
      LIMIT ${String(PAGE_SIZE + 1)}`,
    params,
  );
  return rows;
}

async function rolesOf(db: Database, accountIds: string[]) {
  const held = new Map<string, Set<string>>();
  if (!accountIds.length) return held;
  const placeholders = accountIds.map((_, index) => `$${String(index + 1)}`).join(", ");
  const { rows } = await db.query<{ account_id: string; role: string }>(
    `SELECT account_id, role FROM federation_roles WHERE account_id IN (${placeholders})`,
    accountIds,
  );
  for (const { account_id, role } of rows) {
    held.set(account_id, (held.get(account_id) ?? new Set()).add(role));
  }
  return held;
}

export async function searchUsers({ body, services }: RequestContext): Promise<ApiResult> {
  const search = parseSearch(body);
  const now = services.clock.now();
  const key = searchKey(search);
  const rows = await findPeople(services.db, search, cursorPersonId(body, key, now));
  const page = rows.slice(0, PAGE_SIZE);
  const held = await rolesOf(
    services.db,
    page.flatMap((row) => (row.account_id === null ? [] : [row.account_id])),
  );
  const items: UserSearchResult[] = page.map((row) => ({
    personId: row.person_id,
    name: `${row.first_name} ${row.last_name}`,
    birthYear: row.birth_year,
    clubName: row.club_name,
    loginStatus: row.status ?? "none",
    federationRoles: FEDERATION_ROLES.filter((role) => held.get(row.account_id ?? "")?.has(role)),
  }));
  const last = page.at(-1);
  const nextCursor =
    rows.length > PAGE_SIZE && last ? encodeCursor([key], [last.person_id], now) : null;
  return { body: { items, nextCursor } };
}
