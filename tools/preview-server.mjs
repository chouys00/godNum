// Local-only fixture preview. Does not contact the source website or load the extension.
import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
const root = path.resolve(new URL("..", import.meta.url).pathname.replace(/^\/(?=[A-Za-z]:)/u, ""));
const types = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8" };
http.createServer(async (request, response) => {
  try {
    const route = new URL(request.url, "http://127.0.0.1").pathname;
    if (route === "/favicon.ico") { response.writeHead(204); response.end(); return; }
    if (route !== "/preview" && !route.startsWith("/src/") && route !== "/tools/preview-fixtures.js") throw new Error("not found");
    const file = path.resolve(root, route === "/preview" ? "src/ui/side-panel-v2.html" : `.${route}`);
    if (!file.startsWith(root + path.sep)) throw new Error("not found");
    let content = await readFile(file);
    if (route === "/preview") content = content.toString().replace('href="side-panel.css"', 'href="/src/ui/side-panel.css"').replace('src="side-panel-v2.js"', 'src="/tools/preview-fixtures.js"').replace("<title>God Number Lookup</title>", "<title>God Number Lookup · Fixture preview</title>");
    response.writeHead(200, { "Content-Type": types[path.extname(file)] || "text/plain", "Cache-Control": "no-store" }); response.end(content);
  } catch { response.writeHead(404); response.end("Not found"); }
}).listen(Number(process.argv[2] || 8765), "127.0.0.1", () => console.log(`Fixture preview: http://127.0.0.1:${Number(process.argv[2] || 8765)}/preview`));
