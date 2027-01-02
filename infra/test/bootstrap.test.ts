import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { parse } from "yaml";

// The rights that a person gives CI (bootstrap/account.yaml). CI can't change them, so a mistake
// here is found only after somebody has run the setup again.

type Text = string | { "Fn::Sub": string } | { "Fn::GetAtt": string[] } | { Ref: string };
interface Statement {
  Sid: string;
  Effect: string;
  Action: string | string[];
  Resource: Text | Text[];
  Condition?: Record<string, unknown>;
}
interface Policy {
  Statement: Statement[];
}
interface Template {
  Resources: Record<
    string,
    {
      Properties: {
        BucketName?: Text;
        PolicyDocument?: Policy;
        Policies?: { PolicyDocument: Policy }[];
      };
    }
  >;
}

const account = "000000000000";
const { Resources } = parse(
  readFileSync(new URL("../bootstrap/account.yaml", import.meta.url), "utf8"),
) as Template;

/** The value that CloudFormation puts in place of a reference. */
function resolve(text: Text): string {
  if (typeof text === "string") return text;
  if ("Ref" in text) return `ref:${text.Ref}`;
  if ("Fn::GetAtt" in text) return `arn:aws:${text["Fn::GetAtt"].join(".")}`;
  return text["Fn::Sub"]
    .replaceAll("${AWS::Partition}", "aws")
    .replaceAll("${AWS::Region}", "eu-north-1")
    .replaceAll("${AWS::AccountId}", account)
    .replaceAll("${StateBucket.Arn}", `arn:aws:s3:::judokisa-pulumi-state-${account}`);
}

const list = <T>(value: T | T[]): T[] => (Array.isArray(value) ? value : [value]);
const matches = (pattern: string, value: string) =>
  new RegExp(
    `^${pattern
      .split("*")
      .map((part) => part.replace(/[\\^$.|?+()[\]{}]/g, "\\$&"))
      .join(".*")}$`,
    "i",
  ).test(value);

function policyOf(resource: string): Policy {
  const { PolicyDocument, Policies } = Resources[resource]?.Properties ?? {};
  const policy = PolicyDocument ?? Policies?.[0]?.PolicyDocument;
  assert.ok(policy, `${resource} has no policy.`);
  return policy;
}

/** Whether a policy allows an action on a resource, without looking at conditions. */
function allows(resource: string, action: string, arn: string): boolean {
  return policyOf(resource).Statement.some(
    ({ Effect, Action, Resource }) =>
      Effect === "Allow" &&
      list(Action).some((pattern) => matches(pattern, action)) &&
      list(Resource).some((pattern) => matches(resolve(pattern), arn)),
  );
}

const web = `arn:aws:s3:::judokisa-web-staging-${account}`;
const files = `arn:aws:s3:::judokisa-files-staging-${account}`;
const state = `arn:aws:s3:::judokisa-pulumi-state-${account}`;

test("the deploy role manages the app's buckets, but not the state bucket", () => {
  for (const action of ["s3:CreateBucket", "s3:DeleteBucket", "s3:PutBucketPublicAccessBlock"]) {
    assert.ok(allows("DeployRole", action, web), `${action} on the website's bucket`);
    assert.ok(allows("DeployRole", action, files), `${action} on the bucket for files`);
    assert.ok(!allows("DeployRole", action, state), `${action} on the state bucket`);
  }
  assert.ok(!allows("DeployRole", "s3:PutBucketPolicy", state));
});

test("the deploy role writes the website's files and has no right to uploaded ones", () => {
  for (const action of ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"]) {
    assert.ok(allows("DeployRole", action, `${web}/assets/app.js`), action);
    assert.ok(!allows("DeployRole", action, `${files}/results/1/info.json`), action);
  }
  assert.ok(!allows("DeployRole", "s3:PutBucketPolicy", files));
  assert.ok(!allows("DeployRole", "s3:PutBucketAcl", files));
});

test("the preview role reads settings, but no files and no changes", () => {
  for (const bucket of [web, files]) {
    assert.ok(allows("PreviewRole", "s3:GetBucketPolicy", bucket));
    assert.ok(allows("PreviewRole", "s3:ListBucket", bucket));
    for (const action of ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"]) {
      assert.ok(!allows("PreviewRole", action, `${bucket}/results/1/info.json`), action);
    }
    assert.ok(!allows("PreviewRole", "s3:PutBucketPolicy", bucket));
  }
  const budget = `arn:aws:budgets::${account}:budget/judokisa-staging`;
  const distribution = `arn:aws:cloudfront::${account}:distribution/E1`;
  assert.ok(allows("PreviewRole", "budgets:ViewBudget", budget));
  assert.ok(!allows("PreviewRole", "budgets:ModifyBudget", budget));
  assert.ok(allows("PreviewRole", "cloudfront:GetDistribution", distribution));
  assert.ok(!allows("PreviewRole", "cloudfront:UpdateDistribution", distribution));
});

test("an app role can use uploaded files and no other bucket", () => {
  for (const action of ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"]) {
    assert.ok(allows("AppBoundary", action, `${files}/results/1/info.json`), action);
    assert.ok(!allows("AppBoundary", action, `${web}/assets/app.js`), action);
    assert.ok(!allows("AppBoundary", action, `${state}/.pulumi/stacks/staging.json`), action);
  }
  for (const action of ["s3:DeleteBucket", "s3:PutBucketPolicy", "s3:PutBucketVersioning"]) {
    assert.ok(!allows("AppBoundary", action, files), action);
  }
});

test("budget actions, which could change access rights, are not allowed", () => {
  const action = `arn:aws:budgets::${account}:budget/judokisa-staging/action/1`;
  assert.ok(!allows("DeployRole", "budgets:CreateBudgetAction", action));
  assert.ok(!allows("DeployRole", "budgets:ExecuteBudgetAction", action));
});

const alarm = `arn:aws:cloudwatch:eu-north-1:${account}:alarm:judokisa-staging-site`;
const topic = `arn:aws:sns:eu-north-1:${account}:judokisa-staging-alerts`;

test("the deploy role manages the site check's alarm and email list, and only ours", () => {
  assert.ok(allows("DeployRole", "cloudwatch:PutMetricAlarm", alarm));
  assert.ok(allows("DeployRole", "sns:CreateTopic", topic));
  assert.ok(allows("DeployRole", "sns:Unsubscribe", `${topic}:1234`));
  for (const [action, arn] of [
    ["cloudwatch:PutMetricAlarm", alarm.replace("judokisa-", "other-")],
    ["cloudwatch:DeleteAlarms", alarm.replace("eu-north-1", "us-east-1")],
    ["sns:CreateTopic", topic.replace("judokisa-", "other-")],
    ["sns:Subscribe", topic.replace("eu-north-1", "us-east-1")],
    ["sns:Publish", topic],
    ["sns:SetTopicAttributes", topic.replace("judokisa-", "other-")],
    ["sns:SetTopicAttributes", topic.replace("eu-north-1", "us-east-1")],
  ] as const) {
    assert.ok(!allows("DeployRole", action, arn), `${action} on ${arn}`);
  }
});

// What Pulumi's AWS provider calls for the email list, its receiver and the alarm. Read from its
// source by hand, so it says nothing about a new kind of resource. A preview calls none of the
// writes: a missing right shows only in a deploy.
test("CI has the rights for every call that the alarm and email list need", () => {
  const calls = {
    read: [
      ["sns:GetTopicAttributes", topic],
      ["sns:ListTagsForResource", topic],
      ["sns:GetSubscriptionAttributes", `${topic}:1234`],
      ["cloudwatch:DescribeAlarms", alarm],
      ["cloudwatch:ListTagsForResource", alarm],
    ],
    write: [
      ["sns:CreateTopic", topic],
      ["sns:SetTopicAttributes", topic],
      ["sns:DeleteTopic", topic],
      ["sns:TagResource", topic],
      ["sns:UntagResource", topic],
      ["sns:Subscribe", topic],
      ["sns:Unsubscribe", `${topic}:1234`],
      ["cloudwatch:PutMetricAlarm", alarm],
      ["cloudwatch:DeleteAlarms", alarm],
      ["cloudwatch:TagResource", alarm],
      ["cloudwatch:UntagResource", alarm],
    ],
  } as const;
  for (const [action, arn] of [...calls.read, ...calls.write]) {
    assert.ok(allows("DeployRole", action, arn), `DeployRole: ${action}`);
  }
  for (const [action, arn] of calls.read) {
    assert.ok(allows("PreviewRole", action, arn), `PreviewRole: ${action}`);
  }
});

test("an alert goes only by email, and an alarm tells only our own lists", () => {
  const condition = (sid: string) =>
    policyOf("DeployRole").Statement.find((statement) => statement.Sid === sid)?.Condition;
  assert.deepEqual(condition("AlertReceivers"), { StringEquals: { "sns:Protocol": "email" } });
  assert.deepEqual(condition("SetAlarms"), {
    "ForAllValues:ArnLike": {
      "cloudwatch:AlarmActions": {
        "Fn::Sub": "arn:${AWS::Partition}:sns:${AWS::Region}:${AWS::AccountId}:judokisa-*",
      },
    },
  });
});

test("the preview role reads the alarm and email list, and changes none", () => {
  for (const [action, arn] of [
    ["cloudwatch:DescribeAlarms", alarm],
    ["sns:GetTopicAttributes", topic],
    ["sns:GetSubscriptionAttributes", `${topic}:1234`],
  ] as const) {
    assert.ok(allows("PreviewRole", action, arn), action);
  }
  for (const [action, arn] of [
    ["cloudwatch:PutMetricAlarm", alarm],
    ["sns:Subscribe", topic],
    ["sns:Unsubscribe", topic],
  ] as const) {
    assert.ok(!allows("PreviewRole", action, arn), action);
  }
});

// Every call that Pulumi's AWS provider makes to read a function, from its source (#1126). Only a
// deploy that reads the real settings first makes them, so a missing right isn't seen elsewhere.
test("the preview role reads our functions, and neither starts nor changes them", () => {
  const ours = `arn:aws:lambda:eu-north-1:${account}:function:judokisa-staging-api`;
  const reads = [
    "lambda:GetFunction",
    "lambda:GetFunctionCodeSigningConfig",
    "lambda:ListVersionsByFunction",
  ];
  for (const action of reads) {
    assert.ok(allows("PreviewRole", action, ours), action);
    assert.ok(allows("DeployRole", action, ours), `DeployRole: ${action}`);
    assert.ok(!allows("PreviewRole", action, ours.replace("judokisa-", "other-")), action);
  }
  for (const action of [
    "lambda:InvokeFunction",
    "lambda:UpdateFunctionCode",
    "lambda:UpdateFunctionConfiguration",
    "lambda:DeleteFunction",
  ]) {
    assert.ok(!allows("PreviewRole", action, ours), action);
  }
});

// IAM refuses a longer policy, and that would show only when a person runs the setup.
test("each policy fits in IAM's limit", () => {
  const size = (resource: string) => {
    const { Statement } = policyOf(resource);
    const resolved = Statement.map((statement) => ({
      ...statement,
      Resource: list(statement.Resource).map(resolve),
    }));
    return JSON.stringify(resolved).length;
  };
  const tooLong = Object.entries({ AppBoundary: 6_144, DeployRole: 10_240, PreviewRole: 10_240 })
    .map(([name, limit]) => ({ name, limit, length: size(name) }))
    .filter(({ limit, length }) => length > limit);
  assert.deepEqual(tooLong, []);
});
