import { getStack } from "@pulumi/pulumi";
import { createApi } from "./api.ts";
import { createDatabase } from "./database.ts";
import { createDatabaseFunctions } from "./database-functions.ts";
import { createApiLogGroup, createDatabaseLogGroup, createWebLogGroup } from "./logging.ts";
import { createWebsite } from "./website.ts";

const accountId = process.env["AWS_ACCOUNT_ID"];
if (!accountId) throw new Error("Set AWS_ACCOUNT_ID.");

const stack = getStack();
const logs = { api: createApiLogGroup(stack), database: createDatabaseLogGroup(stack) };
const identity = createDatabaseFunctions(stack, accountId, createDatabase(stack), logs);

export const apiLogGroupName = logs.api.name;
export const apiUrl = createApi(stack, identity, logs.api);

const website = createWebsite(stack, accountId, apiUrl, createWebLogGroup(stack));
export const siteUrl = website.address;
export const websiteBucket = website.bucket;
