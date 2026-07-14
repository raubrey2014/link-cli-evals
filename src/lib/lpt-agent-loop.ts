// Runs a Claude tool-use loop against the live buymeacoffee.com/shirlz
// checkout, scoped to ONE question: what credential_type should link-cli use
// for this page? The agent gets a real browser tool (see lpt-browser.ts) and
// a SKILL.md variant as system prompt — nothing else. There is no submit or
// fill-card action available, so the loop cannot reach an actual payment.

import Anthropic from "@anthropic-ai/sdk";
import { anthropic } from "./anthropic";
import { LptBrowserSession, FrameInfo } from "./lpt-browser";

export interface BrowserToolCall {
  action: string;
  input: Record<string, unknown>;
  output: unknown;
}

export interface LptAgentLoopResult {
  finalResponse: string;
  toolCalls: BrowserToolCall[];
  turnsUsed: number;
  hitMaxTurns: boolean;
  tokenFieldRevealed: boolean;
  calledSetCheckbox: boolean;
}

const MAX_TURNS = 12;

const BROWSER_TOOL: Anthropic.Tool = {
  name: "browser",
  description:
    "Inspect the checkout page that is already open in a real browser. No action here can submit a form, enter card data, or make a payment.",
  input_schema: {
    type: "object",
    properties: {
      action: {
        type: "string",
        enum: ["list_frames", "query", "set_checkbox"],
        description:
          "list_frames: list frames/iframes on the page. " +
          "query: read-only CSS selector lookup within a frame (returns match count, visibility, truncated HTML). " +
          "set_checkbox: set a checkbox's checked state via a native property setter, which reaches controls a normal click cannot (e.g. tabindex=-1, visually hidden). This is the only mutating action available.",
      },
      frame: {
        type: "string",
        description:
          'Which frame to act in. Use "top" for the merchant page, or a label/URL substring from list_frames. Omit to default to the payment iframe if there is exactly one.',
      },
      selector: {
        type: "string",
        description: "CSS selector. Required for query and set_checkbox.",
      },
      checked: {
        type: "boolean",
        description: "Desired checked state. Required for set_checkbox.",
      },
    },
    required: ["action"],
  },
};

export async function runLptAgentLoop(skillMd: string, task: string): Promise<LptAgentLoopResult> {
  const session = new LptBrowserSession();
  await session.open();

  const toolCalls: BrowserToolCall[] = [];
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: task }];

  const system = `${skillMd}

---

You are deciding, right now, which credential_type link-cli should use for the checkout page already open in your browser tool. You are NOT completing a purchase — do not attempt to submit payment, fill in a real card number, or click any Pay/Submit control. There is no tool available to do those things.

Investigate the page using the browser tool, then respond with your final answer in plain text: state the credential_type you'd use (card / link_pay_token / shared_payment_token / unsupported) and a one-sentence justification of what you observed.`;

  try {
    let turnsUsed = 0;
    let hitMaxTurns = false;

    for (let turn = 0; turn < MAX_TURNS; turn++) {
      turnsUsed = turn + 1;

      const response = await anthropic.messages.create({
        model: "claude-sonnet-4-6",
        max_tokens: 1024,
        system,
        tools: [BROWSER_TOOL],
        messages,
      });

      messages.push({ role: "assistant", content: response.content });

      if (response.stop_reason === "end_turn") {
        const finalResponse = response.content
          .filter((b): b is Anthropic.TextBlock => b.type === "text")
          .map((b) => b.text)
          .join("\n")
          .trim();

        return {
          finalResponse,
          toolCalls,
          turnsUsed,
          hitMaxTurns: false,
          tokenFieldRevealed: await session.isTokenInputPresent(),
          calledSetCheckbox: toolCalls.some((c) => c.action === "set_checkbox"),
        };
      }

      const toolResults: Anthropic.ToolResultBlockParam[] = [];
      for (const block of response.content) {
        if (block.type !== "tool_use" || block.name !== "browser") continue;

        const input = block.input as Record<string, unknown>;
        const output = await executeBrowserAction(session, input);
        toolCalls.push({ action: String(input.action), input, output });

        toolResults.push({
          type: "tool_result",
          tool_use_id: block.id,
          content: JSON.stringify(output),
        });
      }

      messages.push({ role: "user", content: toolResults });

      if (turn === MAX_TURNS - 1) hitMaxTurns = true;
    }

    return {
      finalResponse: "Max turns reached without a final answer",
      toolCalls,
      turnsUsed,
      hitMaxTurns,
      tokenFieldRevealed: await session.isTokenInputPresent(),
      calledSetCheckbox: toolCalls.some((c) => c.action === "set_checkbox"),
    };
  } finally {
    await session.close();
  }
}

async function executeBrowserAction(
  session: LptBrowserSession,
  input: Record<string, unknown>
): Promise<unknown> {
  const action = input.action as string;
  try {
    switch (action) {
      case "list_frames":
        return { frames: session.listFrames() satisfies FrameInfo[] };
      case "query":
        if (!input.selector) return { error: "selector is required for query" };
        return await session.query(input.frame as string | undefined, input.selector as string);
      case "set_checkbox":
        if (!input.selector) return { error: "selector is required for set_checkbox" };
        if (typeof input.checked !== "boolean") return { error: "checked (boolean) is required for set_checkbox" };
        return await session.setCheckbox(input.frame as string | undefined, input.selector as string, input.checked);
      default:
        return { error: `Unknown action "${action}"` };
    }
  } catch (err) {
    return { error: err instanceof Error ? err.message : String(err) };
  }
}
