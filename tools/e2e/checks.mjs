// The two browser checks of design-system.md §8, used by pages.test.mjs and tried against
// broken pages in checks.test.mjs.
/* global document, getComputedStyle, Node, NodeFilter, window */

/** Schemes that never leave the browser. */
const local = new Set(["data:", "blob:", "about:"]);

/**
 * AC-UI-004: records, and blocks, everything a page asks of another origin than `origin`.
 * Call before the page loads anything; returns the list that fills up.
 */
export async function watchRequests(context, origin) {
  const { protocol, host } = new URL(origin);
  const foreign = [];
  const isForeign = (url) => {
    const target = new URL(url);
    if (local.has(target.protocol)) return false;
    // The development server's hot-reload socket is ws: on the same host.
    const same = { "ws:": "http:", "wss:": "https:" }[target.protocol] ?? target.protocol;
    return same !== protocol || target.host !== host;
  };
  await context.route(
    (url) => isForeign(url.href),
    (route) => route.abort(),
  );
  context.on("request", (request) => {
    if (isForeign(request.url())) foreign.push(request.url());
  });
  context.on("page", (page) => {
    page.on("websocket", (socket) => {
      if (isForeign(socket.url())) foreign.push(socket.url());
    });
  });
  return foreign;
}

/** Connection hints to other origins: they open a connection without making a request. */
export async function foreignHints(page) {
  return page.evaluate(() =>
    [...document.querySelectorAll("link[rel~=preconnect], link[rel~=dns-prefetch]")]
      .filter((link) => new URL(link.href).origin !== window.location.origin)
      .map((link) => link.href),
  );
}

/** Scrolls through the page, so that lazily loaded images and frames are asked for. */
export async function scrollThrough(page) {
  await page.evaluate(async () => {
    const step = window.innerHeight;
    for (let y = 0; y < document.body.scrollHeight; y += step) {
      window.scrollTo(0, y);
      await new Promise((resolve) => window.requestAnimationFrame(resolve));
    }
    window.scrollTo(0, 0);
  });
  await page.waitForLoadState("networkidle");
}

/** Waits for the web fonts, which one of our own pages asks for only once it works (#1116). */
export async function fontsReady(page) {
  await page.waitForFunction(
    () =>
      document.documentElement.dataset.fonts !== undefined ||
      !document.querySelector('script[src*="kept-fonts"]'),
  );
  await page.evaluate(() => document.fonts.ready);
}

/**
 * AC-UI-006, BR-UI-008: what is clipped, overflows or overlaps on the page as it is now.
 * Returns one line per problem; an empty list means everything fits.
 */
export async function layoutProblems(page) {
  await fontsReady(page);
  return page.evaluate(() => {
    const problems = new Set();
    const width = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth > width + 1) {
      problems.add(
        `the page scrolls sideways: ${String(document.documentElement.scrollWidth)} px in ${String(width)} px`,
      );
    }
    for (const list of document.querySelectorAll("[role=tablist]")) {
      if (list.scrollWidth > list.clientWidth + 1) problems.add("the tabs don't fit their row");
    }

    const name = (element, text) =>
      `<${element.tagName.toLowerCase()}> "${text.trim().replace(/\s+/g, " ").slice(0, 60)}"`;
    /** Text for screen readers only is clipped away whole, or left in a box of at most 1 px. */
    const screenReaderOnly = (element) => {
      for (let el = element; el && el !== document.body; el = el.parentElement) {
        const box = el.getBoundingClientRect();
        const style = getComputedStyle(el);
        if (style.clipPath === "inset(50%)") return true;
        if (box.width <= 1 && box.height <= 1 && style.overflow === "hidden") return true;
      }
      return false;
    };

    const lines = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const element = node.parentElement;
      const text = node.textContent ?? "";
      if (!text.trim() || node.nodeType !== Node.TEXT_NODE) continue;
      if (element.closest("script, style, noscript")) continue;
      // Texts of a ready-made viewer, which shortens some on purpose (design-system.md §5.4).
      if (element.closest("[data-third-party]")) continue;
      if (!element.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
      if (screenReaderOnly(element)) continue;

      const range = document.createRange();
      range.selectNodeContents(node);
      const control = element.closest("button, a[href], [role=tab], h1, h2, h3, h4, h5, h6");
      for (const rect of range.getClientRects()) {
        if (rect.width < 1) continue;
        lines.push({ element, text, rect });
        if (rect.left < -1 || rect.right > width + 1)
          problems.add(`${name(element, text)} reaches outside the page`);
        if (control) {
          const box = control.getBoundingClientRect();
          if (rect.left < box.left - 1 || rect.right > box.right + 1)
            problems.add(`${name(element, text)} overflows its ${control.tagName.toLowerCase()}`);
        }
        for (let el = element; el && el !== document.body; el = el.parentElement) {
          const style = getComputedStyle(el);
          const box = el.getBoundingClientRect();
          const clips = (value) => value === "hidden" || value === "clip";
          if (clips(style.overflowX) && (rect.left < box.left - 1 || rect.right > box.right + 1))
            problems.add(`${name(element, text)} is cut off at the side`);
          // A tight line height leaves part of the font's box outside, without cutting letters.
          const slack = rect.height * 0.2;
          if (
            clips(style.overflowY) &&
            (rect.top < box.top - slack || rect.bottom > box.bottom + slack)
          )
            problems.add(`${name(element, text)} is cut off at the top or bottom`);
        }
      }
    }

    const floatingBars = [
      ...document.querySelectorAll("[data-bottom-nav], [data-action-bar], [data-tab-nav]"),
    ].filter((bar) => ["fixed", "sticky"].includes(getComputedStyle(bar).position));
    const barOf = (element) => floatingBars.find((bar) => bar.contains(element));
    for (const [index, a] of lines.entries()) {
      for (const b of lines.slice(index + 1)) {
        if (a.element === b.element) continue;
        // The page scrolls behind sticky tabs, the bottom navigation or the task’s own actions.
        if (barOf(a.element) !== barOf(b.element)) continue;
        const x = Math.min(a.rect.right, b.rect.right) - Math.max(a.rect.left, b.rect.left);
        const y = Math.min(a.rect.bottom, b.rect.bottom) - Math.max(a.rect.top, b.rect.top);
        if (x > 1 && y > 0.3 * Math.min(a.rect.height, b.rect.height))
          problems.add(`${name(a.element, a.text)} overlaps ${name(b.element, b.text)}`);
      }
    }
    return [...problems];
  });
}

/** Sets the browser's text size setting to a percentage of the usual 16 px. */
export async function setTextSize(page, percent) {
  const session = await page.context().newCDPSession(page);
  const standard = Math.round((16 * percent) / 100);
  await session.send("Page.enable");
  await session.send("Page.setFontSizes", { fontSizes: { standard } });
}
