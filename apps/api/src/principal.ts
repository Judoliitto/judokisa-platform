import {
  isCompetitionRole,
  isFederationRole,
  type CompetitionRoleId,
  type Principal,
} from "@judokisa/authz";
import { DESCRIPTION_PATH } from "./api-description.ts";
import { API_BASE } from "./app.ts";
import type { ApiAccess } from "./config.ts";
import type { Services } from "./route.ts";
import { findValidKey } from "./app-keys/repository.ts";
import { problem } from "./problem.ts";
import { isNewIdentity } from "./local-identity.ts";
import { loadGuardedChildren } from "./delegations/effective.ts";
import { HEALTH_PATH } from "./routes/health.ts";

export type PrincipalResolver = (request: Request) => Promise<Principal>;

const finnishDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Helsinki" });
/** Today's calendar date in Finland, as an ISO date. */
export function finnishToday(now: Date): string {
  return finnishDate.format(now);
}
/** ISO calendar dates in Finland. Q42 moves a leap birthday to the last day of February. */
export function ageOn(birth: string | null, today: string) {
  if (!birth) return null;
  const year = Number(today.slice(0, 4));
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const monthDay = birth.slice(5);
  const birthday = monthDay === "02-29" && !leapYear ? "02-28" : monthDay;
  const years = year - Number(birth.slice(0, 4));
  return today.slice(5) < birthday ? years - 1 : years;
}

/**
 * The two requests that a closed API answers without a key: reading its description and the health
 * check, with exactly this method and address (BR-API-024). They are then treated as in open mode.
 */
export function needsNoKey(request: Request): boolean {
  if (request.method !== "GET") return false;
  const { pathname } = new URL(request.url);
  return pathname === API_BASE + DESCRIPTION_PATH || pathname === API_BASE + HEALTH_PATH;
}

export function credentialResolver(
  { identity, db, clock }: Pick<Services, "identity" | "db" | "clock">,
  access: ApiAccess = "open",
): PrincipalResolver {
  return async (request) => {
    const authorization = request.headers.get("authorization");
    const appKey = request.headers.get("judokisa-app-key");
    // In closed mode nothing but a valid key matters until there is one (BR-API-024).
    if (appKey === null && access === "closed" && !needsNoKey(request)) {
      throw problem(401, "unauthenticated");
    }
    if (appKey !== null) {
      if (authorization && access === "open") throw problem(400, "multiple_credentials");
      // Read on every request, so revoking and expiry apply from the next one (BR-API-021). The
      // answer never tells an unknown key from an expired or revoked one (BR-API-016).
      const valid = await findValidKey(db, appKey, clock.now());
      if (!valid) throw problem(401, "unauthenticated");
      if (authorization) throw problem(400, "multiple_credentials");
      return { kind: "public_read_app", ...valid };
    }
    if (!authorization) return { kind: "visitor" };
    const token = /^Bearer (\S+)$/i.exec(authorization)?.[1];
    if (!token || !identity) throw problem(401, "unauthenticated");
    const { subject, sessionId } = await identity.verify(token);
    if (await isNewIdentity(db, subject)) return { kind: "new_identity", subject };
    // A plain read (#100): last use is recorded at refresh. An access token comes from sign-in
    // or a refresh at most 60 minutes ago and never outlives the session's outer limit, so it
    // cannot outlive the 30-day idle limit either (BR-ID-007). Revocation is still checked here.
    const {
      rows: [account],
    } = await db.query<{ id: string; person_id: string; birth: string | null; referee: boolean }>(
      `
    SELECT a.id, a.person_id, p.date_of_birth::text AS birth, p.referee_level IS NOT NULL AS referee
    FROM accounts a JOIN persons p ON p.id=a.person_id JOIN sessions s ON s.account_id=a.id
    WHERE a.local_subject=$1 AND a.status='active' AND s.id=$2 AND s.revoked_at IS NULL`,
      [subject, sessionId],
    );
    if (!account) throw problem(401, "unauthenticated");
    const today = finnishToday(clock.now());
    const [roles, staff, clubs, children] = await Promise.all([
      db.query<{ role: string }>("SELECT role FROM federation_roles WHERE account_id=$1", [
        account.id,
      ]),
      db.query<{ role: string; competitionId: string }>(
        'SELECT role, competition_id AS "competitionId" FROM competition_staff WHERE account_id=$1 AND removed_at IS NULL',
        [account.id],
      ),
      db.query<{ club_id: string; representative: boolean }>(
        "SELECT club_id, representative FROM club_memberships WHERE person_id=$1 AND status='confirmed'",
        [account.person_id],
      ),
      loadGuardedChildren(db, account.person_id, today),
    ]);
    // A stored role that the matrix doesn't have gives no rights and fails no request.
    return {
      kind: "account",
      accountId: account.id,
      personId: account.person_id,
      age: ageOn(account.birth, today),
      referee: account.referee,
      federationRoles: roles.rows.map((row) => row.role).filter(isFederationRole),
      competitionRoles: staff.rows.filter(
        (row): row is { role: CompetitionRoleId; competitionId: string } =>
          isCompetitionRole(row.role),
      ),
      clubRoles: clubs.rows
        .filter((row) => row.representative)
        .map((row) => ({ role: "club_representative", clubId: row.club_id })),
      guardianFor: children,
    };
  };
}
