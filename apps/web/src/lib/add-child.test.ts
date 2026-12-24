import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  addChildPath,
  addChildReturnPath,
  addedChild,
  childRefusal,
  keyFor,
  newChild,
  readFamilyState,
  type AddChildResult,
  type ChildDraft,
} from "./add-child.ts";

const draft: ChildDraft = {
  firstName: " Elsa ",
  lastName: "Lehtinen",
  dateOfBirth: "9.5.2019",
  gender: "woman",
  clubId: "",
};
const iso = (text: string) => (text === "9.5.2019" ? "2019-05-09" : null);

describe("add child", () => {
  it("returns to the registration it was opened from, else to My people", () => {
    assert.equal(addChildPath("fi"), "/omat/henkilot/lisaa");
    assert.equal(addChildPath("en", "talvijudo-2026"), "/en/omat/henkilot/lisaa/talvijudo-2026");
    assert.equal(
      addChildReturnPath("fi", "talvijudo-2026"),
      "/kilpailut/talvijudo-2026/ilmoittautuminen",
    );
    assert.equal(addChildReturnPath("fi", undefined), "/omat/henkilot");
    assert.equal(addChildReturnPath("fi", "../kirjaudu"), "/omat/henkilot");
  });

  it("sends the typed child, with no club as null", () => {
    assert.deepEqual(newChild(draft, iso), {
      body: {
        firstName: "Elsa",
        lastName: "Lehtinen",
        dateOfBirth: "2019-05-09",
        gender: "woman",
        clubId: null,
      },
    });
  });

  it("asks for what is missing or unreadable", () => {
    assert.deepEqual(newChild({ ...draft, firstName: " ", dateOfBirth: "9.5", gender: "" }, iso), {
      errors: { firstName: "required", dateOfBirth: "invalid_date", gender: "required" },
    });
    assert.deepEqual(newChild({ ...draft, lastName: "a".repeat(101) }, iso), {
      errors: { lastName: "too_long" },
    });
  });

  it("keeps one Idempotency-Key until the data changes", () => {
    let count = 0;
    const next = () => `key-${String(++count)}`;
    const body = {
      firstName: "Elsa",
      lastName: "Lehtinen",
      dateOfBirth: "2019-05-09",
      gender: "woman" as const,
      clubId: null,
    };
    const first = keyFor(null, body, next);
    assert.equal(keyFor(first, { ...body }, next).key, "key-1");
    assert.equal(keyFor(first, { ...body, firstName: "Elsi" }, next).key, "key-2");
  });

  it("reads the refusals", () => {
    const problem = (code: string, errors?: { pointer: string; code: string }[]) => ({
      type: "about:blank",
      title: "",
      status: 422,
      code,
      ...(errors && { errors }),
    });
    const read = (status: number, code: string) => childRefusal(status, problem(code));
    assert.deepEqual(read(422, "child_not_minor"), {
      errors: { dateOfBirth: "child_not_minor" },
    });
    assert.deepEqual(read(422, "delegate_too_young"), { failure: "adultsOnly" });
    assert.deepEqual(read(409, "match_unclear"), { failure: "unclear" });
    assert.deepEqual(read(409, "already_guardian"), { failure: "alreadyGuardian" });
    assert.deepEqual(read(409, "delegation_ended"), { failure: "ended" });
    assert.deepEqual(read(429, "rate_limited"), { failure: "tooMany" });
    assert.deepEqual(read(409, "idempotency_key_reused"), { failure: "other" });
    assert.deepEqual(
      childRefusal(
        422,
        problem("validation_failed", [{ pointer: "/clubId", code: "club_not_approved" }]),
      ),
      { errors: { clubId: "club_not_approved" } },
    );
  });

  it("chooses a created child and not a requested one", () => {
    const created = {
      outcome: "created",
      person: { person: { id: "child", firstName: "Elsa", lastName: "Lehtinen" } },
    } as AddChildResult;
    assert.deepEqual(addedChild("account", created, ["self"]), {
      accountId: "account",
      chosen: ["self", "child"],
      added: { outcome: "created", name: "Elsa Lehtinen" },
    });
    const requested = {
      outcome: "requested",
      request: { id: "request", firstName: "Oona", lastName: "Lehtinen" },
    } as AddChildResult;
    assert.deepEqual(addedChild("account", requested, ["self"]), {
      accountId: "account",
      chosen: ["self"],
      added: { outcome: "requested", name: "Oona Lehtinen" },
    });
  });

  it("shows what was carried only to the account it belongs to", () => {
    const state = { accountId: "a", chosen: ["x"] };
    assert.equal(readFamilyState(state, "a"), state);
    assert.equal(readFamilyState(state, "b"), null);
    assert.equal(readFamilyState(null, "a"), null);
  });
});
