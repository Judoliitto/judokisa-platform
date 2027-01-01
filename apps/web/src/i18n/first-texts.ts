// The texts of the page that the browser arrived on. It is not taken over before they are here,
// so a fetch that fails must not be the end of it: the page would look ready and no button would
// work. A failed fetch is tried again, then the whole page once, as a deploy may have removed
// the file that the page names. After that the fetch is tried again until it succeeds. A later
// visit may load the page again.
import { loadTexts } from "./texts";

const RELOADED = "judokisa.reloaded-for-texts";
const LONGEST_WAIT_MS = 30_000;
/**
 * How long the mark means "this page was just reloaded for its texts". A visit that was left
 * before a retry succeeded leaves the mark behind, and it must not stop a later one.
 */
const JUST_RELOADED_MS = 60_000;

/** Loads the page again, unless that was just done for it or can't be remembered. */
function reloadOnce(pathname: string): boolean {
  try {
    const [at, page] = window.sessionStorage.getItem(RELOADED)?.split(" ") ?? [];
    if (page === pathname && Date.now() - Number(at) < JUST_RELOADED_MS) return false;
    window.sessionStorage.setItem(RELOADED, `${String(Date.now())} ${pathname}`);
  } catch {
    // Without the storage a page that keeps failing would be loaded again and again.
    return false;
  }
  window.location.reload();
  return true;
}

function forgetReload(): void {
  try {
    window.sessionStorage.removeItem(RELOADED);
  } catch {
    // Nothing was remembered either.
  }
}

export async function loadFirstTexts(pathname: string): Promise<void> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      await loadTexts(pathname);
      forgetReload();
      return;
    } catch {
      // The new page takes over, so this one waits for it.
      if (attempt === 2 && reloadOnce(pathname)) await new Promise(() => undefined);
      const wait = Math.min(1000 * 2 ** (attempt - 1), LONGEST_WAIT_MS);
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
  }
}
