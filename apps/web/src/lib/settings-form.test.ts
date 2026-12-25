import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { changedFields, issueErrors, levelsOffered, reader } from "./settings-form.ts";

function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [name, value] of Object.entries(values)) data.set(name, value);
  return reader(data);
}

describe("settings form", () => {
  it("AC-CMP-013: says which typed values can't be read", () => {
    const read = form({ max: "0", start: "31.2.2027", "open-date": "1.1.2027", "fee-en": "35 €" });
    read.number("max");
    read.date("start");
    read.instant("open");
    read.bilingual("fee");
    assert.deepEqual(read.errors, {
      max: "number",
      start: "invalid_date",
      open: "invalid_date",
      fee: "required",
    });
  });

  it("reads Finnish time and sends only what changed (BR-CMP-014)", () => {
    const read = form({ "open-date": "1.1.2027", "open-time": "0.00", city: " Espoo " });
    const values = { registrationOpensAt: read.instant("open"), city: read.optional("city") };
    assert.deepEqual(
      changedFields({ registrationOpensAt: "2026-12-31T22:00:00.000Z", city: "Vantaa" }, values),
      { city: "Espoo" },
    );
  });

  it("offers the change to or from KV only with the right to it (BR-CMP-007)", () => {
    const rights = {
      canEditSettings: true,
      canEditLogistics: true,
      canEditVideo: false,
      canChangeKvLevel: false,
      canChangeStatus: true,
    };
    const every = levelsOffered({
      level: "Muu",
      editRights: { ...rights, canChangeKvLevel: true },
    });
    assert.ok(every.includes("KV"));
    assert.deepEqual(
      levelsOffered({ level: "Muu", editRights: rights }),
      every.filter((level) => level !== "KV"),
    );
    assert.deepEqual(levelsOffered({ level: "KV", editRights: rights }), ["KV"]);
  });

  it("compares texts that end in Z as texts", () => {
    assert.deepEqual(changedFields({ city: "Espoo" }, { city: "Kortteli Z" }), {
      city: "Kortteli Z",
    });
    assert.deepEqual(changedFields({ city: "Hall Z" }, { city: "Hall Z" }), {});
  });

  it("places the API's errors on the fields", () => {
    assert.deepEqual(issueErrors([{ pointer: "/refereeNeed/0/minCount", code: "new_code" }]), {
      "refereeNeed.0.minCount": "invalid_value",
    });
  });
});
