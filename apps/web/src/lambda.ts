// The website on Lambda (ADR-0007). `react-router-serve` runs the same build elsewhere. The static
// files aren't in the package: CloudFront reads them from S3.
import { handle } from "@hono/aws-lambda";
import { code, createLogger } from "@judokisa/log";
import { Hono } from "hono";
import { createRequestHandler, type ServerBuild } from "react-router";
import * as build from "virtual:react-router/server-build";
import { webConfig } from "./lib/config.server";
import { siteRequest } from "./lib/site-request";

const render = createRequestHandler(build as ServerBuild, "production");
const app = new Hono();
app.all("*", (context) => render(siteRequest(context.req.raw)));

export const handler = handle(app);

createLogger().info("web.started", { environment: code(webConfig.environment) });
