const labels = { queued: "排隊中", searching: "搜尋中", checking: "核對作品", waiting: "需要選擇", continuing: "查詢版本", complete: "已確認", not_found: "未找到", error: "查詢失敗", cancelled: "已略過" };

export function streamMixedResults(rawInput, entries, { resultList, showStatus, renderSource, setCancel }) {
  return new Promise((resolve, reject) => {
    const batchId = crypto.randomUUID();
    const port = chrome.runtime.connect({ name: "lookup" });
    const records = new Map();
    let finished = false, completed = 0;
    resultList.hidden = false;
    for (const entry of entries) {
      const card = node("article", "batch-result mixed-result");
      const top = node("div", "result-heading");
      const heading = node("h3", "", `第 ${Number(entry.entryId.slice(1)) + 1} 筆`);
      heading.tabIndex = -1;
      const state = node("span", "state-label", "排隊中");
      top.append(heading, state);
      const body = node("div", "result-body");
      card.append(top, node("p", "query-label", entry.raw), body);
      resultList.append(card);
      records.set(entry.entryId, { card, heading, state, body, stateName: "queued", hasSource: false });
    }
    const heartbeat = setInterval(() => { try { port.postMessage({ type: "PING" }); } catch { finish(new Error("查詢連線已中斷，請重新查詢。")); } }, 20000);
    function finish(error) {
      if (finished) return;
      finished = true;
      clearInterval(heartbeat);
      window.removeEventListener("pagehide", close);
      port.disconnect();
      for (const record of records.values()) {
        if (!["complete", "error", "cancelled", "not_found"].includes(record.stateName)) {
          record.state.textContent = "已中斷";
          record.card.dataset.state = "error";
          record.body.querySelectorAll("button").forEach(button => { button.disabled = true; });
        }
      }
      if (error) reject(error); else resolve(completed);
    }
    const close = () => finish(new Error("查詢已取消。"));
    setCancel(close);
    window.addEventListener("pagehide", close, { once: true });
    port.onDisconnect.addListener(() => { const error = chrome.runtime.lastError; finish(new Error(error?.message || "查詢連線已中斷，請重新查詢。")); });
    port.onMessage.addListener(message => {
      if (finished) return;
      if (message.type === "ERROR") { finish(new Error(message.error || "查詢失敗。")); return; }
      if (message.batchId !== batchId) return;
      if (message.type === "DONE") { finish(); return; }
      if (message.type === "IDLE") { showStatus(`自動查詢已完成；還有 ${message.waiting} 筆等待選擇，其餘結果已保留。`); return; }
      const record = records.get(message.entryId);
      if (message.type !== "ENTRY" || !record || !Object.hasOwn(labels, message.state)) return;
      const wasFocused = record.body.contains(document.activeElement);
      if (message.state === "complete" && record.stateName !== "complete") completed += 1;
      record.stateName = message.state;
      record.card.dataset.state = message.state;
      record.state.textContent = labels[message.state];
      if (message.state === "complete" && message.selectedBy === "user") record.state.textContent = "已選定";
      if (message.state === "waiting") {
        record.body.replaceChildren();
        record.body.append(node("p", "hint", "請選擇對應作品；其他項目會繼續查詢。"));
        if (message.incomplete) record.body.append(node("p", "notice", "僅檢查部分候選，無法自動確認唯一作品。"));
        if (message.notice) record.body.append(node("p", "notice", message.notice));
        for (const candidate of message.candidates || []) {
          const option = node("div", "candidate");
          option.append(node("p", "candidate-title", candidate.title), node("p", "hint", `${candidate.author || "作者未核對"} · ${candidate.language || "語言未知"} · #${candidate.id}`));
          if (candidate.reason) option.append(node("p", "hint", candidate.reason));
          const choose = node("button", "secondary", "選擇此作品");
          choose.type = "button";
          choose.setAttribute("aria-label", `選擇 ${candidate.title}`);
          choose.addEventListener("click", () => {
            record.body.querySelectorAll("button").forEach(button => { button.disabled = true; });
            port.postMessage({ type: "SELECT_CANDIDATE", batchId, entryId: message.entryId, candidateId: candidate.id });
          });
          option.append(choose); record.body.append(option);
        }
        if (!message.candidates?.length) record.body.append(node("p", "hint", "目前沒有可選候選，請略過後調整名稱重新查詢。"));
        const skip = node("button", "text-button", "略過這筆");
        skip.type = "button";
        skip.addEventListener("click", () => port.postMessage({ type: "SKIP_ENTRY", batchId, entryId: message.entryId }));
        record.body.append(skip);
      } else if (message.source) {
        if (!record.hasSource) {
          record.body.replaceChildren();
          renderSource(record.body, message.source);
          record.hasSource = true;
        }
        if (message.state === "complete") renderVersions(record.body, message);
      } else if (["error", "not_found", "cancelled"].includes(message.state)) {
        record.body.replaceChildren(node("p", "hint", message.error || (message.state === "not_found" ? "未找到這個名稱，請確認拼字或加入作者後重試。" : "已略過；其他項目會繼續處理。")));
      }
      if (wasFocused && !record.body.contains(document.activeElement)) record.heading.focus();
      const waiting = [...records.values()].filter(item => item.stateName === "waiting").length;
      showStatus(`已取得 ${completed}/${entries.length} 筆資料${waiting ? `，${waiting} 筆待選` : ""}；請求依來源限制排程。`);
    });
    port.postMessage({ type: "MIXED_LOOKUP", batchId, input: rawInput });
  });
}

function renderVersions(body, message) {
  const section = node("section", "version-list");
  section.append(node("h4", "", "已核對版本"));
  const list = node("ul", "versions");
  for (const version of message.versions || []) {
    if (!/^[0-9]{6}$/u.test(version.number)) continue;
    const item = node("li", "");
    const link = node("a", "version-link", version.englishTitle || version.japaneseTitle || version.displayTitle || version.number);
    link.href = `https://nhentai.net/g/${version.number}/`;
    link.target = "_blank"; link.rel = "noreferrer";
    item.append(node("span", "version-meta", `${version.languages?.join("、") || "語言未知"} · #${version.number}${version.pageCount ? ` · ${version.pageCount} 頁` : ""}`), link);
    list.append(item);
  }
  section.append(list);
  if (message.incomplete) section.append(node("p", "notice", "以上為本次查到且通過核對的版本，可能還有其他版本。"));
  if (message.versionsError) section.append(node("p", "notice", `版本搜尋未完成：${message.versionsError}`));
  const evidence = node("details", "evidence");
  const reason = message.selectedBy === "user" ? "來源作品由你手動選定。" : message.selectedBy === "number" ? "來源作品由輸入號碼取得。" : "來源作品的核心標題與提供的作者吻合，已檢查候選中沒有其他可能作品。";
  evidence.append(node("summary", "", "查看核對方式"), node("p", "hint", `${reason}其他版本以共同標題／別名、作者及頁數相容核對。`));
  for (const version of message.versions || []) evidence.append(node("p", "hint", `#${version.number} · 作者：${version.artists?.join("、") || version.credit || "未提供"} · 標題證據：${[version.japaneseTitle, version.englishTitle].filter(Boolean).join(" ／ ") || version.displayTitle || "未提供"}`));
  section.append(evidence); body.append(section);
}

function node(tag, className = "", text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}
