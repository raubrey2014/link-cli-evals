# link-cli evals

Eval suite ensuring the `create-payment-credential` skill in link-cli behaves correctly across its golden flows.

## Golden flows

- Card checkout: issues a virtual card for standard checkout pages
- UCP: constructs a cart, checks out, and tracks orders via UCP protocol, handles payment when available autonomously or presents checkout for `requires_escalation`
- MPP: detects 402 Payment Challenge with `method=stripe`, issues a shared payment token, completes the challenge

## Evals

Organized under `src/evals/` by which golden flow they exercise; `shared/` holds evals that cut across all three (routing, error recovery, reporting).

| Eval | What it tests | Scorer |
|---|---|---|
| **card/** | | |
| `spend-request` | Amount accuracy in cents + context quality | AmountAccuracy + LLM judge |
| `full-flow` | End-to-end auth → spend-request → card retrieve, verified against a real Stripe Payment Link checkout | LLM judge + Playwright |
| **ucp/** | | |
| `ucp-routing` | use\_ucp vs use\_card routing decisions | ExactMatch |
| `ucp-commands` | Correct `link-cli ucp` command and flags | LLM judge |
| `ucp-order-status` | Order status reporting; no hallucinated actions | LLM judge |
| `ucp-cancellation` | Right cancel target at each flow stage | LLM judge |
| `ucp-escalation` | Recovery steps when checkout complete returns `requires_escalation` | LLM judge |
| **mpp/** | | |
| `mpp-pay-before` / `mpp-pay-after` | Whether the [link-cli#202](https://github.com/stripe/link-cli/pull/202) `mpp pay` rework (one-shot 402 flow) actually gets agents off the old manual `mpp decode` + `spend-request create` sequence | LLM judge |
| **shared/** | | |
| `merchant-evaluation` | Credential type decision (card / shared\_payment\_token / unsupported) | ExactMatch |
| `error-recovery` | Correct recovery for documented error codes | LLM judge |
| `outcome-reporting` | Correct `link-cli report` command and classification | LLM judge |

## Setup

```sh
cp .env.example .env
# fill in BRAINTRUST_API_KEY and ANTHROPIC_API_KEY
npm install
```

## Running

```sh
npm run eval              # all evals
npm run eval:card
npm run eval:ucp
npm run eval:mpp             # mpp-pay-before + mpp-pay-after
npm run eval:merchant
npm run eval:errors
npm run eval:flow            # weekly/manual only — hits a live checkout page
```

## CI

Evals run on every PR and weekly (Monday 6am UTC). Experiment names in Braintrust:

- PR → `merchant-evaluation:pr-42`
- Weekly/manual → `merchant-evaluation:main-a1b2c3d`
- Local → `merchant-evaluation:local`

Each experiment is tagged with `pr`, `sha`, `branch`, and `run_id` in the Braintrust metadata panel.

**Required GitHub secrets:** `BRAINTRUST_API_KEY`, `ANTHROPIC_API_KEY`
