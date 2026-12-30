import type { Policies } from "@pulumi/policy";
import { euRegion } from "./eu-region.ts";
import { lambdaLogGroupDeclared, lambdaNamesLogGroup } from "./lambda-log-group.ts";
import { lambdaOutsideVpc } from "./lambda-outside-vpc.ts";
import { limitedPermissions } from "./limited-permissions.ts";
import { logRetention } from "./log-retention.ts";
import { privateBuckets } from "./private-buckets.ts";
import { protectedDatabase } from "./protected-database.ts";

/** Every rule. The tests import this list, because importing index.ts starts Pulumi's server. */
export const policies: Policies = [
  logRetention,
  lambdaNamesLogGroup,
  lambdaLogGroupDeclared,
  lambdaOutsideVpc,
  protectedDatabase,
  euRegion,
  privateBuckets,
  limitedPermissions,
];
