import type { LogGroup } from "@pulumi/aws/cloudwatch/logGroup.js";
import { Api } from "@pulumi/aws/apigatewayv2/api.js";
import { Integration } from "@pulumi/aws/apigatewayv2/integration.js";
import { Route } from "@pulumi/aws/apigatewayv2/route.js";
import { Stage } from "@pulumi/aws/apigatewayv2/stage.js";
import { Function as LambdaFunction } from "@pulumi/aws/lambda/function.js";
import { Permission } from "@pulumi/aws/lambda/permission.js";
import { asset, type CustomResourceOptions, type Input, interpolate } from "@pulumi/pulumi";

/** For all callers together, until each key and address has a limit of its own (operations.md §10). */
const limits = { throttlingRateLimit: 20, throttlingBurstLimit: 40 };

/** One of our two servers on Lambda: the API or the website. */
export function createServer(
  stack: string,
  use: "api" | "web",
  settings: {
    role: Input<string>;
    handler: string;
    /** The package's files by their path in it. */
    files: Promise<Record<string, string>>;
    logs: LogGroup;
    variables: Record<string, Input<string>>;
  },
  options: CustomResourceOptions,
): LambdaFunction {
  const files = settings.files.then((contents) =>
    Object.fromEntries(
      Object.entries(contents).map(([path, content]) => [path, new asset.StringAsset(content)]),
    ),
  );
  return new LambdaFunction(
    use,
    {
      name: `judokisa-${stack}-${use}`,
      role: settings.role,
      runtime: "nodejs24.x",
      architectures: ["arm64"],
      handler: settings.handler,
      code: new asset.AssetArchive(files),
      // The website has one whole processor. The API was as fast with less (ADR-0007, #1083).
      memorySize: use === "web" ? 1769 : 1024,
      // Less than the 30 seconds that API Gateway waits.
      timeout: 25,
      loggingConfig: { logFormat: "JSON", logGroup: settings.logs.name },
      environment: {
        variables: {
          ...settings.variables,
          JUDOKISA_ENV: stack,
          NODE_OPTIONS: "--enable-source-maps",
        },
      },
    },
    options,
  );
}

/** A public address in API Gateway that passes every request to one function. */
export function createAddress(
  stack: string,
  use: "api" | "web",
  handler: LambdaFunction,
  options: CustomResourceOptions = {},
): Stage {
  const api = new Api(use, { name: `judokisa-${stack}-${use}`, protocolType: "HTTP" }, options);
  const integration = new Integration(use, {
    apiId: api.id,
    integrationType: "AWS_PROXY",
    integrationUri: handler.arn,
    payloadFormatVersion: "2.0",
  });
  const route = new Route(use, {
    apiId: api.id,
    routeKey: "$default",
    target: interpolate`integrations/${integration.id}`,
  });
  const permission = new Permission(use, {
    function: handler.name,
    action: "lambda:InvokeFunction",
    principal: "apigateway.amazonaws.com",
    sourceArn: interpolate`${api.executionArn}/*/*`,
  });
  return new Stage(
    use,
    { apiId: api.id, name: "$default", autoDeploy: true, defaultRouteSettings: limits },
    { dependsOn: [route, permission] },
  );
}
