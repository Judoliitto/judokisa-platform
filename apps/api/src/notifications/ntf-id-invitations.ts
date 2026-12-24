// NTF-ID-007 and NTF-ID-008: a claim invitation was made or accepted (features/identity-accounts.md
// BR-ID-018 to BR-ID-020, features/notifications.md BR-NTF-013).
import type { Tx } from "@judokisa/db";
import { belongsToFormerGuardian } from "../delegations/notices.ts";
import { isEffectiveGuardian } from "../delegations/effective.ts";
import { ageOn } from "../principal.ts";
import type { NotificationDefinition } from "./definition.ts";
import type { EventOf } from "./events.ts";
import type { RecordRefs } from "./message.ts";

type InvitationKind = "guardian_invite" | "admin_invite" | "turned_18";

interface Invitation extends Record<string, unknown> {
  readonly person_id: string;
  readonly kind: InvitationKind;
  readonly status: string;
  readonly email: string | null;
  readonly expires_at: Date;
  readonly birth: string | null;
  readonly has_account: boolean;
  /** Null when there is no inviter or their account is not active. */
  readonly inviter_account_id: string | null;
  readonly inviter_person_id: string | null;
  readonly inviter_is_administrator: boolean;
}

async function load(tx: Tx, invitationId: string) {
  const { rows } = await tx.query<Invitation>(
    `SELECT v.person_id, v.kind, v.status, v.email, t.expires_at, p.date_of_birth::text AS birth,
            EXISTS (SELECT 1 FROM accounts o WHERE o.person_id = p.id) AS has_account,
            a.id AS inviter_account_id, a.person_id AS inviter_person_id,
            EXISTS (SELECT 1 FROM federation_roles f
                     WHERE f.account_id = a.id AND f.role = 'administrator')
              AS inviter_is_administrator
       FROM claim_invitations v
       JOIN persons p ON p.id = v.person_id
       JOIN action_tokens t ON t.id = v.token_id
       LEFT JOIN accounts a ON a.id = v.invited_by_account_id AND a.status = 'active'
      WHERE v.id = $1`,
    [invitationId],
  );
  return rows[0];
}

/** Whether the one who invited could still do it today (Q138). */
async function inviterMay(tx: Tx, invitation: Invitation, today: string) {
  const { kind, inviter_person_id: inviter, person_id: person } = invitation;
  if (!inviter) return false;
  return kind === "admin_invite"
    ? invitation.inviter_is_administrator
    : kind === "guardian_invite" && isEffectiveGuardian(tx, inviter, person, today);
}

/** The age at which the system itself invites, and never at a former guardian's address. */
const invitedAt18 = async (tx: Tx, { person_id, email, birth }: Invitation, today: string) =>
  (ageOn(birth, today) ?? 0) >= 18 &&
  email !== null &&
  !(await belongsToFormerGuardian(tx, person_id, email));

export interface InvitationFacts {
  readonly kind: InvitationKind;
  readonly person: { readonly first: string; readonly full: string };
  /** The first name. Null when the system invited. */
  readonly inviter: string | null;
}

async function facts(tx: Tx, records: RecordRefs): Promise<InvitationFacts> {
  const { rows } = await tx.query<{
    kind: InvitationKind;
    first: string;
    full: string;
    inviter: string | null;
  }>(
    `SELECT v.kind, p.first_name AS first, p.first_name || ' ' || p.last_name AS "full",
            i.first_name AS inviter
       FROM claim_invitations v
       JOIN persons p ON p.id = v.person_id
       LEFT JOIN accounts a ON a.id = v.invited_by_account_id
       LEFT JOIN persons i ON i.id = a.person_id
      WHERE v.id = $1`,
    [records["invitationId"]?.[0]],
  );
  if (!rows[0]) throw new Error("NTF-ID: invitation not found");
  const { kind, first, full, inviter } = rows[0];
  return { kind, person: { first, full }, inviter };
}

/** A message without its link is useless, so it is not sent. */
function required(link: string | undefined) {
  if (!link) throw new Error("NTF-ID-007: no link");
  return link;
}

/**
 * The invited address, while the invitation can still be used. #445 adds `secretLink`; until then
 * the text can't be made and nothing is sent.
 */
export const invitedToClaim: NotificationDefinition<EventOf<"NTF-ID-007">, InvitationFacts> = {
  recipients: async (tx, { invitationId }, today, now) => {
    const invitation = await load(tx, invitationId);
    if (invitation?.status !== "pending" || invitation.has_account) return [];
    if (invitation.expires_at.getTime() <= now.getTime()) return [];
    const stands =
      invitation.kind === "turned_18"
        ? await invitedAt18(tx, invitation, today)
        : await inviterMay(tx, invitation, today);
    return stands
      ? [
          {
            recipient: { kind: "invitation", invitationId },
            records: { invitationId: [invitationId] },
          },
        ]
      : [];
  },
  tellsEntrySide: false,
  facts,
  templates: {
    fi: ({ kind, person, inviter }, link) => {
      const why = {
        guardian_invite: `${inviter ?? "Huoltajasi"} kutsui sinut tekemään omat tunnukset Judokisaan.`,
        admin_invite: "Judokisan pääkäyttäjä kutsui sinut tekemään omat tunnukset Judokisaan.",
        turned_18:
          "Olet täyttänyt 18 vuotta, joten huoltajiesi oikeudet Judokisassa ovat päättyneet. Voit nyt tehdä omat tunnukset.",
      }[kind];
      return {
        subject: "Kutsu Judokisaan",
        text: `Hei ${person.first}!\n\n${why}\n\nTee tunnukset tästä linkistä:\n${required(link)}\n\nLinkki on voimassa 14 päivää ja toimii vain kerran. Se on tarkoitettu vain sinulle: älä välitä tätä viestiä muille.\n\nJos et tiedä, mistä on kyse, voit poistaa tämän viestin.`,
      };
    },
    en: ({ kind, person, inviter }, link) => {
      const why = {
        guardian_invite: `${inviter ?? "Your guardian"} invited you to create your own login for Judokisa.`,
        admin_invite: "A Judokisa administrator invited you to create your own login for Judokisa.",
        turned_18:
          "You have turned 18, so your guardians' rights in Judokisa have ended. You can now create your own login.",
      }[kind];
      return {
        subject: "Invitation to Judokisa",
        text: `Hi ${person.first}!\n\n${why}\n\nCreate your login with this link:\n${required(link)}\n\nThe link is valid for 14 days and works only once. It is meant only for you: don't forward this message.\n\nIf you don't know what this is about, you can delete this message.`,
      };
    },
  },
};

/** Whoever invited, while they could still do it. Nobody when the system invited at 18. */
export const invitationAccepted: NotificationDefinition<EventOf<"NTF-ID-008">, InvitationFacts> = {
  recipients: async (tx, { invitationId }, today) => {
    const invitation = await load(tx, invitationId);
    const accountId = invitation?.inviter_account_id;
    if (!accountId || invitation.status !== "accepted") return [];
    if (!(await inviterMay(tx, invitation, today))) return [];
    return [
      { recipient: { kind: "account", accountId }, records: { invitationId: [invitationId] } },
    ];
  },
  tellsEntrySide: false,
  facts,
  templates: {
    fi: ({ kind, person }) => ({
      subject: "Kutsusi Judokisaan on hyväksytty",
      text: `${person.full} on tehnyt omat tunnukset Judokisaan.${kind === "guardian_invite" ? " Pysyt edelleen huoltajana." : ""}`,
    }),
    en: ({ kind, person }) => ({
      subject: "Your invitation to Judokisa was accepted",
      text: `${person.full} has created their own login for Judokisa.${kind === "guardian_invite" ? " You are still their guardian." : ""}`,
    }),
  },
};
