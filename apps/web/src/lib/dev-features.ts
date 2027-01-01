// Settings of the web server, checked at start-up.
// Development features are refused in staging and production: the server does not
// start if one is enabled there (BR-DEV-005, BR-UI-010). Staging may have mock sign-in (Q220).

import { clockFromEnv, type Clock } from "@judokisa/db/clock";

export const ENVIRONMENTS = ["local", "preview", "staging", "production"] as const;
export type Environment = (typeof ENVIRONMENTS)[number];

export interface WebConfig {
  environment: Environment;
  /** The component catalogue at /_dev/ui (design-system.md §5.1). */
  devUiCatalogue: boolean;
  /** The sign-in page and everything behind it (developer-experience.md §5.4), as in the API. */
  mockSignIn: boolean;
  /** Every page says that this is a test site, and search engines are told not to index it. */
  testSite: boolean;
  /** Where server-side code calls the API. */
  apiOrigin: string;
  /** The injectable clock, JUDOKISA_CLOCK as in the API (developer-experience.md §5.5). */
  clock: Clock;
}

/** Where Judokisa runs: local, preview, staging or production. */
export const ENVIRONMENT_SETTING = "JUDOKISA_ENV";
/** "on" or "off". Default: on locally and in preview stacks, off elsewhere. */
export const CATALOGUE_SETTING = "JUDOKISA_DEV_UI_CATALOGUE";
/** "on" or "off". Default: on locally, off elsewhere. Refused in preview and production. */
export const MOCK_SIGN_IN_SETTING = "JUDOKISA_MOCK_SIGN_IN";
export const API_ORIGIN_SETTING = "API_ORIGIN";
/** Where the local API listens; used only by the dev server (and in local stacks). */
const LOCAL_API_ORIGIN = "http://localhost:3000";

export class ConfigError extends Error {
  override name = "ConfigError";
}

/** Open to others than developers, with made-up data. */
const TEST_SITES: readonly Environment[] = ["preview", "staging"];
const MOCK_SIGN_IN_ALLOWED: readonly Environment[] = ["local", "staging"];
const DEV_ONLY: readonly Environment[] = ["local", "preview"];

function isEnvironment(value: string): value is Environment {
  return (ENVIRONMENTS as readonly string[]).includes(value);
}

/**
 * Reads and checks the settings. Throws a ConfigError naming the setting when one is
 * invalid or missing, or a development feature is enabled in staging or production.
 *
 * A built server with no JUDOKISA_ENV counts as production, so a missing setting
 * never turns a development feature on; the Vite dev server counts as local.
 * A built server needs API_ORIGIN: the local default is the port that the server itself
 * listens on by default, so it would call itself.
 */
export function readWebConfig(
  env: Readonly<Record<string, string | undefined>>,
  { devServer }: { devServer: boolean },
): WebConfig {
  const rawEnvironment = env[ENVIRONMENT_SETTING] ?? (devServer ? "local" : "production");
  if (!isEnvironment(rawEnvironment)) {
    throw new ConfigError(
      `${ENVIRONMENT_SETTING} must be one of ${ENVIRONMENTS.join(", ")}, not "${rawEnvironment}".`,
    );
  }
  const environment = rawEnvironment;
  const devAllowed = DEV_ONLY.includes(environment);

  const catalogue = env[CATALOGUE_SETTING];
  if (catalogue !== undefined && catalogue !== "on" && catalogue !== "off") {
    throw new ConfigError(`${CATALOGUE_SETTING} must be "on" or "off", not "${catalogue}".`);
  }
  if (catalogue === "on" && !devAllowed) {
    throw new ConfigError(
      `${CATALOGUE_SETTING} is a development feature and is refused in ${environment}: ` +
        `remove it or set it to "off" (BR-UI-010, BR-DEV-005).`,
    );
  }

  const mockSignIn = env[MOCK_SIGN_IN_SETTING] || undefined;
  if (mockSignIn !== undefined && mockSignIn !== "on" && mockSignIn !== "off") {
    throw new ConfigError(`${MOCK_SIGN_IN_SETTING} must be "on" or "off", not "${mockSignIn}".`);
  }
  if (mockSignIn === "on" && !MOCK_SIGN_IN_ALLOWED.includes(environment)) {
    throw new ConfigError(
      `${MOCK_SIGN_IN_SETTING} is a development feature and is refused in ${environment}: ` +
        `remove it or set it to "off" (BR-DEV-005).`,
    );
  }

  const apiOrigin = env[API_ORIGIN_SETTING] || (devServer ? LOCAL_API_ORIGIN : undefined);
  if (apiOrigin === undefined) {
    throw new ConfigError(
      `${API_ORIGIN_SETTING} must be set for a built server, e.g. ${LOCAL_API_ORIGIN}.`,
    );
  }

  // Refuses JUDOKISA_CLOCK outside local and preview stacks (BR-DEV-005).
  const clock = clockFromEnv({ ...env, [ENVIRONMENT_SETTING]: environment });
  return {
    environment,
    devUiCatalogue: devAllowed && catalogue !== "off",
    mockSignIn: mockSignIn === undefined ? environment === "local" : mockSignIn === "on",
    testSite: TEST_SITES.includes(environment),
    apiOrigin,
    clock,
  };
}
