// Which deployment environment the code runs in, and the development features it allows
// (developer-experience.md BR-DEV-005). A missing JUDOKISA_ENV means production, so a
// development feature can never switch on by accident in a deployed environment.

export const environments = ["local", "preview", "staging", "production"] as const;
export type Environment = (typeof environments)[number];

/** Settings read from the process environment; tests pass their own. */
export type Env = Readonly<Record<string, string | undefined>>;

export function environmentFrom(env: Env): Environment {
  const value = env["JUDOKISA_ENV"];
  if (value === undefined || value === "") return "production";
  if ((environments as readonly string[]).includes(value)) return value as Environment;
  throw new Error(`JUDOKISA_ENV must be one of ${environments.join(", ")}`);
}

/** The settable clock and forced conflicts: allowed locally and in preview stacks only. */
export function assertDevFeatureAllowed(env: Env, feature: string): void {
  const environment = environmentFrom(env);
  if (environment !== "local" && environment !== "preview") {
    throw new Error(
      `${feature} is a development feature and is refused in ${environment} (BR-DEV-005)`,
    );
  }
}
