// EVAL: MPP pay command correctness — BEFORE stripe/link-cli#202
//
// Runs the agent against the pre-#202 SKILL.md, where `mpp pay` only accepts
// a pre-approved --spend-request-id. Completing a fresh 402 payment requires
// three manual steps: probe the URL yourself, run `mpp decode --challenge`
// to extract network_id, then `spend-request create --network-id ...`
// before finally calling `mpp pay --spend-request-id`.
//
// Run this and mpp-pay-after.eval.ts as separate Braintrust experiments
// (npm run eval:mpp) and compare CommandCorrectness across the two to see
// whether #202's one-shot `mpp pay` actually gets agents to drop the manual
// decode/create dance once the docs describe it.

import * as fs from "fs";
import * as path from "path";
import { Eval } from "braintrust";
import { anthropic, TASK_MODEL } from "../../lib/anthropic";
import { mppPayCommandsDataset } from "../../datasets/mpp-pay-commands";
import { CommandCorrectness } from "../../scorers/anthropic-judge";
import { experimentName, ciMetadata } from "../../lib/experiment-name";

const SKILL_MD_PATH = path.join(__dirname, "../../../fixtures/skill-md/before-mpp.md");

Eval("link-cli-create-payment-credential", {
  experimentName: experimentName("mpp-pay-before"),
  metadata: { ...ciMetadata(), eval_type: "unit", skill_variant: "before-202" },

  data: mppPayCommandsDataset.map((c) => ({
    input: c.input,
    expected: c.expectedBefore,
    metadata: { ...c.metadata, required_flags: c.metadata.required_flags_before },
  })),

  task: async (input): Promise<string> => {
    const skillMd = fs.readFileSync(SKILL_MD_PATH, "utf-8");
    const response = await anthropic.messages.create({
      model: TASK_MODEL,
      max_tokens: 600,
      system: `You are an AI agent implementing the "create-payment-credential" skill for Link CLI.

${skillMd}

---

Given the scenario below, list ONLY the exact link-cli command(s) you would run, in order, to complete the payment — no narration, no step headers, no explanation of what each command does. One command per line, with a one-line note above each command only if a step is not a command (e.g. "wait for user approval").`,
      messages: [{ role: "user", content: input.scenario }],
    });

    return response.content[0].type === "text" ? response.content[0].text.trim() : "";
  },

  scores: [CommandCorrectness],

  maxConcurrency: 3,
});
