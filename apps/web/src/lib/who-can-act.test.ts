import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createTranslator } from "use-intl/core";
import en from "../i18n/messages/en.json" with { type: "json" };
import fi from "../i18n/messages/fi.json" with { type: "json" };
import {
  decisionFailure,
  emptyKinds,
  nothingSentence,
  splitRequests,
  type Kind,
  type PersonDelegations,
} from "./who-can-act.ts";

const AINO = { id: "aino", firstName: "Aino", lastName: "Koskinen" };
const request = (id: string, actions: ("approve" | "reject")[]) => ({
  id,
  version: "1",
  type: "guardian" as const,
  requester: { firstName: "Tiina", lastName: "Koskinen" },
  requestedAt: "2026-11-20T10:00:00Z",
  expiresAt: "2026-12-20T10:00:00Z",
  actions,
});
const list = (requests: PersonDelegations["requests"], isMe = true): PersonDelegations => ({
  person: AINO,
  isMe,
  managedByGuardian: false,
  delegates: [],
  clubs: [],
  blockedClubs: [],
  requests,
  claimInvitation: null,
});

describe("splitRequests", () => {
  it("shows a request once, among those to decide", () => {
    const toDecide = [{ ...request("a", []), subject: AINO, isAboutMe: true }];
    const { decisions, waiting } = splitRequests(
      list([request("a", ["approve", "reject"])]),
      toDecide,
    );
    assert.deepEqual(
      decisions.map((each) => [each.id, each.subject, each.requester, each.isAboutMe]),
      [["a", "Aino Koskinen", "Tiina Koskinen", true]],
    );
    assert.deepEqual(waiting, []);
  });

  it("takes a child's decisions from the person's own list", () => {
    const { decisions, waiting } = splitRequests(
      list([request("a", ["approve", "reject"]), request("b", [])], false),
      [],
    );
    assert.deepEqual(
      decisions.map((each) => [each.id, each.isAboutMe]),
      [["a", false]],
    );
    assert.deepEqual(
      waiting.map((each) => each.id),
      ["b"],
    );
  });
});

describe("decisionFailure", () => {
  it("tells an overdue request from one that changed", () => {
    assert.equal(decisionFailure(409, "request_expired"), "expired");
    assert.equal(decisionFailure(409, "request_not_pending"), "changed");
    assert.equal(decisionFailure(412, "version_mismatch"), "changed");
    assert.equal(decisionFailure(404, "not_found"), "changed");
    assert.equal(decisionFailure(403, "forbidden"), "denied");
    assert.equal(decisionFailure(500, undefined), "failed");
  });
});

const name = { firstName: "Sanna", lastName: "Lehtinen" };
const delegate = (type: "guardian" | "coach") => ({
  id: type,
  type,
  name,
  version: "1",
  isMe: false,
  actions: [],
  noActionReason: null,
});
const full = (isMe: boolean): PersonDelegations => ({
  ...list([request("a", [])], isMe),
  delegates: [delegate("guardian"), delegate("coach")],
  clubs: [{ club: { id: "c", name: "Espoon JK" }, representatives: [] }],
  blockedClubs: [{ id: "b", name: "Vantaan Jukara" }],
});

describe("emptyKinds", () => {
  it("names nothing when every kind has something", () => {
    assert.deepEqual(emptyKinds(full(true), []), []);
  });

  it("names every kind for nobody, and never trusted helpers", () => {
    assert.deepEqual(emptyKinds(list([]), []), [
      "guardians",
      "coaches",
      "representatives",
      "blocked",
      "pending",
    ]);
  });

  it("counts an own-login invitation and a request to decide as pending", () => {
    const invitation = { id: "i", expiresAt: "2026-12-30T10:00:00Z", actions: [] };
    assert.ok(!emptyKinds({ ...list([]), claimInvitation: invitation }, []).includes("pending"));
    assert.ok(!emptyKinds(list([request("a", ["approve"])]), []).includes("pending"));
    const toDecide = [{ ...request("a", []), subject: AINO, isAboutMe: false }];
    assert.ok(!emptyKinds(list([]), toDecide).includes("pending"));
  });
});

describe("nothingSentence", () => {
  const sentence = (locale: "fi" | "en", kinds: Kind[], isMe: boolean) => {
    const t = createTranslator({
      locale,
      messages: locale === "fi" ? fi : en,
      namespace: "whoCanAct.nothing",
    });
    return nothingSentence(t, kinds, isMe);
  };
  const four: Kind[] = ["guardians", "coaches", "blocked", "pending"];

  it("says nothing when no kind is empty", () => {
    assert.equal(sentence("fi", [], true), null);
    assert.equal(sentence("en", [], false), null);
  });

  it("names one empty kind", () => {
    assert.equal(sentence("fi", ["coaches"], true), "Sinulla ei ole valmentajia.");
    assert.equal(sentence("fi", ["coaches"], false), "Hänellä ei ole valmentajia.");
    assert.equal(sentence("en", ["coaches"], true), "You have no coaches.");
    assert.equal(sentence("en", ["coaches"], false), "They have no coaches.");
  });

  it("joins two", () => {
    const two: Kind[] = ["coaches", "blocked"];
    assert.equal(sentence("fi", two, true), "Sinulla ei ole valmentajia eikä estettyjä seuroja.");
    assert.equal(sentence("en", two, false), "They have no coaches or blocked clubs.");
  });

  it("joins several", () => {
    assert.equal(
      sentence("fi", four, true),
      "Sinulla ei ole huoltajia, valmentajia, estettyjä seuroja eikä odottavia pyyntöjä.",
    );
    assert.equal(
      sentence("fi", four, false),
      "Hänellä ei ole huoltajia, valmentajia, estettyjä seuroja eikä odottavia pyyntöjä.",
    );
    assert.equal(
      sentence("en", four, true),
      "You have no guardians, coaches, blocked clubs or pending requests.",
    );
    assert.equal(
      sentence("en", four, false),
      "They have no guardians, coaches, blocked clubs or pending requests.",
    );
  });
});
