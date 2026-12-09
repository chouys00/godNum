import assert from "node:assert/strict";
import { parseLookupInput, coreTitle, sameWork, groupWorks, isExactMatch, searchIsComplete, rankSearchCandidates, summaryTitleMatches } from "../../src/core/text-query.js";
import { buildSearchApiUrl } from "../../src/adapters/nhentai/nhentai-v2.js";
import { createTextLookupSession } from "../../src/background/text-lookup-session.js";
import { validateRuntimeMessage } from "../../src/core/message-schema-v2.js";

const parse = parseLookupInput;
assert.deepEqual(parse('123456\r\n" [Writer] A Story, Volume 2 "\n\nA Long Title').entries.map(e => e.kind), ["number", "text", "text"]);
assert.equal(parse('[Writer] A Story, Volume 2').entries[0].title, "A Story, Volume 2");
assert.equal(parse("A Long Title").entries[0].author, null);
assert.equal(parse("123456,234567").entries.length, 2);
assert.equal(parse(Array.from({ length: 10 }, (_, i) => `Title ${i}`).join("\n")).ok, true);
for (const input of ["", "12345", "[Writer]", "[Writer Title", "!!!", "Title\n title ", "123456\n123456", "x".repeat(501), Array.from({ length: 11 }, (_, i) => `Title ${i}`).join("\n")]) assert.equal(parse(input).ok, false, input);
assert.equal(coreTitle("[Writer] Story 2 [Chinese]"), "Story 2");
assert.equal(coreTitle("[Writer] Story [Part 2]"), "Story [Part 2]");
assert.equal(coreTitle("(C93) [Circle (Writer)] Story [English]"), "Story");
assert.equal(coreTitle("(Part 2) [Writer] Story"), "(Part 2) [Writer] Story");
assert.equal(searchIsComplete({ result: [] }), false);
assert.equal(searchIsComplete({ result: [], total: 0 }), true);
assert.equal(searchIsComplete({ result: [{}], total: null, num_pages: 1 }), true);
assert.equal(searchIsComplete({ result: [{}], total: 30, num_pages: 1 }), false);
assert.equal(searchIsComplete({ result: [{}], num_pages: 0 }), false);
assert.equal(searchIsComplete({ result: [], num_pages: 0 }), true);
assert.equal(searchIsComplete({ result: [{}], total: 26, num_pages: 2 }), false);

function source(number, title = "Story", artist = "Writer", pages = 20) {
  return { number, englishTitle: `[${artist}] ${title}`, japaneseTitle: null, displayTitle: title, credit: artist, artists: [artist], groups: [], languages: ["english"], pageCount: pages, searchTitle: title, sourceUrl: `https://nhentai.net/g/${number}/` };
}
const a = source("123456"), b = source("123457", "Story", "Writer", 24), c = source("123458", "Story", "Writer", 28);
assert.equal(sameWork(a, b), true);
assert.equal(sameWork(a, source("123459", "Story 2")), false);
assert.equal(sameWork(a, source("123459", "Story", "Other")), false);
assert.equal(sameWork(a, { ...b, artists: [], credit: null }), false);
assert.equal(sameWork(a, { ...b, artists: ["Writer", "Other"] }), false);
assert.deepEqual(groupWorks([c, b, a]).map(g => g.length), [2, 1], "no transitive merge");
assert.equal(isExactMatch({ title: "story", author: "writer" }, a), true);
assert.equal(isExactMatch({ title: "Story", author: "Other" }, a), false);
assert.equal(isExactMatch({ title: "Stor", author: null }, a), false);
const batchId = "batch-test";
assert.equal(validateRuntimeMessage({ type: "MIXED_LOOKUP", batchId, input: "Story" }), "MIXED_LOOKUP");
for (const message of [
  { type: "SELECT_CANDIDATE", batchId, entryId: "e0", candidateId: "123456" },
  { type: "SELECT_CANDIDATE", batchId, entryId: "e10", candidateId: 123456 },
  { type: "SELECT_CANDIDATE", batchId, entryId: "e0", candidateId: 123456, extra: true },
  { type: "MIXED_LOOKUP", batchId: {}, input: "Story" }
]) assert.equal(validateRuntimeMessage(message), null);
assert.equal(validateRuntimeMessage({ type: "SKIP_ENTRY", batchId, entryId: "e9" }), "SKIP_ENTRY");

function fixture(input, { candidates = [a], total = candidates.length, unknownTotal = false, failure = null } = {}) {
  const messages = [], calls = [], controller = new AbortController();
  const available = [...candidates, source("234567", "Another")];
  const fetchJson = async (url, kind) => {
    calls.push({ url, kind });
    if (failure) throw new Error(failure);
    if (kind === "search") return { result: candidates.map(s => ({ id: Number(s.number), english_title: s.englishTitle, num_pages: s.pageCount })), ...(unknownTotal ? {} : { total }) };
    const s = available.find(item => item.number === url.split("/").pop());
    if (!s) throw new Error("作品不存在");
    return { id: Number(s.number), title: { english: s.englishTitle, pretty: s.displayTitle, japanese: s.japaneseTitle }, num_pages: s.pageCount, tags: [...s.artists.map(name => ({ type: "artist", name })), ...s.languages.map(name => ({ type: "language", name }))] };
  };
  const session = createTextLookupSession({ input, batchId, fetchJson, emit: m => messages.push(m), signal: controller.signal });
  return { session, messages, calls, controller };
}
const automatic = fixture("[Writer] Story", { candidates: [a, b] });
await automatic.session.start();
const result = automatic.messages.find(m => m.state === "complete");
assert.equal(result.versions.length, 2);
assert.equal(automatic.messages.at(-1).type, "DONE");
assert.ok(automatic.calls.length <= 10);
const noAuthor = fixture("Story");
await noAuthor.session.start();
assert.ok(noAuthor.messages.some(m => m.state === "complete"));

const ambiguous = fixture("Story\n234567", { candidates: [a, source("123459", "Story", "Other")] });
await ambiguous.session.start();
assert.ok(ambiguous.messages.some(m => m.entryId === "e0" && m.state === "waiting"));
assert.ok(ambiguous.messages.some(m => m.entryId === "e1" && m.state === "complete"), "waiting does not block later numeric entry");
assert.equal(ambiguous.messages.at(-1).type, "IDLE");
assert.equal(ambiguous.session.select("e0", 999999), false);
assert.equal(ambiguous.session.select("e1", 123456), false);
assert.equal(ambiguous.session.select("e0", 123456), true);
assert.equal(ambiguous.session.select("e0", 123456), false, "double click locked synchronously");
for (let i = 0; i < 50; i++) await Promise.resolve();
assert.equal(ambiguous.messages.at(-1).type, "DONE");
assert.equal(ambiguous.session.select("e0", 123459), false);

for (const options of [{ total: 26 }, { unknownTotal: true }, { candidates: [source("123456", "Story 2")] }, { candidates: [source("123456", "Story", "Other")] }]) {
  const pending = fixture("[Writer] Story", options);
  await pending.session.start();
  assert.ok(pending.messages.some(m => m.state === "waiting"));
  assert.equal(pending.messages.some(m => m.state === "complete"), false);
  assert.equal(pending.session.skip("e0"), true);
  assert.equal(pending.messages.at(-1).type, "DONE");
}
const missing = fixture("Missing", { candidates: [] });
await missing.session.start();
assert.ok(missing.messages.some(m => m.state === "not_found"));
const fallbackMessages = [], fallbackCalls = [];
const fallback = createTextLookupSession({ input: "[Writer] Story", batchId, signal: new AbortController().signal, emit: message => fallbackMessages.push(message), fetchJson: async (url, kind) => {
  fallbackCalls.push(url);
  if (kind === "gallery") return { id: 123456, title: { english: "[Writer] Story" }, tags: [{ type: "artist", name: "Writer" }], num_pages: 20 };
  const query = new URL(url).searchParams.get("query");
  return query === "Story" ? { result: [{ id: 123456, english_title: "[Writer] Story" }], num_pages: 1, total: null } : { result: [], num_pages: 0, total: 0 };
} });
await fallback.start();
assert.ok(fallbackMessages.some(message => message.state === "complete"), "keyword fallback can recover an exact title/author match");
assert.equal(new URL(fallbackCalls[1]).searchParams.get("query"), "Story");
const failed = fixture("Story\nAnother", { failure: "429 冷卻中" });
await failed.session.start();
assert.equal(failed.messages.filter(m => m.state === "error").length, 2);
const many = fixture("Story", { candidates: Array.from({ length: 25 }, (_, i) => source(String(123450 + i))) });
await many.session.start();
assert.equal(many.calls.filter(call => call.kind === "gallery").length, 5);
assert.ok(many.messages.some(m => m.state === "waiting" && m.incomplete));
assert.equal(many.session.select("e0", 123450), true, "unhydrated listed candidate may be selected");
for (let i = 0; i < 80; i++) await Promise.resolve();
assert.ok(many.calls.length <= 10);
const cancelled = fixture("Story");
cancelled.controller.abort();
await cancelled.session.start();
assert.equal(cancelled.calls.length, 0);
assert.equal(cancelled.messages.length, 0);

// Author-first routing must work with realistic multi-book catalogs, not just identical search fixtures.
function list(sources, pages = 1, total = sources.length) {
  return { result: sources.map(s => ({ id: Number(s.number), english_title: s.englishTitle, japanese_title: s.japaneseTitle, num_pages: s.pageCount })), num_pages: pages, total };
}
function routed(input, catalog, route) {
  const messages = [], calls = [], controller = new AbortController();
  const session = createTextLookupSession({ input, batchId, signal: controller.signal, emit: message => messages.push(message), fetchJson: async (url, kind) => {
    const parsed = new URL(url);
    calls.push({ kind, query: parsed.searchParams.get("query"), page: Number(parsed.searchParams.get("page")), id: parsed.pathname.split("/").pop() });
    if (kind === "search") return route(parsed.searchParams.get("query"), Number(parsed.searchParams.get("page")));
    const s = catalog.find(item => item.number === parsed.pathname.split("/").pop());
    if (!s) throw new Error("missing fixture");
    return { id: Number(s.number), title: { english: s.englishTitle, japanese: s.japaneseTitle, pretty: s.displayTitle }, num_pages: s.pageCount,
      tags: s.artists.map(name => ({ type: "artist", name })) };
  } });
  return { session, messages, calls };
}
assert.equal(new URL(buildSearchApiUrl("author", 2)).searchParams.get("page"), "2");
for (const page of [0, 3, "2", NaN]) assert.throws(() => buildSearchApiUrl("author", page));
const target = source("345678", "Story", "Writer Name");
const unrelated = source("456789", "Different Book", "Writer Name");
const authorFirst = routed("[Writer Name] Story", [target, unrelated], query => query.startsWith("artist:") ? list([unrelated, target]) : list([target]));
await authorFirst.session.start();
assert.equal(authorFirst.calls[0].query, 'artist:"writer name"');
assert.equal(authorFirst.calls.filter(call => call.kind === "gallery").length, 1, "known different titles must not consume the metadata budget");
assert.equal(authorFirst.messages.find(message => message.state === "complete").source.number, target.number);

const renamed = routed("[Writer Name] Different English Name", [unrelated], () => list([unrelated]));
await renamed.session.start();
assert.ok(renamed.messages.some(message => message.state === "waiting" && message.searchRoute === "author"));
assert.match(renamed.messages.find(message => message.state === "waiting").candidates[0].reason, /作者吻合/);
assert.equal(renamed.calls.filter(call => call.kind === "search").length, 1, "small author catalog is preserved without inventing a translation");

const firstPage = Array.from({ length: 25 }, (_, i) => source(String(123450 + i), `Other Book ${i}`, "Writer Name"));
const narrowed = routed("[Writer Name] Story", [...firstPage, target], query => query === 'artist:"writer name"' ? list(firstPage, 3, 60) : list([target]));
await narrowed.session.start();
assert.equal(narrowed.calls[1].query, 'artist:"writer name" Story');
assert.equal(narrowed.messages.find(message => message.state === "complete").source.number, target.number, "title restriction can find an older book outside the first author page");
assert.equal(narrowed.calls.some(call => call.page === 2), false);

const secondPage = routed("[Writer Name] Story", [...firstPage, target], (query, page) => {
  if (query === 'artist:"writer name"') return page === 1 ? list(firstPage, 2, 26) : list([target], 2, 26);
  return list([]);
});
await secondPage.session.start();
assert.ok(secondPage.calls.some(call => call.query === 'artist:"writer name"' && call.page === 2));
assert.equal(secondPage.messages.find(message => message.state === "complete").source.number, target.number);
assert.ok(secondPage.calls.length <= 10);

const noAuthorTag = routed("[Writer Name] Story", [target], query => query.startsWith("artist:") ? list([]) : list([target]));
await noAuthorTag.session.start();
assert.equal(noAuthorTag.calls[1].query, "Story");
assert.ok(noAuthorTag.messages.some(message => message.state === "complete"));
const wrongTagResponse = routed("[Writer Name] Story", [a], () => list([a]));
await wrongTagResponse.session.start();
assert.ok(wrongTagResponse.messages.some(message => message.state === "waiting"), "artist filter itself is not identity proof");
assert.equal(wrongTagResponse.messages.some(message => message.state === "complete"), false);

const otherPage = Array.from({ length: 25 }, (_, i) => source(String(223450 + i), `Another Book ${i}`, "Writer Name"));
const boundedPages = routed("[Writer Name] Story", [...firstPage, ...otherPage], (query, page) => query === 'artist:"writer name"' ? list(page === 1 ? firstPage : otherPage, 3, 75) : list([]));
await boundedPages.session.start();
assert.equal(boundedPages.calls.filter(call => call.kind === "search").length, 3);
assert.equal(boundedPages.calls.filter(call => call.kind === "gallery").length, 5);
assert.equal(boundedPages.messages.find(message => message.state === "waiting").candidates.length, 50);
assert.ok(boundedPages.messages.find(message => message.state === "waiting").incomplete);
assert.equal(boundedPages.session.select("e0", 123450), true);
for (let i = 0; i < 100; i++) await Promise.resolve();
assert.ok(boundedPages.calls.length <= 10, "initial paging plus manual continuation share the ten-request budget");
assert.equal(boundedPages.calls.some(call => call.page > 2), false);

const rankInput = [
  { id: 100001, english_title: "[Writer Name] Old Unrelated" },
  { id: 100002, english_title: "[Other] Story" },
  { id: 100003, english_title: "[Writer Name] Story 2" },
  { id: 100004, english_title: "[Writer Name] Story" },
  { id: 100005, english_title: "[Writer Name] New Unrelated" }
];
assert.deepEqual(rankSearchCandidates(rankInput, { author: "Writer Name", title: "Story" }).map(item => item.id), [100004, 100003, 100005, 100001, 100002]);
assert.equal(rankInput[0].id, 100001, "ranking must not mutate API evidence");
assert.equal(summaryTitleMatches({ english_title: "[Writer] Story 2" }, { title: "Story" }), false);
console.log("text-lookup.test.mjs: parsing, conservative matching, grouping, completeness, budgets, selection and cancellation passed");
