import type { Config } from "@react-router/dev/config";

export default {
  // Source lives in src/, like every other package, so the shipped-code lint
  // rules (eslint.config.js) and the licence check see it.
  appDirectory: "src",
  // Public pages are rendered on the server (ADR-0007).
  ssr: true,
} satisfies Config;
