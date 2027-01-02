import { readdirSync, readFileSync } from "node:fs";
import { runtime } from "@pulumi/pulumi";
import type { Declared } from "./policy-pack.ts";

const project = new URL("../../", import.meta.url);

/** Every environment has a settings file, such as Pulumi.staging.yaml. */
export const environments = readdirSync(project).flatMap(
  (file) => /^Pulumi\.(.+)\.yaml$/.exec(file)?.[1] ?? [],
);

/** The parts that we read of the message that registers a resource. */
interface Registration {
  getType(): string;
  getName(): string;
  getProtect(): boolean;
  getProvider(): string;
  getDependenciesList(): string[];
  getObject(): { toJavaScript(): Record<string, unknown> };
  getPropertydependenciesMap(): {
    forEach(each: (value: { getUrnsList(): string[] }, property: string) => void): void;
  };
}
interface Registered {
  getUrn(): string;
  getObject(): { toJavaScript(): Record<string, unknown> };
}
interface Monitor {
  registerResource(
    request: Registration,
    callback: (error: unknown, response?: Registered) => void,
  ): Promise<void>;
}

let runs = 0;

/** Builds the stack of an environment with Pulumi mocks, without AWS or the Pulumi CLI. */
export async function offlineStack(
  environment: string,
  /** In place of the settings file's `judokisa:` values. */
  override: Record<string, string> = {},
): Promise<Declared[]> {
  const settings = readFileSync(new URL(`Pulumi.${environment}.yaml`, project), "utf8");
  const region = /^\s+aws:region:\s*(\S+)/m.exec(settings)?.[1];
  const own = [...settings.matchAll(/^\s+(judokisa:\w+):\s*"?([^"\n]*)"?\s*$/gm)];
  const values = own.map(([, key = "", value = ""]) => [key, value] as const);
  runtime.setAllConfig({ ...Object.fromEntries(values), ...override });
  const declared: Declared[] = [];

  await runtime.setMocks(
    {
      newResource({ type, name, inputs }) {
        // What AWS would tell about a resource. Not real.
        const state = {
          arn: `arn:${type}:${name}`,
          executionArn: `execution:${name}`,
          identifier: "offline",
          region: "eu-north-1",
          invokeUrl: `https://${name}.gateway.test/`,
          domainName: `${name}.cloudfront.test`,
          bucketRegionalDomainName: `${name}.s3.test`,
        };
        return { id: name, state: { ...state, ...(inputs as Record<string, unknown>) } };
      },
      call({ token }) {
        throw new Error(`The offline stack has no fixture for the provider call ${token}.`);
      },
    },
    "judokisa",
    environment,
  );

  // The mocks don't tell about locks, providers and references, but the policies need them.
  const monitor = runtime.getMonitor() as unknown as Monitor;
  const register = monitor.registerResource.bind(monitor);
  monitor.registerResource = (request, callback) =>
    register(request, (error, response) => {
      if (response) {
        const refersTo: Record<string, string[]> = {};
        request.getPropertydependenciesMap().forEach((value, property) => {
          refersTo[property] = value.getUrnsList();
        });
        // A provider of its own is named as "<urn>::<id>". The others use the stack's settings.
        const provider = declared.find(
          ({ urn }) => urn !== undefined && request.getProvider().startsWith(`${urn}::`),
        );
        declared.push({
          type: request.getType(),
          name: request.getName(),
          urn: response.getUrn(),
          props: request.getObject().toJavaScript(),
          outputs: response.getObject().toJavaScript(),
          protect: request.getProtect(),
          providerRegion: provider ? String(provider.props.region) : (region ?? "no region"),
          refersTo,
          dependsOn: request.getDependenciesList(),
        });
      }
      callback(error, response);
    });

  // The query makes Node run the program again each time.
  await import(`../../src/index.ts?${environment}-${String(++runs)}`);
  await runtime.disconnect();
  return declared;
}
