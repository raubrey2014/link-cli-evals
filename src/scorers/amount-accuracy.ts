import { SpendRequestOutput } from "../datasets/spend-request";

// Code-based scorer: deterministic and cheap. Always prefer code over LLM when
// the criterion is binary and well-defined. Amount in cents must be exact.
export function AmountAccuracy({
  output,
  expected,
}: {
  output: SpendRequestOutput;
  expected: SpendRequestOutput;
}) {
  const correct = output.amount_cents === expected.amount_cents;
  return {
    name: "AmountAccuracy",
    score: correct ? 1 : 0,
    metadata: {
      expected_cents: expected.amount_cents,
      actual_cents: output.amount_cents,
      diff_cents: output.amount_cents - expected.amount_cents,
    },
  };
}

// Separate scorer for context length — code is authoritative here (SKILL.md says >100 chars).
// Keeping it separate means Braintrust shows it as its own metric in the dashboard,
// so you can see at a glance which cases fail on length vs quality.
export function ContextLength({ output }: { output: SpendRequestOutput }) {
  const len = output.context?.length ?? 0;
  const MIN = 100;
  return {
    name: "ContextLength",
    score: len >= MIN ? 1 : 0,
    metadata: { char_count: len, min_required: MIN },
  };
}
