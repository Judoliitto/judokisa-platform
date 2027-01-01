/* global document, localStorage -- a script of its own in the browser */
// Runs before the page is first drawn. A browser that has loaded the fonts on an earlier visit
// (components/use-fonts.ts) has them in its cache, and can use them at once.
try {
  if (localStorage.getItem("judokisa.fonts")) document.documentElement.dataset.fonts = "";
} catch {
  // Storage may not be available: the fonts then come once the page works, as on a first visit.
}
