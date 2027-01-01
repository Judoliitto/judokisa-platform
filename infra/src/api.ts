import { lambdaPackage, LAMBDA_HANDLER } from "@judokisa/api/lambda-package";
import type { LogGroup } from "@pulumi/aws/cloudwatch/logGroup.js";
import type { Role } from "@pulumi/aws/iam/role.js";
import type { RolePolicy } from "@pulumi/aws/iam/rolePolicy.js";
import type { Invocation } from "@pulumi/aws/lambda/invocation.js";
import type { Input, Output } from "@pulumi/pulumi";
import { mockSignInKey } from "./mock-sign-in.ts";
import { createAddress, createServer } from "./public-address.ts";

/**
 * Whom the API answers in each environment (BR-API-025). An environment that isn't here can't be
 * deployed: production's value is decided with the pilot on real data.
 */
const access: Partial<Record<string, "open" | "closed">> = { staging: "open" };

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

  const signInKey = mockSignInKey(stack);
  const handler = createServer(
    stack,
    "api",
    {
      role: identity.role.arn,
      handler: LAMBDA_HANDLER,
      files: lambdaPackage(),
      logs,
      variables: {
        ...identity.database,
        JUDOKISA_API_ACCESS: mode,
        // The name of the parameter, not the key.
        ...(signInKey && { JUDOKISA_MOCK_SIGN_IN: "on", JUDOKISA_MOCK_SIGN_IN_KEY: signInKey }),
      },
    },
    { dependsOn: [identity.rights, identity.ready] },
  );
  // Every request goes to the API, which authorizes it (hard rule 1). Apps contain the address, and
  // AWS gives a new API a new one. So a deploy can't replace it.
  return createAddress(stack, "api", handler, { protect: true }).invokeUrl;
}
