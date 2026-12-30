import { getStack } from "@pulumi/pulumi";
import { createDatabase } from "./database.ts";
import { createApiLogGroup } from "./logging.ts";

export const apiLogGroupName = createApiLogGroup(getStack()).name;

createDatabase(getStack());
