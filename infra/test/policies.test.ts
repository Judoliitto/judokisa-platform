import assert from "node:assert/strict";
import { test } from "node:test";
import { type Declared, violations } from "./support/policy-pack.ts";

// log-retention and protected-database have tests of their own. These run the whole pack, so they
// also show that the rules don't get in each other's way.

const logs: Declared = {
  type: "aws:cloudwatch/logGroup:LogGroup",
  name: "logs",
  props: { name: "/judokisa/test/api", retentionInDays: 30 },
};
const lambda = (props: Record<string, unknown>): Declared => ({
  type: "aws:lambda/function:Function",
  name: "api",
  props: { loggingConfig: { logFormat: "JSON", logGroup: "/judokisa/test/api" }, ...props },
});
const bucket = (name: string): Declared => ({
  type: "aws:s3/bucket:Bucket",
  name,
  urn: name,
  props: { bucket: `judokisa-${name}` },
});
const allOn = {
  blockPublicAcls: true,
  blockPublicPolicy: true,
  ignorePublicAcls: true,
  restrictPublicBuckets: true,
};
const block = (props: Record<string, unknown>, bucketUrn?: string): Declared => ({
  type: "aws:s3/bucketPublicAccessBlock:BucketPublicAccessBlock",
  name: "files-block",
  props,
  ...(bucketUrn && { refersTo: { bucket: [bucketUrn] } }),
});
const iam = (kind: string, props: Record<string, unknown>): Declared => ({
  type: `aws:iam/${kind}`,
  name: "rights",
  props,
});
const role = (statement: unknown) =>
  iam("rolePolicy:RolePolicy", { policy: JSON.stringify({ Statement: statement }) });

const arn = "arn:aws:dsql:eu-north-1:000000000000:cluster/one";
const narrow = { Effect: "Allow", Action: "dsql:DbConnect", Resource: arn };
const everything = JSON.stringify({ Statement: { Effect: "Allow", Action: "*", Resource: "*" } });

const noVpc = "api must not be attached to a VPC.";
const undeclared = "api must use a log group that is declared in this stack.";
const everyAction = "rights must not allow every action.";
const everyResource = "rights must not allow access to every resource.";
const unreadable = "rights must have an IAM policy with statements in JSON.";
const madeByAws = "rights must not use a policy made by AWS. Write the permissions out.";

const cases: Record<string, { label: string; stack: Declared[]; reports: string[] }[]> = {
  "lambda-outside-vpc": [
    { label: "allows a function outside a VPC", stack: [logs, lambda({})], reports: [] },
    {
      label: "rejects a function in a VPC",
      stack: [logs, lambda({ vpcConfig: { subnetIds: ["subnet-1"], securityGroupIds: ["sg-1"] } })],
      reports: [noVpc],
    },
    {
      label: "rejects a function on servers in our own VPC",
      stack: [logs, lambda({ capacityProviderConfig: {} })],
      reports: [noVpc],
    },
  ],
  "lambda-names-log-group and lambda-log-group-declared": [
    {
      label: "reject a function without logging settings, also when AWS has chosen a log group",
      stack: [
        logs,
        {
          ...lambda({ loggingConfig: undefined }),
          outputs: { loggingConfig: { logFormat: "Text", logGroup: "/aws/lambda/api" } },
        },
      ],
      reports: ["api must name its log group in loggingConfig.", undeclared],
    },
    {
      label: "reject logging settings that don't name the group",
      stack: [logs, lambda({ loggingConfig: { logFormat: "JSON" } })],
      reports: ["api must name its log group in loggingConfig.", undeclared],
    },
    {
      label: "reject a log group that the stack doesn't have",
      stack: [logs, lambda({ loggingConfig: { logGroup: "/judokisa/test/other" } })],
      reports: [undeclared],
    },
  ],
  "eu-region": [
    {
      label: "allows another region in the EU",
      stack: [{ ...logs, props: { ...logs.props, region: "eu-west-1" } }],
      reports: [],
    },
    ...["us-east-1", "eu-west-2", "eu-central-2"].flatMap((region) => [
      {
        label: `rejects a resource in ${region}`,
        stack: [{ ...logs, props: { ...logs.props, region } }],
        reports: [`logs must be in an EU region, not in ${region}.`],
      },
      {
        label: `rejects a provider in ${region}`,
        stack: [{ ...logs, providerRegion: region }],
        reports: [`logs must be in an EU region, not in ${region}.`],
      },
    ]),
    // The site's alarms and their email list, and nothing else of those services (#1084).
    ...(
      [
        ["cloudwatch/metricAlarm:MetricAlarm", { namespace: "AWS/Route53" }, true],
        ["sns/topic:Topic", { name: "judokisa-staging-alerts" }, true],
        ["sns/topicSubscription:TopicSubscription", { protocol: "email" }, true],
        ["cloudwatch/metricAlarm:MetricAlarm", { namespace: "AWS/Lambda" }, false],
        ["sns/topic:Topic", { name: "other" }, false],
        ["sns/topicSubscription:TopicSubscription", { protocol: "https" }, false],
      ] as const
    ).flatMap(([type, props, allowed]) =>
      ["us-east-1", "us-west-2"].map((region) => {
        const passes = allowed && region === "us-east-1";
        return {
          label: `${passes ? "allows" : "rejects"} ${type} with ${JSON.stringify(props)} in ${region}`,
          stack: [{ type: `aws:${type}`, name: "alerts", props, providerRegion: region }],
          reports: passes ? [] : [`alerts must be in an EU region, not in ${region}.`],
        };
      }),
    ),
  ],
  "private-buckets": [
    {
      label: "allows a bucket whose block refers to it",
      stack: [bucket("files"), block(allOn, "files")],
      reports: [],
    },
    {
      label: "allows a bucket whose block has its name",
      stack: [bucket("files"), block({ ...allOn, bucket: "judokisa-files" })],
      reports: [],
    },
    {
      label: "rejects a bucket without a block",
      stack: [bucket("files")],
      reports: ["files must have a BucketPublicAccessBlock."],
    },
    {
      label: "rejects a bucket when only another one has a block",
      stack: [bucket("files"), bucket("other"), block(allOn, "other")],
      reports: ["files must have a BucketPublicAccessBlock."],
    },
    {
      label: "rejects a block with settings off or left out",
      stack: [
        bucket("files"),
        block({ blockPublicAcls: true, blockPublicPolicy: false, ignorePublicAcls: true }, "files"),
      ],
      reports: ["files-block must turn on blockPublicPolicy, restrictPublicBuckets."],
    },
    {
      label: "rejects turning the block off for the whole account",
      stack: [
        {
          type: "aws:s3/accountPublicAccessBlock:AccountPublicAccessBlock",
          name: "account",
          props: { ...allOn, blockPublicAcls: false },
        },
      ],
      reports: ["account must turn on blockPublicAcls."],
    },
  ],
  "limited-permissions": [
    {
      label: "allows named actions on named resources, and denying everything",
      stack: [
        role([
          narrow,
          { Effect: "Allow", Action: ["s3:Get*", "s3:*"], Resource: ["arn:aws:s3:::files/*"] },
          { Effect: "Deny", Action: "*", Resource: "*" },
        ]),
      ],
      reports: [],
    },
    ...["*", "*:*", "**", "*:Get*", "*:DeleteTable", "s?:GetObject", ["dsql:DbConnect", "*"]].map(
      (Action) => ({
        label: `rejects the action ${JSON.stringify(Action)}`,
        stack: [role([{ ...narrow, Action }])],
        reports: [everyAction],
      }),
    ),
    ...["*", "arn:*", "arn:aws", "arn:aws:*:*:*:*", [arn, "*"]].map((Resource) => ({
      label: `rejects the resource ${JSON.stringify(Resource)}`,
      stack: [role([{ ...narrow, Resource }])],
      reports: [everyResource],
    })),
    {
      label: "rejects one statement without an array around it",
      stack: [role({ ...narrow, Action: "*" })],
      reports: [everyAction],
    },
    {
      label: "rejects the wide statement among narrow ones",
      stack: [role([narrow, { ...narrow, Resource: "*" }])],
      reports: [everyResource],
    },
    {
      label: "rejects allowing everything except something",
      stack: [
        role([
          { Effect: "Allow", NotAction: "iam:*", Resource: arn },
          { Effect: "Allow", Action: "s3:GetObject", NotResource: arn },
        ]),
      ],
      reports: [everyAction, everyResource],
    },
    {
      label: "rejects a wide policy written as an object",
      stack: [
        iam("rolePolicy:RolePolicy", { policy: { Statement: [{ ...narrow, Action: "*" }] } }),
      ],
      reports: [everyAction],
    },
    ...["policy:Policy", "userPolicy:UserPolicy", "groupPolicy:GroupPolicy"].map((kind) => ({
      label: `rejects a wide ${kind}`,
      stack: [iam(kind, { policy: everything })],
      reports: [everyAction, everyResource],
    })),
    {
      label: "rejects a wide policy inside a role",
      stack: [iam("role:Role", { inlinePolicies: [{ name: "wide", policy: everything }] })],
      reports: [everyAction, everyResource],
    },
    ...["not JSON", "null", "{}"].map((policy) => ({
      label: `rejects a policy that it can't read: ${policy}`,
      stack: [iam("rolePolicy:RolePolicy", { policy })],
      reports: [unreadable],
    })),
    ...[
      { policyArn: "arn:aws:iam::aws:policy/AdministratorAccess" },
      { policyArns: ["arn:aws:iam::aws:policy/ReadOnlyAccess"] },
      {
        managedPolicyArns: ["arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole"],
      },
    ].map((props) => ({
      label: `rejects a policy made by AWS in ${Object.keys(props).join()}`,
      stack: [iam("rolePolicyAttachment:RolePolicyAttachment", props)],
      reports: [madeByAws],
    })),
    {
      label: "allows attaching our own policy",
      stack: [
        iam("rolePolicyAttachment:RolePolicyAttachment", {
          policyArn: "arn:aws:iam::000000000000:policy/judokisa-own",
        }),
      ],
      reports: [],
    },
  ],
};

for (const [policy, list] of Object.entries(cases)) {
  for (const { label, stack, reports } of list) {
    test(`${policy}: ${label}`, async () => {
      assert.deepEqual(await violations(stack), reports);
    });
  }
}
