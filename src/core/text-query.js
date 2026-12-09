import { validateBatchLookupNumbers } from "./lookup.js";

export const MAX_ENTRY_LENGTH = 500;
export const MAX_INPUT_LENGTH = 5100;
const VERSION = /\s*\[(?:Chinese|English|Japanese|Digital|Decensored|Uncensored|中文|漢化|汉化|中国翻訳)\]\s*/giu;

export function comparisonKey(value) {
  return String(value || "").normalize("NFKC").toLocaleLowerCase("en-US")
    .replace(/[\s\p{P}]/gu, "");
}

export function coreTitle(value) {
  return String(value || "").trim()
    .replace(/^\((?:C[0-9]+|COMITIA[0-9]+|COMIC1[☆*]?[0-9]+)\)\s*/iu, "")
    .replace(/^\[[^\]]+\]\s*/u, "")
    .replace(VERSION, " ").replace(/\s+/gu, " ").trim();
}

export function parseLookupInput(value) {
  if (typeof value !== "string" || !value.trim()) return fail("請輸入號碼或作品名稱，每行一筆。");
  if (value.length > MAX_INPUT_LENGTH) return fail("輸入過長，最多 10 筆，每筆 500 字元。");
  const legacy = /^[0-9\s,，]+$/u.test(value);
  if (legacy) {
    const check = validateBatchLookupNumbers(value);
    if (!check.ok) return check;
    return { ok: true, entries: check.value.map((number, i) => ({ entryId: `e${i}`, kind: "number", raw: number, number })) };
  }
  const lines = value.split(/\r?\n/u).map((raw, i) => ({ raw: raw.trim(), line: i + 1 })).filter(row => row.raw);
  if (lines.length > 10) return fail("每次最多 10 筆，請每行輸入一筆。");
  const entries = [], seen = new Set();
  for (const { raw, line } of lines) {
    if (raw.length > MAX_ENTRY_LENGTH || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(raw)) return fail(`第 ${line} 行過長或含無效控制字元。`);
    const text = raw.replace(/^(?:"([\s\S]*)"|'([\s\S]*)'|“([\s\S]*)”)$/u, (_, a, b, c) => a ?? b ?? c).trim();
    let entry;
    if (/^[0-9]+$/u.test(text)) {
      if (!/^[0-9]{6}$/u.test(text)) return fail(`第 ${line} 行號碼必須剛好六位。`);
      entry = { kind: "number", number: text };
    } else {
      if (text.startsWith("[") && !/^\[[^\]]+\]\s*\S/u.test(text)) return fail(`第 ${line} 行請使用 [作者] 作品名稱，或只輸入作品名稱。`);
      const match = text.match(/^\[([^\]]+)\]\s*(.+)$/u);
      const title = (match ? match[2] : text).trim();
      const author = match ? match[1].trim() : null;
      if (!comparisonKey(title) || (author !== null && !comparisonKey(author))) return fail(`第 ${line} 行缺少可搜尋的名稱。`);
      entry = { kind: "text", title, author };
    }
    const key = entry.kind === "number" ? `n:${entry.number}` : `t:${comparisonKey(entry.title)}:${comparisonKey(entry.author)}`;
    if (seen.has(key)) return fail(`第 ${line} 行與前面輸入重複，請只保留一筆。`);
    seen.add(key);
    entries.push({ entryId: `e${entries.length}`, raw, ...entry });
  }
  return { ok: true, entries };
}

export function titleKeys(source) {
  return [...new Set([source.japaneseTitle, source.englishTitle, source.displayTitle]
    .filter(Boolean).map(value => comparisonKey(coreTitle(value))).filter(Boolean))];
}

export function authorKeys(source) {
  const values = [...(source.artists || [])];
  if (source.credit) {
    values.push(source.credit);
    const artist = source.credit.match(/\(([^()]+)\)/u);
    if (artist) values.push(artist[1]);
  }
  return [...new Set(values.map(comparisonKey).filter(Boolean))];
}

export function isExactMatch(entry, source) {
  return titleKeys(source).includes(comparisonKey(entry.title.replace(VERSION, " ")))
    && (!entry.author || authorKeys(source).includes(comparisonKey(entry.author)));
}

function summaryTitles(item) {
  return [item.english_title, item.japanese_title].filter(value => typeof value === "string");
}

export function summaryTitleMatches(item, entry) {
  const expected = comparisonKey(entry.title.replace(VERSION, " "));
  return summaryTitles(item).some(title => comparisonKey(coreTitle(title)) === expected);
}

export function summaryAuthorMatches(item, entry) {
  if (!entry.author) return false;
  return summaryTitles(item).some(title => {
    const credit = title.match(/^(?:\([^)]*\)\s*)?\[([^\]]+)\]/u)?.[1];
    return credit && authorKeys({ credit }).includes(comparisonKey(entry.author));
  });
}

export function titleAffinity(item, entry) {
  const target = comparisonKey(entry.title);
  const words = entry.title.normalize("NFKC").toLocaleLowerCase("en-US").match(/[\p{L}\p{N}]+/gu) || [];
  return Math.max(0, ...summaryTitles(item).map(title => {
    const core = coreTitle(title), key = comparisonKey(core);
    if (key === target) return 100;
    const tokens = new Set(core.normalize("NFKC").toLocaleLowerCase("en-US").match(/[\p{L}\p{N}]+/gu) || []);
    const overlap = words.filter(word => tokens.has(word)).length;
    return (target.length >= 3 && key.includes(target) ? 20 : 0) + (words.length ? 50 * overlap / words.length : 0);
  }));
}

export function rankSearchCandidates(items, entry) {
  return [...items].sort((a, b) => Number(summaryAuthorMatches(b, entry)) - Number(summaryAuthorMatches(a, entry))
    || Number(summaryTitleMatches(b, entry)) - Number(summaryTitleMatches(a, entry))
    || titleAffinity(b, entry) - titleAffinity(a, entry)
    || b.id - a.id);
}

export function sameWork(a, b) {
  const titles = titleKeys(a), authors = authorKeys(a), otherAuthors = authorKeys(b);
  if (!titles.some(key => titleKeys(b).includes(key)) || !authors.length || !otherAuthors.length) return false;
  // Explicit artist tags take precedence over a shared circle/credit.
  const aa = a.artists?.length ? a.artists.map(comparisonKey) : authors;
  const ab = b.artists?.length ? b.artists.map(comparisonKey) : otherAuthors;
  if (!aa.some(key => ab.includes(key))) return false;
  if (a.artists?.length && b.artists?.length && (aa.some(key => !ab.includes(key)) || ab.some(key => !aa.includes(key)))) return false;
  if (!Number.isInteger(a.pageCount) || !Number.isInteger(b.pageCount)) return false;
  return Math.abs(a.pageCount - b.pageCount) <= Math.max(5, Math.ceil(Math.min(a.pageCount, b.pageCount) * 0.2));
}

export function groupWorks(sources) {
  const groups = [];
  for (const source of [...sources].sort((a, b) => Number(a.number) - Number(b.number))) {
    const group = groups.find(items => items.every(item => sameWork(item, source)));
    if (group) group.push(source); else groups.push([source]);
  }
  return groups;
}

export function searchIsComplete(payload) {
  if (!payload || !Array.isArray(payload.result) || payload.result.length > 25) return false;
  // v2 documents num_pages as required and total as optional/null.
  const total = payload.total ?? payload.total_results;
  if (payload.has_next === true) return false;
  if (total != null && (!Number.isInteger(total) || total < 0 || total !== payload.result.length)) return false;
  if (Number.isInteger(payload.num_pages)) {
    return payload.num_pages === 1 || (payload.num_pages === 0 && payload.result.length === 0);
  }
  // Without pagination, only a complete, consistent total can prove coverage.
  return Number.isInteger(total) && total === payload.result.length;
}

function fail(message) { return { ok: false, message }; }
