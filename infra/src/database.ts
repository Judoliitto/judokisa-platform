import { Cluster } from "@pulumi/aws/dsql/cluster.js";

/**
 * The database (ADR-0003). It holds everything that Judokisa knows, so two locks keep a deploy
 * from deleting or replacing it: AWS refuses to delete the cluster, and with `protect` Pulumi
 * stops already in the preview. The policy `protected-database` checks that both are on.
 */
export function createDatabase(stack: string): Cluster {
  return new Cluster(
    "database",
    { deletionProtectionEnabled: true, tags: { Name: `judokisa-${stack}` } },
    { protect: true },
  );
}
