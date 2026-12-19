// @ts-check
// Lint rules that keep styling and interactive behaviour in packages/ui
// (specs/design-system.md §3, BR-UI-002, BR-UI-003). eslint.config.js applies
// `designSystemConfig` to all code outside packages/ui.

/** @typedef {import("eslint").Rule.RuleModule} RuleModule */

const DOC = "specs/design-system.md";

/** Values that only tokens.css may define (BR-UI-001, BR-UI-002). */
const STYLE_VALUE_PATTERNS = [
  {
    id: "colourLiteral",
    // "#16447E", but not "&#123;" or a fragment like "page#abc".
    pattern: /(?:^|[^\w&/#])#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})(?![\w-])/i,
  },
  { id: "colourFunction", pattern: /\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(/i },
  { id: "fontFamily", pattern: /\bfont-family\b/i },
  // Tailwind arbitrary values: text-[#16447E], p-[13px], lg:w-[10px], [color:red], w-(--x).
  { id: "arbitraryValue", pattern: /(?:^|[\s:!])-?[a-z][a-z0-9-]*-\[[^\]\s]+\]/ },
  { id: "arbitraryValue", pattern: /(?:^|[\s:!])\[[a-z-]+:[^\]\s]+\]/ },
  { id: "arbitraryValue", pattern: /(?:^|[\s:!])-?[a-z][a-z0-9-]*-\((?:[a-z-]+:)?--[\w-]+\)/ },
];

/** Inline style properties that set colour, size, spacing or font (BR-UI-002). */
const STYLE_PROPERTY =
  /colou?r|background|font|margin|padding|width|height|size|gap|border|outline|inset|^top$|^right$|^bottom$|^left$|lineheight|letterspacing|fill|stroke|shadow|radius|textindent|^--/i;

/** @type {RuleModule} */
const noStyleValues = {
  meta: {
    type: "problem",
    docs: { description: "Colours, fonts and sizes come only from packages/ui tokens" },
    messages: {
      colourLiteral: `Colour literal "{{text}}": use a colour token class such as text-navy-600 (${DOC} §4.1, BR-UI-002).`,
      colourFunction: `Colour function "{{text}}": use a colour token class such as text-navy-600 (${DOC} §4.1, BR-UI-002).`,
      fontFamily: `font-family is set only in packages/ui: use font-body or font-display (${DOC} §4.2, BR-UI-002).`,
      arbitraryValue: `Tailwind arbitrary value "{{text}}": use a token class, or add the token to packages/ui (${DOC} §4, BR-UI-002, BR-UI-004).`,
      inlineStyle: `Inline style "{{text}}" sets colour, size, spacing or font: use token classes (${DOC} §3, BR-UI-002).`,
      opaqueStyle: `Inline style that lint can't check: use token classes (${DOC} §3, BR-UI-002).`,
    },
    schema: [],
  },
  create(context) {
    /** @param {import("eslint").Rule.Node} node @param {string} value */
    function check(node, value) {
      for (const { id, pattern } of STYLE_VALUE_PATTERNS) {
        const match = pattern.exec(value);
        if (match) {
          context.report({ node, messageId: id, data: { text: match[0].trim() } });
          return;
        }
      }
    }
    return {
      Literal(node) {
        if (typeof node.value === "string") check(node, node.value);
      },
      TemplateElement(node) {
        const value = node.value.cooked ?? node.value.raw;
        // `bg-[${x}]`: an arbitrary value built from an expression.
        const open = /(?:^|[\s:!])-?[a-z][a-z0-9-]*-[[(]$/.exec(value);
        if (open) {
          context.report({ node, messageId: "arbitraryValue", data: { text: open[0].trim() } });
        } else {
          check(node, value);
        }
      },
      /** @param {any} node JSXAttribute */
      JSXAttribute(node) {
        if (node.name.type !== "JSXIdentifier" || node.name.name !== "style") return;
        const expression =
          node.value?.type === "JSXExpressionContainer" ? node.value.expression : null;
        if (expression?.type !== "ObjectExpression") {
          context.report({ node, messageId: "opaqueStyle" });
          return;
        }
        for (const property of expression.properties) {
          if (property.type !== "Property") {
            context.report({ node: property, messageId: "opaqueStyle" });
            continue;
          }
          const key =
            property.key.type === "Identifier"
              ? property.key.name
              : property.key.type === "Literal"
                ? String(property.key.value)
                : null;
          if (key === null || property.computed) {
            context.report({ node: property, messageId: "opaqueStyle" });
          } else if (STYLE_PROPERTY.test(key)) {
            context.report({ node: property, messageId: "inlineStyle", data: { text: key } });
          }
        }
      },
    };
  },
};

/** Raw elements and the packages/ui component to use instead (BR-UI-003). */
const RAW_ELEMENTS = {
  button: "Button or IconButton",
  input: "the field components",
  select: "the select component",
  textarea: "the field components",
  dialog: "the dialog component",
};

/** @type {RuleModule} */
const noRawInteractive = {
  meta: {
    type: "problem",
    docs: { description: "Interactive elements come from packages/ui components" },
    messages: {
      raw: `Raw <{{element}}>: use {{component}} from @judokisa/ui, which handle keyboard, focus and screen readers. If it doesn't exist yet, add it to packages/ui (${DOC} §5, BR-UI-003, BR-UI-004).`,
    },
    schema: [],
  },
  create(context) {
    return {
      /** @param {any} node JSXOpeningElement */
      JSXOpeningElement(node) {
        if (node.name.type !== "JSXIdentifier") return;
        const element = /** @type {keyof typeof RAW_ELEMENTS} */ (node.name.name);
        if (Object.hasOwn(RAW_ELEMENTS, element)) {
          context.report({
            node,
            messageId: "raw",
            data: { element, component: RAW_ELEMENTS[element] },
          });
        }
      },
    };
  },
};

/** @type {RuleModule} */
const noStylesheet = {
  meta: {
    type: "problem",
    docs: { description: "Style sheets outside packages/ui only import its styles" },
    messages: {
      declaration: `Style "{{text}}" outside packages/ui: use token classes, or add the style to packages/ui (${DOC} §3, BR-UI-002).`,
    },
    schema: [],
  },
  create(context) {
    return {
      /** @param {any} node CSSTree Declaration */
      Declaration(node) {
        context.report({ node, messageId: "declaration", data: { text: node.property } });
      },
    };
  },
};

export const plugin = {
  meta: { name: "design-system" },
  rules: {
    "no-style-values": noStyleValues,
    "no-raw-interactive": noRawInteractive,
    "no-stylesheet": noStylesheet,
  },
};

/** Packages that only packages/ui imports directly (design-system.md §3, §5). */
const UI_ONLY_IMPORTS = [
  "lucide-react",
  "react-aria-components",
  "react-aria",
  "react-stately",
  "tailwindcss",
  "@fontsource/*",
];

const OUTSIDE_UI = {
  files: ["apps/**/*.{js,mjs,ts,tsx,jsx}", "packages/**/*.{js,mjs,ts,tsx,jsx}"],
  ignores: ["packages/ui/**"],
};

/**
 * Flat config blocks for code outside packages/ui. CSS needs @eslint/css, passed in
 * so this file has no dependency of its own.
 * @param {{ css: any }} options
 * @returns {import("eslint").Linter.Config[]}
 */
export function designSystemConfig({ css }) {
  return [
    {
      ...OUTSIDE_UI,
      plugins: { "design-system": plugin },
      rules: {
        "design-system/no-style-values": "error",
        "design-system/no-raw-interactive": "error",
        "no-restricted-imports": [
          "error",
          {
            patterns: [
              {
                group: UI_ONLY_IMPORTS,
                message:
                  "Import icons, components and styles through @judokisa/ui (design-system.md §3).",
              },
            ],
          },
        ],
      },
    },
    {
      files: ["apps/**/*.css", "packages/**/*.css"],
      ignores: ["packages/ui/**"],
      plugins: { css, "design-system": plugin },
      language: "css/css",
      rules: { "design-system/no-stylesheet": "error" },
    },
  ];
}
