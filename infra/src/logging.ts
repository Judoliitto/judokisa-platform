import { LogGroup } from "@pulumi/aws/cloudwatch/logGroup.js";

function createLogGroup(stack: string, use: string): LogGroup {
  return new LogGroup(`${use}-logs`, { name: `/judokisa/${stack}/${use}`, retentionInDays: 30 });
}

export const createApiLogGroup = (stack: string) => createLogGroup(stack, "api");

export const createWebLogGroup = (stack: string) => createLogGroup(stack, "web");

export const createSiteCheckLogGroup = (stack: string) => createLogGroup(stack, "site-check");

/** For the function that signs in to the database as `admin`. */
export const createDatabaseLogGroup = (stack: string) => createLogGroup(stack, "database");
