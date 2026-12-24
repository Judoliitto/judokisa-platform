import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { decisionFailure, splitRequests, type PersonDelegations } from "./who-can-act.ts";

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
