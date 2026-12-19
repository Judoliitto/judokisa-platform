import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { testClock } from "./clock.ts";
import { isUuidV7, uuidv7Generator, uuidv7Time } from "./uuid.ts";

describe("UUIDv7 IDs", () => {
  const start = new Date("2026-11-22T09:42:00.000Z");

  it("are version 7, RFC 9562 variant, and carry the clock's time", () => {
    const newId = uuidv7Generator(testClock(start));
    const id = newId();
    assert.ok(isUuidV7(id), id);
    assert.equal(uuidv7Time(id).toISOString(), start.toISOString());
  });

  it("increase strictly within a millisecond and across time", () => {
    const clock = testClock(start);
    const newId = uuidv7Generator(clock);
    const ids: string[] = [];
    for (let i = 0; i < 5000; i += 1) {
      ids.push(newId());
      if (i % 1000 === 0) clock.advance(1);
    }
    const sorted = [...ids].sort();
    assert.deepEqual(ids, sorted);
    assert.equal(new Set(ids).size, ids.length);
  });

  it("keep increasing when the clock is set back", () => {
    const clock = testClock(start);
    const newId = uuidv7Generator(clock);
    const first = newId();
    clock.set(new Date("2026-01-01T00:00:00Z"));
    const second = newId();
    assert.ok(second > first);
  });

  it("use the random source for the rest of the bits", () => {
    const zeros = uuidv7Generator(testClock(start), (bytes) => bytes.fill(0));
    const ones = uuidv7Generator(testClock(start), (bytes) => bytes.fill(0xff));
    assert.equal(zeros().slice(14), "7000-8000-000000000000");
    assert.equal(ones().slice(14), "77ff-bfff-ffffffffffff");
  });

  it("recognise other strings as not UUIDv7", () => {
    assert.ok(!isUuidV7("0193a5c0-0000-4000-8000-000000000001"));
    assert.ok(!isUuidV7("not-an-id"));
    assert.throws(() => uuidv7Time("not-an-id"), TypeError);
  });
});
