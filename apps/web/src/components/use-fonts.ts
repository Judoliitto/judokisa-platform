import { useEffect } from "react";

// Says only that this browser has loaded the fonts. Read by kept-fonts.js.
const KEY = "judokisa.fonts";

/**
 * Lets the page use its web fonts, 90 to 140 KB, now that it works. They would otherwise share a
 * slow connection with the JavaScript, and the buttons would work later (#1116). Until they
 * arrive, text is in the fallback font, which is scaled to the same measurements (fonts.css).
 */
export function useFonts(): void {
  useEffect(() => {
    const { dataset } = document.documentElement;
    if (dataset["fonts"] !== undefined) return;
    document.fonts.addEventListener("loadingdone", remember, { once: true });
    dataset["fonts"] = "";
  }, []);
}

function remember() {
  try {
    window.localStorage.setItem(KEY, "1");
  } catch {
    // Storage may not be available: the next page then starts in the fallback font too.
  }
}
