const RESULT_COPY = {
  approved: {
    accepted: true,
    title: "Guest accepted",
    description: "The guest has been approved for entry.",
  },
  already: {
    accepted: true,
    title: "Already accepted",
    description: "This guest was approved earlier.",
  },
  unknown: {
    accepted: false,
    title: "Guest not found",
    description: "This code does not match a guest invitation.",
  },
  invalid: {
    accepted: false,
    title: "Guest not accepted",
    description: "This QR code is not a wedding entry pass.",
  },
  error: {
    accepted: false,
    title: "Guest not accepted",
    description: "We couldn't check this guest.",
  },
};

export function approvalOutcomeToCheckInResult(outcome) {
  if (!outcome?.guest) return { kind: "unknown" };
  return {
    kind: outcome.alreadyApproved ? "already" : "approved",
    guest: outcome.guest,
  };
}

export function checkInResultCopy(result) {
  const copy = RESULT_COPY[result?.kind] || RESULT_COPY.error;
  if (result?.kind === "error" && result.message) {
    return { ...copy, description: result.message };
  }
  return copy;
}
