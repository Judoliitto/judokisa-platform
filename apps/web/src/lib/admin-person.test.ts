import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ageChange,
  ageOn,
  agePoints,
  historyRows,
  type HistoryEntry,
  type UserLink,
  type UserPage,
} from "./admin-person.ts";

const TODAY = "2026-11-22";

const link = (type: UserLink["type"], status: UserLink["status"] = "active") =>
  ({ type, status }) as UserLink;

const page = (dateOfBirth: string | null, delegates: UserLink[] = [], hasLogin = true) =>
  ({
    person: { dateOfBirth },
    delegates,
    account: hasLogin ? { status: "active" } : null,
  }) as unknown as UserPage;

const change = (from: string | null, to: string, delegates: UserLink[] = []) =>
  ageChange(page(from, delegates), to, TODAY);

describe("AC-ADM-007 — A date of birth that ends guardian rights", () => {
  it("AC-ADM-007: counts full years by the exact date", () => {
    assert.equal(ageOn("2008-11-22", TODAY), 18);
    assert.equal(ageOn("2008-11-23", TODAY), 17);
    // Outside leap years a leap birthday is on 28 February (Q42).
    assert.equal(ageOn("2008-02-29", "2026-02-27"), 17);
    assert.equal(ageOn("2008-02-29", "2026-02-28"), 18);
    assert.equal(ageOn("2008-02-29", "2028-02-28"), 19);
    assert.equal(ageOn("2008-02-29", "2028-02-29"), 20);
    assert.deepEqual(ageChange(page("2012-08-02"), "2008-02-29", "2026-02-28"), {
      from: "teen",
      to: "adult",
    });
  });

  it("AC-ADM-007: a change is one across 13 or 18, in either direction", () => {
    assert.deepEqual(change("2012-08-02", "2008-11-22"), { from: "teen", to: "adult" });
    assert.equal(change("2012-08-02", "2008-11-23"), null);
    assert.deepEqual(change("2013-11-23", "2013-11-22"), { from: "child", to: "teen" });
    assert.deepEqual(change("2000-01-01", "2015-01-01"), { from: "adult", to: "child" });
    assert.equal(change("2000-01-01", "2001-01-01"), null);
  });

  it("AC-ADM-007: a missing date asks only when guardians lose their rights", () => {
    assert.equal(change(null, "2000-01-01"), null);
    assert.equal(change(null, "2000-01-01", [link("guardian", "requested")]), null);
    assert.equal(change(null, "2015-01-01", [link("guardian")]), null);
    assert.deepEqual(change(null, "2000-01-01", [link("guardian")]), { from: null, to: "adult" });
  });

  it("AC-ADM-007: says what happens to guardians, coaches, helpers and entries", () => {
    assert.deepEqual(
      agePoints(
        { from: "teen", to: "adult" },
        page("2012-08-02", [link("guardian"), link("coach")], false),
      ),
      ["guardiansEnd", "decidesAlone", "coachesStay", "needsLogin", "entriesStay"],
    );
    assert.deepEqual(agePoints({ from: "teen", to: "adult" }, page("2012-08-02")), [
      "noGuardians",
      "decidesAlone",
      "entriesStay",
    ]);
    assert.deepEqual(
      agePoints({ from: "child", to: "teen" }, page("2014-01-01", [link("guardian")])),
      ["ownLogin", "ownChoices", "guardiansStay", "entriesStay"],
    );
    assert.deepEqual(
      agePoints({ from: "adult", to: "child" }, page("2000-01-01", [link("trusted_helper")])),
      ["guardiansReturn", "helpersEnd", "guardianDecides", "entriesStay"],
    );
  });
});

const entry = (fields: Partial<HistoryEntry> & { action: string }) =>
  ({ id: "e", before: null, after: null, fieldsWithoutValues: [], ...fields }) as HistoryEntry;

/** The rows without the entry they come from. */
const rows = (fields: Parameters<typeof entry>[0]) =>
  historyRows(entry(fields)).map((row) =>
    Object.fromEntries(Object.entries(row).filter(([key]) => key !== "entry")),
  );

describe("AC-ADM-014 — A person's change history", () => {
  it("AC-ADM-014: a change has a row for each field, contact details without values", () => {
    assert.deepEqual(
      rows({
        action: "person_changed",
        before: { firstName: "Iida", judoGrade: null },
        after: { firstName: "Iita", judoGrade: "3_kyu" },
        fieldsWithoutValues: ["phone"],
      } as never),
      [
        { id: "e/firstName", kind: "field", field: "firstName", before: "Iida", after: "Iita" },
        { id: "e/judoGrade", kind: "field", field: "judoGrade", before: null, after: "3_kyu" },
        { id: "e/phone", kind: "contact", field: "phone" },
      ],
    );
  });

  it("AC-ADM-014: roles, accounts and links have their own rows", () => {
    assert.deepEqual(
      rows({ action: "federation_role_removed", before: { role: "competition_organizer" } }),
      [{ id: "e", kind: "role", isGranted: false, role: "competition_organizer" }],
    );
    assert.deepEqual(
      rows({
        action: "account_blacklisted",
        before: { status: "active" },
        after: { status: "blacklisted", blacklistReason: "spam" },
      }),
      [{ id: "e", kind: "account", before: "active", after: "blacklisted", reason: "spam" }],
    );
    const events = [
      [null, "requested", "requested"],
      ["requested", "active", "started"],
      ["requested", "rejected", "requestEnded"],
      ["active", "revoked", "ended"],
    ] as const;
    for (const [before, after, event] of events) {
      const [row] = rows({
        action: "delegation_changed",
        before: before && { status: before },
        after: { status: after },
        delegation: {},
      } as never);
      assert.equal(row?.["event"], event);
    }
  });

  it("AC-ADM-014: something unknown is still a row", () => {
    assert.deepEqual(rows({ action: "something_new" }), [{ id: "e", kind: "other" }]);
  });
});
