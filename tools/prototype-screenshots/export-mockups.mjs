// Bundle the same local fonts and logo used by the editable mockups for offline sharing.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const source = new URL("../../specs/design/", import.meta.url);
const output = new URL("../../artifacts/mockups/", import.meta.url);
mkdirSync(output, { recursive: true });

for (const name of ["competitor-pages", "results", "results-upload"]) {
  const file = `${name}-mockup.html`;
  const html = readFileSync(new URL(file, source), "utf8");
  const bundled = html
    .replace("Fonts and logo from packages/ui.", "Self-contained: fonts and logo are embedded.")
    .replace("Fonts, logo and base styles", "Self-contained: fonts, logo and base styles")
    .replaceAll(
      /\.\.\/\.\.\/packages\/ui\/(?:node_modules\/@fontsource\/barlow(?:-condensed)?\/files\/[\w-]+\.woff2|assets\/brand\/judoliitto-logo-white\.svg)/g,
      (path) => {
        const mime = path.endsWith(".woff2") ? "font/woff2" : "image/svg+xml";
        const data = readFileSync(new URL(path, source)).toString("base64");
        return `data:${mime};base64,${data}`;
      },
    );
  if (bundled.includes("../../packages/ui/")) throw new Error(`Unbundled asset in ${file}`);
  writeFileSync(new URL(file, output), bundled);
}
