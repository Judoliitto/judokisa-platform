// What the performance test measures and how (README.md). All data is sample data
// (specs/sample-data.md), and the output names pages and reads only by these IDs.

/**
 * Addresses that have a name. The staging address is public: the deploy's log prints it, and its
 * CloudFront distribution is protected from being replaced (infra/src/website.ts).
 */
export const targets = { staging: "https://d1lhlfy4t2lhxd.cloudfront.net" };

/** A phone on a slow connection (issue #1061). */
export const phone = {
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 3,
  isMobile: true,
  hasTouch: true,
  locale: "fi-FI",
};
export const network = {
  latency: 150,
  downloadThroughput: (1.6 * 1_000_000) / 8,
  uploadThroughput: (0.75 * 1_000_000) / 8,
};
export const cpuSlowdown = 4;

const competition = (slug) => `/kilpailut/${slug}`;
const syysjudo = competition("turun-syysjudo-2026");
const pohjoisen = competition("pohjoisen-judokisat-2027");

export const pages = [
  { id: "calendar", path: "/" },
  { id: "competition", path: competition("tampereen-talvijudo-2026") },
  { id: "competitors", path: `${pohjoisen}/kilpailijat` },
  { id: "results", path: `${syysjudo}/tulokset` },
  { id: "class", path: `${syysjudo}/tulokset/t18-57` },
  { id: "competitor", path: "/kilpailijat/0193a5c0-0000-7000-8000-000000004004" },
  { id: "clubs", path: "/seurat" },
  { id: "search", path: "/haku" },
];

// Links whose target doesn't depend on today's date. `shows` is new content on the next page.
export const taps = [
  {
    id: "calendar-competition",
    from: "/?menneet=1",
    to: syysjudo,
    shows: { selector: "main h1", text: "Turun Syysjudo 2026 (testi: tulokset)" },
  },
  {
    id: "competition-competitors",
    from: pohjoisen,
    to: `${pohjoisen}/kilpailijat`,
    shows: { selector: "main h2", text: "Kilpailijat" },
  },
  {
    id: "results-class",
    from: `${syysjudo}/tulokset?sarja=T18`,
    to: `${syysjudo}/tulokset/t18-57`,
    shows: { selector: "main h1", text: "T18" },
  },
];

// The public API reads behind the pages. `{competitionId}` is Turun Syysjudo 2026's.
export const idFrom = "/api/v1/competitions/turun-syysjudo-2026";
export const reads = [
  { id: "competitions", path: "/api/v1/competitions" },
  { id: "competition", path: "/api/v1/competitions/tampereen-talvijudo-2026" },
  { id: "competitors", path: "/api/v1/competitions/pohjoisen-judokisat-2027/competitors" },
  { id: "results", path: "/api/v1/competitions/{competitionId}/results" },
  { id: "class-results", path: "/api/v1/competitions/{competitionId}/results/t18-57" },
  { id: "competitor", path: "/api/v1/competitors/0193a5c0-0000-7000-8000-000000004004" },
  { id: "clubs", path: "/api/v1/clubs" },
  { id: "competition-search", path: "/api/v1/competitions/search", body: { q: "judo" } },
  { id: "competitor-search", path: "/api/v1/competitors/search", body: { q: "koskinen" } },
];
