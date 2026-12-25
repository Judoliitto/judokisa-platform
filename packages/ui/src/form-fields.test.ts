import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { assertAccessible, description, h, render, screen, ui, user } from "./test/dom.ts";

const calendarLabels = {
  open: "Avaa kalenteri",
  month: "Kuukausi",
  year: "Vuosi",
  previousMonth: "Edellinen kuukausi",
  nextMonth: "Seuraava kuukausi",
};
const input = (element: HTMLElement) => element as HTMLInputElement;

describe("TextField", () => {
  it("reads the text before and after the value with the field", async () => {
    render(
      h(ui.TextField, {
        label: "Osoite",
        textBefore: "judokisa.fi/kilpailut/",
        textAfter: "min",
        description: "Seuraa nimeä",
      }),
    );
    const field = screen.getByRole("textbox", { name: "Osoite" });
    for (const text of ["judokisa.fi/kilpailut/", "min", "Seuraa nimeä"]) {
      assert.ok(description(field).includes(text), text);
    }
    await assertAccessible();
  });

  it("shows the success mark, and only without an error", () => {
    const props = { label: "Tatami 1", successText: "YouTube" };
    const { rerender } = render(h(ui.TextField, props));
    assert.ok(description(screen.getByRole("textbox")).includes("YouTube"));
    rerender(h(ui.TextField, { ...props, errorMessage: "Virheellinen osoite" }));
    const field = screen.getByRole("textbox");
    assert.equal(screen.queryByText("YouTube"), null);
    assert.equal(field.getAttribute("aria-invalid"), "true");
    assert.equal(description(field), "Virheellinen osoite");
  });

  it("names the field with its flag", () => {
    render(h(ui.TextField, { label: "Katuosoite", flag: "Tarvitaan julkaisuun" }));
    assert.ok(screen.getByRole("textbox", { name: /Katuosoite\s*Tarvitaan julkaisuun/ }));
  });
});

describe("TextArea", () => {
  it("is typed with the keyboard, labelled and marked invalid", async () => {
    render(h(ui.TextArea, { label: "Maksuohjeet", errorMessage: "Liian pitkä" }));
    const field = screen.getByRole("textbox", { name: "Maksuohjeet" });
    const keyboard = user();
    await keyboard.tab();
    await keyboard.keyboard("Tilisiirto{Enter}Viite");
    assert.equal((field as HTMLTextAreaElement).value, "Tilisiirto\nViite");
    assert.equal(field.getAttribute("aria-invalid"), "true");
    assert.equal(description(field), "Liian pitkä");
    await assertAccessible();
  });
});

describe("Checkbox", () => {
  it("toggles with Space and reports the change", async () => {
    const changes: boolean[] = [];
    render(
      h(ui.Checkbox, {
        label: "Pakollinen",
        description: "Vastaus vaaditaan",
        onChange: (selected) => changes.push(selected),
      }),
    );
    const box = screen.getByRole("checkbox", { name: "Pakollinen" });
    const keyboard = user();
    await keyboard.tab();
    await keyboard.keyboard(" ");
    assert.equal(input(box).checked, true);
    await keyboard.keyboard(" ");
    assert.deepEqual(changes, [true, false]);
    assert.equal(description(box), "Vastaus vaaditaan");
    await assertAccessible();
  });

  it("shows its error", async () => {
    render(h(ui.Checkbox, { label: "Ehdot", errorMessage: "Hyväksy ehdot" }));
    const box = screen.getByRole("checkbox", { name: "Ehdot" });
    assert.equal(box.getAttribute("aria-invalid"), "true");
    assert.equal(description(box), "Hyväksy ehdot");
    await assertAccessible();
  });
});

describe("RadioGroup", () => {
  const options = [
    { value: "grid", label: "Ruudukko", description: "Kaikki tatamit näkyvät yhtä aikaa." },
    { value: "single", label: "Yksi kerrallaan" },
  ];

  for (const variant of ["list", "pills", "tiles", "pictures"] as const) {
    it(`${variant}: arrow keys choose, and the group and options are named`, async () => {
      const changes: string[] = [];
      render(
        h(ui.RadioGroup, {
          label: "Asettelu",
          variant,
          options,
          defaultValue: "grid",
          onChange: (value) => changes.push(value),
        }),
      );
      assert.ok(screen.getByRole("radiogroup", { name: "Asettelu" }));
      const grid = screen.getByRole("radio", { name: "Ruudukko" });
      assert.equal(description(grid), "Kaikki tatamit näkyvät yhtä aikaa.");
      const keyboard = user();
      await keyboard.tab();
      await keyboard.keyboard("{ArrowDown}");
      assert.equal(input(screen.getByRole("radio", { name: "Yksi kerrallaan" })).checked, true);
      assert.deepEqual(changes, ["single"]);
      await assertAccessible();
    });
  }

  it("shows its error", () => {
    render(h(ui.RadioGroup, { label: "Sukupuoli", options, errorMessage: "Valitse yksi" }));
    const group = screen.getByRole("radiogroup");
    assert.equal(group.getAttribute("aria-invalid"), "true");
    assert.ok(description(group).includes("Valitse yksi"));
  });
});

describe("Switch", () => {
  it("is a named switch that Space turns, with its description read", async () => {
    const changes: boolean[] = [];
    render(
      h(ui.Switch, {
        label: "Julkinen kilpailijasivu",
        description: "Kun sivu on piilotettu, sitä ei näytetä.",
        defaultSelected: true,
        onChange: (value) => changes.push(value),
      }),
    );
    const control = screen.getByRole("switch", { name: "Julkinen kilpailijasivu" });
    assert.equal(description(control), "Kun sivu on piilotettu, sitä ei näytetä.");
    assert.equal(input(control).checked, true);
    const keyboard = user();
    await keyboard.tab();
    await keyboard.keyboard(" ");
    assert.equal(input(control).checked, false);
    await keyboard.click(screen.getByText("Julkinen kilpailijasivu"));
    assert.deepEqual(changes, [false, true]);
    await assertAccessible();
  });
});

describe("DateTimeField", () => {
  const props = {
    label: "Ilmoittautuminen päättyy",
    dateLabel: "Päivä",
    timeLabel: "Kellonaika",
    dateName: "closesDate",
    timeName: "closesTime",
    timeText: "klo",
    calendarLabels,
    locale: "fi" as const,
    minValue: "2026-01-01",
    maxValue: "2028-12-31",
  };

  it("groups a date and a time, both typed", async () => {
    render(h(ui.DateTimeField, props));
    assert.ok(screen.getByRole("group", { name: "Ilmoittautuminen päättyy" }));
    const date = screen.getByRole("textbox", { name: "Päivä" });
    const time = screen.getByRole("textbox", { name: "Kellonaika" });
    assert.equal(description(time), "klo");
    const keyboard = user();
    await keyboard.tab();
    await keyboard.keyboard("1.3.2027");
    await keyboard.tab(); // the calendar button
    await keyboard.tab();
    await keyboard.keyboard("23.59");
    assert.equal(input(date).value, "1.3.2027");
    assert.equal(input(time).value, "23.59");
    await assertAccessible();
  });

  it("marks both inputs invalid with the one message", async () => {
    render(h(ui.DateTimeField, { ...props, errorMessage: "Liian aikaisin" }));
    for (const name of ["Päivä", "Kellonaika"]) {
      const field = screen.getByRole("textbox", { name });
      assert.equal(field.getAttribute("aria-invalid"), "true", name);
      assert.ok(description(field).includes("Liian aikaisin"), name);
    }
    assert.equal(screen.getAllByText("Liian aikaisin").length, 1);
    await assertAccessible();
  });
});

describe("BilingualField", () => {
  const props = {
    label: "Punnitus",
    finnish: { name: "weighInFi", label: "Suomeksi" },
    english: { name: "weighInEn", label: "Englanniksi" },
    optionalText: "valinnainen",
    missingHint: "Jos tyhjä, näytetään suomeksi",
    isRequired: true,
  };

  for (const multiline of [false, true]) {
    it(`groups the two languages (multiline: ${String(multiline)})`, async () => {
      render(h(ui.BilingualField, { ...props, multiline }));
      assert.ok(screen.getByRole("group", { name: "Punnitus" }));
      const finnish = screen.getByRole("textbox", { name: "Suomeksi" });
      const english = screen.getByRole("textbox", { name: /Englanniksi\s*valinnainen/ });
      assert.equal(finnish.getAttribute("aria-required"), "true");
      assert.equal(finnish.getAttribute("lang"), "fi");
      assert.equal(english.getAttribute("aria-required"), null);
      assert.equal(english.getAttribute("lang"), "en");
      assert.equal(english.getAttribute("placeholder"), "Jos tyhjä, näytetään suomeksi");
      await assertAccessible();
    });
  }

  it("reads the pair's description with both inputs", () => {
    render(h(ui.BilingualField, { ...props, description: "Näkyy kilpailun sivulla." }));
    for (const field of screen.getAllByRole("textbox")) {
      assert.equal(description(field), "Näkyy kilpailun sivulla.");
    }
  });

  it("shows each language's own error", () => {
    render(
      h(ui.BilingualField, {
        ...props,
        finnish: { ...props.finnish, errorMessage: "Pakollinen" },
      }),
    );
    const finnish = screen.getByRole("textbox", { name: "Suomeksi" });
    assert.equal(description(finnish), "Pakollinen");
    assert.equal(
      screen.getByRole("textbox", { name: /Englanniksi/ }).getAttribute("aria-invalid"),
      null,
    );
  });
});
