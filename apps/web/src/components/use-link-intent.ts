import { useEffect, useState } from "react";

/** How long a link is reached for before its page is fetched, as React Router's own links wait. */
const DELAY_MS = 100;

/** The address of the page that a link opens in this app, or null. */
function pageOf(link: HTMLAnchorElement): string | null {
  if ((link.target && link.target !== "_self") || link.hasAttribute("download")) return null;
  const url = new URL(link.href);
  if (url.origin !== window.location.origin || url.pathname.startsWith("/api/")) return null;
  const page = url.pathname + url.search;
  return page === window.location.pathname + window.location.search ? null : page;
}

const linkOf = (target: EventTarget | null) =>
  target instanceof Element ? target.closest<HTMLAnchorElement>("a[href]") : null;

/**
 * The page of the link that the reader shows intent to open: a finger or the keyboard focus on
 * it, or the mouse over it. One listener for the whole document, because the links of
 * packages/ui are not React Router's own, which have `prefetch="intent"`. A touch that turns
 * into scrolling is no intent, so a swipe that starts on a link fetches nothing.
 *
 * The intent holds only on the page where it was shown (`locationKey`): a prefetch left in
 * place would ask again for its page from every page that follows.
 */
export function useLinkIntent(locationKey: string): string | null {
  const [intent, setIntent] = useState<{ page: string; from: string } | null>(null);

  useEffect(() => {
    let reached: HTMLAnchorElement | null = null;
    let timer: number | undefined;

    function cancel() {
      window.clearTimeout(timer);
      reached = null;
    }
    function reach(event: Event) {
      const link = linkOf(event.target);
      if (link === reached) return;
      cancel();
      reached = link;
      const next = link && pageOf(link);
      if (next) {
        timer = window.setTimeout(() => {
          setIntent({ page: next, from: locationKey });
        }, DELAY_MS);
      }
    }
    // A finger also leaves the link when it is lifted, which is when the tap happens.
    function leaveByMouse(event: PointerEvent) {
      if (event.pointerType === "mouse" && linkOf(event.relatedTarget) !== reached) cancel();
    }
    function reachByMouse(event: PointerEvent) {
      if (event.pointerType === "mouse") reach(event);
    }

    // The link is being opened, so its page is already fetched. It stays reached: the mouse
    // still moving over it starts no new wait.
    function open() {
      window.clearTimeout(timer);
    }

    const listeners = new AbortController();
    const options = { passive: true, signal: listeners.signal };
    // In the capture phase, as a link may keep its click from bubbling.
    document.addEventListener("click", open, { ...options, capture: true });
    document.addEventListener("touchstart", reach, options);
    document.addEventListener("focusin", reach, options);
    document.addEventListener("pointerover", reachByMouse, options);
    document.addEventListener("pointerout", leaveByMouse, options);
    // The browser took the touch over, to scroll or zoom.
    document.addEventListener("pointercancel", cancel, options);
    document.addEventListener("focusout", cancel, options);
    return () => {
      cancel();
      listeners.abort();
    };
  }, [locationKey]);

  return intent?.from === locationKey ? intent.page : null;
}
