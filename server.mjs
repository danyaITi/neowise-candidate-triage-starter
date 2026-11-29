import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { classify } from "./mock-ai.mjs";

const html = await readFile(new URL("./index.html", import.meta.url));
const ALLOWED_TOPICS = new Set(["delivery", "pricing", "other"]);
const MODEL_TIMEOUT_MS = 300;

function json(response, status, body) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(body));
}

function isValidModelResult(result) {
  return result
    && typeof result === "object"
    && ALLOWED_TOPICS.has(result.topic)
    && typeof result.draft === "string"
    && result.draft.trim().length > 0;
}

async function readJson(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

async function handleTriage(request, response) {
  let body;
  try {
    body = await readJson(request);
  } catch {
    return json(response, 400, { status: "invalid_input" });
  }

  if (!body || typeof body.text !== "string" || body.text.trim().length === 0) {
    return json(response, 400, { status: "invalid_input" });
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), MODEL_TIMEOUT_MS);
    let output;
    try {
      output = await classify(body.text, { signal: controller.signal });
    } finally {
      clearTimeout(timeout);
    }
    const result = JSON.parse(output);
    if (!isValidModelResult(result)) throw new Error("Invalid model response");
    return json(response, 200, { status: "ready", topic: result.topic, draft: result.draft });
  } catch {
    return json(response, 200, { status: "manual_review", topic: null, draft: null });
  }
}

export function createApp() {
  return createServer(async (request, response) => {
    if (request.method === "GET" && request.url === "/") {
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      response.end(html);
      return;
    }
    if (request.method !== "POST" || request.url !== "/api/triage") {
      return json(response, 404, { status: "not_found" });
    }
    await handleTriage(request, response);
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  createApp().listen(Number(process.env.PORT || 3000), "127.0.0.1");
}
