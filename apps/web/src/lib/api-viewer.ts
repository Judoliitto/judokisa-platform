import type { createApiReference } from "@scalar/api-reference";
import { API_BASE_PATH } from "@judokisa/api-client";

// How the API documentation page sets up its ready-made viewer, Scalar
// (features/open-api.md BR-API-033 to BR-API-037, design-system.md §5.4).

type ViewerConfiguration = Parameters<typeof createApiReference>[1];

/** The API's description, as `getApiDescription` answers it. */
export type ApiDescription = Record<string, unknown>;

/**
 * The viewer's own CSS variables, set from the design system's tokens. Its default grey, blue and
 * green texts have too little contrast (BR-API-037).
 */
const THEME = `
.light-mode, .scalar-app {
  --scalar-font: var(--font-body);
  --scalar-color-1: var(--color-ink);
  --scalar-color-2: var(--color-muted);
  --scalar-color-3: var(--color-muted);
  --scalar-color-accent: var(--color-navy-600);
  --scalar-link-color: var(--color-navy-600);
  --scalar-background-1: var(--color-bg);
  --scalar-background-2: var(--color-surface);
  --scalar-background-3: var(--color-neutral-bg);
  --scalar-background-accent: var(--color-sky-50);
  --scalar-border-color: var(--color-line);
  --scalar-color-green: var(--color-success-fg);
  --scalar-color-red: var(--color-error-fg);
  --scalar-color-yellow: var(--color-warning-fg);
  --scalar-color-orange: var(--color-warning-fg);
  --scalar-color-blue: var(--color-navy-600);
  --scalar-color-purple: var(--color-judogi-blue);
  --scalar-button-1: var(--color-navy-600);
  --scalar-button-1-hover: var(--color-navy-800);
  --scalar-button-1-color: var(--color-on-navy);
}
`;

export function viewerConfiguration(
  description: ApiDescription,
  origin: string,
): ViewerConfiguration {
  return {
    // Requests go only to this environment's API, whatever the description names (BR-API-034).
    content: { ...description, servers: [{ url: origin + API_BASE_PATH }] },
    // Nothing leaves for the viewer's maker (BR-API-033).
    telemetry: false,
    agent: { disabled: true },
    mcp: { disabled: true },
    showDeveloperTools: "never",
    hideClientButton: true,
    // A typed key is only in the page's memory (BR-API-035).
    persistAuth: false,
    // Without {{variables}}, which nobody has here, the request's fields are plain text boxes.
    // With them they claim to be combo boxes without the ARIA attributes of one (BR-API-037).
    interpolateRequestVariables: false,
    // The page has its own link to the description.
    documentDownloadType: "none",
    forceDarkModeState: "light",
    hideDarkModeToggle: true,
    customCss: THEME,
  };
}
