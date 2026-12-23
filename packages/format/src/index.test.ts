import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { displayWeightClass } from "./index.ts";

describe("displayWeightClass", () => {
  it("writes a limit's minus as a true minus and leaves other classes alone", () => {
    assert.equal(displayWeightClass("-73"), "\u221273");
    assert.equal(displayWeightClass("-70.5"), "\u221270.5");
    assert.equal(displayWeightClass("+100"), "+100");
    assert.equal(displayWeightClass("open"), "open");
  });
});
