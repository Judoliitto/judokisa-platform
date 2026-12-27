import { LogGroup } from "@pulumi/aws/cloudwatch/logGroup.js";

export function createApiLogGroup(stack: string): LogGroup {
  return new LogGroup("api-logs", {
    name: `/judokisa/${stack}/api`,
    retentionInDays: 30,
  });
}
