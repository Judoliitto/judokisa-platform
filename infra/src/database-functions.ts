import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { seedSources } from "@judokisa/db/seed";
import type { LogGroup } from "@pulumi/aws/cloudwatch/logGroup.js";
import type { Cluster } from "@pulumi/aws/dsql/cluster.js";
import { Role } from "@pulumi/aws/iam/role.js";
import { RolePolicy } from "@pulumi/aws/iam/rolePolicy.js";
import { Function as LambdaFunction } from "@pulumi/aws/lambda/function.js";
import { Invocation } from "@pulumi/aws/lambda/invocation.js";
import { asset, type Input, interpolate, jsonStringify } from "@pulumi/pulumi";
import { buildSync } from "esbuild";
import { mockSignInKey } from "./mock-sign-in.ts";

/** The database role that the API connects as, and the schema of our tables. */
const apiRole = "judokisa_api";
const schema = "judokisa";

/** The environments that get the sample data. The function itself refuses it outside staging. */
const withSampleData: readonly string[] = ["staging"];

/** An IAM role that a service of AWS uses for us. CI may make it only with the boundary. */
export function appRole(stack: string, accountId: string, use: string, service: string): Role {
  return new Role(use, {
    name: `judokisa-app-${stack}-${use}`,
    permissionsBoundary: `arn:aws:iam::${accountId}:policy/judokisa-app-boundary`,
    assumeRolePolicy: JSON.stringify({
      Version: "2012-10-17",
      Statement: [
        {
          Effect: "Allow",
          Principal: { Service: service },
          Action: "sts:AssumeRole",
        },
      ],
    }),
  });
}

/** One of `functions/` with everything that it imports, as one file. */
export function bundle(file: string): string {
  const { outputFiles } = buildSync({
    entryPoints: [fileURLToPath(new URL(`../functions/${file}`, import.meta.url))],
    bundle: true,
    write: false,
    platform: "node",
    target: "node24",
    format: "cjs",
    external: ["pg-native"],
  });
  const code = outputFiles[0]?.text;
  if (!code) throw new Error(`The bundle of ${file} is empty.`);
  return code;
}

const repository = new URL("../../", import.meta.url);

/** The migrations, the sample data and its results by their path in the package of `database-setup`. */
export function databaseFiles(): Record<string, string> {
  const paths = [
    ["packages/db/migrations/", "migrations/", ".sql"],
    ["packages/db/seed/", "seed/", ".json"],
    ["packages/db/seed/judoshiai/demo/", "results/", ".json"],
  ].flatMap(([from = "", to = "", ending = ""]) =>
    readdirSync(new URL(from, repository))
      .filter((name) => name.endsWith(ending))
      .sort()
      .map((name) => [`${to}${name}`, `${from}${name}`] as const),
  );
  return Object.fromEntries(
    [...paths, ...seedSources.map((path) => [path, path] as const)].map(([to, from]) => [
      to,
      readFileSync(new URL(from, repository), "utf8"),
    ]),
  );
}

function archive(files: Record<string, string>): asset.AssetArchive {
  return new asset.AssetArchive(
    Object.fromEntries(
      Object.entries(files).map(([path, text]) => [path, new asset.StringAsset(text)]),
    ),
  );
}

/**
 * `database-setup` runs as `admin` during the deploy, and `database-check` after it with the API's
 * own IAM role (README.md "The database"). Returns what the API needs to connect in the same way,
 * and `ready`, which the API waits for: its new code must not go live before the migrations.
 */
export function createDatabaseFunctions(
  stack: string,
  accountId: string,
  database: Cluster,
  logs: { api: LogGroup; database: LogGroup },
) {
  const code = { "index.js": bundle("database.ts") };
  const setupCode = { ...code, ...databaseFiles() };
  const host = interpolate`${database.identifier}.dsql.${database.region}.on.aws`;

  const rights = (
    role: Role,
    use: string,
    action: string,
    group: LogGroup,
    more: { Effect: "Allow"; Action: string; Resource: Input<string> }[] = [],
  ) =>
    new RolePolicy(use, {
      role: role.name,
      policy: jsonStringify({
        Version: "2012-10-17",
        Statement: [
          { Effect: "Allow", Action: action, Resource: database.arn },
          {
            Effect: "Allow",
            Action: ["logs:CreateLogStream", "logs:PutLogEvents"],
            Resource: interpolate`${group.arn}:*`,
          },
          ...more,
        ],
      }),
    });
  const run = (
    use: string,
    handler: string,
    role: Role,
    policy: RolePolicy,
    group: LogGroup,
    files: Record<string, string>,
    timeout: number,
    variables: Record<string, Input<string>>,
  ) =>
    new LambdaFunction(
      use,
      {
        name: `judokisa-${stack}-${use}`,
        role: role.arn,
        runtime: "nodejs24.x",
        architectures: ["arm64"],
        handler: `index.${handler}`,
        code: archive(files),
        memorySize: 512,
        timeout,
        loggingConfig: { logFormat: "JSON", logGroup: group.name },
        environment: { variables: { DSQL_HOST: host, ...variables } },
      },
      { dependsOn: policy },
    );

  const api = appRole(stack, accountId, "api", "lambda.amazonaws.com");
  const signInKey = mockSignInKey(stack);
  const readsKey = signInKey && {
    Effect: "Allow" as const,
    Action: "ssm:GetParameter",
    Resource: interpolate`arn:aws:ssm:${database.region}:${accountId}:parameter${signInKey}`,
  };
  const apiRights = rights(api, "api", "dsql:DbConnect", logs.api, readsKey ? [readsKey] : []);
  const setup = appRole(stack, accountId, "database-setup", "lambda.amazonaws.com");
  const setupRights = rights(setup, "database-setup", "dsql:DbConnectAdmin", logs.database);

  const settings = {
    JUDOKISA_ENV: stack,
    SAMPLE_DATA: withSampleData.includes(stack) ? "yes" : "no",
    DSQL_USER: "admin",
    DSQL_SCHEMA: schema,
    API_ROLE: apiRole,
    API_SCHEMA: schema,
    API_IAM_ROLE: api.arn,
  };
  const prepare = run(
    "database-setup",
    "setUp",
    setup,
    setupRights,
    logs.database,
    setupCode,
    // 15 minutes, far more than needed: all migrations take about 12 seconds (ADR-0003).
    900,
    settings,
  );
  // Starts the function when its code, a migration, the sample data or a setting has changed. If it
  // fails, the deploy stops here, and the next deploy starts it again.
  const ready = new Invocation("database-setup", {
    functionName: prepare.name,
    input: "{}",
    triggers: {
      files: createHash("sha256").update(JSON.stringify(setupCode)).digest("hex"),
      settings: jsonStringify(settings),
    },
  });

  // Where nothing but sample data is kept. The workflow Reset staging starts it.
  if (withSampleData.includes(stack)) {
    run("database-reset", "reset", setup, setupRights, logs.database, setupCode, 600, settings);
  }

  const asApi = { DSQL_USER: apiRole, DSQL_SCHEMA: schema };
  run("database-check", "check", api, apiRights, logs.api, code, 120, asApi);

  return { role: api, rights: apiRights, ready, database: { DSQL_HOST: host, ...asApi } };
}
