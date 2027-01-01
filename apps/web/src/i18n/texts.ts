// The UI's texts by language and group (text-groups.ts). The server has them all. A browser
// fetches a file when a page first needs it, before it draws that page: entry.client.tsx on
// arrival, and root.tsx's middleware when the page changes. The first render of the browser
// therefore has the same texts as the server's page.
import { LOCALES, localeFromPath, type Locale } from "./locale";
import { textGroups, type TextGroup } from "./text-groups";

type Merge<A, B> = {
  [K in keyof A | keyof B]: K extends keyof A
    ? K extends keyof B
      ? Merge<A[K], B[K]>
      : A[K]
    : K extends keyof B
      ? B[K]
      : never;
};

/** All texts of one language. The Finnish files give the keys. */
export type Messages = Merge<
  Merge<typeof import("./messages/fi.json"), typeof import("./messages/fi.manage.json")>,
  Merge<typeof import("./messages/fi.admin.json"), typeof import("./messages/fi.devUi.json")>
>;

type Texts = Record<string, unknown>;

/** The address of each file, in the assets of the build. */
const urls = import.meta.glob<string>("./messages/*.json", {
  query: "?url&no-inline",
  import: "default",
  eager: true,
});

const fileName = (locale: Locale, group: TextGroup) =>
  `./messages/${locale}${group === "base" ? "" : `.${group}`}.json`;

function merge(into: Texts, from: Texts): Texts {
  const result = { ...into };
  for (const [key, value] of Object.entries(from)) {
    const old = result[key];
    result[key] =
      typeof old === "object" && typeof value === "object"
        ? merge(old as Texts, value as Texts)
        : value;
  }
  return result;
}

const loaded = new Set<string>();
const byLocale: Record<Locale, Texts> = { fi: {}, en: {} };

function add(file: string, texts: Texts): void {
  if (loaded.has(file)) return;
  loaded.add(file);
  const locale = LOCALES.find((each) => file.startsWith(`./messages/${each}.`));
  if (locale) byLocale[locale] = merge(byLocale[locale], texts);
}

if (import.meta.env.SSR) {
  // Only in the server's build: the browser's has no texts in its JavaScript.
  const files = import.meta.glob<Texts>("./messages/*.json", { import: "default" });
  await Promise.all(
    Object.entries(files).map(async ([file, read]) => {
      add(file, await read());
    }),
  );
}

/** The files that the page at an address needs. */
const filesOf = (pathname: string) =>
  textGroups(pathname).map((group) => fileName(localeFromPath(pathname), group));

/** The addresses of those files, for the page's preload links. */
export function textUrls(pathname: string): string[] {
  return filesOf(pathname).flatMap((file) => urls[file] ?? []);
}

/** Fetches what the page at an address needs and the browser doesn't have yet. */
export async function loadTexts(pathname: string): Promise<void> {
  await Promise.all(
    filesOf(pathname)
      .filter((file) => !loaded.has(file))
      .map(async (file) => {
        const response = await fetch(urls[file] ?? file);
        if (!response.ok) throw new Error(`Texts answered ${String(response.status)}`);
        add(file, (await response.json()) as Texts);
      }),
  );
}

/** What is loaded of a language, which covers the pages that have been shown. */
export function messagesFor(locale: Locale): Messages {
  return byLocale[locale] as Messages;
}
