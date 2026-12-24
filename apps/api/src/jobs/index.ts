// Every scheduled job, in the order the nightly run goes through them (ADR-0011). Add a job here
// and `pnpm job <name>` finds it. Nothing the API serves may import this folder: a job has no
// HTTP address (hard rule 1).
import { family } from "./family.ts";
import type { Job } from "./job.ts";
import { retention } from "./retention.ts";

export const jobs: readonly Job[] = [family, retention];
