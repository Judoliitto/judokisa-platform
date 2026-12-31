import { createPrivateKey, type KeyObject } from "node:crypto";
import { GetParameterCommand, SSMClient } from "@aws-sdk/client-ssm";
import type { TransactionRunner } from "@judokisa/db";
import { errorFields, type Logger } from "@judokisa/log";
import { ConfigError, type ApiConfig } from "./config.ts";
import { localIdentity, type LocalIdentity } from "./local-identity.ts";

/** Staging's own signing key, which the deploy made (infra/functions/mock-sign-in-key.sh). */
async function sharedKey(name: string): Promise<KeyObject> {
  const { Parameter } = await new SSMClient().send(
    new GetParameterCommand({ Name: name, WithDecryption: true }),
  );
  try {
    return createPrivateKey(Parameter?.Value ?? "");
  } catch {
    // Without the cause, so that nothing of the key can reach a log (hard rule 5).
    throw new ConfigError("The parameter in JUDOKISA_MOCK_SIGN_IN_KEY has no usable key");
  }
}

/** Mock sign-in where the settings have it on (BR-DEV-005). Stops the start if its key is missing. */
export async function mockSignIn(
  { clock, mockSignIn: settings }: ApiConfig,
  transactions: TransactionRunner,
  log: Logger,
): Promise<LocalIdentity | undefined> {
  if (!settings) return undefined;
  if (settings.keyParameter === undefined) return localIdentity(clock, transactions);
  try {
    const key = await sharedKey(settings.keyParameter);
    return await localIdentity(clock, transactions, { name: "staging", key });
  } catch (error) {
    log.error("api.start_refused", errorFields(error));
    throw error;
  }
}
