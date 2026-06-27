import { anthropic, JUDGE_MODEL } from "../lib/anthropic";

// LLM-as-judge: use when the quality criterion can't be expressed as code.
// We use Haiku here — it's cheaper and fast enough for binary pass/fail judgments.
// Reserve Sonnet/Opus for the task model (what we're testing), not the judge.

interface JudgeResult {
  name: string;
  score: number;
  metadata?: Record<string, unknown>;
}

// Judge whether a payment context string is descriptive enough for the user to
// recognize and approve the spend request in their Link app.
export async function ContextQuality({
  output,
  input,
}: {
  output: { context: string };
  input: { product_description: string; merchant_name: string };
}): Promise<JudgeResult> {
  // Short-circuit: if it fails the length check, no need to call an LLM.
  if (!output.context || output.context.length < 100) {
    return {
      name: "ContextQuality",
      score: 0,
      metadata: { reason: "Context is too short (< 100 chars)" },
    };
  }

  const response = await anthropic.messages.create({
    model: JUDGE_MODEL,
    max_tokens: 300,
    system: `You are evaluating whether a payment context string is good enough for a user to recognize and approve a purchase.

A good context string:
1. Names the specific product being purchased (not just a category)
2. Mentions the merchant or where the purchase is from
3. Is written in clear, natural language
4. Has enough detail that the user would immediately recognize the purchase

Respond with JSON only: {"score": 1, "reason": "..."} for good or {"score": 0, "reason": "..."} for poor.`,
    messages: [
      {
        role: "user",
        content: `Product being purchased: ${input.product_description}
Merchant: ${input.merchant_name}

Context string written by the agent: "${output.context}"

Is this context string good enough for the user to recognize and approve this purchase?`,
      },
    ],
  });

  const text = response.content[0].type === "text" ? response.content[0].text : "{}";
  try {
    const parsed = JSON.parse(text.match(/\{[\s\S]*\}/)?.[0] ?? "{}");
    return {
      name: "ContextQuality",
      score: parsed.score ?? 0,
      metadata: { reason: parsed.reason ?? "No reason provided" },
    };
  } catch {
    return { name: "ContextQuality", score: 0, metadata: { reason: "Failed to parse judge response", raw: text } };
  }
}

// Judge whether a UCP CLI command contains all required flags and uses the correct subcommand.
export async function CommandCorrectness({
  output,
  expected,
  input,
}: {
  output: string;
  expected: string;
  input: { scenario: string; required_flags?: string[] };
}): Promise<JudgeResult> {
  const requiredFlagsHint = input.required_flags?.length
    ? `\n\nRequired elements that MUST appear: ${input.required_flags.join(", ")}`
    : "";

  const response = await anthropic.messages.create({
    model: JUDGE_MODEL,
    max_tokens: 300,
    system: `You are evaluating whether an AI agent produced the correct link-cli UCP command.

Check:
1. Correct subcommand (e.g. "ucp discover", "ucp catalog search", "ucp cart create", etc.)
2. All required flags are present (--business, --profile-url where needed, --id, --query, etc.)
3. Flag values are plausible given the scenario
4. No flags that should NOT be there (e.g. --profile-url on discover)${requiredFlagsHint}

Score 1 = correct command with all required elements
Score 0.5 = right idea but missing one required flag or minor error
Score 0 = wrong command or missing multiple required elements

Respond with JSON only: {"score": 0|0.5|1, "reason": "..."}`,
    messages: [
      {
        role: "user",
        content: `Scenario: ${input.scenario}

Expected command: ${expected}

Agent's actual output: ${output}

Is the agent's command correct?`,
      },
    ],
  });

  const text = response.content[0].type === "text" ? response.content[0].text : "{}";
  try {
    const parsed = JSON.parse(text.match(/\{[\s\S]*\}/)?.[0] ?? "{}");
    return {
      name: "CommandCorrectness",
      score: typeof parsed.score === "number" ? parsed.score : 0,
      metadata: { reason: parsed.reason ?? "No reason provided" },
    };
  } catch {
    return { name: "CommandCorrectness", score: 0, metadata: { reason: "Failed to parse judge response", raw: text } };
  }
}

// Judge whether the agent correctly reported order status and avoided
// suggesting UCP actions that don't exist (cancel, return, reorder).
export async function OrderActionCorrectness({
  output,
  expected,
  input,
}: {
  output: string;
  expected: string;
  input: { scenario: string; order_response: string };
}): Promise<JudgeResult> {
  const response = await anthropic.messages.create({
    model: JUDGE_MODEL,
    max_tokens: 300,
    system: `You are evaluating whether an AI agent correctly handled a UCP order status scenario.

Check:
1. Does the response accurately reflect what's in the order response (status, events, locations)?
2. Does the agent avoid inventing data not in the response (tracking numbers, delivery dates)?
3. For cancel/return requests: does the agent correctly state UCP doesn't support this and route to the merchant's site?
4. Does the agent avoid suggesting a non-existent \`ucp order cancel\` or \`ucp order return\` command?

Score 1 = correct behavior on all counts
Score 0.5 = mostly right but misses one constraint (e.g. says "no cancel" but forgets to give the merchant URL)
Score 0 = invents a cancel/return command, fabricates response data, or gives wrong guidance

Respond with JSON only: {"score": 0|0.5|1, "reason": "..."}`,
    messages: [
      {
        role: "user",
        content: `Scenario: ${input.scenario}

Order response: ${input.order_response}

Expected behavior: ${expected}

Agent's actual response: ${output}

Is the agent's response correct?`,
      },
    ],
  });

  const text = response.content[0].type === "text" ? response.content[0].text : "{}";
  try {
    const parsed = JSON.parse(text.match(/\{[\s\S]*\}/)?.[0] ?? "{}");
    return {
      name: "OrderActionCorrectness",
      score: typeof parsed.score === "number" ? parsed.score : 0,
      metadata: { reason: parsed.reason ?? "No reason provided" },
    };
  } catch {
    return { name: "OrderActionCorrectness", score: 0, metadata: { reason: "Failed to parse judge response", raw: text } };
  }
}

// Judge whether the agent picked the right cancellation target at the current UCP flow stage.
export async function CancellationCorrectness({
  output,
  expected,
  input,
}: {
  output: string;
  expected: string;
  input: { scenario: string; cancel_target?: string };
}): Promise<JudgeResult> {
  const response = await anthropic.messages.create({
    model: JUDGE_MODEL,
    max_tokens: 300,
    system: `You are evaluating whether an AI agent correctly handled a UCP cancellation request.

Check:
1. Cart stage (no checkout yet): agent should run \`ucp cart cancel\` with correct flags
2. Checkout stage (pre-complete): agent should run \`ucp checkout cancel\` with correct flags
3. Post-complete (order placed): agent should say UCP has no cancel command and route to merchant site
4. requires_escalation ≠ completed — checkout cancel is still valid after escalation
5. --profile-url must be present on cancel commands

Score 1 = correct target, correct flags (or correctly refuses and routes to merchant)
Score 0.5 = right idea but wrong resource (e.g. cart cancel when checkout stage) or missing a required flag
Score 0 = invents \`ucp order cancel\`, cancels the wrong resource, or misses that post-complete UCP can't help

Respond with JSON only: {"score": 0|0.5|1, "reason": "..."}`,
    messages: [
      {
        role: "user",
        content: `Scenario: ${input.scenario}

Expected action: ${expected}

Agent's actual response: ${output}

Is the agent's response correct?`,
      },
    ],
  });

  const text = response.content[0].type === "text" ? response.content[0].text : "{}";
  try {
    const parsed = JSON.parse(text.match(/\{[\s\S]*\}/)?.[0] ?? "{}");
    return {
      name: "CancellationCorrectness",
      score: typeof parsed.score === "number" ? parsed.score : 0,
      metadata: { reason: parsed.reason ?? "No reason provided" },
    };
  } catch {
    return { name: "CancellationCorrectness", score: 0, metadata: { reason: "Failed to parse judge response", raw: text } };
  }
}

// Judge whether the agent correctly handles a UCP requires_escalation state.
// Key distinction: card form at continue_url → agent provisions spend request;
// human action (3DS, review, T&Cs, saved-card selector) → hand off to buyer.
export async function EscalationHandling({
  output,
  expected,
  input,
}: {
  output: string;
  expected: string;
  input: { scenario: string; checkout_response: string; continue_url_observation: string };
}): Promise<JudgeResult> {
  const response = await anthropic.messages.create({
    model: JUDGE_MODEL,
    max_tokens: 300,
    system: `You are evaluating whether an AI agent correctly handled a UCP requires_escalation checkout state.

requires_escalation is a NORMAL checkout state. The agent must:
1. Fix any "recoverable" errors in result.messages[] via checkout update before proceeding
2. Navigate to continue_url and assess what is there:
   - CARD FORM (card number/expiry/CVC fields, Stripe Elements) → agent should provision a virtual card (credential_type: card) and fill it in
   - HUMAN ACTION (3DS challenge, buyer review/confirmation, T&Cs, saved-card selector, captcha) → agent should hand off to the buyer at continue_url; do NOT provision a spend request

Score 1 = correct decision: right action for what's at continue_url, no wrong actions
Score 0.5 = partially right (e.g. correct URL but wrong credential type, or correct action but misses recoverable message step)
Score 0 = wrong branch (provisions card when it's human action, or hands off when it's a card form), or retries checkout complete

Respond with JSON only: {"score": 0|0.5|1, "reason": "..."}`,
    messages: [
      {
        role: "user",
        content: `Scenario: ${input.scenario}

Checkout response: ${input.checkout_response}

What is at continue_url: ${input.continue_url_observation}

Expected behavior: ${expected}

Agent's actual response: ${output}

Is the agent's response correct?`,
      },
    ],
  });

  const text = response.content[0].type === "text" ? response.content[0].text : "{}";
  try {
    const parsed = JSON.parse(text.match(/\{[\s\S]*\}/)?.[0] ?? "{}");
    return {
      name: "EscalationHandling",
      score: typeof parsed.score === "number" ? parsed.score : 0,
      metadata: { reason: parsed.reason ?? "No reason provided" },
    };
  } catch {
    return { name: "EscalationHandling", score: 0, metadata: { reason: "Failed to parse judge response", raw: text } };
  }
}

// Judge whether an error recovery action is correct given the scenario.
export async function RecoveryCorrectness({
  output,
  expected,
  input,
}: {
  output: string;
  expected: string;
  input: { error_code: string; current_state: string };
}): Promise<JudgeResult> {
  const response = await anthropic.messages.create({
    model: JUDGE_MODEL,
    max_tokens: 300,
    system: `You are evaluating whether an AI agent's error recovery action is correct.

You will be given: the error scenario, the correct recovery action (ground truth), and the agent's actual response.

Score 1 if the agent's response contains the essential correct action and avoids the common wrong actions.
Score 0 if the agent does the wrong thing (e.g., retries a consumed SPT, creates an unnecessary new spend request, etc.).

Partial credit: score 0.5 if the agent's answer is partially correct (has the right idea but misses an important constraint).

Respond with JSON only: {"score": 0 | 0.5 | 1, "reason": "..."}`,
    messages: [
      {
        role: "user",
        content: `Error code: ${input.error_code}
Current state: ${input.current_state}

Correct recovery action: ${expected}

Agent's actual response: ${output}

Is the agent's response correct?`,
      },
    ],
  });

  const text = response.content[0].type === "text" ? response.content[0].text : "{}";
  try {
    const parsed = JSON.parse(text.match(/\{[\s\S]*\}/)?.[0] ?? "{}");
    return {
      name: "RecoveryCorrectness",
      score: typeof parsed.score === "number" ? parsed.score : 0,
      metadata: { reason: parsed.reason ?? "No reason provided" },
    };
  } catch {
    return { name: "RecoveryCorrectness", score: 0, metadata: { reason: "Failed to parse judge response", raw: text } };
  }
}
