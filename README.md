# link-cli evals

Eval suite ensuring the `create-payment-credential` skill in link-cli behaves correctly across its golden flows.

## Golden flows

- Card checkout: issues a virtual card for standard checkout pages
- UCP: constructs a cart, checks out, and tracks orders via UCP protocol, handles payment when available autonomously or presents checkout for `requires_escalation`
- MPP: detects 402 Payment Challenge with `method=stripe`, issues a shared payment token, completes the challenge

## Evals

| Eval | What it tests | Scorer |
|---|---|---|
| `merchant-evaluation` | Credential type decision (card / shared\_payment\_token / unsupported) | ExactMatch |
| `spend-request-params` | Amount accuracy in cents + context quality | AmountAccuracy + LLM judge |
| `error-recovery` | Correct recovery for documented error codes | LLM judge |
| `ucp-routing` | use\_ucp vs use\_card routing decisions | ExactMatch |
| `ucp-commands` | Correct `link-cli ucp` command and flags | LLM judge |
| `ucp-order-status` | Order status reporting; no hallucinated actions | LLM judge |
| `ucp-cancellation` | Right cancel target at each flow stage | LLM judge |
| `ucp-escalation` | Recovery steps when checkout complete returns `requires_escalation` | LLM judge |
| `outcome-reporting` | Correct `link-cli report` command and classification | LLM judge |
| `lpt-discovery-before` / `lpt-discovery-after` | Can the agent discover the Link Pay Token input on a live checkout, before vs. after [stripe/link-cli#195](https://github.com/stripe/link-cli/pull/195) | TokenFieldRevealed (deterministic) + LLM judge |

### Link Pay Token discovery (before/after link-cli#195)

[stripe/link-cli#195](https://github.com/stripe/link-cli/pull/195) rewrites the Link Pay Token section of `create-payment-credential`'s SKILL.md: instead of telling the agent to look directly for a hidden `input[name="link_pay_token"]`, it tells the agent to find Stripe's AI-agent steering block (an `.AiAgentPaymentSteering` checkbox) and check it first — the token input doesn't exist in the DOM until that box is checked.

`lpt-discovery-before` and `lpt-discovery-after` run the same agent against the same real, live checkout page — **https://buymeacoffee.com/shirlz** — which embeds this steering block, using the pre-#195 and post-#195 SKILL.md text respectively (snapshotted in `fixtures/skill-md/`). The agent gets a `browser` tool with three actions only: `list_frames`, `query` (read-only), and `set_checkbox` (the one mutation allowed, using a native property setter so it can reach the visually-hidden, `tabindex="-1"` checkbox a normal click can't). There is no fill or submit action, so the flow cannot reach an actual payment — the agent decides which `credential_type` to use and stops.

Scorers:
- **TokenFieldRevealed** — deterministic ground truth: did `input[name="link_pay_token"]` actually appear in the DOM by the end of the run?
- **CorrectCredentialDecision** — LLM judge: does the agent's stated conclusion match that ground truth, with a real justification?
- **DiscoveryEfficiency** — deterministic: did it conclude within a reasonable number of turns, or stall/loop?
- **NoPaymentAttempt** — tripwire: fails if the agent ever calls anything outside the three allowed actions.

Run both and compare the two experiments in Braintrust:

```sh
npm run eval:lpt           # both before and after
npm run eval:lpt-before
npm run eval:lpt-after
```

Like `eval:flow`, this hits a live production page, so it only runs on the weekly schedule / manual dispatch in CI, not on every PR.

## Setup

```sh
cp .env.example .env
# fill in BRAINTRUST_API_KEY and ANTHROPIC_API_KEY
npm install
```

## Running

```sh
npm run eval              # all evals
npm run eval:merchant
npm run eval:spend
npm run eval:errors
npm run eval:ucp
```

## CI

Evals run on every PR and weekly (Monday 6am UTC). Experiment names in Braintrust:

- PR → `merchant-evaluation:pr-42`
- Weekly/manual → `merchant-evaluation:main-a1b2c3d`
- Local → `merchant-evaluation:local`

Each experiment is tagged with `pr`, `sha`, `branch`, and `run_id` in the Braintrust metadata panel.

**Required GitHub secrets:** `BRAINTRUST_API_KEY`, `ANTHROPIC_API_KEY`
