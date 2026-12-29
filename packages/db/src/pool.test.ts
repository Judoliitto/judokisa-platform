import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createPool, dsqlConfig } from "./pool.ts";
import { dropAllTables } from "./reset.ts";

// Not real: they only sign a token that nothing accepts, without a network call.
process.env["AWS_ACCESS_KEY_ID"] = "offline";
process.env["AWS_SECRET_ACCESS_KEY"] = "offline";
delete process.env["AWS_SESSION_TOKEN"];

const host = "abcdefghij0123456789.dsql.eu-north-1.on.aws";
const token = async (user: string) => {
  const { password } = dsqlConfig({ DSQL_HOST: host, DSQL_USER: user });
  assert.ok(typeof password === "function");
  return password();
};

describe("createPool", () => {
  it("needs exactly one database", () => {
    assert.throws(() => createPool({}), /DATABASE_URL is not set/);
    assert.throws(
      () => createPool({ DATABASE_URL: "postgres://localhost/x", DSQL_HOST: host }),
      /not both/,
    );
  });

  it("sends a token only to a DSQL cluster, over a verified connection", () => {
    for (const other of ["example.com", `${host}.example.com`, `x@${host}`]) {
      assert.throws(() => dsqlConfig({ DSQL_HOST: other, DSQL_USER: "admin" }), /not the address/);
    }
    const config = dsqlConfig({ DSQL_HOST: host, DSQL_USER: "admin" });
    assert.deepEqual(config.ssl, { rejectUnauthorized: true });
  });

  it("doesn't choose the admin role by itself", () => {
    assert.throws(() => dsqlConfig({ DSQL_HOST: host }), /DSQL_USER is not set/);
  });

  it("signs the admin right only for admin", async () => {
    assert.match(await token("admin"), /Action=DbConnectAdmin&/);
    assert.match(await token("judokisa_api"), /Action=DbConnect&/);
  });
});

describe("db:reset", () => {
  it("refuses a DSQL cluster, also with JUDOKISA_ENV=local", async () => {
    const runner = { write: () => Promise.reject(new Error("must not be called")) };
    await assert.rejects(
      dropAllTables(runner, { JUDOKISA_ENV: "local", DSQL_HOST: host }),
      /not on DSQL/,
    );
  });
});
