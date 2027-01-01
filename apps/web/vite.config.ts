import { reactRouter } from "@react-router/dev/vite";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

// Where the local API listens. The dev server proxies /api to it, so the browser
// talks to one origin, as it does behind CloudFront (developer-experience.md §4).
const apiOrigin = process.env["API_ORIGIN"] ?? "http://localhost:3000";

// Our own code and what most pages are built on. Not @scalar/api-reference: only its page has it.
const common =
  /\/(?:apps\/web\/src|packages\/[^/]+\/src|node_modules\/(?:@formatjs|@internationalized|clsx|intl-messageformat|lucide-react|openapi-fetch|react[^/]*|scheduler|use-intl))\//;

export default defineConfig({
  plugins: [tailwindcss(), reactRouter()],
  // Scan all sources at startup. A dependency found only when a page first imports it makes
  // Vite re-bundle and reload, and a page loading just then may never hydrate (#357).
  optimizeDeps: { entries: ["src/**/*.{ts,tsx}", "!src/**/*.test.ts", "!src/routes.ts"] },
  environments: {
    client: {
      build: {
        rolldownOptions: {
          output: {
            // What at least 24 of the pages and later loaded parts use is one file. Without this
            // every page loads about 25 small files more, which delay its style sheet and fonts;
            // with a lower number public pages get code that only forms need (#1065).
            codeSplitting: { groups: [{ name: "shared", test: common, minShareCount: 24 }] },
          },
        },
      },
    },
  },
  server: {
    port: Number(process.env["WEB_PORT"] ?? 5173),
    strictPort: true,
    proxy: {
      // With the slash: /api-docs is a page of the site.
      "/api/": { target: apiOrigin, changeOrigin: false, xfwd: true },
    },
  },
});
