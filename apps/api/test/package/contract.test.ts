// The contract in the Lambda package: ready-made JSON with the content of specs/api/openapi.yaml.
import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import { CONTRACT_JSON } from "../../bundle/contract-source.ts";
import { lambdaPackage } from "../../bundle/lambda-package.ts";
import { describeApi, type Contract } from "../../src/api-description.ts";
import { readContract } from "../../src/contract-source.ts";
import { routes } from "../../src/routes/index.ts";

describe("the contract in the API's Lambda package", () => {
  let files: Record<string, string> = {};
  const packaged = () => JSON.parse(files[`apps/api/src/${CONTRACT_JSON}`] ?? "") as Contract;

  before(async () => {
    files = await lambdaPackage();
  });

  it("is the same as in openapi.yaml, and so is the description made from it", () => {
    assert.deepEqual(packaged(), readContract());
    for (const keyRequired of [false, true]) {
      const answer = (contract: Contract) =>
        JSON.stringify(describeApi(contract, routes, { keyRequired }));
      // As text: the answer has the same bytes, also the same order.
      assert.equal(answer(packaged()), answer(readContract()));
    }
  });

  it("needs no YAML: the package has neither the file nor the parser", () => {
    assert.deepEqual(Object.keys(files).toSorted(), [
      "apps/api/src/lambda.mjs",
      "apps/api/src/lambda.mjs.map",
      `apps/api/src/${CONTRACT_JSON}`,
    ]);
    const { sources } = JSON.parse(files["apps/api/src/lambda.mjs.map"] ?? "") as {
      sources: string[];
    };
    assert.ok(sources.some((source) => source.includes("/node_modules/hono/")));
    assert.deepEqual(
      sources.filter((source) => source.includes("/node_modules/yaml/")),
      [],
    );
  });
});
