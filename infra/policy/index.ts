import { PolicyPack } from "@pulumi/policy";
import { logRetention } from "./log-retention.ts";
import { protectedDatabase } from "./protected-database.ts";

new PolicyPack("judokisa", {
  policies: [logRetention, protectedDatabase],
});
