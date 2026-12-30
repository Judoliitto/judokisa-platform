import { fileURLToPath } from "node:url";
import type { LogGroup } from "@pulumi/aws/cloudwatch/logGroup.js";
import type { Cluster } from "@pulumi/aws/dsql/cluster.js";
import { Role } from "@pulumi/aws/iam/role.js";
import { RolePolicy } from "@pulumi/aws/iam/rolePolicy.js";
import { Function as LambdaFunction } from "@pulumi/aws/lambda/function.js";
import { asset, type Input, interpolate, jsonStringify } from "@pulumi/pulumi";
import { buildSync } from "esbuild";

/** The database role that the API connects as, and the schema of our tables. */
const apiRole = "judokisa_api";
const schema = "judokisa";

/** An IAM role for our functions. CI may make it only with the boundary. */
function functionRole(stack: string, accountId: string, use: string): Role {
  return new Role(use, {
    name: `judokisa-app-${stack}-${use}`,
    permissionsBoundary: `arn:aws:iam::${accountId}:policy/judokisa-app-boundary`,
    assumeRolePolicy: JSON.stringify({
      Version: "2012-10-17",
      Statement: [
        {
          Effect: "Allow",
          Principal: { Service: "lambda.amazonaws.com" },
          Action: "sts:AssumeRole",
        },
      ],
    }),
  });
}

function bundle(): string {
  const { outputFiles } = buildSync({
    entryPoints: [fileURLToPath(new URL("../functions/database.ts", import.meta.url))],
    bundle: true,
    write: false,
    platform: "node",
    target: "node24",
    format: "cjs",
    external: ["pg-native"],
  });
  const code = outputFiles[0]?.text;
  if (!code) throw new Error("The bundle of the database functions is empty.");
  return code;
}

/**
 * The deploy starts these after `pulumi up`: `database-setup` as `admin`, and `database-check`
 * with the API's own IAM role (README.md "The database"). Returns what the API itself needs to
 * connect in the same way.
 */
export function createDatabaseFunctions(
  stack: string,
  accountId: string,
  database: Cluster,
  logs: { api: LogGroup; database: LogGroup },
) {
  const code = new asset.AssetArchive({ "index.js": new asset.StringAsset(bundle()) });
  const host = interpolate`${database.identifier}.dsql.${database.region}.on.aws`;

  const rights = (role: Role, use: string, action: string, group: LogGroup) =>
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
        ],
      }),
    });
  const run = (
    use: string,
    handler: string,
    role: Role,
    policy: RolePolicy,
    group: LogGroup,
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
        code,
        memorySize: 512,
        timeout: 120,
        loggingConfig: { logFormat: "JSON", logGroup: group.name },
        environment: { variables: { DSQL_HOST: host, ...variables } },
      },
      { dependsOn: policy },
    );

  const api = functionRole(stack, accountId, "api");
  const apiRights = rights(api, "api", "dsql:DbConnect", logs.api);
  const setup = functionRole(stack, accountId, "database-setup");
  const setupRights = rights(setup, "database-setup", "dsql:DbConnectAdmin", logs.database);

  run("database-setup", "setUp", setup, setupRights, logs.database, {
    DSQL_USER: "admin",
    API_ROLE: apiRole,
    API_SCHEMA: schema,
    API_IAM_ROLE: api.arn,
  });
  const asApi = { DSQL_USER: apiRole, DSQL_SCHEMA: schema };
  run("database-check", "check", api, apiRights, logs.api, asApi);

  return { role: api, rights: apiRights, database: { DSQL_HOST: host, ...asApi } };
}
