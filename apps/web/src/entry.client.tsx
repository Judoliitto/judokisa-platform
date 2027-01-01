// How the browser takes over the server's page: React Router's own default, after the page's
// texts have arrived. Without them the first render would not match the server's.
import { startTransition, StrictMode } from "react";
import { hydrateRoot } from "react-dom/client";
import { HydratedRouter } from "react-router/dom";
import { loadFirstTexts } from "./i18n/first-texts";

await loadFirstTexts(window.location.pathname);

startTransition(() => {
  hydrateRoot(
    document,
    <StrictMode>
      <HydratedRouter />
    </StrictMode>,
  );
});
