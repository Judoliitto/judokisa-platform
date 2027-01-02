import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  pageAfter,
  refusalOf,
  type AccountAction,
  type AdministeredAccount,
  type UserAccount,
} from "./admin-account.ts";
import type { UserPage } from "./admin-person.ts";

const today = "2026-11-22";
const NOW = "2026-11-22T12:00:00.000Z";
const EARLIER = "2026-09-01T08:00:00.000Z";
const organizer = { role: "competition_organizer" as const, grantedAt: EARLIER, grantedBy: null };

const account: UserAccount = {
  id: "account",
  status: "active",
  lastSignInAt: EARLIER,
  deactivatedAt: null,
  blacklistedAt: null,
  blacklistReason: null,
};
const page = (changes: Partial<UserAccount> = {}) =>
  ({ account: { ...account, ...changes }, federationRoles: [organizer] }) as unknown as UserPage;

function after(
  before: UserPage,
  action: AccountAction,
  answer: Partial<AdministeredAccount>,
  reason = "",
) {
  const next = pageAfter(
    before,
    {
      accountId: "account",
      status: "active",
      federationRoles: ["competition_organizer"],
      ...answer,
    },
    { action, reason, today },
  );
  return { account: next.account, roles: next.federationRoles };
}

describe("the page after an action on the account", () => {
  it("AC-ADM-008: has the granted role from today, and no longer the removed one", () => {
    const granted = after(
      page(),
      { kind: "grant", role: "commission" },
      { federationRoles: ["commission", "competition_organizer"] },
    );
    assert.deepEqual(granted, {
      account,
      roles: [{ role: "commission", grantedAt: NOW, grantedBy: null }, organizer],
    });
    const removed = after(
      page(),
      { kind: "remove", role: "competition_organizer" },
      { federationRoles: [] },
    );
    assert.deepEqual(removed.roles, []);
  });

  it("AC-ADM-008: a role that somebody else gave meanwhile has no date", () => {
    const { roles } = after(
      page(),
      { kind: "grant", role: "commission" },
      { federationRoles: ["commission", "competition_organizer", "maintainer"] },
    );
    assert.deepEqual(roles.at(-1), { role: "maintainer", grantedAt: null, grantedBy: null });
  });

  it("AC-ADM-012: is deactivated from today with its roles, and active again without a date", () => {
    const out = after(page(), { kind: "deactivate" }, { status: "deactivated" });
    assert.deepEqual(out, {
      account: { ...account, status: "deactivated", deactivatedAt: NOW },
      roles: [organizer],
    });
    const back = after(
      page({ status: "deactivated", deactivatedAt: EARLIER }),
      { kind: "reactivate" },
      {},
    );
    assert.deepEqual(back.account, account);
  });

  it("AC-ADM-013: has the reason only while the account is blacklisted", () => {
    const out = after(
      page({ status: "deactivated", deactivatedAt: EARLIER }),
      { kind: "blacklist" },
      { status: "blacklisted" },
      "Keksitty syy",
    );
    const blacklisted = {
      status: "blacklisted" as const,
      blacklistedAt: NOW,
      blacklistReason: "Keksitty syy",
    };
    assert.deepEqual(out.account, { ...account, ...blacklisted });
    // Removing a role leaves it as it was.
    const removed = after(
      page({ ...blacklisted, blacklistedAt: EARLIER }),
      { kind: "remove", role: "competition_organizer" },
      { status: "blacklisted", federationRoles: [] },
    );
    assert.deepEqual(removed.account, { ...account, ...blacklisted, blacklistedAt: EARLIER });
    assert.deepEqual(after(page(blacklisted), { kind: "reactivate" }, {}).account, account);
  });
});

describe("refusalOf", () => {
  it("BR-ADM-010: knows the refusals that have a message of their own", () => {
    assert.equal(refusalOf("last_administrator"), "last_administrator");
    assert.equal(refusalOf("account_not_active"), "account_not_active");
    assert.equal(refusalOf("internal"), "other");
    assert.equal(refusalOf(undefined), "other");
  });
});
