import assert from "node:assert/strict";
import { test } from "node:test";
import { approvalOutcomeToCheckInResult, checkInResultCopy } from "./checkInOutcome.js";

test("new approvals produce the accepted check-in result", () => {
  const guest = { id: "guest-one", firstName: "Mina", surname: "Rose" };
  const result = approvalOutcomeToCheckInResult({ guest, alreadyApproved: false });

  assert.deepEqual(result, { kind: "approved", guest });
  assert.equal(checkInResultCopy(result).accepted, true);
  assert.equal(checkInResultCopy(result).title, "Guest accepted");
});

test("repeat approvals are reported as already accepted", () => {
  const guest = { id: "guest-one", firstName: "Mina", surname: "Rose" };
  const result = approvalOutcomeToCheckInResult({ guest, alreadyApproved: true });

  assert.deepEqual(result, { kind: "already", guest });
  assert.equal(checkInResultCopy(result).accepted, true);
  assert.equal(checkInResultCopy(result).title, "Already accepted");
});

test("missing guests are rejected instead of appearing accepted", () => {
  const result = approvalOutcomeToCheckInResult(null);

  assert.deepEqual(result, { kind: "unknown" });
  assert.equal(checkInResultCopy(result).accepted, false);
  assert.equal(checkInResultCopy(result).title, "Guest not found");
});

test("invalid codes and approval errors have rejected popup copy", () => {
  const invalid = checkInResultCopy({ kind: "invalid" });
  const error = checkInResultCopy({ kind: "error", message: "Permission denied." });

  assert.equal(invalid.accepted, false);
  assert.equal(invalid.title, "Guest not accepted");
  assert.equal(error.accepted, false);
  assert.equal(error.description, "Permission denied.");
});
