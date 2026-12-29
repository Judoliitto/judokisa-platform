import { useEffect, useRef } from "react";
import { createApiReference } from "@scalar/api-reference";
import styles from "@scalar/api-reference/style.css?url";
import { viewerConfiguration, type ApiDescription } from "../lib/api-viewer";

/**
 * The viewer's "More Information" buttons have `role="none"`, which hides from screen readers that
 * they are buttons (BR-API-037). Scalar 1.89 has no setting for it.
 */
function restoreButtonRoles(box: Element) {
  for (const button of box.querySelectorAll('button[role="none"]')) button.removeAttribute("role");
}

/**
 * The ready-made viewer of the API's description, Scalar (design-system.md §5.4). It is large, so
 * only the documentation page loads this module, and only in the browser (BR-API-036).
 */
export default function ApiViewer({ description }: { description: ApiDescription }) {
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const parent = box.current;
    if (!parent) return;
    // Its styles also reach the rest of the page, so they leave with it.
    const sheet = document.createElement("link");
    sheet.rel = "stylesheet";
    sheet.href = styles;
    // Before the site's own styles, which win where both say something.
    document.head.prepend(sheet);
    // An element of its own for each viewer: Vue owns what is in it, React nothing.
    const host = document.createElement("div");
    parent.append(host);
    const observer = new MutationObserver(() => {
      restoreButtonRoles(host);
    });
    observer.observe(host, { childList: true, subtree: true });
    const viewer = createApiReference(
      host,
      viewerConfiguration(description, window.location.origin),
    );
    return () => {
      observer.disconnect();
      viewer.destroy();
      host.remove();
      sheet.remove();
      // It marks the whole page as light, and leaves the mark behind.
      document.body.classList.remove("light-mode");
    };
  }, [description]);

  // The viewer's texts and the description are in English in both languages (BR-API-037).
  // `data-third-party` leaves its texts out of the label check (tools/e2e/checks.mjs).
  return <div ref={box} lang="en" data-third-party="" />;
}
