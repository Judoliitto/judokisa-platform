// The texts about guardian links and claim invitations, in every case and both languages
// (features/notifications.md BR-NTF-013 to BR-NTF-019). Who gets them is in
// integration/family-notifications.test.ts.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { catalog } from "../src/notifications/catalog.ts";
import type { GuardianLinkFacts } from "../src/notifications/guardian-links.ts";
import type { InvitationFacts } from "../src/notifications/claim-invitations.ts";

const link: GuardianLinkFacts = {
  status: "active",
  endReason: null,
  guardian: "Tiina Koskinen",
  child: { first: "Aino", full: "Aino Koskinen" },
  typedName: null,
  toldAs: "ownDelegationId",
};
const ROLES = ["ownDelegationId", "childDelegationId", "delegateDelegationId"] as const;
const revoked = { status: "revoked", endReason: "revoked" } as const;
const invitation: InvitationFacts = {
  kind: "guardian_invite",
  person: { first: "Eetu", full: "Eetu Lehtinen" },
  inviter: "Sanna",
};
const KINDS = ["guardian_invite", "admin_invite", "turned_18"] as const;
const LINK = "http://localhost:5173/kutsu#token";

/** Every case of every text. */
const cases = (["fi", "en"] as const).flatMap((language) => {
  const text = (name: string, { subject, text }: { subject: string; text: string }) => ({
    name: `${name} ${language}`,
    subject,
    text,
  });
  const requester = { ...link, toldAs: "delegateDelegationId" } as const;
  return [
    ...ROLES.slice(0, 2).map((toldAs) =>
      text(
        `NTF-ID-009 ${toldAs}`,
        catalog.guardianRequested.templates[language]({ ...link, status: "requested", toldAs }),
      ),
    ),
    ...[
      requester,
      { ...requester, status: "rejected", endReason: "rejected", typedName: "Aino Koskinen" },
      { ...requester, status: "rejected", endReason: "request_expired" },
    ].map((facts) =>
      text(
        `NTF-ID-010 ${String(facts.endReason)}`,
        catalog.guardianRequestDecided.templates[language](facts as GuardianLinkFacts),
      ),
    ),
    ...ROLES.flatMap((toldAs) =>
      [link, { ...link, ...revoked }].map((facts) =>
        text(
          `NTF-ID-013 ${facts.status} ${toldAs}`,
          catalog.guardianLinkChanged.templates[language]({ ...facts, toldAs }),
        ),
      ),
    ),
    ...(["ownDelegationId", "delegateDelegationId"] as const).map((toldAs) =>
      text(
        `NTF-ID-015 ${toldAs}`,
        catalog.guardiansEndedAt18.templates[language]({
          ...link,
          status: "expired",
          endReason: "turned_18",
          toldAs,
        }),
      ),
    ),
    text(
      "guardianToldOfInvitation",
      catalog.guardianToldOfInvitation.templates[language]({ ...invitation, kind: "admin_invite" }),
    ),
    ...KINDS.flatMap((kind) => [
      text(
        `NTF-ID-007 ${kind}`,
        catalog.invitedToClaim.templates[language]({ ...invitation, kind }, LINK),
      ),
      text(
        `NTF-ID-008 ${kind}`,
        catalog.invitationAccepted.templates[language]({ ...invitation, kind }),
      ),
    ]),
  ];
});

describe("family notification texts", () => {
  it("AC-NTF-016: no subject holds a name, and no text a missing value", () => {
    assert.equal(cases.length, 40);
    for (const { name, subject, text } of cases) {
      assert.ok(subject && text, name);
      assert.doesNotMatch(subject, /Aino|Tiina|Koskinen|Eetu|Sanna|Lehtinen/, name);
      assert.doesNotMatch(text, /\b(undefined|null)\b|\[object/, name);
    }
  });

  it("AC-NTF-013: the requester's text has only the name they typed, and nobody who can approve", () => {
    for (const { name, text } of cases.filter((one) => one.name.startsWith("NTF-ID-010"))) {
      const typed = name.includes(" rejected");
      assert.equal(/Aino Koskinen/.test(text), typed, name);
      assert.doesNotMatch(text.replace("Aino Koskinen", ""), /Aino|18|pääkäyttäj|administrator/i);
    }
  });

  it("AC-NTF-011: the invitation holds the link and can't be made without it", () => {
    const { templates } = catalog.invitedToClaim;
    for (const language of ["fi", "en"] as const) {
      assert.ok(templates[language](invitation, LINK).text.includes(`\n${LINK}\n`));
      assert.throws(() => templates[language](invitation), /^Error: invitedToClaim: no link$/);
    }
  });

  it("NTF-ID-009 and NTF-ID-015 in Finnish and English", () => {
    const text = (name: string) => cases.find((one) => one.name === name)?.text;
    assert.equal(
      text("NTF-ID-009 ownDelegationId fi"),
      "Tiina Koskinen pyytää päästä huoltajaksesi Judokisassa.\n\nHuoltaja näkee tietosi, voi muokata niitä ja voi ilmoittaa sinut kilpailuihin.\n\nHyväksy pyyntö vain, jos hän on huoltajasi. Muussa tapauksessa hylkää se. Voit vastata Judokisassa 30 päivän ajan pyynnöstä.",
    );
    assert.equal(
      text("NTF-ID-015 delegateDelegationId en"),
      "Aino has turned 18, so your rights as a guardian in Judokisa have ended.\n\nYou can no longer edit their details or register them for competitions as a guardian. They now do it themselves.\n\nIf they don't have their own login yet, they can create one themselves in Judokisa.",
    );
  });
});
