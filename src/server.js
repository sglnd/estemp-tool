import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { config } from "./config.js";
import { Repository } from "./storage/repository.js";
import { ESClient } from "./services/es-client.js";
import { TemplateService } from "./services/template-service.js";
import { getContentType, readJsonBody, sendJson } from "./utils.js";

const repository = new Repository(config.dataDir);
const esClient = new ESClient(config);
const templateService = new TemplateService({ repository, esClient, config });
const publicDir = path.join(process.cwd(), "public");
let syncTimer = null;
let nextSyncAt = "";

function matchTemplateDetail(url) {
  const detailMatch = url.pathname.match(/^\/api\/templates\/([^/]+)$/);
  if (!detailMatch) {
    return null;
  }

  return decodeURIComponent(detailMatch[1]);
}

function matchRollback(url) {
  const rollbackMatch = url.pathname.match(/^\/api\/templates\/([^/]+)\/rollback$/);
  if (!rollbackMatch) {
    return null;
  }

  return decodeURIComponent(rollbackMatch[1]);
}

function getSafeStaticPath(urlPath) {
  const relativePath = urlPath === "/" ? "index.html" : urlPath.slice(1);
  const resolvedPath = path.resolve(publicDir, relativePath);

  if (!resolvedPath.startsWith(publicDir)) {
    return null;
  }

  return resolvedPath;
}

async function serveStatic(urlPath, response) {
  const filePath = getSafeStaticPath(urlPath);

  if (!filePath) {
    sendJson(response, 403, { error: "Forbidden" });
    return true;
  }

  try {
    const content = await fs.readFile(filePath);
    response.writeHead(200, { "Content-Type": getContentType(filePath) });
    response.end(content);
    return true;
  } catch (error) {
    if (urlPath === "/") {
      sendJson(response, 500, { error: "Web assets not found" });
      return true;
    }

    return false;
  }
}

function clearSyncTimer() {
  if (syncTimer) {
    clearInterval(syncTimer);
    syncTimer = null;
  }

  nextSyncAt = "";
}

function getScheduleLabel(settings) {
  if (!settings.autoSyncEnabled) {
    return "disabled";
  }

  if (settings.autoSyncMinutes > 0) {
    return `${settings.autoSyncMinutes} minute(s)`;
  }

  return `${settings.autoSyncHours} hour(s)`;
}

async function configureAutoSync() {
  clearSyncTimer();

  const settings = await templateService.getSettings();

  if (!settings.autoSyncEnabled) {
    return settings;
  }

  const intervalMs =
    settings.autoSyncMinutes > 0
      ? settings.autoSyncMinutes * 60 * 1000
      : settings.autoSyncHours * 60 * 60 * 1000;

  nextSyncAt = new Date(Date.now() + intervalMs).toISOString();

  syncTimer = setInterval(async () => {
    try {
      const result = await templateService.syncAllTemplates("scheduler");
      nextSyncAt = new Date(Date.now() + intervalMs).toISOString();
      console.log(
        `[sync] checked=${result.checkedCount} changed=${result.changedCount} at=${new Date().toISOString()}`
      );
    } catch (error) {
      console.error("Scheduled sync failed:", error.message);
    }
  }, intervalMs);

  return settings;
}

async function getSystemStatus() {
  const settings = await templateService.getSettings();

  return {
    autoSyncEnabled: settings.autoSyncEnabled,
    autoSyncMinutes: settings.autoSyncMinutes,
    autoSyncHours: settings.autoSyncHours,
    lastSyncAt: settings.lastSyncAt || "",
    nextSyncAt: settings.autoSyncEnabled ? nextSyncAt : "",
    scheduleLabel: getScheduleLabel(settings)
  };
}

async function handleRequest(request, response) {
  const url = new URL(request.url, `http://${request.headers.host}`);

  try {
    if (request.method === "GET" && url.pathname === "/health") {
      sendJson(response, 200, { status: "ok", time: new Date().toISOString() });
      return;
    }

    if (request.method === "POST" && url.pathname === "/api/sync") {
      const result = await templateService.syncAllTemplates("api");
      sendJson(response, 200, result);
      return;
    }

    if (request.method === "GET" && url.pathname === "/api/settings") {
      const settings = await templateService.getSettings();
      sendJson(response, 200, settings);
      return;
    }

    if (request.method === "PUT" && url.pathname === "/api/settings") {
      const body = await readJsonBody(request);
      const settings = await templateService.updateSettings(body);
      await configureAutoSync();
      sendJson(response, 200, settings);
      return;
    }

    if (request.method === "GET" && url.pathname === "/api/connection-status") {
      const status = await templateService.getConnectionStatus();
      sendJson(response, 200, status);
      return;
    }

    if (request.method === "GET" && url.pathname === "/api/system-status") {
      const status = await getSystemStatus();
      sendJson(response, 200, status);
      return;
    }

    if (request.method === "GET" && url.pathname === "/api/templates") {
      const templates = await templateService.listTemplates();
      sendJson(response, 200, { items: templates });
      return;
    }

    if (request.method === "GET" && url.pathname === "/api/audit-logs") {
      const limit = Number(url.searchParams.get("limit")) || 100;
      const logs = await templateService.listAuditLogs(limit);
      sendJson(response, 200, { items: logs });
      return;
    }

    const templateName = matchTemplateDetail(url);
    if (request.method === "GET" && templateName) {
      const template = await templateService.getTemplate(templateName);

      if (!template) {
        sendJson(response, 404, { error: `Template ${templateName} not found` });
        return;
      }

      sendJson(response, 200, template);
      return;
    }

    const rollbackTemplateName = matchRollback(url);
    if (request.method === "POST" && rollbackTemplateName) {
      const body = await readJsonBody(request);
      if (!body.versionId) {
        sendJson(response, 400, { error: "versionId is required" });
        return;
      }

      const result = await templateService.rollbackTemplate(rollbackTemplateName, body.versionId, "api");
      sendJson(response, 200, result);
      return;
    }

    if (request.method === "GET") {
      const served = await serveStatic(url.pathname, response);
      if (served) {
        return;
      }
    }

    sendJson(response, 404, { error: "Route not found" });
  } catch (error) {
    sendJson(response, error.statusCode || 500, {
      error: error.message || "Internal server error"
    });
  }
}

async function start() {
  await repository.init();
  const settings = await templateService.initializeSettings();

  if (settings.autoSyncEnabled) {
    try {
      await templateService.syncAllTemplates("startup");
    } catch (error) {
      console.error("Initial sync failed:", error.message);
    }
  }

  const activeSettings = await configureAutoSync();

  const server = http.createServer(handleRequest);
  server.listen(config.port, config.host, () => {
    console.log(`ES template manager listening on http://${config.host}:${config.port}`);
    console.log(`[sync] auto sync ${getScheduleLabel(activeSettings)}`);
  });
}

start().catch((error) => {
  console.error("Server failed to start:", error);
  process.exitCode = 1;
});
