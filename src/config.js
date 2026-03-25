import path from "node:path";

const rootDir = process.cwd();

function parseBoolean(value, fallback) {
  if (value === undefined) {
    return fallback;
  }

  return value === "true";
}

function parseNumber(value, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function parseList(value) {
  if (!value) {
    return [];
  }

  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

export const config = {
  port: parseNumber(process.env.PORT, 3100),
  host: process.env.HOST || "127.0.0.1",
  dataDir: process.env.DATA_DIR || path.join(rootDir, "data"),
  esBaseUrl: process.env.ES_BASE_URL || "http://localhost:9200",
  esApiKey: process.env.ES_API_KEY || "",
  esUsername: process.env.ES_USERNAME || "",
  esPassword: process.env.ES_PASSWORD || "",
  managedTemplates: parseList(process.env.MANAGED_TEMPLATE_NAMES),
  autoSyncEnabled: parseBoolean(process.env.AUTO_SYNC_ENABLED, true),
  autoSyncMinutes: parseNumber(process.env.AUTO_SYNC_MINUTES, 0),
  autoSyncHours: parseNumber(process.env.AUTO_SYNC_HOURS, 24),
  excludeHiddenTemplates: parseBoolean(process.env.EXCLUDE_HIDDEN_TEMPLATES, true)
};
