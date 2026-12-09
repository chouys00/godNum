import { createTextLookupSession } from "../src/background/text-lookup-session.js";
// Fixture-only media override, using the production rules without duplicating tokens.
const scheme = new URL(location.href).searchParams.get("scheme");
if (["light", "dark"].includes(scheme)) {
  for (const sheet of document.styleSheets) for (const rule of sheet.cssRules) {
    if (rule.media?.mediaText === "(prefers-color-scheme: dark)") rule.media.mediaText = scheme === "dark" ? "all" : "not all";
  }
  document.documentElement.style.colorScheme = scheme;
}
const catalog = [
  { id: 123456, title: "Quiet Garden", author: "Mori", language: "japanese", pages: 24 },
  { id: 123457, title: "Quiet Garden", author: "Mori", language: "chinese", pages: 26 },
  { id: 234567, title: "Forest Letters", author: "Aoki", language: "english", pages: 30 },
  { id: 234568, title: "Forest Letters", author: "Kawa", language: "japanese", pages: 44 },
  { id: 345678, title: "A Very Long Title About the Observatory at the Edge of the Quiet Northern Forest, Volume 2", author: "Atelier of the Morning Sky", language: "english", pages: 32 }
];
const listeners = () => { const callbacks = []; return { addListener: cb => callbacks.push(cb), fire: m => callbacks.forEach(cb => cb(m)) }; };
async function mockFetch(url, kind, signal) {
  await new Promise(resolve => setTimeout(resolve, 120));
  if (signal.aborted) throw new Error("查詢已取消。");
  if (kind === "gallery") {
    const entry = catalog.find(item => item.id === Number(url.split("/").pop()));
    if (!entry) throw new Error("找不到作品（虛構測試資料）。");
    return { id: entry.id, title: { english: `[${entry.author}] ${entry.title}`, pretty: entry.title }, num_pages: entry.pages,
      tags: [{ type: "artist", name: entry.author }, { type: "language", name: entry.language }] };
  }
  const query = new URL(url).searchParams.get("query").toLowerCase();
  if (query.includes("broken")) throw new Error("來源 API 暫時無法連線（模擬錯誤）。");
  const matches = catalog.filter(item => query.includes(item.title.toLowerCase()) && (!query.includes("mori") || item.author === "Mori"));
  return { total: matches.length, result: matches.map(item => ({ id: item.id, english_title: `[${item.author}] ${item.title}`, num_pages: item.pages })) };
}
globalThis.chrome = {
  search: { query: () => {} },
  runtime: { connect() {
    const controller = new AbortController();
    const onMessage = listeners(), onDisconnect = listeners();
    let session, batchId, closed = false;
    return { onMessage, onDisconnect,
      postMessage(message) {
        if (closed) return;
        if (message.type === "MIXED_LOOKUP") {
          batchId = message.batchId;
          session = createTextLookupSession({ input: message.input, batchId, fetchJson: mockFetch, emit: m => onMessage.fire(m), signal: controller.signal });
          void session.start();
        } else if (message.batchId === batchId && message.type === "SELECT_CANDIDATE") session.select(message.entryId, message.candidateId);
        else if (message.batchId === batchId && message.type === "SKIP_ENTRY") session.skip(message.entryId);
      },
      disconnect() { if (!closed) { closed = true; controller.abort(); onDisconnect.fire(); } }
    };
  } }
};
await import("../src/ui/side-panel-v2.js");
const notice = document.createElement("p");
notice.className = "hint";
notice.textContent = "離線預覽 · 全部為虛構資料。範例：Quiet Garden、Forest Letters、Broken。";
document.querySelector("main").prepend(notice);
