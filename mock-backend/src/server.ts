/* SPDX-License-Identifier: Apache-2.0 */
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import { handleContractRequest } from "./handlers";

const PORT = Number.parseInt(process.env["PORT"] ?? "8787", 10);

async function readBody(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

async function toFetchRequest(req: IncomingMessage): Promise<Request> {
  const host = req.headers.host ?? `127.0.0.1:${PORT}`;
  const url = new URL(req.url ?? "/", `http://${host}`);
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (typeof value === "string") {
      headers.set(key, value);
    } else if (Array.isArray(value)) {
      headers.set(key, value.join(", "));
    }
  }
  const method = req.method ?? "GET";
  if (method === "GET" || method === "HEAD") {
    return new Request(url, { method, headers });
  }
  return new Request(url, {
    method,
    headers,
    body: new Uint8Array(await readBody(req)),
  });
}

const server = createServer((req: IncomingMessage, res: ServerResponse) => {
  void (async () => {
    const request = await toFetchRequest(req);
    const response = await handleContractRequest(request);
    res.statusCode = response.status;
    response.headers.forEach((value, key) => {
      res.setHeader(key, value);
    });
    const buffer = Buffer.from(await response.arrayBuffer());
    res.end(buffer);
  })().catch((error: unknown) => {
    res.statusCode = 500;
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ error: String(error) }));
  });
});

server.listen(PORT, () => {
  process.stdout.write(`mock-backend listening on http://127.0.0.1:${PORT}\n`);
});
