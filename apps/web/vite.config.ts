import { reactRouter } from "@react-router/dev/vite";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

// Where the local API listens. The dev server proxies /api to it, so the browser
// talks to one origin, as it does behind CloudFront (developer-experience.md §4).
const apiOrigin = process.env["API_ORIGIN"] ?? "http://localhost:3000";

export default defineConfig({
  plugins: [tailwindcss(), reactRouter()],
  server: {
    port: Number(process.env["WEB_PORT"] ?? 5173),
    strictPort: true,
    proxy: {
      "/api": { target: apiOrigin, changeOrigin: false, xfwd: true },
    },
  },
});
