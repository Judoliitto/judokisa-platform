import { getStack } from "@pulumi/pulumi";
import { createApiLogGroup } from "./logging.ts";

export const apiLogGroupName = createApiLogGroup(getStack()).name;
