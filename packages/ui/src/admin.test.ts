import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  assertAccessible,
  description,
  h,
  render,
  screen,
  ui,
  user,
  useState,
  waitFor,
  within,
} from "./test/dom.ts";

const links: Parameters<typeof ui.PageShell>[0]["links"] = [
  { label: "Kilpailut", href: "/", section: "competitions", who: "everyone", main: true },
  { label: "Seurat", href: "/seurat", section: "competitions", who: "everyone" },
  { label: "Haku", href: "/haku", section: "search", who: "everyone", main: true },
  { label: "Omat", href: "/omat", section: "personal", who: "everyone", main: true },
  { label: "Ylläpito", href: "/yllapito", section: "admin", who: "administrators" },
];
const labels = {
  menu: "Valikko",
  closeMenu: "Sulje valikko",
  tasks: "Tehtävät",
  language: "Kieli",
  signIn: "Kirjaudu",
  createAccount: "Luo tili",
  signOut: "Kirjaudu ulos",
};

function shell(mayAdminister: boolean | undefined, currentHref = "/yllapito") {
  return h(ui.PageShell, {
    skipLinkLabel: "Siirry sisältöön",
    home: { href: "/", label: "Judokisa, Suomen Judoliitto" },
    navLabel: "Päävalikko",
    links,
    section: "admin",
    currentHref,
    session: {
      state: "signedIn",
      name: "Kaisa Nieminen",
      onSignOut: () => undefined,
      ...(mayAdminister !== undefined && { mayAdminister }),
    },
    labels,
    children: h("h1", null, "Käyttäjät"),
  });
}

/** jsdom applies no styles, so the header's and the bar's navigation are both in the page. */
function navigations() {
  const [header, bar] = screen.getAllByRole("navigation", { name: "Päävalikko" });
  assert.ok(header && bar);
  return { header: within(header), bar: within(bar) };
}

describe("The administration in the navigation", () => {
  it("is the last link of the header and the current one, and not in the bar", async () => {
    render(shell(true));
    const { header, bar } = navigations();
    const names = header.getAllByRole("link").map((link) => link.textContent);
    assert.deepEqual(names, ["Kilpailut", "Seurat", "Omat", "Ylläpito"]);
    assert.equal(
      header.getByRole("link", { name: "Ylläpito" }).getAttribute("aria-current"),
      "page",
    );
    assert.equal(header.getByRole("link", { name: "Omat" }).getAttribute("aria-current"), null);
    assert.equal(bar.getAllByRole("link").length, 3);
    assert.ok(bar.getAllByRole("link").every((link) => !link.hasAttribute("aria-current")));
    await assertAccessible();
  });

  it("stays current on a page below the section's own", () => {
    render(shell(true, "/yllapito/henkilot/1"));
    const tab = navigations().header.getByRole("link", { name: "Ylläpito" });
    assert.equal(tab.getAttribute("aria-current"), "true");
  });

  for (const mayAdminister of [false, undefined]) {
    it(`is nowhere when mayAdminister is ${String(mayAdminister)}`, async () => {
      render(shell(mayAdminister));
      assert.equal(screen.queryByRole("link", { name: "Ylläpito" }), null);
      const [menu] = screen.getAllByRole("button", { name: "Valikko" });
      assert.ok(menu);
      await user().click(menu);
      assert.ok(await screen.findByRole("dialog", { name: "Valikko" }));
      assert.equal(screen.queryByRole("link", { name: "Ylläpito" }), null);
    });
  }

  it("is a group of its own at the top of Valikko", async () => {
    render(shell(true, "/yllapito/henkilot/1"));
    const keyboard = user();
    const opener = screen
      .getAllByRole("button", { name: "Valikko" })
      .find((button) => button.closest("[data-bottom-nav]"));
    assert.ok(opener);
    opener.focus();
    await keyboard.keyboard("{Enter}");
    const dialog = within(await screen.findByRole("dialog", { name: "Valikko" }));
    const [first] = dialog.getAllByRole("list");
    assert.ok(first);
    const rows = within(first).getAllByRole("link");
    assert.deepEqual(
      rows.map((row) => row.textContent),
      ["Ylläpito"],
    );
    assert.equal(rows[0]?.getAttribute("aria-current"), "true");
    await assertAccessible();
    await keyboard.keyboard("{Escape}");
    await waitFor(() => {
      assert.ok(document.activeElement === opener, "focus is back on the button");
    });
  });
});

function Blacklist({ onConfirm }: { onConfirm: (reason: string) => void }) {
  const [isOpen, setOpen] = useState(false);
  return h(
    "div",
    null,
    h(ui.Button, {
      onPress: () => {
        setOpen(true);
      },
      children: "Estä tunnus",
    }),
    h(ui.ConfirmDialog, {
      isOpen,
      onOpenChange: setOpen,
      onConfirm,
      tone: "danger",
      title: "Estetäänkö tunnus?",
      closeLabel: "Sulje",
      cancelLabel: "Peruuta",
      confirmLabel: "Estä",
      reason: {
        label: "Eston syy (pakollinen)",
        hint: "Kirjoita vain tosiasiat.",
        missingText: "Kirjoita eston syy.",
      },
      children: h(ui.DialogSubject, { name: "Tero Määttä", details: "s. 1992 · Oulun JK" }),
    }),
  );
}

describe("ConfirmDialog with a required reason", () => {
  it("says what is missing on the field and moves to it, then confirms with the reason", async () => {
    const given: string[] = [];
    render(h(Blacklist, { onConfirm: (reason) => given.push(reason) }));
    const keyboard = user();
    await keyboard.click(screen.getByRole("button", { name: "Estä tunnus" }));
    const dialog = within(screen.getByRole("alertdialog", { name: "Estetäänkö tunnus?" }));
    const field = dialog.getByRole("textbox", { name: "Eston syy (pakollinen)" });
    assert.equal(field.getAttribute("aria-required"), "true");
    assert.equal(field.getAttribute("aria-invalid"), null);
    const confirm = dialog.getByRole("button", { name: "Estä" });

    await keyboard.type(field, "   ");
    await keyboard.click(confirm);
    await waitFor(() => {
      assert.ok(document.activeElement === field, "focus is on the field");
    });
    assert.equal(field.getAttribute("aria-invalid"), "true");
    assert.match(description(field), /Kirjoita eston syy\./);
    assert.deepEqual(given, []);
    await assertAccessible();

    await keyboard.type(field, "Teki ilmoittautumisia toisten nimissä. ");
    assert.equal(field.getAttribute("aria-invalid"), null);
    await keyboard.click(confirm);
    assert.deepEqual(given, ["Teki ilmoittautumisia toisten nimissä."]);
  });
});

describe("RoleRow", () => {
  it("tells a held role in words, and why a button can't be used", async () => {
    let granted = 0;
    render(
      h(
        "main",
        null,
        h("p", { id: "why" }, "Tunnus ei ole käytössä."),
        h(
          ui.RoleList,
          null,
          h(ui.RoleRow, {
            name: "Pääkäyttäjä",
            description: "Pääsee kaikkeen.",
            granted: "Myönnetty 1.9.2026",
            actionLabel: "Poista",
            actionName: "Poista rooli: Pääkäyttäjä",
            onAction: () => undefined,
            lockedReason: "Et voi poistaa omaa pääkäyttäjän rooliasi.",
          }),
          h(ui.RoleRow, {
            name: "Komissio",
            description: "Luo kilpailuja.",
            actionLabel: "Myönnä",
            actionName: "Myönnä rooli: Komissio",
            onAction: () => (granted += 1),
          }),
          h(ui.RoleRow, {
            name: "Kilpailujen perustaja",
            description: "Luo kilpailuja.",
            actionLabel: "Myönnä",
            actionName: "Myönnä rooli: Kilpailujen perustaja",
            onAction: () => (granted += 1),
            disabledBy: "why",
          }),
        ),
      ),
    );
    assert.ok(screen.getByText("Myönnetty 1.9.2026"));
    const remove = screen.getByRole("button", { name: "Poista rooli: Pääkäyttäjä" });
    assert.ok(remove.hasAttribute("disabled"));
    assert.match(description(remove), /Et voi poistaa omaa/);
    const blocked = screen.getByRole("button", { name: "Myönnä rooli: Kilpailujen perustaja" });
    assert.ok(blocked.hasAttribute("disabled"));
    assert.equal(description(blocked), "Tunnus ei ole käytössä.");
    const keyboard = user();
    await keyboard.tab();
    assert.equal(document.activeElement?.textContent, "Myönnä");
    await keyboard.keyboard("{Enter}");
    assert.equal(granted, 1);
    await assertAccessible();
  });
});

const columns = { time: "Aika", actor: "Kuka", what: "Mitä", before: "Ennen", after: "Jälkeen" };

describe("ChangeHistory", () => {
  it("is a table and the same entries as a list", async () => {
    render(
      h(ui.ChangeHistory, {
        caption: "Muutoshistoria",
        labels: columns,
        emptyText: "Ei muutoksia.",
        entries: [
          { id: "1", time: "22.11.2026 klo 14.06", actor: "Kaisa Nieminen", what: "Avasi sivun" },
          {
            id: "2",
            time: "14.9.2026 klo 10.02",
            actor: "Sanna Lehtinen",
            what: "Etunimi",
            values: { before: "Sana", after: "Sanna" },
          },
        ],
      }),
    );
    const table = screen.getByRole("table", { name: "Muutoshistoria" });
    assert.deepEqual(
      within(table)
        .getAllByRole("columnheader")
        .map((cell) => cell.textContent),
      Object.values(columns),
    );
    assert.ok(within(table).getByRole("rowheader", { name: "Etunimi" }));
    const list = screen.getByRole("list", { name: "Muutoshistoria" });
    const [opened, changed] = within(list).getAllByRole("listitem");
    assert.ok(opened && changed);
    // An event without values has no empty "before" and "after".
    assert.equal(within(opened).queryByText("Ennen"), null);
    assert.ok(within(changed).getByText("Sana"));
    assert.ok(within(changed).getByText("Sanna"));
    await assertAccessible();
  });

  it("says when there is nothing", () => {
    render(
      h(ui.ChangeHistory, {
        caption: "Muutoshistoria",
        labels: columns,
        emptyText: "Ei muutoksia.",
        entries: [],
      }),
    );
    assert.ok(screen.getByText("Ei muutoksia."));
    assert.equal(screen.queryByRole("table"), null);
  });
});

describe("ValueChange", () => {
  it("names both values", async () => {
    render(
      h(ui.ValueChange, {
        before: { label: "Nyt", value: "9.3.2009", detail: "17 vuotta" },
        after: { label: "Uusi", value: "9.3.2008", detail: "18 vuotta" },
      }),
    );
    assert.deepEqual(
      screen.getAllByRole("term").map((term) => term.textContent),
      ["Nyt", "Uusi"],
    );
    await assertAccessible();
  });
});
