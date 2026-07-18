#!/usr/bin/env node
// Turns a `braintrust eval ... --jsonl` run into a markdown report:
// an aggregate score table (same shape braintrust prints to the terminal),
// plus a per-experiment breakdown of every case that didn't score a perfect
// 1.0 — input, output, and the judge's stated reason — pulled from the
// Braintrust API using the experimentId embedded in each summary line.
// Without this you have to re-derive that by hand (project lookup ->
// experiment lookup -> fetch -> correlate root/score rows by root_span_id),
// which is exactly the manual digging this script replaces.
//
// Usage:
//   braintrust eval <files> --jsonl --no-progress-bars | tee results/<slug>.jsonl
//   node scripts/write-eval-summary.mjs "<Label>" results/<slug>.jsonl
//
// Reads from stdin instead of a file if the second argument is omitted.
// Writes results/<slug-of-label>.md (overwritten each run — deterministic
// path, not timestamped, so it's easy to find and diff between runs).
// Also appends to $GITHUB_STEP_SUMMARY when set, so CI runs show the same
// report on the workflow page instead of only in results/.

import { readFileSync, appendFileSync, writeFileSync, mkdirSync, existsSync } from "fs";

// braintrust's own process loads .env via dotenv internally, but that doesn't
// propagate across the pipe to this process — load it ourselves so
// BRAINTRUST_API_KEY is available here too without requiring callers to
// export it into their shell first.
if (!process.env.BRAINTRUST_API_KEY && existsSync(".env")) {
  for (const line of readFileSync(".env", "utf-8").split("\n")) {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (match && !process.env[match[1]]) process.env[match[1]] = match[2];
  }
}

const jobLabel = process.argv[2] || "Eval results";
const jsonlPath = process.argv[3];
const apiKey = process.env.BRAINTRUST_API_KEY;

const input = jsonlPath ? readFileSync(jsonlPath, "utf-8") : readFileSync(0, "utf-8");

const summaries = [];
for (const line of input.split("\n")) {
  const trimmed = line.trim();
  if (!trimmed.startsWith("{")) continue;
  try {
    const parsed = JSON.parse(trimmed);
    if (parsed.scores) summaries.push(parsed);
  } catch {
    // Not a summary line (progress output, etc.) — ignore.
  }
}

function formatScore(score) {
  const pct = (score.score * 100).toFixed(1).replace(/\.0$/, "");
  const diff = score.diff;
  if (diff === undefined || diff === 0 || Number.isNaN(diff)) return `${pct}%`;
  const diffPct = (diff * 100).toFixed(1).replace(/\.0$/, "");
  const sign = diff > 0 ? "+" : "";
  return `${pct}% (${sign}${diffPct}%)`;
}

function renderAggregateTable(rows) {
  const scoreNames = [...new Set(rows.flatMap((r) => Object.keys(r.scores)))];
  const header = ["Experiment", ...scoreNames, "Cost", "Duration"];
  const lines = [`| ${header.join(" | ")} |`, `| ${header.map(() => "---").join(" | ")} |`];
  for (const row of rows) {
    const name = row.experimentUrl ? `[${row.experimentName}](${row.experimentUrl})` : row.experimentName;
    const scoreCells = scoreNames.map((s) => (row.scores[s] ? formatScore(row.scores[s]) : "—"));
    const cost = row.metrics?.estimated_cost ? `$${row.metrics.estimated_cost.metric.toFixed(3)}` : "—";
    const duration = row.metrics?.duration ? `${row.metrics.duration.metric.toFixed(1)}s` : "—";
    lines.push(`| ${[name, ...scoreCells, cost, duration].join(" | ")} |`);
  }
  return lines.join("\n");
}

// Root eval rows (span_attributes.type "eval", is_root) hold input/output/
// metadata; score rows (type "score") sharing the same root_span_id hold the
// judge's verdict + reason. Correlate them the same way the Braintrust UI does.
async function fetchCaseBreakdown(experimentId) {
  const res = await fetch(`https://api.braintrust.dev/v1/experiment/${experimentId}/fetch`, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ limit: 1000 }),
  });
  if (!res.ok) throw new Error(`fetch failed: ${res.status}`);
  const data = await res.json();
  const events = data.events ?? [];

  const roots = events.filter((e) => e.span_attributes?.type === "eval" && e.is_root);
  const scoreRowsByRoot = new Map();
  for (const e of events) {
    if (e.span_attributes?.type !== "score") continue;
    const list = scoreRowsByRoot.get(e.root_span_id) ?? [];
    list.push(e);
    scoreRowsByRoot.set(e.root_span_id, list);
  }

  return roots.map((root) => {
    const scoreRows = scoreRowsByRoot.get(root.root_span_id) ?? [];
    const scores = scoreRows.map((s) => ({
      name: s.span_attributes?.name,
      value: Object.values(s.scores ?? {})[0],
      reason: s.metadata?.reason,
    }));
    return {
      scenarioType: root.metadata?.scenario_type,
      input: root.input,
      output: root.output,
      scores,
    };
  });
}

function truncate(value, max = 300) {
  const str = typeof value === "string" ? value : JSON.stringify(value);
  return str.length > max ? str.slice(0, max) + "…" : str;
}

const MAX_FAILING_CASES_SHOWN = 20;

function renderCaseBreakdown(cases) {
  const failing = cases.filter((c) => c.scores.some((s) => typeof s.value === "number" && s.value < 1));
  if (failing.length === 0) return "_All cases scored a perfect 1.0._";

  const lines = [];
  for (const c of failing.slice(0, MAX_FAILING_CASES_SHOWN)) {
    const scoreLabel = c.scores.map((s) => `${s.name}=${s.value}`).join(", ");
    lines.push(`<details><summary>${c.scenarioType ?? "case"} — ${scoreLabel}</summary>`, "");
    lines.push(`**Input:** ${truncate(c.input)}`, "");
    lines.push(`**Output:**\n\`\`\`\n${truncate(c.output, 600)}\n\`\`\``);
    for (const s of c.scores) {
      if (s.reason) lines.push(`\n**${s.name} reason:** ${s.reason}`);
    }
    lines.push("", "</details>", "");
  }
  if (failing.length > MAX_FAILING_CASES_SHOWN) {
    lines.push(`_...and ${failing.length - MAX_FAILING_CASES_SHOWN} more failing case(s), truncated._`);
  }
  return lines.join("\n");
}

let output;
if (summaries.length === 0) {
  output = `## ${jobLabel}\n\nNo evaluator summaries found in output — the run likely failed before any evaluator completed. Check the full job log.\n`;
} else {
  const parts = [`## ${jobLabel}`, "", renderAggregateTable(summaries), ""];

  const breakdowns = await Promise.all(
    summaries.map((row) =>
      apiKey
        ? fetchCaseBreakdown(row.experimentId).catch((err) => `_Could not fetch per-case detail: ${err.message}_`)
        : Promise.resolve("_Could not fetch per-case detail (no BRAINTRUST_API_KEY set)._")
    )
  );

  summaries.forEach((row, i) => {
    parts.push(`### ${row.experimentName}`, "");
    const breakdown = breakdowns[i];
    parts.push(Array.isArray(breakdown) ? renderCaseBreakdown(breakdown) : breakdown);
    parts.push("");
  });

  output = parts.join("\n");
}

const summaryTarget = process.env.GITHUB_STEP_SUMMARY;
if (summaryTarget) appendFileSync(summaryTarget, output + "\n");

mkdirSync("results", { recursive: true });
const slug = jobLabel.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
writeFileSync(`results/${slug}.md`, output + "\n");
console.log(`Wrote results/${slug}.md`);
