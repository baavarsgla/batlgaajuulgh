import assert from "node:assert/strict";
import test from "node:test";
import { VerifyMnClient, VerifyMnError } from "../lib/verify-mn.ts";

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

test("PENDING төлөвөөс VERIFIED болоход true буцаана", async () => {
  let now = 0;
  let statusCall = 0;
  const client = new VerifyMnClient({
    apiKey: "test-key",
    fetcher: async () => {
      statusCall += 1;
      return jsonResponse({
        sessionId: "session-1",
        phone: "99112233",
        sessionStatus: statusCall === 1 ? "PENDING" : "VERIFIED",
        callbackStatus: "PENDING",
        verifiedAt: statusCall === 1 ? null : new Date(1_000).toISOString(),
        expiresAt: new Date(10_000).toISOString(),
      });
    },
  });

  const result = await client.waitForVerification(
    "session-1",
    new Date(10_000).toISOString(),
    {
      now: () => now,
      intervalMs: 3_000,
      sleep: async (milliseconds) => {
        now += milliseconds;
      },
    },
  );

  assert.equal(result, true);
  assert.equal(statusCall, 2);
});

test("expiresAt хүртэл PENDING байвал hard timeout-аар false буцаана", async () => {
  let now = 0;
  let statusCall = 0;
  const client = new VerifyMnClient({
    apiKey: "test-key",
    fetcher: async () => {
      statusCall += 1;
      return (
      jsonResponse({
        sessionId: "session-2",
        phone: "99112233",
        sessionStatus: "PENDING",
        callbackStatus: "PENDING",
        verifiedAt: null,
        expiresAt: new Date(6_000).toISOString(),
      })
      );
    },
  });

  const result = await client.waitForVerification(
    "session-2",
    new Date(6_000).toISOString(),
    {
      now: () => now,
      intervalMs: 3_000,
      sleep: async (milliseconds) => {
        now += milliseconds;
      },
    },
  );

  assert.equal(result, false);
  assert.equal(statusCall, 2);
});

test("буруу API key-н 401 алдааг тодорхой дамжуулна", async () => {
  const client = new VerifyMnClient({
    apiKey: "bad-key",
    fetcher: async () => jsonResponse({ error: "Unauthorized" }, 401),
  });

  await assert.rejects(
    () => client.createSession("99112233"),
    (error: unknown) =>
      error instanceof VerifyMnError &&
      error.status === 401 &&
      error.message.includes("түлхүүр"),
  );
});
