// Translations check (operations.md §6, requirements §4.15): every user-visible
// text key has a Finnish and an English text, and every key the code uses exists.
//
// - The Finnish and English catalogues have the same keys, and no text is empty.
// - Both texts of a key use the same {placeholders}.
// - Every literal key passed to t("...") or useTranslations("...") under
//   apps/web/src exists in the catalogues (one namespace per file: the first
//   useTranslations("ns") call; keys built at run time are not checked).
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const SRC = "apps/web/src";
const MESSAGES = `${SRC}/i18n/messages`;

/** Flattens nested messages to "a.b.c" → text. */
function flatten(node, prefix, out, errors, file) {
  for (const [key, value] of Object.entries(node)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === "string") out.set(path, value);
    else if (value && typeof value === "object") flatten(value, path, out, errors, file);
    else errors.push(`${file}: "${path}" is not a text or a group`);
  }
  return out;
}

/** Top-level ICU argument names, e.g. "{count, plural, ...}" → "count". */
function placeholders(text) {
  const names = new Set();
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "{") {
      if (depth === 0) names.add(/^\{\s*([\w]+)/.exec(text.slice(i))?.[1] ?? "?");
      depth++;
    } else if (text[i] === "}") depth--;
  }
  return [...names].sort().join(", ");
}

// A language's texts are in several files, such as fi.json and fi.manage.json (apps/web/src/i18n).
const errors = [];
const flat = {};
for (const locale of ["fi", "en"]) {
  flat[locale] = new Map();
  for (const name of readdirSync(MESSAGES).sort()) {
    if (!name.startsWith(`${locale}.`) || !name.endsWith(".json")) continue;
    const file = join(MESSAGES, name);
    const texts = JSON.parse(readFileSync(file, "utf8"));
    for (const [key, text] of flatten(texts, "", new Map(), errors, file)) {
      if (flat[locale].has(key)) errors.push(`${file}: "${key}" is in another file too`);
      flat[locale].set(key, text);
    }
  }
}

for (const [locale, other] of [
  ["fi", "en"],
  ["en", "fi"],
]) {
  for (const [key, text] of flat[locale]) {
    if (!flat[other].has(key)) errors.push(`"${key}" has a ${locale} text but no ${other} text`);
    if (text.trim() === "") errors.push(`"${key}" has an empty ${locale} text`);
  }
}
for (const [key, fi] of flat.fi) {
  const en = flat.en.get(key);
  if (en !== undefined && placeholders(fi) !== placeholders(en)) {
    errors.push(`"${key}" uses {${placeholders(fi)}} in fi but {${placeholders(en)}} in en`);
  }
}

/** Source files under a directory. */
function* sources(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* sources(path);
    else if (/\.(ts|tsx)$/.test(entry.name) && !/\.d\.ts$/.test(entry.name)) yield path;
  }
}

// Keys in code: useTranslations("ns") binds a namespace; t("key") is relative to it.
const keys = [...flat.fi.keys()];
for (const file of sources(SRC)) {
  const code = readFileSync(file, "utf8");
  const namespace = /useTranslations\(\s*"([^"]+)"\s*\)/.exec(code)?.[1];
  if (namespace && !keys.some((key) => key.startsWith(`${namespace}.`))) {
    errors.push(`${file}: namespace "${namespace}" is not in the catalogues`);
  }
  for (const [, key] of code.matchAll(/\bt(?:\.rich|\.markup|\.has)?\(\s*"([^"]+)"/g)) {
    const full = namespace ? `${namespace}.${key}` : key;
    if (!flat.fi.has(full)) errors.push(`${file}: "${full}" is not in the catalogues`);
  }
}

if (errors.length > 0) {
  console.error(`Translations check failed (operations.md §6):\n- ${errors.join("\n- ")}`);
  process.exit(1);
}
console.log(`Translations check passed: ${flat.fi.size} keys in Finnish and English.`);
