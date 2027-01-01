import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { renderToString } from "react-dom/server";
import type { PageShellProps } from "./PageShell.tsx";
import type { NavigationLink, NavigationSession } from "./navigation.ts";
import { act, assertAccessible, h, render, screen, ui, user, waitFor, within } from "./test/dom.ts";

const link = (
  label: string,
  href: string,
  section: NavigationLink["section"],
  extra: Partial<NavigationLink> = {},
): NavigationLink => ({ label, href, section, who: "everyone", ...extra });

const links: NavigationLink[] = [
  link("Kilpailut", "/", "competitions", { main: true }),
  link("Seurat", "/seurat", "competitions"),
  link("Materiaalit", "/materiaalit", "competitions"),
  link("Omat", "/omat", "personal", { main: true }),
  link("Ilmoittautumiset", "/omat/ilmoittautumiset", "personal", { who: "signedIn" }),
  link("Omat tiedot", "/omat/tiedot", "personal", { who: "signedIn" }),
  link("Kaikki tehtävät", "/hallinta/kilpailut", "tasks", { who: "signedIn" }),
  link("Haku", "/haku", "search", { main: true }),
];

const signedOut: NavigationSession = {
  state: "signedOut",
  signInHref: "/kirjaudu",
  createAccountHref: "/tervetuloa",
};
let signOuts = 0;
const signedIn: NavigationSession = {
  state: "signedIn",
  name: "Sanna Lehtinen",
  role: "Kilpailunjohtaja",
  tasks: [{ label: "Lahden Marraskuun Judo 2026", href: "/h/lahti", detail: "Kilpailunjohtaja" }],
  onSignOut: () => {
    signOuts += 1;
  },
};

type Extra = {
  session?: NavigationSession;
  section?: "competitions" | "search" | "personal";
  currentHref?: string;
  bottomNav?: boolean;
  siteNotice?: { title: string; text: string };
  back?: { href: string; label: string; arrowLabel: string; arrowOnly?: boolean };
};

const props = (extra: Extra = {}): PageShellProps => ({
  skipLinkLabel: "Siirry sisältöön",
  home: { href: "/", label: "Judokisa – Suomen Judoliitto, etusivu" },
  navLabel: "Päävalikko",
  links,
  section: "competitions",
  currentHref: "/",
  session: signedOut,
  language: {
    current: { lang: "fi", label: "Suomi" },
    other: { lang: "en", label: "English", short: "EN", switchLabel: "In English", href: "/en" },
  },
  labels: {
    menu: "Valikko",
    closeMenu: "Sulje valikko",
    tasks: "Tehtävät",
    language: "Kieli",
    signIn: "Kirjaudu",
    createAccount: "Luo tili",
    signOut: "Kirjaudu ulos",
  },
  ...extra,
  children: h("h1", null, "Sivu"),
});

const shell = (extra: Extra = {}) => h(ui.PageShell, props(extra));

// jsdom lays nothing out, so which of these CSS shows is told by their classes; the variant
// itself is checked against tokens.css below.
const bar = () => document.querySelector<HTMLElement>("nav[data-bottom-nav]");
const header = () => within(screen.getByRole("banner"));
const headerValikko = () => header().getByRole("button", { name: "Valikko" });
const classes = (element: Element) => element.className.split(/\s+/);
const names = (container: HTMLElement) =>
  within(container)
    .getAllByRole("link")
    .map((element) => element.textContent);
const current = (container: HTMLElement) =>
  within(container)
    .queryAllByRole("link")
    .filter((element) => element.hasAttribute("aria-current"))
    .map((element) => `${element.textContent}:${element.getAttribute("aria-current") ?? ""}`);

describe("the notice of a test site", () => {
  it("is a labelled landmark before the header, after the skip link", async () => {
    const siteNotice = { title: "Testisivusto.", text: "Tiedot ovat keksittyjä." };
    render(shell({ siteNotice }));
    const notice = screen.getByRole("complementary", { name: "Testisivusto." });
    assert.equal(notice.textContent, "Testisivusto. Tiedot ovat keksittyjä.");
    assert.equal(notice.nextElementSibling, screen.getByRole("banner"));
    assert.equal(notice.previousElementSibling?.textContent, "Siirry sisältöön");
    await assertAccessible();
  });

  it("is absent without the prop", () => {
    render(shell());
    assert.equal(screen.queryByRole("complementary"), null);
  });
});

describe("the bottom bar (BR-UI-011, BR-UI-012, BR-UI-013)", () => {
  it("is a nav landmark with Kilpailut, Haku, Omat and Valikko, signed in or out", () => {
    for (const session of [signedOut, signedIn]) {
      const { unmount } = render(shell({ session }));
      const nav = bar();
      assert.ok(nav);
      assert.equal(nav.getAttribute("aria-label"), "Päävalikko");
      assert.deepEqual(names(nav), ["Kilpailut", "Omat", "Haku"].sort(byBarOrder));
      assert.ok(within(nav).getByRole("button", { name: "Valikko" }));
      unmount();
    }
  });

  it("marks the page's section with aria-current=page", () => {
    render(shell({ section: "personal", currentHref: "/h/lahti", session: signedIn }));
    const nav = bar();
    assert.ok(nav);
    assert.deepEqual(current(nav), ["Omat:page"]);
  });

  it("drops aria-current from the section's link while Valikko is open (Q110)", async () => {
    render(shell({ section: "personal", currentHref: "/h/lahti", session: signedIn }));
    const nav = bar();
    assert.ok(nav);
    await user().click(within(nav).getByRole("button", { name: "Valikko" }));
    // The modal makes the bar inert, so it is read from the DOM, not by role.
    assert.equal(nav.querySelectorAll("a[aria-current]").length, 0);
  });

  it("steps aside below a height of 30rem and on the web, and the header gets Valikko", () => {
    render(shell());
    const nav = bar();
    assert.ok(nav);
    assert.ok(classes(nav).includes("short:hidden"));
    assert.ok(classes(nav).includes("lg:hidden"));
    assert.ok(classes(headerValikko()).includes("hidden"));
    assert.ok(classes(headerValikko()).includes("max-lg:short:inline-flex"));
    const tokens = readFileSync(new URL("tokens.css", import.meta.url), "utf8");
    assert.match(tokens, /@custom-variant short \(@media \(height < 30rem\)\);/);
  });

  it("is left out with bottomNav={false}, and the header then has the Valikko button", () => {
    render(shell({ bottomNav: false }));
    assert.ok(bar() === null);
    assert.ok(!classes(headerValikko()).includes("hidden"));
    assert.ok(classes(headerValikko()).includes("inline-flex"));
    assert.ok(classes(headerValikko()).includes("lg:hidden"));
  });

  it("is in the server's page, the same for every visitor", () => {
    const html = renderToString(shell());
    assert.match(html, /<nav[^>]*data-bottom-nav/);
  });
});

/** Kilpailut, Haku, Omat: the order of the bar, given by the list's order. */
function byBarOrder(a: string, b: string) {
  const order = links.filter((item) => item.main).map((item) => item.label);
  return order.indexOf(a) - order.indexOf(b);
}

describe("Valikko (BR-UI-013)", () => {
  async function open() {
    const keyboard = user();
    const button = within(bar() ?? document.body).getByRole("button", { name: "Valikko" });
    act(() => {
      button.focus();
    });
    await keyboard.keyboard("{Enter}");
    return { keyboard, button, dialog: await screen.findByRole("dialog", { name: "Valikko" }) };
  }

  it("keeps focus inside, closes with Escape and returns focus to its button", async () => {
    render(shell({ session: signedIn }));
    const { keyboard, button, dialog } = await open();
    assert.equal(button.getAttribute("aria-expanded"), "true");
    await waitFor(() => {
      assert.ok(dialog.contains(document.activeElement));
    });
    for (let i = 0; i < 15; i += 1) {
      await keyboard.tab();
      assert.ok(dialog.contains(document.activeElement), `tab ${String(i)}`);
    }
    await assertAccessible();
    await keyboard.keyboard("{Escape}");
    await waitFor(() => {
      assert.ok(screen.queryByRole("dialog") === null, "Valikko is closed");
      assert.ok(document.activeElement === button, "focus is back on the button");
    });
  });

  it("lists public links, personal links and tasks, the language and sign-out", async () => {
    render(shell({ session: signedIn, currentHref: "/seurat" }));
    const { dialog } = await open();
    assert.deepEqual(names(dialog), [
      "Seurat",
      "Materiaalit",
      "Ilmoittautumiset",
      "Omat tiedot",
      "Lahden Marraskuun Judo 2026Kilpailunjohtaja",
      "Kaikki tehtävät",
      "English",
    ]);
    assert.ok(within(dialog).getByRole("list", { name: "Sanna Lehtinen" }));
    assert.ok(within(dialog).getByRole("list", { name: "Tehtävät" }));
    assert.ok(within(dialog).getByRole("group", { name: "Kieli" }));
    assert.deepEqual(current(dialog), ["Seurat:page"]);
    const before = signOuts;
    await user().click(within(dialog).getByRole("button", { name: "Kirjaudu ulos" }));
    assert.equal(signOuts, before + 1);
  });

  it("signed out offers sign-in and a new account, and no personal links", async () => {
    render(shell());
    const { dialog } = await open();
    assert.deepEqual(names(dialog), ["Seurat", "Materiaalit", "English", "Kirjaudu", "Luo tili"]);
  });

  const openFromHeader = async () => {
    const keyboard = user();
    act(() => {
      headerValikko().focus();
    });
    await keyboard.keyboard("{Enter}");
    return screen.findByRole("dialog", { name: "Valikko" });
  };

  it("BR-UI-011: opened from the header also lists the bar's links, as the bar is hidden", async () => {
    render(shell({ bottomNav: false }));
    const dialog = await openFromHeader();
    assert.deepEqual(names(dialog).slice(0, 5), [
      "Kilpailut",
      "Omat",
      "Haku",
      "Seurat",
      "Materiaalit",
    ]);
  });

  it("BR-UI-011: opened from the header, signed in, lists Omat with the personal links", async () => {
    render(shell({ session: signedIn, bottomNav: false }));
    const dialog = await openFromHeader();
    assert.deepEqual(names(dialog).slice(0, 7), [
      "Kilpailut",
      "Haku",
      "Seurat",
      "Materiaalit",
      "Omat",
      "Ilmoittautumiset",
      "Omat tiedot",
    ]);
  });

  it("shows Tehtävät with its link alone to someone with no task ahead", async () => {
    render(shell({ session: { ...signedIn, tasks: [] } }));
    const { dialog } = await open();
    const tasks = within(dialog).getByRole("list", { name: "Tehtävät" });
    assert.deepEqual(names(tasks), ["Kaikki tehtävät"]);
  });

  it("leaves Tehtävät out without tasks and a link to them all", async () => {
    render(
      h(ui.PageShell, {
        ...props({ session: { ...signedIn, tasks: [] } }),
        links: links.filter((link) => link.section !== "tasks"),
      }),
    );
    const { dialog } = await open();
    assert.ok(within(dialog).queryByRole("list", { name: "Tehtävät" }) === null);
  });

  it("navigates and closes when a link is followed", async () => {
    const visited: string[] = [];
    render(
      h(ui.RouterProvider, {
        navigate: (path: string) => void visited.push(path),
        children: shell(),
      }),
    );
    const { keyboard, dialog } = await open();
    await keyboard.click(within(dialog).getByRole("link", { name: "Seurat" }));
    assert.deepEqual(visited, ["/seurat"]);
    await waitFor(() => {
      assert.ok(screen.queryByRole("dialog") === null);
    });
  });
});

describe("the web header (BR-UI-012)", () => {
  const webNav = () => header().getByRole("navigation", { name: "Päävalikko" });

  it("has the same links for every visitor, then Haku and the language", () => {
    for (const session of [signedOut, signedIn]) {
      const { unmount } = render(shell({ session }));
      assert.deepEqual(names(webNav()), ["Kilpailut", "Seurat", "Materiaalit", "Omat"]);
      assert.ok(header().getByRole("link", { name: "Haku" }));
      assert.ok(header().getByRole("link", { name: /^EN\s*– In English$/ }));
      unmount();
    }
  });

  it("marks the page itself, or its section's page from below", () => {
    const { rerender } = render(shell({ currentHref: "/seurat" }));
    assert.deepEqual(current(webNav()), ["Seurat:page"]);
    rerender(shell({ currentHref: "/kilpailut/tampereen-talvijudo-2026" }));
    assert.deepEqual(current(webNav()), ["Kilpailut:true"]);
    rerender(shell({ section: "search", currentHref: "/haku" }));
    assert.deepEqual(current(webNav()), []);
    assert.equal(header().getByRole("link", { name: "Haku" }).getAttribute("aria-current"), "page");
  });

  it("BR-UI-014: has Back in the header and above the title", () => {
    const back = { href: "/omat", label: "Omat", arrowLabel: "Takaisin: Omat" };
    render(shell({ back }));
    const arrow = header().getByRole("link", { name: "Takaisin: Omat" });
    assert.equal(arrow.getAttribute("href"), "/omat");
    const above = within(screen.getByRole("main")).getByRole("link", { name: "Omat" });
    assert.equal(above.getAttribute("href"), "/omat");
  });

  it("BR-UI-014: draws no second link where the page has its own", () => {
    render(shell({ back: { href: "/", label: "Omat", arrowLabel: "Takaisin", arrowOnly: true } }));
    assert.ok(header().getByRole("link", { name: "Takaisin" }));
    assert.ok(within(screen.getByRole("main")).queryByRole("link") === null);
  });

  it("offers Kirjaudu when signed out, and no menu", () => {
    render(shell());
    assert.equal(
      header().getByRole("link", { name: "Kirjaudu" }).getAttribute("href"),
      "/kirjaudu",
    );
    assert.ok(header().queryByRole("button", { name: /Sanna/ }) === null);
  });

  it("opens the account menu by keyboard, and Escape returns focus to its button", async () => {
    render(
      shell({
        session: signedIn,
        section: "personal",
        currentHref: "/omat/ilmoittautumiset",
      }),
    );
    const keyboard = user();
    const button = await header().findByRole("button", { name: "Sanna Lehtinen" });
    act(() => {
      button.focus();
    });
    await keyboard.keyboard("{Enter}");
    const menu = screen.getByRole("menu");
    const items = within(menu).getAllByRole("menuitem");
    assert.deepEqual(
      items.map((item) => item.textContent),
      [
        "Ilmoittautumiset",
        "Omat tiedot",
        "Lahden Marraskuun Judo 2026Kilpailunjohtaja",
        "Kaikki tehtävät",
        "Kirjaudu ulos",
      ],
    );
    const [first, second] = items;
    assert.ok(first && second);
    assert.equal(first.getAttribute("href"), "/omat/ilmoittautumiset");
    assert.equal(first.getAttribute("aria-current"), "page");
    await waitFor(() => {
      assert.ok(document.activeElement === first, "focus is on the first item");
    });
    await keyboard.keyboard("{ArrowDown}");
    assert.ok(document.activeElement === second);
    await assertAccessible();
    await keyboard.keyboard("{Escape}");
    await waitFor(() => {
      assert.ok(screen.queryByRole("menu") === null, "the menu is closed");
      assert.ok(document.activeElement === button, "focus is back on the button");
    });
  });

  it("signs out from the menu", async () => {
    render(shell({ session: signedIn }));
    const keyboard = user();
    await keyboard.click(await header().findByRole("button", { name: "Sanna Lehtinen" }));
    const before = signOuts;
    await keyboard.click(screen.getByRole("menuitem", { name: "Kirjaudu ulos" }));
    assert.equal(signOuts, before + 1);
  });
});
