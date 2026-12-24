// NTF-ID-009, NTF-ID-010, NTF-ID-013 and NTF-ID-015: guardian requests and links
// (features/delegations.md §8, features/notifications.md BR-NTF-014 to BR-NTF-017). Each rule runs
// again when the message is sent. The kind of record tells as whom somebody is told, because each
// of them gets a text of their own. Subjects never hold a name.
import type { Tx } from "@judokisa/db";
import {
  loadApprovers,
  loadGuardianLinkNames,
  loadGuardianLinksById,
  type GuardianLinkNames,
} from "../delegations/notices.ts";
import { loadGuardianLinks } from "../delegations/effective.ts";
import type { Found, NotificationDefinition, Text } from "./definition.ts";
import type { EventOf } from "./events.ts";
import type { RecordRefs } from "./message.ts";

type RoleKind =
  /** The child, about themselves. */
  | "ownDelegationId"
  /** Somebody else who decides for the child: another guardian or an Administrator. */
  | "childDelegationId"
  /** The guardian of the link, or whoever asked to be one. */
  | "delegateDelegationId";

const found = (accountId: string, kind: RoleKind, id: string): Found => ({
  recipient: { kind: "account", accountId },
  records: { [kind]: [id] },
});

/** The people's own active accounts, as this kind of recipient. */
async function accountsOf(tx: Tx, personIds: readonly string[], kind: RoleKind, id: string) {
  const { rows } = await tx.query<{ id: string }>(
    "SELECT id FROM accounts WHERE person_id = ANY($1::uuid[]) AND status = 'active' ORDER BY id",
    [personIds],
  );
  return rows.map((row) => found(row.id, kind, id));
}

export interface GuardianLinkFacts extends GuardianLinkNames {
  readonly toldAs: RoleKind;
}

async function facts(tx: Tx, records: RecordRefs): Promise<GuardianLinkFacts> {
  const kinds: readonly RoleKind[] = [
    "ownDelegationId",
    "delegateDelegationId",
    "childDelegationId",
  ];
  const toldAs = kinds.find((kind) => records[kind]?.length);
  if (!toldAs) throw new Error("NTF-ID: no delegation");
  return { ...(await loadGuardianLinkNames(tx, records[toldAs]?.[0])), toldAs };
}

type Definition<Id extends "NTF-ID-009" | "NTF-ID-010" | "NTF-ID-013" | "NTF-ID-015"> =
  NotificationDefinition<EventOf<Id>, GuardianLinkFacts>;

const lines = (subject: string, ...paragraphs: string[]): Text => ({
  subject,
  text: paragraphs.join("\n\n"),
});

/** A request waits: those who may approve it. */
export const guardianRequested: Definition<"NTF-ID-009"> = {
  recipients: async (tx, { delegationId }, today) => {
    const [request] = await loadGuardianLinksById(tx, [delegationId], today);
    // At 18 a request ends, whatever is stored (delegations.md §10).
    if (request?.status !== "requested" || !request.childIsMinor) return [];
    return (await loadApprovers(tx, request, today)).map(({ accountId, method }) =>
      found(
        accountId,
        method === "athlete_approval" ? "ownDelegationId" : "childDelegationId",
        request.id,
      ),
    );
  },
  tellsEntrySide: false,
  facts,
  templates: {
    fi: ({ toldAs, guardian, child }) =>
      toldAs === "ownDelegationId"
        ? lines(
            "Huoltajapyyntö odottaa vastaustasi",
            `${guardian} pyytää päästä huoltajaksesi Judokisassa.`,
            "Huoltaja näkee tietosi, voi muokata niitä ja voi ilmoittaa sinut kilpailuihin.",
            "Hyväksy pyyntö vain, jos hän on huoltajasi. Muussa tapauksessa hylkää se. Voit vastata Judokisassa 30 päivän ajan pyynnöstä.",
          )
        : lines(
            "Huoltajapyyntö odottaa vastaustasi",
            `${guardian} pyytää päästä lapsen huoltajaksi Judokisassa.\nLapsi: ${child.full}`,
            "Huoltaja näkee lapsen tiedot, voi muokata niitä ja voi ilmoittaa lapsen kilpailuihin.",
            "Hyväksy pyyntö vain, jos hän on lapsen huoltaja. Muussa tapauksessa hylkää se. Voit vastata Judokisassa 30 päivän ajan pyynnöstä.",
          ),
    en: ({ toldAs, guardian, child }) =>
      toldAs === "ownDelegationId"
        ? lines(
            "A guardian request is waiting for your answer",
            `${guardian} asks to be your guardian in Judokisa.`,
            "A guardian sees your details, can edit them and can register you for competitions.",
            "Approve the request only if this person is your guardian. Otherwise reject it. You can answer in Judokisa for 30 days from the request.",
          )
        : lines(
            "A guardian request is waiting for your answer",
            `${guardian} asks to be a child's guardian in Judokisa.\nChild: ${child.full}`,
            "A guardian sees the child's details, can edit them and can register the child for competitions.",
            "Approve the request only if this person is the child's guardian. Otherwise reject it. You can answer in Judokisa for 30 days from the request.",
          ),
  },
};

/** What the requester typed, on a line of its own, while it is kept. */
const typed = (label: string, { typedName }: GuardianLinkFacts) =>
  typedName ? `\n${label}: ${typedName}` : "";

/**
 * A request was decided or expired: the requester. The text tells nothing of the child's record
 * and not who decided. A request that ended because the child turned 18 looks like any other that
 * expired.
 */
export const guardianRequestDecided: Definition<"NTF-ID-010"> = {
  recipients: async (tx, { delegationId }, today) => {
    const [request] = await loadGuardianLinksById(tx, [delegationId], today);
    // An approved one is told only while the link gives rights: its end has notices of its own.
    const decided = request?.approved
      ? request.effective
      : request?.status === "rejected" || request?.status === "expired";
    if (!request || !decided) return [];
    return accountsOf(tx, [request.guardianId], "delegateDelegationId", request.id);
  },
  tellsEntrySide: false,
  facts,
  templates: {
    fi: (facts) => {
      if (facts.status === "active")
        return lines(
          "Huoltajapyyntösi on hyväksytty",
          "Huoltajapyyntösi on hyväksytty. Näet lapsen nyt Judokisassa kohdassa Omat henkilöt.",
        );
      return facts.endReason === "rejected"
        ? lines(
            "Huoltajapyyntöäsi ei hyväksytty",
            `Huoltajapyyntöäsi ei hyväksytty.${typed("Lapsi, jonka nimen annoit", facts)}`,
            "Jos olet lapsen huoltaja, ota yhteyttä seuraan tai Judoliittoon.",
          )
        : lines(
            "Huoltajapyyntösi on vanhentunut",
            `Huoltajapyyntösi on vanhentunut, eikä sitä voi enää hyväksyä.${typed("Lapsi, jonka nimen annoit", facts)}`,
            "Jos tarvitset apua, ota yhteyttä seuraan tai Judoliittoon.",
          );
    },
    en: (facts) => {
      if (facts.status === "active")
        return lines(
          "Your guardian request was approved",
          "Your guardian request was approved. You now see the child in Judokisa under My people.",
        );
      return facts.endReason === "rejected"
        ? lines(
            "Your guardian request was not approved",
            `Your guardian request was not approved.${typed("The child's name you gave", facts)}`,
            "If you are the child's guardian, contact the club or the Finnish Judo Federation.",
          )
        : lines(
            "Your guardian request has expired",
            `Your guardian request has expired and can no longer be approved.${typed("The child's name you gave", facts)}`,
            "If you need help, contact the club or the Finnish Judo Federation.",
          );
    },
  },
};

/** A guardian link began or ended before the child's 18th birthday. */
export const guardianLinkChanged: Definition<"NTF-ID-013"> = {
  recipients: async (tx, event, today) => {
    const created = "created" in event;
    const [link] = await loadGuardianLinksById(tx, [created ? event.created : event.ended], today);
    if (!link) return [];
    const guardianIds = (await loadGuardianLinks(tx, [link.childId], today)).map(
      (other) => other.guardianId,
    );
    // Told as begun only while it gives rights, and as ended only if it was more than a request
    // and the same person has not become a guardian again. The end at 18 is NTF-ID-015.
    const holds = created
      ? link.effective
      : link.approved &&
        (link.status === "revoked" || link.status === "expired") &&
        link.endReason !== "turned_18" &&
        !guardianIds.includes(link.guardianId);
    if (!holds) return [];
    const child = await accountsOf(tx, [link.childId], "ownDelegationId", link.id);
    // From the 18th birthday nobody but the person themselves is told (hard rule 4).
    if (!link.childIsMinor) return child;
    const others = guardianIds.filter((guardianId) => guardianId !== link.guardianId);
    return [
      ...child,
      ...(await accountsOf(tx, [link.guardianId], "delegateDelegationId", link.id)),
      ...(await accountsOf(tx, others, "childDelegationId", link.id)),
    ];
  },
  tellsEntrySide: false,
  facts,
  templates: {
    fi: ({ status, toldAs, guardian, child }) => {
      const wrong = "Jos tämä ei pidä paikkaansa, ota yhteyttä Judoliittoon.";
      if (status === "active")
        return {
          ownDelegationId: lines(
            "Sinulla on uusi huoltaja Judokisassa",
            `${guardian} on nyt huoltajasi Judokisassa. Hän näkee tietosi, voi muokata niitä ja voi ilmoittaa sinut kilpailuihin.`,
            wrong,
          ),
          delegateDelegationId: lines(
            "Olet nyt lapsen huoltaja Judokisassa",
            `Olet nyt lapsen huoltaja Judokisassa.\nLapsi: ${child.full}`,
            "Voit muokata lapsen tietoja ja ilmoittaa lapsen kilpailuihin. Lapsi näkyy kohdassa Omat henkilöt.",
          ),
          childDelegationId: lines(
            "Lapsella on uusi huoltaja Judokisassa",
            `${guardian} on nyt lapsen huoltaja Judokisassa.\nLapsi: ${child.full}`,
            "Hän näkee lapsen tiedot, voi muokata niitä ja voi ilmoittaa lapsen kilpailuihin.",
            wrong,
          ),
        }[toldAs];
      return {
        ownDelegationId: lines(
          "Huoltajan oikeudet ovat päättyneet",
          `${guardian} ei ole enää huoltajasi Judokisassa. Hän ei voi enää muokata tietojasi eikä ilmoittaa sinua kilpailuihin huoltajana.`,
          wrong,
        ),
        // The first name only: they may no longer see the child's details.
        delegateDelegationId: lines(
          "Oikeutesi huoltajana ovat päättyneet",
          `Et ole enää lapsen huoltaja Judokisassa.\nLapsi: ${child.first}`,
          "Et voi enää muokata lapsen tietoja etkä ilmoittaa lasta kilpailuihin huoltajana.",
          wrong,
        ),
        childDelegationId: lines(
          "Huoltajan oikeudet ovat päättyneet",
          `${guardian} ei ole enää lapsen huoltaja Judokisassa.\nLapsi: ${child.full}`,
          "Hän ei voi enää muokata lapsen tietoja eikä ilmoittaa lasta kilpailuihin huoltajana.",
          wrong,
        ),
      }[toldAs];
    },
    en: ({ status, toldAs, guardian, child }) => {
      const wrong = "If this is not right, contact the Finnish Judo Federation.";
      if (status === "active")
        return {
          ownDelegationId: lines(
            "You have a new guardian in Judokisa",
            `${guardian} is now your guardian in Judokisa. They see your details, can edit them and can register you for competitions.`,
            wrong,
          ),
          delegateDelegationId: lines(
            "You are now a child's guardian in Judokisa",
            `You are now a child's guardian in Judokisa.\nChild: ${child.full}`,
            "You can edit the child's details and register the child for competitions. You find the child under My people.",
          ),
          childDelegationId: lines(
            "A child has a new guardian in Judokisa",
            `${guardian} is now a child's guardian in Judokisa.\nChild: ${child.full}`,
            "They see the child's details, can edit them and can register the child for competitions.",
            wrong,
          ),
        }[toldAs];
      return {
        ownDelegationId: lines(
          "A guardian's rights have ended",
          `${guardian} is no longer your guardian in Judokisa. They can no longer edit your details or register you for competitions as a guardian.`,
          wrong,
        ),
        delegateDelegationId: lines(
          "Your rights as a guardian have ended",
          `You are no longer a child's guardian in Judokisa.\nChild: ${child.first}`,
          "You can no longer edit the child's details or register the child for competitions as a guardian.",
          wrong,
        ),
        childDelegationId: lines(
          "A guardian's rights have ended",
          `${guardian} is no longer a child's guardian in Judokisa.\nChild: ${child.full}`,
          "They can no longer edit the child's details or register the child for competitions as a guardian.",
          wrong,
        ),
      }[toldAs];
    },
  },
};

/**
 * The 18th birthday: the person and each former guardian. The only notice a former guardian gets
 * about an adult. Found from the links that ended, so it still reaches them when it is sent later.
 */
export const guardiansEndedAt18: Definition<"NTF-ID-015"> = {
  recipients: async (tx, { delegationIds }, today) => {
    const links = (await loadGuardianLinksById(tx, delegationIds, today)).filter(
      // Not if the date of birth was corrected meanwhile and the person is a minor after all.
      (link) =>
        link.approved &&
        link.status === "expired" &&
        link.endReason === "turned_18" &&
        !link.childIsMinor,
    );
    const [first] = links;
    if (!first) return [];
    // Each message is about one person: twins need an event each.
    if (links.some((link) => link.childId !== first.childId))
      throw new Error("NTF-ID-015: links of several persons in one event");
    const told = await accountsOf(tx, [first.childId], "ownDelegationId", first.id);
    for (const link of links)
      told.push(...(await accountsOf(tx, [link.guardianId], "delegateDelegationId", link.id)));
    return told;
  },
  tellsEntrySide: false,
  facts,
  templates: {
    // Whether the person has an account or was invited is not told: they are an adult now. The
    // text is right in each case (AC-ID-027).
    fi: ({ toldAs, child }) =>
      toldAs === "ownDelegationId"
        ? lines(
            "Huoltajien oikeudet ovat päättyneet",
            "Olet täyttänyt 18 vuotta, joten huoltajiesi oikeudet Judokisassa ovat päättyneet.",
            "Huoltajasi eivät voi enää muokata tietojasi tai ilmoittaa sinua kilpailuihin huoltajina. Hoidat nyt tietosi ja ilmoittautumisesi itse.",
          )
        : lines(
            "Oikeutesi huoltajana ovat päättyneet",
            `${child.first} on täyttänyt 18 vuotta, joten oikeutesi huoltajana Judokisassa ovat päättyneet.`,
            "Et voi enää muokata hänen tietojaan tai ilmoittaa häntä kilpailuihin huoltajana. Hän hoitaa ne nyt itse.",
            "Jos hänellä ei ole vielä omia tunnuksia, hän voi tehdä ne itse Judokisassa.",
          ),
    en: ({ toldAs, child }) =>
      toldAs === "ownDelegationId"
        ? lines(
            "Your guardians' rights have ended",
            "You have turned 18, so your guardians' rights in Judokisa have ended.",
            "Your guardians can no longer edit your details or register you for competitions as guardians. You now take care of your details and registrations yourself.",
          )
        : lines(
            "Your rights as a guardian have ended",
            `${child.first} has turned 18, so your rights as a guardian in Judokisa have ended.`,
            "You can no longer edit their details or register them for competitions as a guardian. They now do it themselves.",
            "If they don't have their own login yet, they can create one themselves in Judokisa.",
          ),
  },
};
