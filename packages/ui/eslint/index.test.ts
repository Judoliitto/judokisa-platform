import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { describe, it } from "node:test";
import css from "@eslint/css";
import { ESLint } from "eslint";
import tseslint from "typescript-eslint";
import { designSystemConfig } from "./index.js";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const SCREEN = "apps/web/src/routes/competition.tsx";

// The design-system blocks exactly as eslint.config.js uses them, with a parser
// that needs no type information so fixtures don't have to exist on disk.
const eslint = new ESLint({
  cwd: root,
  overrideConfigFile: true,
  overrideConfig: [
    {
      files: ["**/*.{ts,tsx}"],
      languageOptions: {
        parser: tseslint.parser,
        parserOptions: { ecmaFeatures: { jsx: true } },
      },
    },
    ...designSystemConfig({ css }),
  ],
});

async function lint(code: string, filePath = SCREEN) {
  const [result] = await eslint.lintText(code, { filePath });
  assert.ok(result);
  return result;
}

function ruleIds(result: ESLint.LintResult) {
  return result.messages.map((message) => message.ruleId);
}

describe("AC-UI-001: colour literal outside the design system fails CI", () => {
  it('fails on the class "text-[#16447E]" and names the file and the rule', async () => {
    const result = await lint(
      `export const Title = () => <h1 className="text-[#16447E]">Tampereen Talvijudo 2026</h1>;`,
    );
    assert.equal(result.filePath, `${root}${SCREEN}`);
    assert.ok(ruleIds(result).includes("design-system/no-style-values"));
    assert.equal(result.errorCount, 1);
  });

  it('fails on an inline style with color "#16447E"', async () => {
    const result = await lint(
      `export const Title = () => <h1 style={{ color: "#16447E" }}>Tampereen Talvijudo 2026</h1>;`,
    );
    assert.equal(result.filePath, `${root}${SCREEN}`);
    assert.ok(ruleIds(result).includes("design-system/no-style-values"));
    assert.ok(result.messages.some((message) => message.message.includes("BR-UI-002")));
  });

  it('passes with the class "text-navy-600"', async () => {
    const result = await lint(
      `export const Title = () => <h1 className="text-navy-600">Tampereen Talvijudo 2026</h1>;`,
    );
    assert.deepEqual(result.messages, []);
  });

  it("fails on other style values: colour functions, font-family, arbitrary values, inline sizes", async () => {
    const cases = [
      `const a = "rgb(22, 68, 126)";`,
      `const a = "hsl(213 70% 29%)";`,
      `const a = "font-family: Arial";`,
      `const a = "p-[13px]";`,
      `const a = "lg:w-[10px] text-body";`,
      `const a = "[color:red]";`,
      `const a = "w-(--my-width)";`,
      "const a = `bg-[${x}]`;",
      `export const A = () => <div style={{ marginTop: 13 }} />;`,
      `export const A = () => <div style={{ fontFamily: "Arial" }} />;`,
      `export const A = () => <div style={styles} />;`,
    ];
    for (const code of cases) {
      const result = await lint(code);
      assert.ok(ruleIds(result).includes("design-system/no-style-values"), code);
    }
  });

  it("allows ordinary strings, token classes and fragment links", async () => {
    const cases = [
      `const a = "#main";`,
      `const a = "/kilpailut#ohjelma";`,
      `const a = "bg-navy-600 text-on-navy lg:px-10 data-hovered:bg-navy-800";`,
      `const a = "Ilmoittautuminen auki · 9 pv jäljellä";`,
      `export const A = () => <div style={{ transform: "none" }} />;`,
    ];
    for (const code of cases) {
      const result = await lint(code);
      assert.deepEqual(result.messages, [], code);
    }
  });

  it("refuses style declarations in style sheets outside packages/ui", async () => {
    const result = await lint(`h1 { color: #16447e; }`, "apps/web/src/app.css");
    assert.ok(ruleIds(result).includes("design-system/no-stylesheet"));
    const imports = await lint(
      `@import "@judokisa/ui/styles.css";\n@source "./";\n`,
      "apps/web/src/app.css",
    );
    assert.deepEqual(imports.messages, []);
  });

  it("does not apply inside packages/ui, where the tokens live", async () => {
    const result = await lint(`const a = "#16447E";`, "packages/ui/src/Button.tsx");
    assert.deepEqual(result.messages, []);
  });

  it("refuses importing icons or React Aria directly", async () => {
    const result = await lint(
      `import { Star } from "lucide-react";\nimport { Button } from "react-aria-components";`,
    );
    assert.deepEqual(ruleIds(result), ["no-restricted-imports", "no-restricted-imports"]);
  });
});

describe("AC-UI-002: raw interactive elements are refused", () => {
  it('fails on a plain "button" element and points to the Button component', async () => {
    const result = await lint(`export const Save = () => <button type="button">Tallenna</button>;`);
    const [message] = result.messages;
    assert.equal(message?.ruleId, "design-system/no-raw-interactive");
    assert.match(message.message, /use Button or IconButton from @judokisa\/ui/);
  });

  it("fails on input, select, textarea and dialog", async () => {
    for (const element of ["input", "select", "textarea", "dialog"]) {
      const result = await lint(`export const A = () => <${element} />;`);
      assert.deepEqual(ruleIds(result), ["design-system/no-raw-interactive"], element);
    }
  });

  it("passes with the Button component", async () => {
    const result = await lint(
      `import { Button } from "@judokisa/ui";\nexport const Save = () => <Button>Tallenna</Button>;`,
    );
    assert.deepEqual(result.messages, []);
  });
});

describe("eslint.config.js", () => {
  it("applies the design-system rules to apps and packages outside packages/ui", async () => {
    const real = new ESLint({ cwd: root });
    for (const file of ["apps/web/src/routes/home.tsx", "packages/api-client/src/index.ts"]) {
      const config = (await real.calculateConfigForFile(file)) as {
        rules: Record<string, unknown>;
      };
      assert.ok(config.rules["design-system/no-style-values"], file);
      assert.ok(config.rules["design-system/no-raw-interactive"], file);
    }
    const css = (await real.calculateConfigForFile("apps/web/src/app.css")) as {
      rules: Record<string, unknown>;
    };
    assert.ok(css.rules["design-system/no-stylesheet"]);
  });
});
