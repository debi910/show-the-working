// Baseline runner: asks a general AI model (via Groq) to compute each test case.
//   B1 = no rules given ("plain AI").  B2 = the Gazette transcription pasted into the prompt.
// No dependencies; Node 18+.
//
// Usage (your key stays in your shell, never in the repo):
//   GROQ_API_KEY=... node eval/baseline.mjs                       # both baselines, model picked from your account
//   GROQ_API_KEY=... node eval/baseline.mjs --list                # just print the models your key can use
//   GROQ_API_KEY=... node eval/baseline.mjs --model openai/gpt-oss-120b --baselines B1 --runs 1
//
// Results are appended to eval/results/baseline_raw.jsonl after every call, so if the free
// tier rate-limits you, just run the same command again and it continues where it stopped.

import { readFileSync, appendFileSync, existsSync } from "node:fs";

const arg = (name, dflt) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : dflt;
};
let MODEL = arg("model", "auto");
const BASELINES = arg("baselines", "B1,B2").split(",");
const RUNS = Number(arg("runs", "1"));
const ONLY = arg("cases", ""); // e.g. C01,C02
const MAX_TOKENS = Number(arg("max-tokens", "16384")); // gpt-oss models spend tokens reasoning before the JSON
const KEY = process.env.GROQ_API_KEY;
if (!KEY) {
  console.error("Set GROQ_API_KEY in your shell first.");
  process.exit(1);
}

// Groq retires models often, so ask the API which ones this key can use instead of hard-coding one.
const PREFERRED = [/gpt-oss-120b/, /llama.*70b/i, /qwen.*32b/i, /llama-4/i, /gpt-oss-20b/];
const SKIP = /whisper|tts|guard|playai|orpheus|distil|compound|prompt-guard/i;
{
  const res = await fetch("https://api.groq.com/openai/v1/models", { headers: { Authorization: `Bearer ${KEY}` } });
  const body = await res.json();
  if (!res.ok) {
    console.error(`Could not list models (${res.status}): ${JSON.stringify(body).slice(0, 300)}`);
    process.exit(1);
  }
  const ids = body.data.filter((m) => m.active !== false).map((m) => m.id).filter((id) => !SKIP.test(id)).sort();
  if (process.argv.includes("--list")) {
    console.log(ids.join("\n"));
    process.exit(0);
  }
  if (MODEL === "auto") MODEL = PREFERRED.map((re) => ids.find((id) => re.test(id))).find(Boolean) ?? ids[0];
  if (!ids.includes(MODEL)) {
    console.error(`Model "${MODEL}" is not available to this key. Available:\n${ids.join("\n")}\nRun again with --model <one of these>.`);
    process.exit(1);
  }
  console.log(`Using model: ${MODEL}`);
}

const root = new URL("../", import.meta.url);
const cases = JSON.parse(readFileSync(new URL("eval/cases.json", root), "utf8")).filter((c) => !ONLY || ONLY.split(",").includes(c.id));
const rules = readFileSync(new URL("data/gazette_locomotor_pp187-193.md", root), "utf8");
const outFile = new URL("eval/results/baseline_raw.jsonl", root);
const done = new Set(
  existsSync(outFile)
    ? readFileSync(outFile, "utf8").split("\n").filter(Boolean).map((l) => { const r = JSON.parse(l); return `${r.model}|${r.baseline}|${r.id}|${r.run}`; })
    : [],
);

const MULTI_NOTE =
  "For multiple disabilities, the same notification says: only conditions of 25% or more are counted; the higher and lower values are combined so that 40% + 30% gives 58%; the total is capped at 100%.";

function prompt(baseline, c) {
  const task =
    `Compute the disability percentage that should be certified for this person.\n\nFindings:\n${c.text}\n\n` +
    `Reply with ONLY a JSON object: {"percent": <whole number you would certify>, "range_low": <lowest whole number the rules allow, or null>, "range_high": <highest whole number the rules allow, or null>, "reasoning": "<max 80 words>"}`;
  if (baseline === "B1")
    return [
      { role: "system", content: "You are an expert on India's disability certification under the Rights of Persons with Disabilities Act, 2016, and its official assessment guidelines." },
      { role: "user", content: `Use India's current official guidelines for assessing the extent of specified disabilities (locomotor disability).\n\n${task}` },
    ];
  return [
    { role: "system", content: "You are an expert on India's disability certification. Apply the official rules provided by the user exactly." },
    { role: "user", content: `Official rules (Gazette S.O. 6289(E), 18 Nov 2026), locomotor Section A:\n\n${rules}\n\n${MULTI_NOTE}\n\n${task}` },
  ];
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function call(messages) {
  for (let attempt = 0; attempt < 8; attempt++) {
    const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: MODEL, messages, temperature: 0, max_completion_tokens: MAX_TOKENS, response_format: { type: "json_object" } }),
    });
    if (res.status === 429 || res.status >= 500) {
      const wait = Number(res.headers.get("retry-after")) || 2 ** attempt * 5;
      console.log(`  ${res.status}, waiting ${wait}s`);
      await sleep(wait * 1000);
      continue;
    }
    const body = await res.json();
    // The model ran out of tokens or broke the JSON format: that is the model's answer failing, so record it and move on.
    if (res.status === 400 && body?.error?.code === "json_validate_failed") return { content: null, error: `json_validate_failed: ${body.error.failed_generation ?? ""}`.slice(0, 200) };
    if (!res.ok) throw new Error(`${res.status}: ${JSON.stringify(body).slice(0, 300)}`);
    return { content: body.choices[0].message.content, error: null };
  }
  throw new Error("gave up after repeated rate limits; run the command again later to continue");
}

for (const baseline of BASELINES)
  for (let run = 1; run <= RUNS; run++)
    for (const c of cases) {
      const key = `${MODEL}|${baseline}|${c.id}|${run}`;
      if (done.has(key)) continue;
      const { content: raw, error } = await call(prompt(baseline, c));
      let parsed = null;
      try { parsed = raw ? JSON.parse(raw) : null; } catch { /* recorded as unparseable */ }
      appendFileSync(outFile, JSON.stringify({ model: MODEL, baseline, id: c.id, run, at: new Date().toISOString(), maxTokens: MAX_TOKENS, parsed, raw, error }) + "\n");
      console.log(`${baseline} run${run} ${c.id}: ${parsed?.percent ?? (error ? "no answer (" + error.slice(0, 60) + ")" : "?")}`);
    }
console.log("done");
