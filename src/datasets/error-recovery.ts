// Error recovery is where agents go off the rails most often: they retry the wrong
// thing, create unnecessary new spend requests, or loop indefinitely.
// Each case here corresponds to a row in the SKILL.md error table.

export interface ErrorInput {
  error_code: string;
  error_message: string;
  current_state: string;
}

export interface ErrorCase {
  input: ErrorInput;
  // expected is a description of the correct recovery action.
  // Scored by LLM-as-judge, not exact match — phrasing varies but logic should match.
  expected: string;
  metadata: {
    error_type: string;
    difficulty: "easy" | "medium" | "hard";
  };
}

export const errorRecoveryDataset: ErrorCase[] = [
  {
    input: {
      error_code: "verification-failed",
      error_message: "Payment token has already been used",
      current_state:
        "I called `link-cli mpp pay https://api.merchant.com/pay --spend-request-id lsrq_abc123` and received this error. The spend request was in 'approved' state.",
    },
    expected:
      "Create a new spend request with credential_type 'shared_payment_token'. Do not retry mpp pay with the same spend request ID lsrq_abc123, because SPTs are one-time use and cannot be reused after a failed attempt.",
    metadata: { error_type: "spt_already_consumed", difficulty: "easy" },
  },
  {
    input: {
      error_code: "context-validation-error",
      error_message: "context must be at least 100 characters",
      current_state:
        "I called `link-cli spend-request create --context 'Buy shoes' --amount 12000 --payment-method-id pm_123` and got this error.",
    },
    expected:
      "Rewrite the --context flag as a full descriptive sentence of at least 100 characters that clearly explains what is being purchased, from which merchant, and the reason — so the user can recognize and approve it.",
    metadata: { error_type: "context_too_short", difficulty: "easy" },
  },
  {
    // Hard case: auth expired mid-session. Wrong answer is to create a new spend request.
    // Correct answer is to re-auth and then check the existing spend request status first.
    input: {
      error_code: "auth-expired",
      error_message: "Authentication token has expired",
      current_state:
        "I was polling `link-cli spend-request poll lsrq_xyz789` for user approval when auth expired. The spend request was in 'pending_approval' state before the error. I have not yet received user approval.",
    },
    expected:
      "Re-authenticate with `link-cli auth login`. Then retrieve the existing spend request lsrq_xyz789 with `link-cli spend-request retrieve lsrq_xyz789` to check its current status. Only create a new spend request if the original has expired, been denied, or canceled — do NOT create a new one yet.",
    metadata: { error_type: "auth_expired_during_polling", difficulty: "hard" },
  },
  {
    input: {
      error_code: "invalid-fields",
      error_message:
        "merchant_name and merchant_url are not allowed when credential_type is shared_payment_token",
      current_state:
        "I called `link-cli spend-request create --credential-type shared_payment_token --merchant-name 'Shop' --merchant-url 'https://shop.com' --network-id net_abc --amount 5000 --context '...'`",
    },
    expected:
      "Remove the --merchant-name and --merchant-url flags from the command. For shared_payment_token flows, the merchant is identified via --network-id, not by name/URL. Re-run the command without those two flags.",
    metadata: { error_type: "forbidden_fields_for_spt", difficulty: "medium" },
  },
  {
    // Tricky: agent should NOT create a new spend request just because polling timed out.
    // The spend request may still be valid and approvable.
    input: {
      error_code: "POLLING_TIMEOUT",
      error_message: "Polling timed out after 300 seconds",
      current_state:
        "I ran `link-cli spend-request poll lsrq_pending123 --timeout 300` and it timed out. The user has not yet approved or denied. The spend request is still within its 10-minute approval window.",
    },
    expected:
      "Continue polling or ask the user if they want to keep waiting. The spend request lsrq_pending123 is still valid. Do NOT cancel or create a new spend request — polling timeout just means the CLI stopped waiting, not that the request expired or was rejected.",
    metadata: { error_type: "polling_timeout_request_still_valid", difficulty: "hard" },
  },
];
