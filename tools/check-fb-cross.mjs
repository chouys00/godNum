// Reads a fixed, public bibliography sample from stdin. Never follows Facebook/post links.
// Only anonymous counters/provenance are written. Metadata responses and inputs stay in memory.
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { createApiScheduler } from "../src/background/api-scheduler.js";
import { createTextLookupSession } from "../src/background/text-lookup-session.js";
import { parseLookupInput, isExactMatch } from "../src/core/text-query.js";

const raw = await new Promise(resolve => { let text = ""; process.stdin.setEncoding("utf8"); process.stdin.on("data", chunk => { text += chunk; }); process.stdin.on("end", () => resolve(text)); });
const samples = JSON.parse(raw);
if (!Array.isArray(samples) || samples.length !== 20 || new Set(samples.map(s => s.input)).size !== 20) throw new Error("Exactly 20 unique samples required.");
for (const sample of samples) {
  const parsed = parseLookupInput(sample.input);
  if (!/^FB[0-9]{2}$/u.test(sample.caseId) || !parsed.ok || parsed.entries.length !== 1 || !parsed.entries[0].author) throw new Error("Invalid fixed sample.");
  const source = new URL(sample.source);
  if (source.origin !== "https://www.facebook.com" || !["/profile.php", "/permalink.php"].includes(source.pathname)) throw new Error("Invalid source provenance.");
  sample.expected = parsed.entries[0];
}
const outputDir = new URL("../docs/evidence/fb-cross-2026-12-09/", import.meta.url);
await mkdir(outputDir, { recursive: true });
const pacing = new URL("../docs/evidence/text-search/live-api-pacing.json", import.meta.url);
const schedule = createApiScheduler({
  load: async () => { try { return JSON.parse(await readFile(pacing, "utf8")); } catch (e) { if (e.code === "ENOENT") return undefined; throw e; } },
  save: state => writeFile(pacing, JSON.stringify(state))
});
const controller = new AbortController();
const responses = new Map(), rows = new Map(), signatures = new Map(), calls = [], totals = {};
let scenario = "", currentCase = "", blocked = null, cacheHits = 0;
const scenarios = [
  { name: "author_title", input: sample => sample.input },
  { name: "title_only", input: sample => sample.expected.title },
  { name: "quoted_spacing", input: sample => `  "  [${sample.expected.author}]   ${sample.expected.title}  "  \r\n` }
];
const hashes = {};
for (const relative of ["src/background/text-lookup-session.js", "src/core/text-query.js", "src/adapters/nhentai/nhentai-v2.js", "src/background/api-scheduler.js", "manifest.json"]) {
  hashes[relative] = createHash("sha256").update(await readFile(new URL(`../${relative}`, import.meta.url))).digest("hex");
}
const fetchJson = async (url, kind, signal) => {
  if (responses.has(url)) { cacheHits += 1; return responses.get(url); }
  if (calls.length >= 400) { blocked = "suite_request_budget"; controller.abort(); throw new Error("Suite request budget reached."); }
  const payload = await schedule(kind, async backoff => {
    const timeout = new AbortController();
    const abort = () => timeout.abort();
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) abort();
    const timer = setTimeout(abort, 20000);
    try {
      const startedAt = Date.now();
      const response = await fetch(url, { credentials: "omit", redirect: "error", cache: "no-store", headers: { Accept: "application/json", "User-Agent": "GodNumberLookup/0.5.1 fixed-cross-validation" }, signal: timeout.signal });
      const record = { case_id: currentCase, scenario, kind, status: response.status, started_at: startedAt };
      calls.push(record);
      if ([401, 403, 429, 503].includes(response.status)) {
        if ([429, 503].includes(response.status)) backoff(response.headers.get("Retry-After"));
        blocked = `HTTP ${response.status}`; controller.abort(); throw new Error("Stopped for access or rate limitation.");
      }
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const body = await response.json();
      if (kind === "search") { record.count = body.result?.length ?? null; record.pages = body.num_pages ?? null; record.total = body.total ?? null; }
      return body;
    } finally { clearTimeout(timer); signal.removeEventListener("abort", abort); }
  }, () => controller.signal.aborted);
  responses.set(url, payload);
  return payload;
};

for (const variant of scenarios) {
  scenario = variant.name;
  const before = calls.length, hitsBefore = cacheHits;
  console.log(JSON.stringify({ scenario, started: true }));
  for (let offset = 0; offset < samples.length && !controller.signal.aborted; offset += 10) {
    const batch = samples.slice(offset, offset + 10);
    const input = batch.map(variant.input).join("\n");
    const session = createTextLookupSession({ input, batchId: `cross-${scenario}-${offset}`, fetchJson, signal: controller.signal, emit: message => {
      if (message.type !== "ENTRY") return;
      const sample = batch[Number(message.entryId.slice(1))];
      currentCase = sample.caseId;
      if (!["complete", "waiting", "not_found", "error", "cancelled"].includes(message.state)) return;
      const key = `${scenario}:${sample.caseId}`;
      const authorVerified = scenario === "title_only" ? null : message.candidates?.filter(item => item.reason?.startsWith("作者吻合") || item.reason?.startsWith("標題與提供的作者吻合")).length ?? null;
      const row = { case_id: sample.caseId, scenario, state: message.state, incomplete: message.incomplete ?? null,
        route: message.searchRoute ?? null, candidate_count: message.candidates?.length ?? null, verified_author_candidates: authorVerified,
        version_count: message.versions?.length ?? null,
        expected_identity_match: message.source ? isExactMatch(sample.expected, message.source) : null,
        error: message.error ?? message.versionsError ?? null };
      rows.set(key, row);
      signatures.set(key, JSON.stringify({ state: message.state, incomplete: message.incomplete, route: message.searchRoute,
        candidates: message.candidates?.map(item => item.id), source: message.source?.number, versions: message.versions?.map(item => item.number) }));
      console.log(JSON.stringify(row));
    } });
    await session.start();
  }
  totals[scenario] = { live_requests: calls.length - before, replayed_responses: cacheHits - hitsBefore };
  if (controller.signal.aborted) break;
}
for (const variant of scenarios) for (const sample of samples) {
  const key = `${variant.name}:${sample.caseId}`;
  if (!rows.has(key)) rows.set(key, { case_id: sample.caseId, scenario: variant.name, state: "blocked", error: blocked || "Not completed" });
}
const comparisons = samples.map(sample => ({ case_id: sample.caseId, quoted_spacing_same_as_original: signatures.has(`author_title:${sample.caseId}`)
  && signatures.get(`author_title:${sample.caseId}`) === signatures.get(`quoted_spacing:${sample.caseId}`) }));
const summary = {};
for (const variant of scenarios) {
  const entries = [...rows.values()].filter(row => row.scenario === variant.name);
  summary[variant.name] = { ...totals[variant.name], counts: Object.fromEntries(["complete", "waiting", "not_found", "error", "blocked"].map(state => [state, entries.filter(row => row.state === state).length])),
    automatic_expected_matches: entries.filter(row => row.state === "complete" && row.expected_identity_match === true).length,
    automatic_identity_mismatches: entries.filter(row => row.state === "complete" && row.expected_identity_match === false).length };
}
const evidence = { checked_date: "2026-12-09", version: "0.5.1", mode: "production session and scheduler, anonymous live metadata plus same-run memory replay; not Chrome extension E2E",
  source_collection: { browser: "Chrome", unique_works: 20, collection: "visible Facebook post/comment bibliography text, deduplicated and fixed before N searches", post_links_clicked: false,
    sources: samples.map(s => ({ case_id: s.caseId, url: s.source })) },
  implementation_sha256: hashes, scenarios: summary, comparisons, rows: [...rows.values()], live_requests: calls.length, replayed_responses: cacheHits, calls, blocked,
  limitations: "No true inputs, authors, titles, candidate/gallery IDs, query URLs, Facebook content, cookies or credentials persisted. Two samples overlap prior exploratory cases. Candidate counts do not prove a work was found; no manual selection or AI aliases used." };
await writeFile(new URL("results.json", outputDir), JSON.stringify(evidence, null, 2));
console.log(JSON.stringify({ finished: true, summary, comparisons_equal: comparisons.filter(c => c.quoted_spacing_same_as_original).length, live_requests: calls.length, replayed_responses: cacheHits, blocked }));
