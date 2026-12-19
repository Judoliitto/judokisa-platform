// API settings, read and checked once at start-up. Development features are refused in
// staging and production: the API does not start if one is configured there
// (developer-experience.md BR-DEV-005, AC-DEV-004).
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
  /** Where it may be switched on. Never staging or production. */
  readonly allowedIn: readonly ("local" | "preview")[];
}

/**
 * Every development feature the API knows, by its setting. A new one (the local token issuer,
 * mock sign-in, local adapters) is added here when it is built; the guard below then refuses it.
 */
export const devFeatures: readonly DevFeature[] = [
  { setting: "JUDOKISA_CLOCK", allowedIn: ["local", "preview"] },
  { setting: "JUDOKISA_FORCE_CONFLICTS", allowedIn: ["local", "preview"] },
];

export interface ApiConfig {
  readonly environment: Environment;
  readonly port: number;
  readonly clock: Clock;
  readonly forcedConflicts: readonly string[];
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

  return {
    environment,
    port,
    clock: clockFromEnv(env),
    forcedConflicts: forcedConflictsFromEnv(env),
  };
}
