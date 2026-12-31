// Answers whether the function can use its database, parameter and files with its own role.
import {
  DeleteObjectCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { GetParameterCommand, SSMClient } from "@aws-sdk/client-ssm";
import { DsqlSigner } from "@aws-sdk/dsql-signer";
import { Client } from "pg";

function setting(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Set ${name}.`);
  return value;
}

async function databaseWorks(): Promise<boolean> {
  const host = setting("DATABASE_HOST");
  const signer = new DsqlSigner({ hostname: host, region: setting("AWS_REGION") });
  const client = new Client({
    host,
    user: "admin",
    database: "postgres",
    password: await signer.getDbConnectAdminAuthToken(),
    ssl: true,
    connectionTimeoutMillis: 10_000,
  });
  await client.connect();
  try {
    const { rows } = await client.query<{ answer: number }>("SELECT 1 AS answer");
    return rows[0]?.answer === 1;
  } finally {
    await client.end();
  }
}

async function parameterWorks(): Promise<boolean> {
  const { Parameter } = await new SSMClient().send(
    new GetParameterCommand({ Name: setting("PARAMETER_NAME"), WithDecryption: true }),
  );
  return Parameter?.Value === "probe";
}

const PROBE_FILE = "probe.txt";

async function filesWork(): Promise<boolean> {
  const client = new S3Client();
  const file = { Bucket: setting("FILES_BUCKET"), Key: PROBE_FILE };
  await client.send(new PutObjectCommand({ ...file, Body: "probe" }));
  const { Body } = await client.send(new GetObjectCommand(file));
  const text = await Body?.transformToString();
  await client.send(new DeleteObjectCommand(file));
  const { KeyCount } = await client.send(new ListObjectsV2Command({ Bucket: file.Bucket }));
  return text === "probe" && KeyCount === 0;
}

/** Logs only the kind of error: messages can contain account numbers and addresses. */
async function check(name: string, run: () => Promise<boolean>): Promise<boolean> {
  try {
    return await run();
  } catch (error) {
    console.error({ check: name, error: error instanceof Error ? error.name : "unknown" });
    return false;
  }
}

/** A file that stays, so that the refusal tests have something to read. CI can't make or delete it. */
async function changeKeptFile(change: "keep" | "delete"): Promise<void> {
  const file = { Bucket: setting("FILES_BUCKET"), Key: "kept.txt" };
  const client = new S3Client();
  if (change === "keep") await client.send(new PutObjectCommand({ ...file, Body: "probe" }));
  else {
    await client.send(new DeleteObjectCommand(file));
    // A check that stopped halfway leaves its file, and CI can't delete it itself.
    await client.send(new DeleteObjectCommand({ ...file, Key: PROBE_FILE }));
  }
}

/** API Gateway starts it without `file`, and the workflow straight, with one. */
export async function handler(event: { file?: unknown }) {
  if (event.file === "keep" || event.file === "delete") {
    await changeKeptFile(event.file);
    return { file: event.file };
  }
  const [database, parameter, files] = await Promise.all([
    check("database", databaseWorks),
    check("parameter", parameterWorks),
    check("files", filesWork),
  ]);
  return {
    statusCode: database && parameter && files ? 200 : 500,
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ database, parameter, files }),
  };
}
