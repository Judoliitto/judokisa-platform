// NTF-ID-007, NTF-ID-008 and NTF-ID-016: a claim invitation was made or accepted
// (features/notifications.md BR-NTF-013 and BR-NTF-019).
import type { Tx } from "@judokisa/db";
import {
  inviterMay,
  invitationState,
  loadClaimInvitation,
  makeClaimLink,
  type InvitationKind,
} from "../accounts/claim-invitation-repository.ts";
import { loadGuardianLinks } from "../delegations/effective.ts";
import type { NotificationDefinition } from "./definition.ts";
import type { EventOf } from "./events.ts";
import type { RecordRefs } from "./message.ts";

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
  if (!rows[0]) throw new Error("Notification: invitation not found");
  const { kind, first, full, inviter } = rows[0];
  return { kind, person: { first, full }, inviter };
}

/** A message without its link is useless, so it is not sent. */
function required(link: string | undefined) {
  if (!link) throw new Error("invitedToClaim: no link");
  return link;
}

/** The invited address, while the invitation can still be used. */
export const invitedToClaim: NotificationDefinition<EventOf<"invitedToClaim">, InvitationFacts> = {
  recipients: async (tx, { invitationId }, _today, now) => {
    const invitation = await loadClaimInvitation(tx, { id: invitationId });
    if (!invitation || invitation.hasAccount) return [];
    if ((await invitationState(tx, invitation, now)) !== "usable") return [];
    return [
      {
        recipient: { kind: "invitation", invitationId },
        records: { invitationId: [invitationId] },
      },
    ];
  },
  secretLink: (tx, { event, siteUrl, now }) => makeClaimLink(tx, event.invitationId, siteUrl, now),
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
export const invitationAccepted: NotificationDefinition<
  EventOf<"invitationAccepted">,
  InvitationFacts
> = {
  recipients: async (tx, { invitationId }, today) => {
    const invitation = await loadClaimInvitation(tx, { id: invitationId });
    const accountId = invitation?.inviterAccountId;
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

/** Tell the child's effective guardians while an Administrator's invitation still works. */
export const guardianToldOfInvitation: NotificationDefinition<
  EventOf<"guardianToldOfInvitation">,
  InvitationFacts
> = {
  recipients: async (tx, { invitationId }, today, now) => {
    const invitation = await loadClaimInvitation(tx, { id: invitationId });
    if (invitation?.kind !== "admin_invite" || invitation.hasAccount) return [];
    if ((await invitationState(tx, invitation, now)) !== "usable") return [];
    const links = await loadGuardianLinks(tx, [invitation.personId], today);
    if (!links.length) return [];

    const { rows } = await tx.query<{ id: string }>(
      "SELECT id FROM accounts WHERE person_id = ANY($1::uuid[]) AND status = 'active' ORDER BY id",
      [links.map(({ guardianId }) => guardianId)],
    );
    return rows.map(({ id }) => ({
      recipient: { kind: "account", accountId: id },
      records: { invitationId: [invitationId] },
    }));
  },
  tellsEntrySide: false,
  facts,
  templates: {
    fi: ({ person }) => ({
      subject: "Lapselle on tehty kutsu Judokisaan",
      text: `Judokisan pääkäyttäjä kutsui lapsen tekemään omat tunnukset Judokisaan.\nLapsi: ${person.full}\n\nVoit perua kutsun Judokisassa.`,
    }),
    en: ({ person }) => ({
      subject: "A child has been invited to Judokisa",
      text: `A Judokisa administrator invited the child to create their own login.\nChild: ${person.full}\n\nYou can cancel the invitation in Judokisa.`,
    }),
  },
};
