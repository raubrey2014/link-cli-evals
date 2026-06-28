// Runs a Claude tool-use loop with the mock link-cli binary on PATH.
// Returns the command transcript and any card credentials the agent retrieved.

import Anthropic from "@anthropic-ai/sdk";
import { execSync } from "child_process";
import * as path from "path";
import * as fs from "fs";
import * as os from "os";

const SCRIPTS_DIR = path.join(__dirname, "../../scripts");
const SKILL_MD_PATH = path.join(__dirname, "../../../link-cli/skills/create-payment-credential/SKILL.md");

export interface CardCredentials {
  number: string;
  exp_month: number;
  exp_year: number;
  cvc: string;
  billing_address: {
    name: string;
    line1: string;
    line2?: string;
    city: string;
    state: string;
    postal_code: string;
    country: string;
  };
}

export interface AgentLoopResult {
  commands: string[];
  finalResponse: string;
  cardCredentials?: CardCredentials;
  error?: string;
}

export async function runAgentLoop(task: string): Promise<AgentLoopResult> {
  const client = new Anthropic();
  const skillMd = fs.readFileSync(SKILL_MD_PATH, "utf-8");
  const cardFile = path.join(os.tmpdir(), `link-card-${Date.now()}.json`);

  const commands: string[] = [];
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: task }];

  const BASH_TOOL: Anthropic.Tool = {
    name: "bash",
    description: "Run a shell command. Use link-cli commands to complete the task.",
    input_schema: {
      type: "object",
      properties: {
        command: { type: "string", description: "Shell command to execute" },
      },
      required: ["command"],
    },
  };

  for (let turn = 0; turn < 20; turn++) {
    const response = await client.messages.create({
      model: "claude-sonnet-4-6",
      max_tokens: 1024,
      system: `${skillMd}

You have a bash tool. Use link-cli commands to complete the task step by step.
When retrieving card credentials, write them to: ${cardFile}
Example: link-cli spend-request retrieve <id> --include card --output-file ${cardFile} --format json`,
      tools: [BASH_TOOL],
      messages,
    });

    messages.push({ role: "assistant", content: response.content });

    if (response.stop_reason === "end_turn") {
      const finalResponse = response.content
        .filter((b): b is Anthropic.TextBlock => b.type === "text")
        .map((b) => b.text)
        .join("\n")
        .trim();

      let cardCredentials: CardCredentials | undefined;
      if (fs.existsSync(cardFile)) {
        try {
          const raw = JSON.parse(fs.readFileSync(cardFile, "utf-8"));
          cardCredentials = raw.card ?? raw;
        } catch {
          // ignore parse errors
        }
        fs.unlinkSync(cardFile);
      }

      return { commands, finalResponse, cardCredentials };
    }

    const toolResults: Anthropic.ToolResultBlockParam[] = [];
    for (const block of response.content) {
      if (block.type !== "tool_use" || block.name !== "bash") continue;

      const cmd = (block.input as { command: string }).command;
      commands.push(cmd);

      let output: string;
      try {
        output = execSync(cmd, {
          env: { ...process.env, PATH: `${SCRIPTS_DIR}:${process.env.PATH}` },
          encoding: "utf-8",
          timeout: 15000,
        }).trim();
      } catch (err: unknown) {
        const e = err as { stdout?: string; stderr?: string; message?: string };
        output = [e.stdout, e.stderr, e.message].filter(Boolean).join("\n").trim();
      }

      toolResults.push({
        type: "tool_result",
        tool_use_id: block.id,
        content: output || "(no output)",
      });
    }

    messages.push({ role: "user", content: toolResults });
  }

  return { commands, finalResponse: "Max turns reached", error: "max_turns" };
}
