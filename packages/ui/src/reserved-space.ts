import { useEffect, type RefObject } from "react";

/** Keeps room for the highest bar that sticks: a page may show two while it changes steps. */
function reserveSpace() {
  const heights = Array.from(document.querySelectorAll<HTMLElement>("[data-action-bar]"))
    .filter((bar) => getComputedStyle(bar).position === "sticky")
    .map((bar) => bar.offsetHeight);
  document.documentElement.style.scrollPaddingBottom =
    heights.length > 0 ? `${String(Math.max(...heights))}px` : "";
}

/**
 * While a bar marked `data-action-bar` sticks to the bottom, what takes focus scrolls clear of it
 * (WCAG 2.4.11). Its height varies: its contents wrap with long texts and large text.
 */
export function useReservedSpace(ref: RefObject<HTMLElement | null>, isShown: boolean) {
  useEffect(() => {
    const bar = ref.current;
    if (!isShown || !bar) return;
    reserveSpace();
    window.addEventListener("resize", reserveSpace);
    const observer =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(reserveSpace);
    observer?.observe(bar);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", reserveSpace);
      reserveSpace();
    };
  }, [ref, isShown]);
}
