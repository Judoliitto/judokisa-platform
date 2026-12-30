import type { ResourceValidationPolicy } from "@pulumi/policy";

/** The AWS regions in EU countries. London (eu-west-2) and Zurich (eu-central-2) are not. */
const EU_REGIONS: readonly unknown[] = [
  "eu-central-1", // Frankfurt
  "eu-north-1", // Stockholm
  "eu-south-1", // Milan
  "eu-south-2", // Spain
  "eu-west-1", // Ireland
  "eu-west-3", // Paris
];

export const euRegion: ResourceValidationPolicy = {
  name: "eu-region",
  description: "Every AWS resource is in a region inside the EU.",
  enforcementLevel: "mandatory",
  validateResource({ type, name, props, provider }, reportViolation) {
    if (!type.startsWith("aws:")) return;
    // A resource can have a region of its own. Otherwise it gets the provider's.
    const region: unknown = props.region ?? provider?.props.region;
    if (!EU_REGIONS.includes(region)) {
      reportViolation(`${name} must be in an EU region, not in ${String(region)}.`);
    }
  },
};
