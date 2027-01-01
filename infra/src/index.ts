import { Config, getStack } from "@pulumi/pulumi";
import { createApi } from "./api.ts";
import { createCostAlert } from "./cost-alert.ts";
import { createDatabase } from "./database.ts";
import { createDatabaseFunctions } from "./database-functions.ts";
import { createApiLogGroup, createDatabaseLogGroup, createWebLogGroup } from "./logging.ts";
import { createSiteChecks } from "./site-checks.ts";
import { createWebsite } from "./website.ts";

const accountId = process.env["AWS_ACCOUNT_ID"];
if (!accountId) throw new Error("Set AWS_ACCOUNT_ID.");
const costAlertEmail = process.env["COST_ALERT_EMAIL"];
if (!costAlertEmail) throw new Error("Set COST_ALERT_EMAIL.");

const stack = getStack();
createCostAlert(stack, costAlertEmail);
const logs = { api: createApiLogGroup(stack), database: createDatabaseLogGroup(stack) };
const identity = createDatabaseFunctions(stack, accountId, createDatabase(stack), logs);

export const apiLogGroupName = logs.api.name;
export const apiUrl = createApi(stack, identity, logs.api);

const website = createWebsite(stack, accountId, apiUrl, createWebLogGroup(stack));
export const siteUrl = website.address;
export const websiteBucket = website.bucket;

// On or off in the environment's settings, such as Pulumi.staging.yaml.
if (new Config().getBoolean("siteChecks")) {
  createSiteChecks(
    stack,
    { pages: website.pagesAddress, site: website.address },
    // The same mailbox as the cost alert's.
    costAlertEmail,
  );
}
