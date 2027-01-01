import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderToString } from "react-dom/server";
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

const labels = {
  title: "Perutaanko Rovaniemen Joulujudo 2026?",
  closeLabel: "Sulje",
  cancelLabel: "Takaisin",
  confirmLabel: "Peru kilpailu",
};
const name = "Rovaniemen Joulujudo 2026";
const button = (element: HTMLElement) => element as HTMLButtonElement;

/** A page with a button that opens the dialog, as a screen uses it. */
function Page({ onConfirm }: { onConfirm: () => void }) {
  const [isOpen, setOpen] = useState(false);
  return h(
    "div",
    null,
    h(ui.Button, {
      onPress: () => {
        setOpen(true);
      },
      children: "Avaa",
    }),
    h(ui.ConfirmDialog, {
      ...labels,
      isOpen,
      onOpenChange: setOpen,
      onConfirm,
      tone: "danger",
      typed: {
        expected: name,
        label: "Vahvista kirjoittamalla kilpailun nimi",
        hint: `Kirjoita täsmälleen: ${name}`,
        matchText: "Täsmää",
      },
      children: h("p", null, "Peruminen on lopullista."),
    }),
  );
}

describe("ConfirmDialog", () => {
  it("keeps focus inside, closes with Escape and returns focus", async () => {
    render(h(Page, { onConfirm: () => undefined }));
    const keyboard = user();
    await keyboard.tab();
    const opener = screen.getByRole("button", { name: "Avaa" });
    await keyboard.keyboard("{Enter}");
    const dialog = await screen.findByRole("alertdialog", { name: labels.title });
    await waitFor(() => {
      assert.ok(dialog.contains(document.activeElement));
    });
    for (let i = 0; i < 8; i += 1) {
      await keyboard.tab();
      assert.ok(dialog.contains(document.activeElement), `tab ${String(i)}`);
    }
    await assertAccessible();
    await keyboard.keyboard("{Escape}");
    await waitFor(() => {
      assert.ok(screen.queryByRole("alertdialog") === null, "the dialog is closed");
      assert.ok(document.activeElement === opener, "focus is back on the button");
    });
  });

  it("confirms only after the name is typed, and forgets it when closed", async () => {
    let confirmed = 0;
    render(h(Page, { onConfirm: () => (confirmed += 1) }));
    const keyboard = user();
    await keyboard.click(screen.getByRole("button", { name: "Avaa" }));
    await screen.findByRole("alertdialog");
    const confirm = () => button(screen.getByRole("button", { name: labels.confirmLabel }));
    const field = () => screen.getByRole("textbox", { name: /Vahvista/ });

    assert.equal(confirm().disabled, true);
    assert.ok(description(field()).includes(`Kirjoita täsmälleen: ${name}`));
    await keyboard.type(field(), "Rovaniemen");
    assert.equal(confirm().disabled, true);
    await keyboard.type(field(), " Joulujudo 2026");
    assert.equal(confirm().disabled, false);
    assert.ok(description(field()).includes("Täsmää"));
    await keyboard.click(confirm());
    assert.equal(confirmed, 1);

    await keyboard.click(screen.getByRole("button", { name: labels.cancelLabel }));
    await keyboard.click(screen.getByRole("button", { name: "Avaa" }));
    assert.equal((field() as HTMLInputElement).value, "");
    assert.equal(confirm().disabled, true);
  });
});

describe("Button", () => {
  it("is disabled with a reason that describes it", async () => {
    render(h(ui.Button, { disabledReason: "Täydennä puuttuvat kohdat.", children: "Julkaise" }));
    const publish = button(screen.getByRole("button", { name: "Julkaise" }));
    assert.equal(publish.disabled, true);
    assert.equal(description(publish), "Täydennä puuttuvat kohdat.");
    await assertAccessible();
  });
});

describe("Notice", () => {
  for (const tone of ["info", "warning", "error"] as const) {
    it(`compact ${tone} is announced when live`, async () => {
      render(h(ui.Notice, { tone, size: "compact", isLive: true, title: "Otsikko" }));
      const region = screen.getByRole(tone === "error" ? "alert" : "status");
      // The region is in the page before its text, so that the text is announced.
      assert.equal(region.textContent, "");
      await waitFor(() => {
        assert.equal(region.textContent, "Otsikko");
      });
      await assertAccessible();
    });
  }
});

describe("Notice in a server-rendered page", () => {
  it("has its text from the start", () => {
    const html = renderToString(
      h(ui.Notice, { tone: "error", isLive: true, title: "Tallennus ei onnistunut" }),
    );
    assert.match(html, /role="alert".*Tallennus ei onnistunut/);
  });
});

describe("Table", () => {
  it("has a named table with row headers, and the same rows as a list", async () => {
    render(
      h(ui.Table, {
        caption: "Sarjat",
        columns: [
          { key: "code", header: "Koodi", isRowHeader: true },
          { key: "count", header: "Ilm.", align: "end" },
          { key: "actions", header: "Toiminnot", isHeaderHidden: true },
        ],
        rows: [{ id: "1", cells: { code: "T15", count: "18", actions: "Muokkaa" } }],
      }),
    );
    const table = screen.getByRole("table", { name: "Sarjat" });
    assert.ok(within(table).getByRole("rowheader", { name: "T15" }));
    assert.equal(within(table).getAllByRole("columnheader").length, 3);
    const list = screen.getByRole("list", { name: "Sarjat" });
    assert.ok(within(list).getByText("18"));
    await assertAccessible();
  });
});

describe("SectionNav, ReadOnlyField, Avatar", () => {
  it("name their content", async () => {
    render(
      h(
        "main",
        null,
        h(ui.SectionNav, {
          label: "Osiot",
          items: [{ href: "#perustiedot", label: "Perustiedot", marker: "puuttuu" }],
        }),
        h(ui.ReadOnlyField, { label: "Alue", emptyText: "Ei asetettu" }),
        h(ui.ReadOnlyNote, { children: "Vain kilpailunjohtaja voi muuttaa tätä." }),
        h(ui.Avatar, { name: "Leena Virtanen" }),
        h(ui.Avatar, { name: "Heidi Laine", label: "Heidi Laine" }),
      ),
    );
    const nav = screen.getByRole("navigation", { name: "Osiot" });
    assert.ok(within(nav).getByRole("link", { name: /Perustiedot\s*puuttuu/ }));
    assert.ok(screen.getByText("Ei asetettu"));
    assert.equal(screen.getByText("LV").getAttribute("aria-hidden"), "true");
    assert.equal(screen.getByRole("img", { name: "Heidi Laine" }).textContent, "HL");
    await assertAccessible();
  });
});

describe("TabNav", () => {
  it("sticks only in a window at least 30rem high", () => {
    render(h(ui.TabNav, { label: "Kilpailun sivut", items: [{ href: "/a", label: "Video" }] }));
    const classes = screen.getByRole("navigation").className.split(" ");
    assert.ok(classes.includes("tall:sticky"));
    assert.ok(!classes.includes("sticky"));
  });

  it("in the content lines up with it, without the page's side padding", () => {
    const items = [{ href: "/a", label: "Ottelut" }];
    render(h(ui.TabNav, { label: "Historian sivut", items, isInContent: true }));
    assert.doesNotMatch(screen.getByRole("list").className, /px-|max-w-page/);
  });

  it("is a navigation of links in both overflow modes", async () => {
    for (const overflow of ["wrap", "scroll"] as const) {
      const { unmount } = render(
        h(ui.TabNav, {
          label: "Kilpailun hallinta",
          overflow,
          items: [
            { href: "/a", label: "Asetukset", current: true },
            { href: "/b", label: "Video" },
          ],
        }),
      );
      const current = screen.getByRole("link", { name: "Asetukset" });
      assert.equal(current.getAttribute("aria-current"), "page");
      const keyboard = user();
      await keyboard.tab();
      await keyboard.tab();
      assert.ok(document.activeElement === screen.getByRole("link", { name: "Video" }));
      await assertAccessible();
      unmount();
    }
  });
});
