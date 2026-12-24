import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  authorize,
  delegationActions,
  delegationResource,
  guardianApprovalMethod,
  hasPersonCapability,
  type AccountPrincipal,
  type Capability,
  type OpenDelegation,
  type Principal,
} from "./index.ts";

const id = (tail: string) => `0193b6e2-0000-7000-8000-0000000000${tail}`;
const CHILD = id("e1");
const DELEGATE = id("e2");
const GUARDIAN = id("e3");
const OTHER = id("e4");
const CLUB = id("c1");

/** The account ID is made from the person's, so that they differ. */
const accountOf = (personId: string) => personId.replace(/^0193/, "0194");
const account = (personId: string, more: Partial<AccountPrincipal> = {}): AccountPrincipal => ({
  kind: "account",
  accountId: accountOf(personId),
  personId,
  federationRoles: [],
  competitionRoles: [],
  clubRoles: [],
  referee: false,
  age: 40,
  ...more,
});
const administrator = { federationRoles: ["administrator"] } as const;
const representative = { clubRoles: [{ role: "club_representative", clubId: CLUB }] } as const;

const open = (more: Partial<OpenDelegation> = {}): OpenDelegation => ({
  type: "guardian",
  status: "requested",
  subjectPersonId: CHILD,
  delegatePersonId: DELEGATE,
  requestedByAccountId: accountOf(DELEGATE),
  ...more,
});
const request = open();
const link = open({ status: "active" });
const DECIDE = ["approve", "reject"];

const covered = (principal: Principal, delegation: OpenDelegation) =>
  authorize(principal, "delegation.manage", delegationResource(principal, delegation)).allowed;

describe("one delegation (authorization.md §6.3)", () => {
  // Who, whether they have anything to do with it (else 404), and what they may do to a pending
  // guardian request and to an active guardian link.
  const callers: [string, Principal, boolean, string[], string[]][] = [
    ["the child at 17", account(CHILD, { age: 17 }), true, DECIDE, []],
    ["the child at 13", account(CHILD, { age: 13 }), true, DECIDE, []],
    ["BR-AUTH-010: the child at 12", account(CHILD, { age: 12 }), true, [], []],
    ["the child, age unknown", account(CHILD, { age: null }), true, [], []],
    ["another guardian", account(GUARDIAN, { guardianFor: [CHILD] }), true, DECIDE, []],
    ["the delegate", account(DELEGATE), true, ["cancel"], ["step_down"]],
    ["an Administrator", account(OTHER, administrator), true, DECIDE, ["revoke"]],
    [
      "BR-AUTH-012: the delegate, also an Administrator",
      account(DELEGATE, administrator),
      true,
      ["cancel"],
      ["step_down"],
    ],
    ["another child's guardian", account(OTHER, { guardianFor: [id("e5")] }), false, [], []],
    ["a Club Representative", account(OTHER, representative), false, [], []],
    ["a stranger", account(OTHER), false, [], []],
    ["a visitor", { kind: "visitor" }, false, [], []],
  ];
  for (const [name, principal, sees, onRequest, onLink] of callers) {
    it(`${name}: ${sees ? "covered" : "not covered"}, [${onRequest.join()}], [${onLink.join()}]`, () => {
      assert.equal(covered(principal, request), sees);
      assert.equal(covered(principal, link), sees);
      assert.deepEqual(delegationActions(principal, request), onRequest);
      assert.deepEqual(delegationActions(principal, link), onLink);
    });
  }

  it("BR-AUTH-012: neither who made a request nor who would become the guardian decides it", () => {
    const made = open({ requestedByAccountId: accountOf(GUARDIAN) });
    const guardian = account(GUARDIAN, { guardianFor: [CHILD] });
    assert.deepEqual(delegationActions(guardian, made), ["cancel"]);
    assert.equal(guardianApprovalMethod(guardian, made), null);
    assert.equal(guardianApprovalMethod(account(DELEGATE, administrator), made), null);
  });

  it("BR-ID-033: the approval is recorded as the first method that fits", () => {
    const method = (principal: Principal) => guardianApprovalMethod(principal, request);
    assert.equal(method(account(CHILD, { age: 15 })), "athlete_approval");
    assert.equal(
      method(account(GUARDIAN, { ...administrator, guardianFor: [CHILD] })),
      "existing_guardian_invite",
    );
    assert.equal(method(account(OTHER, administrator)), "administrator");
    assert.equal(method(account(OTHER)), null);
  });

  it("Q135: a coach or trusted helper link has no actions for anyone", () => {
    for (const type of ["coach", "trusted_helper"] as const)
      for (const status of ["requested", "active"] as const)
        for (const [name, principal] of callers) {
          const delegation = open({ type, status });
          assert.deepEqual(delegationActions(principal, delegation), [], `${name}: ${type}`);
          assert.equal(guardianApprovalMethod(principal, delegation), null, `${name}: ${type}`);
        }
  });
});

describe("capabilities over a person (authorization.md §6.2)", () => {
  const all: Capability[] = [
    "register",
    "view_contact",
    "edit_contact",
    "edit_identity",
    "manage_helpers",
    "add_guardian",
    "view_full_record",
  ];
  const held = (principal: Principal) =>
    all.filter((capability) => hasPersonCapability(principal, capability, CHILD));
  const anyAge: Capability[] = ["register", "view_contact", "edit_contact", "view_full_record"];

  it("a guardian and an Administrator have every one, others none", () => {
    assert.deepEqual(held(account(GUARDIAN, { guardianFor: [CHILD] })), all);
    assert.deepEqual(held(account(OTHER, administrator)), all);
    assert.deepEqual(held(account(OTHER, representative)), []);
    assert.deepEqual(held(account(OTHER)), []);
    assert.deepEqual(held({ kind: "visitor" }), []);
  });

  it("the athlete's own follow their age", () => {
    for (const age of [null, 12])
      assert.deepEqual(held(account(CHILD, { age })).toSorted(), anyAge.toSorted());
    for (const age of [13, 17])
      assert.deepEqual(
        held(account(CHILD, { age })).toSorted(),
        [...anyAge, "manage_helpers"].toSorted(),
      );
    assert.deepEqual(
      held(account(CHILD, { age: 18 })),
      all.filter((capability) => capability !== "add_guardian"),
    );
  });

  it("BR-ID-018: only a guardian or an Administrator invites a person to their own login", () => {
    const invite = (principal: Principal) =>
      authorize(principal, "claim_invitation.create", { personIds: [CHILD], clubIds: [CLUB] });
    assert.equal(invite(account(GUARDIAN, { guardianFor: [CHILD] })).allowed, true);
    assert.equal(invite(account(OTHER, administrator)).allowed, true);
    assert.deepEqual(invite(account(CHILD)), { allowed: false, reason: "missing_capability" });
    assert.deepEqual(invite(account(OTHER, representative)), {
      allowed: false,
      reason: "out_of_scope",
    });
  });
});
