import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { CONTRAST_PAIRS, NEVER_TEXT_ON_WHITE, type ContrastKind } from "./contrast-pairs.ts";

/** Colour tokens from tokens.css: name (without --color-) → #rrggbb. */
function colourTokens(): Map<string, string> {
  const css = readFileSync(new URL("./tokens.css", import.meta.url), "utf8");
  const tokens = new Map<string, string>();
  for (const match of css.matchAll(/--color-([a-z0-9-]+):\s*(#[0-9a-f]{6});/gi)) {
    const [, name, value] = match;
    if (name && value) tokens.set(name, value.toLowerCase());
  }
  return tokens;
}

/** WCAG 2.2 relative luminance of #rrggbb. */
function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => {
    const channel = parseInt(hex.slice(i, i + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

const MINIMUM: Record<ContrastKind, number> = { text: 4.5, "large-text": 3, "non-text": 3 };

describe("AC-UI-003: token contrast", () => {
  const tokens = colourTokens();

  it("reads the colour tokens from tokens.css", () => {
    assert.ok(tokens.size >= 30, `found ${String(tokens.size)} colour tokens`);
    assert.equal(tokens.get("navy-600"), "#16447e");
  });

  it("checks the formula against known WCAG ratios", () => {
    assert.equal(contrast("#000000", "#ffffff").toFixed(1), "21.0");
    assert.equal(contrast("#16447e", "#ffffff").toFixed(2), "9.71");
  });

  for (const pair of CONTRAST_PAIRS) {
    it(`${pair.foreground} on ${pair.background} (${pair.use}) is at least ${String(MINIMUM[pair.kind])}:1`, () => {
      const foreground = tokens.get(pair.foreground);
      const background = tokens.get(pair.background);
      assert.ok(foreground, `no colour token ${pair.foreground}`);
      assert.ok(background, `no colour token ${pair.background}`);
      const ratio = contrast(foreground, background);
      assert.ok(
        ratio >= MINIMUM[pair.kind],
        `${pair.foreground} on ${pair.background}: ${ratio.toFixed(2)}:1, needs ${String(MINIMUM[pair.kind])}:1`,
      );
    });
  }

  it("never uses sky-500 or disabled for text on white", () => {
    const offending = CONTRAST_PAIRS.filter(
      (pair) =>
        pair.kind !== "non-text" &&
        pair.background === "bg" &&
        (NEVER_TEXT_ON_WHITE as readonly string[]).includes(pair.foreground),
    );
    assert.deepEqual(offending, []);
  });
});
