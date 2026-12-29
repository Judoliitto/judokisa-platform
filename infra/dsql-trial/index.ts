// The throwaway database cluster for the trial in ADR-0003 (#907). Sample data only.
import * as aws from "@pulumi/aws";
import * as pulumi from "@pulumi/pulumi";

const stack = pulumi.getStack();
const name = `throwaway-${stack}`;

new aws.dsql.Cluster("database", {
  deletionProtectionEnabled: false,
  tags: { Name: name },
});
