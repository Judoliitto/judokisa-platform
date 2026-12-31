// API settings, read and checked once at start-up. Development features are refused in
// staging and production: the API does not start if one is configured there. The one exception is
// mock sign-in on staging (developer-experience.md BR-DEV-005, AC-DEV-004, AC-DEV-009).
import { join, resolve } from "node:path";
import {
  clockFromEnv,
  environmentFrom,
  forcedConflictsFromEnv,
  type Clock,
  type Env,
  type Environment,
} from "@judokisa/db";

export class ConfigError extends Error {
  override name = "ConfigError";
}

interface DevFeature {
  /** The environment variable that switches it on. */
  readonly setting: string;
  /** Where it may be switched on. Never production, and staging only for mock sign-in (Q220). */
  readonly allowedIn: readonly ("local" | "preview" | "staging")[];
}

/**
 * Every development feature the API knows, by its setting. A new one is added here when it is built;
 * the guard below then refuses it.
 */
export const devFeatures: readonly DevFeature[] = [
  { setting: "JUDOKISA_CLOCK", allowedIn: ["local", "preview"] },
  { setting: "JUDOKISA_FORCE_CONFLICTS", allowedIn: ["local", "preview"] },
  { setting: "JUDOKISA_MAILPIT_URL", allowedIn: ["local"] },
  { setting: "JUDOKISA_FILES_DIR", allowedIn: ["local"] },
  // Until Cognito replaces it in slice 0c. Locally it is always on, without these.
  { setting: "JUDOKISA_MOCK_SIGN_IN", allowedIn: ["local", "staging"] },
  { setting: "JUDOKISA_MOCK_SIGN_IN_KEY", allowedIn: ["staging"] },
];

/**
 * Who the API answers (features/open-api.md BR-API-024, BR-API-027): `closed` is only callers with a
 * valid app key, `open` is everyone.
 */
export const apiAccessModes = ["open", "closed"] as const;
export type ApiAccess = (typeof apiAccessModes)[number];

export interface ApiConfig {
  readonly environment: Environment;
  readonly port: number;
  readonly access: ApiAccess;
  readonly clock: Clock;
  readonly forcedConflicts: readonly string[];
  /** Without it, messages are neither stored nor sent (BR-NTF-012). */
  readonly email?: {
    readonly mailpitUrl: string;
    /** This stack's web address. Links use it, and a sender takes only its own messages. */
    readonly siteUrl: string;
  };
  /**
   * The local folder in place of file storage. Only locally: until slice 0b no other environment has
   * storage, and results can't be published there.
   */
  readonly filesFolder?: string;
  /**
   * Mock sign-in with its own token issuer (developer-experience.md §5.4). Without it nobody can sign
   * in. `keyParameter` is where Parameter Store has the key that all instances share. Locally the
   * one process makes a key of its own.
   */
  readonly mockSignIn?: { readonly keyParameter?: string };
}

/** In the checkout and ignored by git. */
const LOCAL_FILES = join(import.meta.dirname, "../../../local-files");

/** The value may be mistyped or hold a password, so an error names only the setting. */
function emailFrom(env: Env): ApiConfig["email"] {
  const mailpitUrl = (env["JUDOKISA_MAILPIT_URL"] ?? "").trim();
  if (mailpitUrl === "") return undefined;
  if (!/^https?:$/.test(URL.parse(mailpitUrl)?.protocol ?? "")) {
    throw new ConfigError("JUDOKISA_MAILPIT_URL must be an http address");
  }
  return { mailpitUrl, siteUrl: `http://localhost:${env["JUDOKISA_WEB_PORT"] ?? "5173"}` };
}

/**
 * Local and preview are open unless told otherwise. Anywhere else a missing setting stops the start,
 * and a mistyped one does everywhere, so the API is never open by mistake (BR-API-025).
 */
function accessFrom(env: Env, environment: Environment): ApiAccess {
  const setting = "JUDOKISA_API_ACCESS";
  const value = env[setting] ?? "";
  if (value === "" && (environment === "local" || environment === "preview")) return "open";
  const access = apiAccessModes.find((mode) => mode === value);
  if (access) return access;
  throw new ConfigError(
    `${setting} ${value === "" ? `is missing in ${environment}. It` : "has an unknown value. It"} ` +
      `must be ${apiAccessModes.join(" or ")} (BR-API-025)`,
  );
}

function mockSignInFrom(env: Env, environment: Environment): ApiConfig["mockSignIn"] {
  const setting = "JUDOKISA_MOCK_SIGN_IN";
  const value = env[setting] ?? "";
  if (value !== "" && value !== "on" && value !== "off") {
    throw new ConfigError(`${setting} must be on or off`);
  }
  if (environment === "local") return value === "off" ? undefined : {};
  if (value !== "on") return undefined;
  const keyParameter = (env[`${setting}_KEY`] ?? "").trim();
  if (keyParameter === "") {
    throw new ConfigError(`${setting}_KEY must name the parameter that has the signing key`);
  }
  return { keyParameter };
}

/** Refuses every development feature configured outside the environments that allow it. */
export function assertNoRefusedDevFeatures(env: Env, environment: Environment): void {
  const refused = devFeatures.filter(
    (feature) =>
      (env[feature.setting] ?? "").trim() !== "" &&
      !(feature.allowedIn as readonly string[]).includes(environment),
  );
  if (refused.length > 0) {
    const settings = refused.map((feature) => feature.setting).join(", ");
    throw new ConfigError(
      `${settings}: development feature${refused.length > 1 ? "s are" : " is"} refused in ` +
        `${environment}. Remove the setting to start (BR-DEV-005).`,
    );
  }
}

export function readApiConfig(env: Env): ApiConfig {
  let environment: Environment;
  try {
    // A missing JUDOKISA_ENV means production, so nothing development-only turns on by accident.
    environment = environmentFrom(env);
  } catch (error) {
    throw new ConfigError(error instanceof Error ? error.message : "JUDOKISA_ENV is invalid");
  }
  assertNoRefusedDevFeatures(env, environment);

  const rawPort = env["PORT"] ?? env["JUDOKISA_API_PORT"] ?? "3000";
  const port = Number(rawPort);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new ConfigError("PORT must be a TCP port number (1–65535)");
  }

  const email = emailFrom(env);
  const mockSignIn = mockSignInFrom(env, environment);
  return {
    environment,
    port,
    access: accessFrom(env, environment),
    clock: clockFromEnv(env),
    forcedConflicts: forcedConflictsFromEnv(env),
    ...(email ? { email } : {}),
    ...(mockSignIn ? { mockSignIn } : {}),
    ...(environment === "local"
      ? { filesFolder: resolve((env["JUDOKISA_FILES_DIR"] ?? "").trim() || LOCAL_FILES) }
      : {}),
  };
}
