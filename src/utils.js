import crypto from "node:crypto";
import path from "node:path";

export function stableSort(value) {
  if (Array.isArray(value)) {
    return value.map(stableSort);
  }

  if (value && typeof value === "object") {
    return Object.keys(value)
      .sort()
      .reduce((accumulator, key) => {
        accumulator[key] = stableSort(value[key]);
        return accumulator;
      }, {});
  }

  return value;
}

export function stableStringify(value) {
  return JSON.stringify(stableSort(value), null, 2);
}

export function hashContent(value) {
  return crypto.createHash("sha256").update(stableStringify(value)).digest("hex");
}

export function nowIso() {
  return new Date().toISOString();
}

export function createVersionId() {
  return `${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;
}

export function summarizeTemplateChange(previousContent, nextContent) {
  if (!previousContent) {
    return "initial import";
  }

  const previousKeys = new Set(Object.keys(previousContent));
  const nextKeys = new Set(Object.keys(nextContent));

  const added = [];
  const removed = [];
  const changed = [];

  for (const key of nextKeys) {
    if (!previousKeys.has(key)) {
      added.push(key);
      continue;
    }

    const previousValue = stableStringify(previousContent[key]);
    const nextValue = stableStringify(nextContent[key]);

    if (previousValue !== nextValue) {
      changed.push(key);
    }
  }

  for (const key of previousKeys) {
    if (!nextKeys.has(key)) {
      removed.push(key);
    }
  }

  const parts = [];

  if (added.length > 0) {
    parts.push(`added: ${added.join(", ")}`);
  }

  if (changed.length > 0) {
    parts.push(`changed: ${changed.join(", ")}`);
  }

  if (removed.length > 0) {
    parts.push(`removed: ${removed.join(", ")}`);
  }

  return parts.join("; ") || "content updated";
}

export function sendJson(response, statusCode, payload) {
  response.writeHead(statusCode, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(payload, null, 2));
}

export async function readJsonBody(request) {
  const chunks = [];

  for await (const chunk of request) {
    chunks.push(chunk);
  }

  if (chunks.length === 0) {
    return {};
  }

  const raw = Buffer.concat(chunks).toString("utf8");
  return JSON.parse(raw);
}

export function getContentType(filePath) {
  const extension = path.extname(filePath).toLowerCase();

  switch (extension) {
    case ".html":
      return "text/html; charset=utf-8";
    case ".css":
      return "text/css; charset=utf-8";
    case ".js":
      return "application/javascript; charset=utf-8";
    case ".json":
      return "application/json; charset=utf-8";
    case ".svg":
      return "image/svg+xml";
    default:
      return "text/plain; charset=utf-8";
  }
}
