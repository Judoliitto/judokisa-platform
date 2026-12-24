// The Mailpit adapter and the send loop, without a database or Mailpit.
import assert from "node:assert/strict";
import { createServer, type RequestListener } from "node:http";
import type { AddressInfo } from "node:net";
import { describe, it } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { createLogger } from "@judokisa/log";
import { mailpitAdapter } from "../src/notifications/adapters/mailpit.ts";
import { deliveryFor } from "../src/notifications/adapters/choose.ts";
import { stubDelivery } from "../src/notifications/adapters/stub.ts";
import { EmailError } from "../src/notifications/email.ts";
import { startSending } from "../src/notifications/send-loop.ts";
import { readApiConfig } from "../src/config.ts";

const email = { to: "sanna.lehtinen@example.com", subject: "Hei", text: "Teksti" };

async function withServer(listener: RequestListener, use: (url: string) => Promise<void>) {
  const server = createServer(listener);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    await use(`http://127.0.0.1:${String((server.address() as AddressInfo).port)}`);
  } finally {
    server.closeAllConnections();
    server.close();
  }
}
const send = (url: string, signal = new AbortController().signal) =>
  mailpitAdapter(url).send(email, signal);

describe("the Mailpit adapter", () => {
  it("returns Mailpit's ID, and null when the answer has none", async () => {
    for (const [answer, expected] of [
      ['{"ID":"abc"}', "abc"],
      ["ok", null],
    ] as const) {
      await withServer(
        (_request, response) => response.end(answer),
        async (url) => {
          assert.equal(await send(url), expected);
        },
      );
    }
  });

  it("hard rule 2: a refusal keeps the status only, not the answer that repeats the address", async () => {
    await withServer(
      (_request, response) => response.writeHead(400).end(`{"Error":"bad address ${email.to}"}`),
      async (url) => {
        await assert.rejects(send(url), (error: unknown) => {
          assert.ok(error instanceof EmailError);
          assert.deepEqual([error.reason, error.httpStatus], ["mailpit_refused", 400]);
          assert.equal(error.cause, undefined);
          assert.doesNotMatch(error.message, /@/);
          return true;
        });
      },
    );
  });

  it("stops when the signal aborts", async () => {
    await withServer(
      () => undefined,
      async (url) => {
        await assert.rejects(send(url, AbortSignal.timeout(20)), /mailpit_unreachable/);
      },
    );
  });
});

describe("the email setting", () => {
  const local = { JUDOKISA_ENV: "local" };

  it("AC-NTF-010: without it nothing is stored, and with it messages carry the web address", () => {
    assert.equal(deliveryFor(readApiConfig(local)), stubDelivery);
    const config = readApiConfig({
      ...local,
      JUDOKISA_MAILPIT_URL: "http://localhost:8025",
      JUDOKISA_WEB_PORT: "5199",
    });
    assert.equal(config.email?.siteUrl, "http://localhost:5199");
    assert.notEqual(deliveryFor(config), stubDelivery);
  });

  it("refuses something that is not an http address, without printing it", () => {
    assert.throws(
      () => readApiConfig({ ...local, JUDOKISA_MAILPIT_URL: "smtp://user:pw@localhost" }),
      (error: Error) => /JUDOKISA_MAILPIT_URL/.test(error.message) && !/pw/.test(error.message),
    );
  });
});

describe("the send loop", () => {
  it("runs at once, and stop waits for the message that is being sent", async () => {
    const started = Promise.withResolvers<undefined>();
    let finished = false;
    const loop = startSending(
      {
        sendDue: async (stop) => {
          started.resolve(undefined);
          await delay(30);
          finished = true;
          assert.equal(stop?.aborted, true);
          return { sent: 1, dropped: 0, waiting: 0, failed: 0 };
        },
      },
      createLogger({ sink: () => undefined }),
    );
    await started.promise;
    await loop.stop();
    assert.equal(finished, true);
  });

  it("logs an error of the database as a code and goes on", async () => {
    const lines: string[] = [];
    const failed = Promise.withResolvers<undefined>();
    const loop = startSending(
      { sendDue: () => Promise.reject(new Error(`row of ${email.to}`)) },
      createLogger({
        sink: (line) => {
          lines.push(line);
          failed.resolve(undefined);
        },
      }),
    );
    await failed.promise;
    await loop.stop();
    assert.match(lines[0] ?? "", /messages\.run_failed/);
    assert.doesNotMatch(lines[0] ?? "", /@/);
  });
});
