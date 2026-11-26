import { createServer } from "node:http";
import { handleDemoApi } from "./demo-api.js";

const port = Number(process.env.DEMO_API_PORT ?? 8787);

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://127.0.0.1");
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(Buffer.from(chunk));
  const result = await handleDemoApi(req.method ?? "GET", url.pathname, Buffer.concat(chunks).toString("utf8"));
  res.writeHead(result.status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  });
  res.end(JSON.stringify(result.body));
});

server.listen(port, "127.0.0.1", () => {
  console.log(`demo api http://127.0.0.1:${port}`);
});
