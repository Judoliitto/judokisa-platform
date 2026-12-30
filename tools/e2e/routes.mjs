// The public pages that the browser tests visit (README.md). A new public page is added here.
//
// path    address under the local web address
// locale  language of the page; AC-UI-006 checks the Finnish ones
// shows   texts that must be visible, so that an error or empty page doesn't pass
// open    optional: steps after loading, for a view that has no address of its own
/** Searches in Haku: the text is typed, as it is in no address. */
async function search(page, label, text) {
  await page.getByRole("searchbox", { name: label }).fill(text);
  await page.keyboard.press("Enter");
}

export const publicRoutes = [
  { path: "/kirjaudu", locale: "fi", shows: ["Kirjaudu Judokisaan", "Sanna Lehtinen"] },
  { path: "/en/kirjaudu", locale: "en", shows: ["Sign in to Judokisa", "Sanna Lehtinen"] },
  // The first-time profile without a new sign-in: it asks to sign in first (F3).
  {
    path: "/tervetuloa",
    locale: "fi",
    shows: ["Tervetuloa Judokisaan", "Aloita kirjautumalla sisään"],
  },
  { path: "/en/tervetuloa", locale: "en", shows: ["Welcome to Judokisa", "Start by signing in"] },
  // The page of an invitation's link without one: it asks to open the link again.
  { path: "/kutsu", locale: "fi", shows: ["Avaa kutsun linkki uudelleen"] },
  { path: "/en/kutsu", locale: "en", shows: ["Open the invitation link again"] },
  { path: "/syntymaaika", locale: "fi", shows: ["Syntymäaika puuttuu", "Kirjaudu ensin sisään."] },
  { path: "/en/syntymaaika", locale: "en", shows: ["Date of birth missing", "Sign in first."] },
  { path: "/omat/ilmoittautumiset", locale: "fi", shows: ["Kirjaudu ensin sisään."] },
  { path: "/en/omat/ilmoittautumiset", locale: "en", shows: ["Sign in first."] },
  // The administration, to anyone but an Administrator: the ordinary "not found" page.
  { path: "/yllapito", locale: "fi", shows: ["Sivua ei löytynyt"] },
  { path: "/en/yllapito", locale: "en", shows: ["Page not found"] },
  { path: "/yllapito/pyynnot", locale: "fi", shows: ["Sivua ei löytynyt"] },
  { path: "/en/yllapito/pyynnot", locale: "en", shows: ["Page not found"] },
  {
    path: "/yllapito/henkilot/0193a5c0-0000-7000-8000-000000004001",
    locale: "fi",
    shows: ["Sivua ei löytynyt"],
  },
  {
    path: "/en/yllapito/henkilot/0193a5c0-0000-7000-8000-000000004001",
    locale: "en",
    shows: ["Page not found"],
  },
  { path: "/", locale: "fi", shows: ["Judokilpailut", "Tampereen Talvijudo 2026"] },
  { path: "/en", locale: "en", shows: ["Tampereen Talvijudo 2026"] },
  { path: "/?menneet=1", locale: "fi", shows: ["Menneet kilpailut", "Savon Judo 2026"] },
  { path: "/?kuukausi=2027-04", locale: "fi", shows: ["Judon SM-kilpailut 2027"] },
  {
    path: "/kilpailut/lahden-marraskuun-judo-2026/video",
    locale: "fi",
    shows: ["Tatami 1"],
  },
  {
    path: "/en/kilpailut/lahden-marraskuun-judo-2026/video",
    locale: "en",
    shows: ["Tatami 1"],
  },
  // The competition overview in each state (F1; features/competitions.md §5).
  {
    path: "/kilpailut/tampereen-talvijudo-2026",
    locale: "fi",
    shows: ["Ilmoittautuminen on auki", "231 / 250 paikkaa täynnä", "P15 · U15 pojat"],
  },
  {
    path: "/en/kilpailut/tampereen-talvijudo-2026",
    locale: "en",
    shows: ["Registration open until 1.12.2026 at 23:59", "231 / 250 registered", "U15 boys"],
  },
  { path: "/kilpailut/pohjoisen-judokisat-2027", locale: "fi", shows: ["Kilpailu on täynnä"] },
  {
    path: "/kilpailut/judon-sm-kilpailut-2027",
    locale: "fi",
    shows: ["Ilmoittautuminen ei ole vielä auki", "Avautuu 1.2.2027 klo 00.00"],
  },
  { path: "/kilpailut/rovaniemen-joulujudo-2026", locale: "fi", shows: ["Kilpailu on peruttu"] },
  { path: "/kilpailut/savon-judo-2026", locale: "fi", shows: ["Kilpailu on päättynyt"] },
  {
    path: "/kilpailut/lahden-marraskuun-judo-2026",
    locale: "fi",
    shows: ["Ilmoittautuminen on päättynyt"],
  },
  // The Competitors tab (#348, AC-REG-020): with entries, a waiting list, and without any.
  {
    path: "/kilpailut/pohjoisen-judokisat-2027/kilpailijat",
    locale: "fi",
    // The names show as a list on the phone and a table on the web; AC-REG-020 checks them.
    shows: ["180 kilpailijaa", "6 jonossa. Jonossa olevien nimiä ei näytetä."],
  },
  {
    path: "/en/kilpailut/pohjoisen-judokisat-2027/kilpailijat",
    locale: "en",
    shows: ["180 competitors", "6 on the waiting list. Their names are not shown."],
  },
  // Level KV: the country is a column of its own (BR-REG-024).
  {
    path: "/kilpailut/aurajoen-judo-open-2027/kilpailijat",
    locale: "fi",
    shows: ["11 kilpailijaa", "2 jonossa. Jonossa olevien nimiä ei näytetä."],
  },
  {
    path: "/kilpailut/judon-sm-kilpailut-2027/kilpailijat",
    locale: "fi",
    shows: ["Ei vielä kilpailijoita."],
  },
  {
    path: "/en/kilpailut/judon-sm-kilpailut-2027/kilpailijat",
    locale: "en",
    shows: ["No competitors yet."],
  },
  // The registration tab in each state, signed out (F4; features/registration.md §5). The form
  // itself needs a sign-in: registration.test.mjs.
  {
    path: "/kilpailut/tampereen-talvijudo-2026/ilmoittautuminen",
    locale: "fi",
    shows: ["Ilmoittautuaksesi tarvitset Judokisa-tilin.", "Kirjaudu ja ilmoittaudu"],
  },
  {
    path: "/en/kilpailut/tampereen-talvijudo-2026/ilmoittautuminen",
    locale: "en",
    shows: ["Sign in to register"],
  },
  {
    path: "/kilpailut/pohjoisen-judokisat-2027/ilmoittautuminen",
    locale: "fi",
    shows: ["Kilpailu on täynnä", "Kirjaudu ja ilmoittaudu"],
  },
  {
    path: "/kilpailut/judon-sm-kilpailut-2027/ilmoittautuminen",
    locale: "fi",
    shows: ["Ilmoittautuminen avautuu 1.2.2027 klo 00.00."],
  },
  {
    path: "/kilpailut/lahden-marraskuun-judo-2026/ilmoittautuminen",
    locale: "fi",
    shows: ["Ota yhteys järjestäjään."],
  },
  {
    path: "/kilpailut/rovaniemen-joulujudo-2026/ilmoittautuminen",
    locale: "fi",
    shows: ["Peruttuun kilpailuun ei voi ilmoittautua."],
  },
  {
    path: "/kilpailut/savon-judo-2026/ilmoittautuminen",
    locale: "fi",
    shows: ["Kilpailu on päättynyt"],
  },
  // The Tulokset tab (features/results-interface.md §5, AC-RES-001): one category, all, a class
  // that matches no category (AC-RES-017) and a search, which has no address of its own.
  {
    path: "/kilpailut/turun-syysjudo-2026/tulokset",
    locale: "fi",
    shows: ["Mitalitaulukko", "P15 · U15 pojat"],
  },
  {
    path: "/en/kilpailut/turun-syysjudo-2026/tulokset?sarja=T18",
    locale: "en",
    shows: ["Medal table", "Next category: T15"],
  },
  {
    path: "/kilpailut/turun-syysjudo-2026/tulokset?sarja=kaikki",
    locale: "fi",
    shows: ["Muut painoluokat", "P13 avoin"],
  },
  {
    path: "/kilpailut/turun-syysjudo-2026/tulokset",
    locale: "fi",
    shows: ["Kilpailijat (1)", "Oona Pihlajamaa"],
    open: (page) => search(page, "Hae kilpailijaa, seuraa tai painoluokkaa", "Oona Pihlaj"),
  },
  {
    path: "/kilpailut/turun-syysjudo-2026/tulokset",
    locale: "fi",
    shows: ["Kilpailijat (1)", "Ei sijoitusta"],
    open: (page) => search(page, "Hae kilpailijaa, seuraa tai painoluokkaa", "Kaarlo Sammal"),
  },
  // The medal table by club (AC-RES-023).
  {
    path: "/kilpailut/turun-syysjudo-2026/tulokset?nakyma=mitalit",
    locale: "fi",
    shows: ["Mitalitaulukko", "Järjestys: kultamitalit"],
  },
  {
    path: "/en/kilpailut/turun-syysjudo-2026/tulokset?nakyma=mitalit",
    locale: "en",
    shows: ["Medal table", "Ordered by gold medals"],
  },
  // The class page of the demo results (AC-RES-011; features/results-interface.md §5): a
  // knock-out, a pool and two pools. class-results.test.mjs checks them further.
  {
    path: "/kilpailut/turun-syysjudo-2026/tulokset/t18-57",
    locale: "fi",
    shows: ["T18 −57 kg", "Sijoitukset", "Pudotuspelit ja keräily"],
  },
  {
    path: "/en/kilpailut/turun-syysjudo-2026/tulokset/t18-57",
    locale: "en",
    shows: ["T18 −57 kg", "Placements"],
  },
  {
    path: "/kilpailut/turun-syysjudo-2026/tulokset/t15-36",
    locale: "fi",
    shows: ["T15 −36 kg", "Voitosta saadut sijoituspisteet"],
  },
  {
    path: "/kilpailut/turun-syysjudo-2026/tulokset/p11-50",
    locale: "fi",
    shows: ["P11 −50 kg", "Jatko-ottelut", "Pooli B"],
  },
  // Aino Koskinen's public competitor page (AC-REC-001). Her competitions show as a list on the
  // phone and a table on the web; competitor-page.test.mjs checks them.
  {
    path: "/kilpailijat/0193a5c0-0000-7000-8000-000000004004",
    locale: "fi",
    shows: ["Aino Koskinen", "Seinäjoen JS", "Voitot pistein", "Waza-ari"],
  },
  {
    path: "/en/kilpailijat/0193a5c0-0000-7000-8000-000000004004",
    locale: "en",
    shows: ["Aino Koskinen", "Wins by score"],
  },
  // Iida Lehtinen is entered but has no results yet.
  {
    path: "/kilpailijat/0193a5c0-0000-7000-8000-000000004002",
    locale: "fi",
    shows: ["Iida Lehtinen", "Ei vielä tuloksia."],
  },
  { path: "/haku", locale: "fi", shows: ["Hae kilpailijoita nimellä"] },
  // Searches have no address of their own (BR-REC-011).
  {
    path: "/haku",
    locale: "fi",
    shows: ["Aino Koskinen"],
    open: (page) => search(page, "Hae kilpailuja ja kilpailijoita", "koski ai"),
  },
  {
    path: "/haku",
    locale: "fi",
    shows: ["Lahden Marraskuun Judo 2026"],
    open: (page) => search(page, "Hae kilpailuja ja kilpailijoita", "Lahti"),
  },
  {
    path: "/en/haku",
    locale: "en",
    shows: ["Lahden Marraskuun Judo 2026"],
    open: (page) => search(page, "Search competitions and competitors", "Lahti"),
  },
  { path: "/omat", locale: "fi", shows: ["Et ole kirjautunut sisään."] },
  { path: "/en/omat", locale: "en", shows: ["You are not signed in."] },
  { path: "/omat/tiedot", locale: "fi", shows: ["Omat tiedot", "Kirjaudu ensin sisään."] },
  { path: "/en/omat/tiedot", locale: "en", shows: ["My profile", "Sign in first."] },
  { path: "/omat/historia", locale: "fi", shows: ["Kilpailuhistoria", "Kirjaudu ensin sisään."] },
  { path: "/en/omat/historia", locale: "en", shows: ["Competition record", "Sign in first."] },
  {
    path: "/omat/henkilot/0193a5c0-0000-7000-8000-000000004004/historia",
    locale: "fi",
    shows: ["Kilpailuhistoria", "Kirjaudu ensin sisään."],
  },
  { path: "/omat/henkilot", locale: "fi", shows: ["Henkilöt", "Kirjaudu ensin sisään."] },
  { path: "/en/omat/henkilot", locale: "en", shows: ["People", "Sign in first."] },
  { path: "/omat/henkilot/lisaa", locale: "fi", shows: ["Lisää lapsi", "Kirjaudu ensin sisään."] },
  { path: "/en/omat/henkilot/lisaa", locale: "en", shows: ["Add a child", "Sign in first."] },
  {
    path: "/omat/kuka-voi-toimia",
    locale: "fi",
    shows: ["Kuka voi toimia puolestani", "Kirjaudu ensin sisään."],
  },
  {
    path: "/en/omat/kuka-voi-toimia",
    locale: "en",
    shows: ["Who can act for me", "Sign in first."],
  },
  {
    path: "/omat/henkilot/0193a5c0-0000-7000-8000-000000004001/kuka-voi-toimia",
    locale: "fi",
    shows: ["Kirjaudu ensin sisään."],
  },
  { path: "/seurat", locale: "fi", shows: ["Tampereen Judo", "Suomi"] },
  { path: "/seurat?q=Tampere", locale: "fi", shows: ["1 seura", "Tampereen Judo"] },
  { path: "/en/seurat", locale: "en", shows: ["Tampereen Judo", "Finland"] },
  // The API's documentation: the second text is the viewer's, in English on both pages.
  { path: "/api-docs", locale: "fi", shows: ["API-dokumentaatio", "Judokisa API"] },
  { path: "/en/api-docs", locale: "en", shows: ["API documentation", "Judokisa API"] },
];

// Problems that have a bug issue of their own and are left out of AC-UI-006 until it is fixed.
// Each entry is one line as the layout check prints it, with the text size it shows at.
// Remove the entry in the pull request that fixes the bug.
// For example: { issue: 123, text: 200, problem: '<span> "Judokisa" overflows its a' }
export const knownProblems = [];
