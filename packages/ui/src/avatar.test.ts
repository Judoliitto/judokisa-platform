import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { assertAccessible, h, render, screen, ui } from "./test/dom.ts";

const SIZES = { sm: "size-10", md: "size-11", lg: "size-14", xl: "size-18" } as const;
const sizes = Object.keys(SIZES) as (keyof typeof SIZES)[];

describe("Avatar", () => {
  it("shows initials by default, in every size", () => {
    for (const size of sizes) {
      const { container, unmount } = render(h(ui.Avatar, { name: "Aino Koskinen", size }));
      assert.equal(container.textContent, "AK");
      assert.equal(container.querySelector("svg"), null);
      assert.ok(container.firstElementChild?.classList.contains(SIZES[size]));
      unmount();
    }
  });

  it("shows each ready-made avatar in each belt colour and size, without the initials", () => {
    const drawings = new Set<string>();
    for (const name of ui.AVATAR_NAMES) {
      for (const belt of ui.BELT_COLOURS) {
        for (const size of sizes) {
          const { container, unmount } = render(
            h(ui.Avatar, { name: "Aino Koskinen", size, avatar: name, avatarBelt: belt }),
          );
          assert.equal(container.textContent, "");
          assert.ok(container.firstElementChild?.classList.contains(SIZES[size]));
          const svg = container.querySelector("svg");
          assert.ok(svg);
          assert.ok(svg.querySelector(`.fill-belt-${belt}`), `${name} has no ${belt} belt`);
          drawings.add(svg.outerHTML);
          unmount();
        }
      }
    }
    assert.equal(drawings.size, ui.AVATAR_NAMES.length * ui.BELT_COLOURS.length);
  });

  it("takes the API's null: initials without an avatar, a white belt without a belt", () => {
    const none = render(h(ui.Avatar, { name: "Aino Koskinen", avatar: null, avatarBelt: null }));
    assert.equal(none.container.textContent, "AK");
    none.unmount();
    const { container } = render(h(ui.Avatar, { name: "Aino Koskinen", avatar: "bear" }));
    assert.ok(container.querySelector(".fill-belt-white"));
  });

  it("is decorative beside the name, and an image with a label when alone", async () => {
    const avatar = { avatar: "fox", avatarBelt: "green" } as const;
    render(
      h(
        "main",
        null,
        h(ui.Avatar, { name: "Aino Koskinen", ...avatar }),
        h(ui.Avatar, { name: "Iida Lehtinen", ...avatar, label: "Kettu, vihreä vyö" }),
      ),
    );
    assert.equal(screen.getAllByRole("img").length, 1);
    assert.ok(screen.getByRole("img", { name: "Kettu, vihreä vyö" }));
    await assertAccessible();
  });

  it("colours the drawings only with tokens that exist", () => {
    const read = (file: string) => readFileSync(new URL(file, import.meta.url), "utf8");
    const source = read("./AvatarPicture.tsx");
    const tokens = read("./tokens.css");
    assert.doesNotMatch(source, /#[0-9a-f]{3,8}\b|rgba?\(/i);
    const used = [...source.matchAll(/\b(?:fill|stroke)-([a-z][a-z0-9-]*)/g)].map(
      ([, name]) => name,
    );
    assert.ok(used.length > 50);
    for (const name of new Set(used)) {
      if (name !== "none")
        assert.ok(tokens.includes(`--color-${String(name)}:`), `no token ${String(name)}`);
    }
  });
});
