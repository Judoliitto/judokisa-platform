import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  byFlags,
  byQueue,
  entryFilterChoices,
  entryFilterQuery,
  entryRows,
  everyPage,
  movableEntries,
  organizerDraft,
  organizerPatch,
  places,
  promotesByHand,
  promotionFailure,
  statusCounts,
  stillSelected,
  type CompetitionEntry,
} from "./organizer-entries.ts";

const entry = (
  id: string,
  lastName: string,
  changes: Partial<CompetitionEntry> = {},
): CompetitionEntry => ({
  id,
  version: '"1"',
  category: {
    id: "p11",
    code: "P11",
    name: { fi: "U11 pojat", en: null },
    entryType: "individual",
  },
  weightClass: "-30",
  status: "registered",
  queuePosition: null,
  club: { id: "club", name: "Vantaan Jukara" },
  participants: [
    {
      personId: "person",
      position: 1,
      firstName: "Eetu",
      lastName,
      nationality: "FIN",
      club: { id: "club", name: "Vantaan Jukara" },
      grade: "kyu6",
      birthYear: 2017,
      licenseStatus: "unchecked",
    },
  ],
  contact: { email: "sanna.lehtinen@example.com", phone: null },
  extraValues: [],
  registeredBy: { name: "Sanna Lehtinen", via: "guardian" },
  flags: [],
  canChangeCategory: true,
  canChangeContact: true,
  canWithdraw: true,
  ...changes,
});

describe("AC-REG-101 — The staff list", () => {
  it("AC-REG-101: every page is read, with the cursor of the one before", async () => {
    const asked: (string | undefined)[] = [];
    const items = await everyPage((cursor) => {
      asked.push(cursor);
      return Promise.resolve(
        cursor === undefined ? { items: [1], nextCursor: "a" } : { items: [2], nextCursor: null },
      );
    });
    assert.deepEqual(
      [items, asked],
      [
        [1, 2],
        [undefined, "a"],
      ],
    );
    assert.equal(await everyPage(() => Promise.resolve(undefined)), null);
  });

  it("AC-REG-101: every status the API returns can be chosen", () => {
    assert.deepEqual(statusCounts([entry("1", "A"), entry("2", "B", { status: "removed" })]), [
      { status: "registered", count: 1 },
      { status: "waitlisted", count: 0 },
      { status: "withdrawn", count: 0 },
      { status: "removed", count: 1 },
    ]);
  });

  it("AC-REG-101: the flagged come first, the waiting list in queue order", () => {
    const rows = entryRows(
      [
        entry("1", "Ahonen", { queuePosition: 2 }),
        entry("2", "Ojala", { flags: ["age"], queuePosition: 1 }),
      ],
      ["p11"],
    );
    assert.deepEqual(
      rows.toSorted(byFlags).map(({ id }) => id),
      ["2", "1"],
    );
    assert.deepEqual(
      rows.toSorted(byQueue).map(({ id }) => id),
      ["2", "1"],
    );
  });
});

describe("AC-REG-102 — Staff change entries after the deadlines", () => {
  const moved = entry("1", "Lehtinen");

  it("AC-REG-102: only what changed is sent", () => {
    const draft = { ...organizerDraft(moved), weightClass: "-34" };
    assert.deepEqual(organizerPatch(moved, draft, [], false), {
      weightClass: "-34",
      acceptWarnings: false,
    });
    assert.equal(organizerPatch(moved, organizerDraft(moved), [], false), null);
  });

  it("AC-REG-102: nothing is sent of what the caller may not change", () => {
    const readOnly = entry("1", "Lehtinen", {
      canChangeCategory: false,
      canChangeContact: false,
      canWithdraw: false,
    });
    const draft = { ...organizerDraft(readOnly), weightClass: "-34", email: "x@example.com" };
    assert.equal(organizerPatch(readOnly, draft, [], false), null);
  });
});

describe("AC-REG-103 — Manual promotion", () => {
  const competition = {
    status: "published",
    waitlistPromotion: "automatic" as const,
    changesAllowedUntil: "2027-01-15T21:59:00Z",
    registrationClosesAt: "2027-01-01T21:59:00Z",
  };
  const before = "2026-11-22T08:00:00Z";

  it("AC-REG-103: offered in manual mode or after the changes deadline (Q131)", () => {
    assert.equal(promotesByHand(competition, before), false);
    assert.equal(promotesByHand({ ...competition, waitlistPromotion: "manual" }, before), true);
    // 15.1.2027 at 23:59 is open through that minute, as in the API.
    assert.equal(promotesByHand(competition, "2027-01-15T21:59:59.500Z"), false);
    assert.equal(promotesByHand(competition, "2027-01-15T22:00:00Z"), true);
    // Without a deadline changes close with registration (Q129).
    assert.equal(
      promotesByHand({ ...competition, changesAllowedUntil: null }, "2027-01-02T00:00:00Z"),
      true,
    );
    assert.equal(
      promotesByHand({ ...competition, status: "cancelled", waitlistPromotion: "manual" }, before),
      false,
    );
  });

  it("AC-REG-103: not while the competition or the category is full", () => {
    const entries = [entry("1", "A"), entry("2", "B", { status: "waitlisted" })];
    const full = places(entries, { maxEntries: 1, categories: [{ id: "p11", maxEntries: 1 }] });
    assert.deepEqual([full.registered, full.free, full.isCategoryFull("p11")], [1, 0, true]);
    const open = places(entries, {
      maxEntries: null,
      categories: [{ id: "p11", maxEntries: null }],
    });
    assert.deepEqual([open.free, open.isCategoryFull("p11")], [null, false]);
  });

  it("AC-REG-103: every refusal has its own text", () => {
    assert.equal(promotionFailure(409, "no_free_place"), "noFreePlace");
    assert.equal(promotionFailure(409, "automatic_promotion"), "automatic");
    assert.equal(promotionFailure(412, "version_mismatch"), "conflict");
    assert.equal(promotionFailure(500, undefined), "failed");
  });
});

describe("BR-REG-115 — Which entries can be selected", () => {
  const rights = { canEdit: true, competitionStatus: "published" };
  const kata = entry("kata", "Lehtinen", {
    category: { id: "kata", code: "KATA", name: { fi: "Kata", en: null }, entryType: "kata" },
  });
  const entries = [
    entry("registered", "Lehtinen"),
    entry("waitlisted", "Lehtinen", { status: "waitlisted" }),
    entry("withdrawn", "Lehtinen", { status: "withdrawn" }),
    entry("pending", "Lehtinen", { status: "pending_confirmation" }),
    entry("locked", "Lehtinen", { canChangeCategory: false }),
    kata,
  ];

  it("registered and waitlisted individual entries that may be changed", () => {
    assert.deepEqual([...movableEntries(entries, rights)], ["registered", "waitlisted"]);
  });

  it("none for a reader, or once the competition is completed or cancelled", () => {
    assert.equal(movableEntries(entries, { ...rights, canEdit: false }).size, 0);
    for (const competitionStatus of ["completed", "cancelled"]) {
      assert.equal(movableEntries(entries, { ...rights, competitionStatus }).size, 0);
    }
  });

  it("drops from the selection what is gone or can't be selected, else keeps the set", () => {
    const selected = new Set(["registered", "withdrawn", "gone"]);
    const movable = movableEntries(entries, rights);
    const kept = stillSelected(selected, movable);
    assert.deepEqual([...kept], ["registered"]);
    assert.equal(stillSelected(kept, movable), kept);
  });
});

describe("AC-REG-118 — The tab's address sets the category and weight class", () => {
  it("reads back what it writes, a heavyweight's plus sign too", () => {
    for (const weightClass of ["-34", "+73"]) {
      const query = entryFilterQuery({ categoryId: "p11", weightClass });
      assert.deepEqual(entryFilterChoices(new URLSearchParams(query)), {
        category: "p11",
        weight: weightClass,
      });
    }
    assert.equal(entryFilterQuery({ categoryId: "p11" }), "sarja=p11");
  });

  it("has nothing else to say about an address without them", () => {
    assert.deepEqual(entryFilterChoices(new URLSearchParams("q=x&sarja=&seura=y")), {});
  });
});
