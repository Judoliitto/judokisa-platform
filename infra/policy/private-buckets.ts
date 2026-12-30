import type { PolicyResource, StackValidationPolicy } from "@pulumi/policy";

const BUCKETS = ["aws:s3/bucket:Bucket", "aws:s3/bucketV2:BucketV2"];
const BUCKET_BLOCK = "aws:s3/bucketPublicAccessBlock:BucketPublicAccessBlock";
const ACCOUNT_BLOCK = "aws:s3/accountPublicAccessBlock:AccountPublicAccessBlock";
const SETTINGS = [
  "blockPublicAcls",
  "blockPublicPolicy",
  "ignorePublicAcls",
  "restrictPublicBuckets",
];

/** A new bucket's name isn't known in a preview, so a reference to the bucket comes first. */
function blocks(block: PolicyResource, bucket: PolicyResource): boolean {
  const referred = (block.propertyDependencies.bucket ?? []).filter(({ type }) =>
    BUCKETS.includes(type),
  );
  return referred.length > 0
    ? referred.some(({ urn }) => urn === bucket.urn)
    : block.props.bucket === bucket.props.bucket;
}

/**
 * With all four settings on, AWS refuses or ignores every access list and bucket policy that would
 * make the bucket public. So the rule doesn't have to read those. It has no exception for the
 * website: CloudFront can read a private bucket (origin access control).
 */
export const privateBuckets: StackValidationPolicy = {
  name: "private-buckets",
  description: "Every S3 bucket blocks public access.",
  enforcementLevel: "mandatory",
  validateStack({ resources }, reportViolation) {
    const bucketBlocks = resources.filter(({ type }) => type === BUCKET_BLOCK);

    for (const bucket of resources.filter(({ type }) => BUCKETS.includes(type))) {
      if (!bucketBlocks.some((block) => blocks(block, bucket))) {
        reportViolation(`${bucket.name} must have a BucketPublicAccessBlock.`, bucket.urn);
      }
    }
    for (const { type, name, props, urn } of resources) {
      if (type !== BUCKET_BLOCK && type !== ACCOUNT_BLOCK) continue;
      const off = SETTINGS.filter((setting) => props[setting] !== true);
      if (off.length > 0) reportViolation(`${name} must turn on ${off.join(", ")}.`, urn);
    }
  },
};
