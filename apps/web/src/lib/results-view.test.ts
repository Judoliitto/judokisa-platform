import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { readResultsView, saveResultsView } from "./results-view.ts";

const kept = new Map<string, string>();
const localStorage = {
  getItem: (key: string) => kept.get(key) ?? null,
  setItem: (key: string, value: string) => void kept.set(key, value),
};
const setWindow = (value: unknown) => Object.assign(globalThis, { window: value });

describe("the last chosen view of a knock-out", () => {
  afterEach(() => {
    kept.clear();
  });

  it("is the latest choice, and nothing before one", () => {
    setWindow({ localStorage });
    assert.equal(readResultsView(), null);
    saveResultsView("chart");
    saveResultsView("rounds");
    assert.equal(readResultsView(), "rounds");
  });

  it("is ignored when it is not a view", () => {
    setWindow({ localStorage });
    kept.set("judokisa.resultsView", "table");
    assert.equal(readResultsView(), null);
  });

  it("is not needed: storage may be blocked", () => {
    setWindow({
      get localStorage(): never {
        throw new Error("blocked");
      },
    });
    saveResultsView("chart");
    assert.equal(readResultsView(), null);
  });
});
