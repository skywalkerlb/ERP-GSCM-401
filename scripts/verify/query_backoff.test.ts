import { test } from "node:test";
import assert from "node:assert/strict";
import {
  FALLBACK_REFETCH_MS,
  REPEATED_TIMEOUT_POLL_MS,
  TIMEOUT_POLL_MS,
  isTimeoutError,
  pollIntervalFor,
  queryClient,
} from "../../src/lib/queryClient";

test("isTimeoutError recognises statement, gateway and fetch timeouts", () => {
  assert.equal(isTimeoutError({ code: "57014" }), true);
  assert.equal(isTimeoutError(new Error("canceling statement due to statement timeout")), true);
  assert.equal(isTimeoutError(new Error("Statement Timeout")), true);
  assert.equal(isTimeoutError(new Error("upstream request timeout")), true);
  assert.equal(isTimeoutError(new TypeError("Failed to fetch")), true);
  assert.equal(isTimeoutError(new Error("NetworkError when attempting to fetch resource.")), true);
  for (const status of [408, 504, 522, 524]) assert.equal(isTimeoutError({ status, message: "x" }), true);
});

test("isTimeoutError ignores ordinary failures", () => {
  assert.equal(isTimeoutError(null), false);
  assert.equal(isTimeoutError(undefined), false);
  assert.equal(isTimeoutError(new Error("Only 4 Original glazed left at Provo")), false);
  assert.equal(isTimeoutError({ code: "42501", message: "permission denied" }), false);
  assert.equal(isTimeoutError({ status: 500, message: "boom" }), false);
  assert.equal(isTimeoutError(new Error("network")), false);
});

test("pollIntervalFor keeps the fallback unless a read keeps timing out", () => {
  const timeout = { code: "57014" };
  assert.equal(pollIntervalFor({ status: "success", error: null, fetchFailureCount: 0 }), FALLBACK_REFETCH_MS);
  assert.equal(pollIntervalFor({ status: "pending", error: null, fetchFailureCount: 0 }), FALLBACK_REFETCH_MS);
  assert.equal(pollIntervalFor({ status: "error", error: new Error("permission denied"), fetchFailureCount: 3 }), FALLBACK_REFETCH_MS);
  assert.equal(pollIntervalFor({ status: "success", error: timeout, fetchFailureCount: 2 }), FALLBACK_REFETCH_MS);
  assert.equal(pollIntervalFor({ status: "error", error: timeout, fetchFailureCount: 1 }), TIMEOUT_POLL_MS);
  assert.equal(pollIntervalFor({ status: "error", error: timeout, fetchFailureCount: 2 }), REPEATED_TIMEOUT_POLL_MS);
  assert.equal(pollIntervalFor({ status: "error", error: timeout, fetchFailureCount: 5 }), REPEATED_TIMEOUT_POLL_MS);
  assert.equal(TIMEOUT_POLL_MS, 120_000);
  assert.equal(REPEATED_TIMEOUT_POLL_MS, 300_000);
});

test("default query options back off, skip focus refetch on timeout errors and retry once otherwise", () => {
  const { refetchInterval, refetchOnWindowFocus, retry } = queryClient.getDefaultOptions().queries as any;
  const failed = (error: unknown, fetchFailureCount = 1) => ({ state: { status: "error", error, fetchFailureCount } });
  assert.equal(refetchInterval(failed({ code: "57014" })), TIMEOUT_POLL_MS);
  assert.equal(refetchInterval({ state: { status: "success", error: null, fetchFailureCount: 0 } }), FALLBACK_REFETCH_MS);
  assert.equal(refetchOnWindowFocus(failed({ code: "57014" })), false);
  assert.equal(refetchOnWindowFocus(failed(new Error("permission denied"))), true);
  assert.equal(refetchOnWindowFocus({ state: { status: "success", error: null, fetchFailureCount: 0 } }), true);
  assert.equal(retry(0, { code: "57014" }), false);
  assert.equal(retry(0, new Error("network")), true);
  assert.equal(retry(1, new Error("network")), false);
  assert.equal(retry(0, new TypeError("Failed to fetch")), true);
  assert.equal(retry(0, new Error("canceling statement due to statement timeout")), false);
});
