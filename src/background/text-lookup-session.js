import { parseLookupInput, comparisonKey, authorKeys, groupWorks, isExactMatch, sameWork, searchIsComplete, summaryTitleMatches, summaryAuthorMatches, titleAffinity, rankSearchCandidates } from "../core/text-query.js";
import { buildGalleryApiUrl, buildSearchApiUrl, parseGalleryResponse } from "../adapters/nhentai/nhentai-v2.js";

const safeError = error => typeof error?.message === "string" ? error.message.slice(0, 300) : "查詢失敗，請稍後再試。";
const validId = id => Number.isInteger(id) && /^[0-9]{6}$/u.test(String(id));
const literal = value => `"${String(value).replace(/["\\]/gu, " ").replace(/\s+/gu, " ").trim()}"`;
const keywords = value => String(value).normalize("NFKC").replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/gu, " ").trim();

export function createTextLookupSession({ input, batchId, fetchJson, emit, signal }) {
  const parsed = parseLookupInput(input);
  if (!parsed.ok) throw new TypeError(parsed.message);
  const entries = new Map(parsed.entries.map(entry => [entry.entryId, { ...entry, state: "queued", requests: 0 }]));
  const cache = new Map();
  let active = 0, initialFinished = false, ended = false;
  const send = (entry, state, extra = {}) => {
    entry.state = state;
    if (!signal.aborted && !ended) emit({ type: "ENTRY", batchId, entryId: entry.entryId, raw: entry.raw, state, ...extra });
  };
  const finish = () => {
    if (!initialFinished || active || ended || signal.aborted) return;
    const waiting = [...entries.values()].filter(entry => entry.state === "waiting").length;
    if (waiting) emit({ type: "IDLE", batchId, waiting });
    else { ended = true; emit({ type: "DONE", batchId }); }
  };
  async function request(entry, url, kind) {
    if (signal.aborted) throw new Error("查詢已取消。");
    if (cache.has(url)) return cache.get(url);
    if (entry.requests >= 10) throw new Error("已達本筆查詢上限，請參考已列出的候選。");
    entry.requests += 1;
    const pending = fetchJson(url, kind, signal);
    cache.set(url, pending);
    try { return await pending; } catch (error) { cache.delete(url); throw error; }
  }
  async function gallery(entry, id) {
    return parseGalleryResponse(await request(entry, buildGalleryApiUrl(String(id)), "gallery"), String(id));
  }
  async function search(entry, query, page = 1) {
    const payload = await request(entry, buildSearchApiUrl(query, page), "search");
    if (!payload || !Array.isArray(payload.result)) throw new Error("搜尋 API 回應格式無效。");
    return payload;
  }
  function summary(item) {
    return { id: item.id, title: String(item.english_title || item.japanese_title || `作品 ${item.id}`).slice(0, 500),
      author: null, language: "未知", reason: "尚未取得完整資料，選取後再核對。", url: `https://nhentai.net/g/${item.id}/` };
  }
  function choice(source) {
    return { id: Number(source.number), title: source.englishTitle || source.japaneseTitle || source.displayTitle,
      author: source.credit || source.artists?.join("、") || null, language: source.languages?.join("、") || "未知", url: source.sourceUrl };
  }
  async function discover(entry) {
    if (!entry.author) {
      let payload = await search(entry, literal(entry.title));
      if (!payload.result.length && keywords(entry.title)) payload = await search(entry, keywords(entry.title));
      return { payload, complete: searchIsComplete(payload), route: "title", notice: null };
    }
    const authorQuery = `artist:${literal(entry.author.normalize("NFKC").toLocaleLowerCase("en-US"))}`;
    const catalog = await search(entry, authorQuery);
    if (!catalog.result.length) {
      const payload = await search(entry, keywords(entry.title) || literal(entry.title));
      return { payload, complete: searchIsComplete(payload), route: "title_fallback", notice: "作者搜尋沒有結果，以下改以作品名稱搜尋；作者仍須核對。" };
    }
    if (searchIsComplete(catalog)) return { payload: catalog, complete: true, route: "author", notice: "以下優先列出作者搜尋的作品；名稱不同時請核對候選。" };
    // The author's catalog is larger than one page. Narrow by title before hydrating.
    const narrowed = await search(entry, `${authorQuery} ${keywords(entry.title) || literal(entry.title)}`);
    if (narrowed.result.length) return { payload: narrowed, complete: searchIsComplete(narrowed), route: "author_title", notice: "已在作者搜尋結果中加入作品名稱縮小範圍。" };
    if (!catalog.result.some(item => item && summaryTitleMatches(item, entry)) && Number.isInteger(catalog.num_pages) && catalog.num_pages > 1) {
      const next = await search(entry, authorQuery, 2);
      const combined = [...catalog.result.slice(0, 25), ...next.result.slice(0, 25)];
      const total = catalog.total ?? next.total;
      const ids = new Set(combined.filter(item => item && validId(item.id)).map(item => item.id));
      const complete = catalog.result.length <= 25 && next.result.length <= 25 && next.num_pages === catalog.num_pages && catalog.num_pages === 2
        && (catalog.total == null || next.total == null || catalog.total === next.total)
        && ids.size === combined.length && (total == null || (Number.isInteger(total) && total === ids.size));
      return { payload: { result: combined }, complete, route: "author_pages", notice: "作品名篩選沒有結果，已補查作者的第二頁；仍以來源資料核對，不推測名稱翻譯。" };
    }
    return { payload: catalog, complete: false, route: "author", notice: "作品名篩選沒有結果，保留作者候選供你核對。" };
  }
  async function complete(entry, source, known = [], incomplete = false) {
    send(entry, "continuing", { source });
    let versions = [...known], versionsError = null;
    try {
      const payload = await search(entry, literal(source.searchTitle));
      incomplete ||= !searchIsComplete(payload);
      const items = payload.result.slice(0, 25).filter(item => item && validId(item.id));
      let fetched = 0;
      for (const item of items) {
        if (signal.aborted) return;
        if (String(item.id) === source.number || versions.some(v => Number(v.number) === item.id)) continue;
        if (fetched >= 5 || entry.requests >= 9) { incomplete = true; break; }
        fetched += 1;
        const candidate = await gallery(entry, item.id);
        if ([source, ...versions].every(member => sameWork(member, candidate))) versions.push(candidate);
      }
    } catch (error) { incomplete = true; versionsError = safeError(error); }
    if (signal.aborted) return;
    const unique = [...new Map([source, ...versions].map(v => [v.number, v])).values()];
    send(entry, "complete", { source, versions: unique, incomplete, versionsError, selectedBy: entry.selectedBy || (entry.kind === "number" ? "number" : "rules") });
  }
  async function lookup(entry) {
    send(entry, "searching");
    if (entry.kind === "number") return complete(entry, await gallery(entry, entry.number));
    const discovery = await discover(entry);
    const { payload } = discovery;
    if (!payload.result.length) { send(entry, discovery.complete ? "not_found" : "waiting", { candidates: [], incomplete: !discovery.complete, notice: discovery.notice, searchRoute: discovery.route }); return; }
    const items = rankSearchCandidates([...new Map(payload.result.slice(0, 50).filter(item => item && validId(item.id)).map(item => [item.id, item])).values()], entry);
    let incomplete = !discovery.complete || items.length !== payload.result.length;
    const sources = [], failures = [];
    // Exact titles can exclude unrelated catalog entries; otherwise hydrate ranked suggestions.
    const exactItems = items.filter(item => summaryTitleMatches(item, entry));
    const relevant = exactItems.length ? items.filter(item => summaryTitleMatches(item, entry)
      || (summaryAuthorMatches(item, entry) && titleAffinity(item, entry) > 0)) : items;
    send(entry, "checking");
    for (const item of relevant.slice(0, 5)) {
      try { sources.push(await gallery(entry, item.id)); }
      catch (error) { if (signal.aborted) return; failures.push(safeError(error)); }
    }
    incomplete ||= relevant.length > sources.length;
    entry.sources = sources;
    entry.candidates = items.map(item => {
      const source = sources.find(candidate => Number(candidate.number) === item.id);
      if (!source) return summary(item);
      const authorMatches = entry.author && authorKeys(source).includes(comparisonKey(entry.author));
      return { ...choice(source), reason: isExactMatch(entry, source) ? "標題與提供的作者吻合；仍需排除其他候選。" : authorMatches ? "作者吻合，作品名稱未完全吻合；請核對是否為你要找的作品。" : "標題或提供的作者未完全吻合，請人工核對。" };
    });
    const exactSources = sources.filter(source => isExactMatch(entry, source));
    const groups = groupWorks(exactSources);
    if (!incomplete && groups.length === 1 && groups[0].length === sources.length) {
      await complete(entry, groups[0][0], groups[0].slice(1));
    } else {
      send(entry, "waiting", { candidates: entry.candidates, incomplete, notice: failures.length ? "部分候選資料取得失敗，可手動選擇重試。" : discovery.notice, searchRoute: discovery.route });
    }
  }
  async function run(entry, action) {
    active += 1;
    try { await action(); } catch (error) { if (!signal.aborted) send(entry, "error", { error: safeError(error) }); }
    finally { active -= 1; finish(); }
  }
  return {
    async start() {
      for (const entry of entries.values()) {
        if (signal.aborted) break;
        await run(entry, () => lookup(entry));
      }
      initialFinished = true; finish();
    },
    select(entryId, candidateId) {
      const entry = entries.get(entryId);
      if (ended || signal.aborted || !entry || entry.state !== "waiting" || !entry.candidates?.some(candidate => candidate.id === candidateId)) return false;
      entry.state = "continuing"; // Lock synchronously before any await.
      entry.selectedBy = "user";
      void run(entry, async () => {
        const source = entry.sources.find(item => Number(item.number) === candidateId) || await gallery(entry, candidateId);
        const versions = groupWorks(entry.sources).find(group => group.some(item => item.number === source.number)) || [];
        await complete(entry, source, versions.filter(item => item.number !== source.number), true);
      });
      return true;
    },
    skip(entryId) {
      const entry = entries.get(entryId);
      if (ended || signal.aborted || entry?.state !== "waiting") return false;
      send(entry, "cancelled"); finish(); return true;
    }
  };
}
