import Anthropic from "@anthropic-ai/sdk";
import type { MessageCreateParamsNonStreaming } from "@anthropic-ai/sdk/resources/messages";
import { traced } from "braintrust";

const _anthropic = new Anthropic();

export const TASK_MODEL = "claude-sonnet-4-6";
export const JUDGE_MODEL = "claude-haiku-4-5-20251001";

// Wrap messages.create so each LLM call appears as a child span in Braintrust,
// with token counts and latency tracked per-call.
// Constrained to non-streaming since our evals never stream.
export const anthropic = {
  messages: {
    create: (params: MessageCreateParamsNonStreaming) =>
      traced(
        async (span) => {
          const response = await _anthropic.messages.create(params);
          span.log({
            input: params.messages,
            output: response.content,
            metadata: { model: params.model },
            metrics: {
              prompt_tokens: response.usage.input_tokens,
              completion_tokens: response.usage.output_tokens,
              tokens: response.usage.input_tokens + response.usage.output_tokens,
            },
          });
          return response;
        },
        { name: "anthropic.messages.create", type: "llm" }
      ),
  },
};
