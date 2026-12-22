import { isDeepStrictEqual } from "node:util";
import type { AccountPrincipal } from "@judokisa/authz";
import type { Clock, TransactionRunner, Tx } from "@judokisa/db";
import { capacityRaised, promoteWaitlisted } from "../registration/promotion.ts";
import type { Services } from "../route.ts";
import { loadManagedCompetition } from "./managed-repository.ts";
import { editCompetition, type ManagedCompetition } from "./management.ts";
import { editionsInOrder, saveLogistics, saveSettings } from "./patch-repository.ts";
import { dateOrderErrors } from "./setup.ts";
import { draftSlug, saveRedirect, slugTaken } from "./slug-repository.ts";

export type Settings = Pick<
  ManagedCompetition,
  | "name"
  | "slug"
  | "level"
  | "area"
  | "startsOn"
  | "endsOn"
  | "registrationOpensAt"
  | "registrationClosesAt"
  | "changesAllowedUntil"
  | "maxEntries"
  | "waitlistPromotion"
  | "weighIn"
  | "entryFee"
  | "paymentInstructions"
  | "refereeReplyDays"
  | "openCall"
  | "previousEditionId"
>;
export type Logistics = Pick<
  ManagedCompetition,
  | "venueName"
  | "streetAddress"
  | "city"
  | "tatamiCount"
  | "matchDurationMinutes"
  | "refereeTarget"
  | "refereeNeed"
>;
export type Patch = Partial<Settings & Logistics>;

export class PatchError extends Error {
  readonly reason: "date_order" | "invalid_value" | "slug_taken" | "tatami_has_stream";
  readonly fields: string[];
  constructor(reason: PatchError["reason"], ...fields: string[]) {
    super(reason);
    this.reason = reason;
    this.fields = fields;
  }
}

async function settings(
  tx: Tx,
  current: ManagedCompetition,
  next: ManagedCompetition,
  recheckEligibility: Services["recheckEligibility"],
) {
  const errors = dateOrderErrors({
    startsOn: next.startsOn,
    endsOn: next.endsOn,
    opensAt: next.registrationOpensAt ? new Date(next.registrationOpensAt) : null,
    closesAt: next.registrationClosesAt ? new Date(next.registrationClosesAt) : null,
    changesAllowedUntil: next.changesAllowedUntil ? new Date(next.changesAllowedUntil) : null,
  });
  if (errors.length) throw new PatchError("date_order", ...errors);
  if (
    (next.previousEditionId !== current.previousEditionId || next.startsOn !== current.startsOn) &&
    !(await editionsInOrder(tx, next))
  )
    throw new PatchError("invalid_value", "previousEditionId", "startsOn");

  if (current.status === "draft") {
    if (next.slug !== current.slug) throw new PatchError("invalid_value", "slug");
    if (next.name !== current.name) next.slug = await draftSlug(tx, current.id, next.name);
  } else if (current.slug !== next.slug && (await slugTaken(tx, next.slug))) {
    throw new PatchError("slug_taken", "slug");
  }
  await saveSettings(tx, current, next);
  if (current.status !== "draft" && current.slug !== next.slug)
    await saveRedirect(tx, current.id, current.slug);
  if (current.startsOn.slice(0, 4) !== next.startsOn.slice(0, 4))
    await recheckEligibility(tx, current.id, Number(next.startsOn.slice(0, 4)));
}

function changes(current: ManagedCompetition, next: ManagedCompetition) {
  const before: Record<string, unknown> = {};
  const after: Record<string, unknown> = {};
  for (const field of Object.keys(current) as (keyof ManagedCompetition)[]) {
    if (isDeepStrictEqual(current[field], next[field])) continue;
    before[field] = current[field];
    after[field] = next[field];
  }
  return { before, after };
}

interface Edit {
  actor: AccountPrincipal;
  competitionId: string;
  ifMatch: string;
  section: "settings" | "logistics";
  patch: Patch;
}

export function applyPatch(
  transactions: TransactionRunner,
  clock: Clock,
  edit: Edit,
  { recheckEligibility, notifications }: Pick<Services, "recheckEligibility" | "notifications">,
) {
  const { actor, competitionId, ifMatch, section, patch } = edit;
  return editCompetition(transactions, clock, {
    actor,
    competitionId,
    ifMatch,
    action: section === "settings" ? "competition.edit_settings" : "competition.edit_logistics",
    auditAction:
      section === "settings" ? "competition_settings_changed" : "competition_logistics_changed",
    change: async (tx, now) => {
      const current = await loadManagedCompetition(tx, competitionId, now);
      if (!current) throw new Error("Competition missing during edit");
      const next = { ...current, ...patch };
      if (section === "settings") {
        await settings(tx, current, next, recheckEligibility);
        if (capacityRaised(current.maxEntries, next.maxEntries))
          await promoteWaitlisted(tx, notifications, {
            competitionId,
            actorAccountId: actor.accountId,
            now,
          });
      } else {
        if (
          patch.tatamiCount !== undefined &&
          current.video.streams.some((s) => s.tatamiNumber > (next.tatamiCount ?? 0))
        )
          throw new PatchError("tatami_has_stream");
        await saveLogistics(tx, next, patch.refereeNeed !== undefined, now);
      }
      return changes(current, next);
    },
  });
}
