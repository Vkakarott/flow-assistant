import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { withRetry } from "./retry";

const noDelay = { attempts: 3, baseDelayMs: 0 };

describe("withRetry", () => {
  it("returns the first successful result", async () => {
    let calls = 0;
    const result = await withRetry(async () => {
      calls += 1;
      return "ok";
    }, noDelay);

    assert.equal(result, "ok");
    assert.equal(calls, 1);
  });

  it("retries transient failures until a call succeeds", async () => {
    let calls = 0;
    const result = await withRetry(async () => {
      calls += 1;
      if (calls < 3) throw new Error("fetch failed");
      return "ok";
    }, noDelay);

    assert.equal(result, "ok");
    assert.equal(calls, 3);
  });

  it("rethrows the last error after exhausting the attempts", async () => {
    let calls = 0;
    await assert.rejects(
      withRetry(async () => {
        calls += 1;
        throw new Error(`failure ${calls}`);
      }, noDelay),
      /failure 3/
    );
    assert.equal(calls, 3);
  });
});
