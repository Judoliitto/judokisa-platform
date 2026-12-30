import { lambdaPackage, LAMBDA_HANDLER } from "@judokisa/api/lambda-package";
import { Api } from "@pulumi/aws/apigatewayv2/api.js";
import { Integration } from "@pulumi/aws/apigatewayv2/integration.js";
import { Route } from "@pulumi/aws/apigatewayv2/route.js";
import { Stage } from "@pulumi/aws/apigatewayv2/stage.js";
import type { LogGroup } from "@pulumi/aws/cloudwatch/logGroup.js";
import type { Role } from "@pulumi/aws/iam/role.js";
import type { RolePolicy } from "@pulumi/aws/iam/rolePolicy.js";
import { Function as LambdaFunction } from "@pulumi/aws/lambda/function.js";
import type { Invocation } from "@pulumi/aws/lambda/invocation.js";
import { Permission } from "@pulumi/aws/lambda/permission.js";
import { asset, type Input, interpolate, type Output } from "@pulumi/pulumi";

/**
 * Whom the API answers in each environment (BR-API-025). An environment that isn't here can't be
 * deployed: production's value is decided with the pilot on real data.
 */
const access: Partial<Record<string, "open" | "closed">> = { staging: "open" };

/** For all callers together, until each key and address has a limit of its own (operations.md §10). */
const limits = { throttlingRateLimit: 20, throttlingBurstLimit: 40 };

async function files() {
  const contents = Object.entries(await lambdaPackage());
  return Object.fromEntries(
    contents.map(([path, content]) => [path, new asset.StringAsset(content)]),
  );
}

/** The API on Lambda, and the public address that API Gateway gives it. Returns the address. */
export function createApi(
  stack: string,
  identity: {
    role: Role;
    rights: RolePolicy;
    /** The database has the tables that this version of the code needs. */
    ready: Invocation;
    database: Record<string, Input<string>>;
  },
  logs: LogGroup,
): Output<string> {
  const mode = access[stack];
  if (!mode) throw new Error(`Decide in api.ts whom the API answers in ${stack} (BR-API-025).`);

  const handler = new LambdaFunction(
    "api",
    {
      name: `judokisa-${stack}-api`,
      role: identity.role.arn,
      runtime: "nodejs24.x",
      architectures: ["arm64"],
      handler: LAMBDA_HANDLER,
      code: new asset.AssetArchive(files()),
      memorySize: 1024,
      // Less than the 30 seconds that API Gateway waits.
      timeout: 25,
      loggingConfig: { logFormat: "JSON", logGroup: logs.name },
      environment: {
        variables: {
          ...identity.database,
          JUDOKISA_ENV: stack,
          JUDOKISA_API_ACCESS: mode,
          NODE_OPTIONS: "--enable-source-maps",
        },
      },
    },
    { dependsOn: [identity.rights, identity.ready] },
  );

  // Apps contain the address, and AWS gives a new API a new one. So a deploy can't replace it.
  const api = new Api(
    "api",
    { name: `judokisa-${stack}-api`, protocolType: "HTTP" },
    { protect: true },
  );
  const integration = new Integration("api", {
    apiId: api.id,
    integrationType: "AWS_PROXY",
    integrationUri: handler.arn,
    payloadFormatVersion: "2.0",
  });
  // Every request goes to the API, which authorizes it (hard rule 1).
  const route = new Route("api", {
    apiId: api.id,
    routeKey: "$default",
    target: interpolate`integrations/${integration.id}`,
  });
  const permission = new Permission("api", {
    function: handler.name,
    action: "lambda:InvokeFunction",
    principal: "apigateway.amazonaws.com",
    sourceArn: interpolate`${api.executionArn}/*/*`,
  });
  const stage = new Stage(
    "api",
    { apiId: api.id, name: "$default", autoDeploy: true, defaultRouteSettings: limits },
    { dependsOn: [route, permission] },
  );
  return stage.invokeUrl;
}
