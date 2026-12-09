// Bounded book-metadata validation using the production session and scheduler.
// Input arrives through stdin; evidence deliberately excludes inputs and results.
import { readFile, writeFile } from "node:fs/promises";
import { createApiScheduler } from "../src/background/api-scheduler.js";
import { createTextLookupSession } from "../src/background/text-lookup-session.js";
const input = await new Promise(resolve => { let text = ""; process.stdin.setEncoding("utf8"); process.stdin.on("data", chunk => { text += chunk; }); process.stdin.on("end", () => resolve(text.trim())); });
const evidenceName = process.argv[2] || "live-four-cases-author-first.json";
if (!/^[a-z0-9-]+\.json$/u.test(evidenceName)) throw new TypeError("Evidence filename must be a plain JSON basename.");
const evidenceUrl = new URL(`../docs/evidence/text-search/${evidenceName}`, import.meta.url);
const pacingUrl = new URL("../docs/evidence/text-search/live-api-pacing.json", import.meta.url);
const controller = new AbortController();
const cases = new Map(), calls = [];
const schedule = createApiScheduler({
  load: async () => { try { return JSON.parse(await readFile(pacingUrl, "utf8")); } catch (error) { if (error.code === "ENOENT") return undefined; throw error; } },
  save: value => writeFile(pacingUrl, JSON.stringify(value))
});
let blocked = null;
const fetchJson = (url, kind, signal) => schedule(kind, async backoff => {
  const timeoutController = new AbortController();
  const abort = () => timeoutController.abort();
  signal.addEventListener("abort", abort, { once: true });
  if (signal.aborted) abort();
  const timer = setTimeout(abort, 20000);
  try {
    const response = await fetch(url, { headers: { Accept: "application/json", "User-Agent": "GodNumberLookup/0.5.1 metadata-validation" }, credentials: "omit", redirect: "error", cache: "no-store", signal: timeoutController.signal });
    const call = { kind, status: response.status, at: Date.now() };
    calls.push(call);
    if ([401, 403, 429, 503].includes(response.status)) {
      if ([429, 503].includes(response.status)) backoff(response.headers.get("Retry-After"));
      blocked = `HTTP ${response.status}`; controller.abort(); throw new Error(`停止實測：${blocked}`);
    }
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const payload = await response.json();
    if (kind === "search") { call.count = payload.result?.length ?? null; call.total = payload.total ?? null; call.pages = payload.num_pages ?? null; }
    return payload;
  } finally { clearTimeout(timer); signal.removeEventListener("abort", abort); }
}, () => controller.signal.aborted);
const session = createTextLookupSession({ input, batchId: "live-four-cases", fetchJson, signal: controller.signal, emit: message => {
  if (message.type !== "ENTRY") return;
  const report = { case_index: Number(message.entryId.slice(1)) + 1, state: message.state, incomplete: message.incomplete ?? null,
    candidate_count: message.candidates?.length ?? null,
    verified_author_candidates: message.candidates ? message.candidates.filter(item => item.reason?.startsWith("作者吻合") || item.reason?.startsWith("標題與提供的作者吻合")).length : null,
    version_count: message.versions?.length ?? null, search_route: message.searchRoute ?? null, error: message.error ?? message.versionsError ?? null };
  cases.set(message.entryId, report);
  console.log(JSON.stringify({ ...report, ...(message.candidates ? { candidates: message.candidates.map(({ id, title, author, language, reason }) => ({ id, title, author, language, reason })) } : {}),
    ...(message.source ? { source: { number: message.source.number, title: message.source.searchTitle, author: message.source.credit || message.source.artists?.join("、") }, versions: message.versions?.map(v => ({ number: v.number, language: v.languages })) } : {}) }));
} });
await session.start();
const evidence = { checked_date: "2026-12-09", mode: "v0.5.1-production-author-first-session-and-scheduler-with-anonymous-HTTP-not-Chrome-runtime", blocked,
  cases: [...cases.values()], calls, limitations: "No input, title, author, gallery ID, URL, credentials or content persisted; candidate metadata printed only for this test response. Not A6 end-to-end acceptance." };
await writeFile(evidenceUrl, JSON.stringify(evidence, null, 2));
console.log(JSON.stringify({ finished: true, blocked, requests: calls.length, states: evidence.cases }));
