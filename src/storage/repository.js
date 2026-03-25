import fs from "node:fs/promises";
import path from "node:path";
import { createVersionId, hashContent, nowIso, summarizeTemplateChange } from "../utils.js";

const INITIAL_STATE = {
  settings: {
    esBaseUrl: "",
    esApiKey: "",
    esUsername: "",
    esPassword: "",
    autoSyncEnabled: true,
    autoSyncMinutes: 0,
    autoSyncHours: 24,
    lastSyncAt: ""
  },
  templates: {},
  auditLogs: []
};

function normalizeState(state) {
  return {
    settings: {
      ...INITIAL_STATE.settings,
      ...(state?.settings || {})
    },
    templates: state?.templates || {},
    auditLogs: state?.auditLogs || []
  };
}

export class Repository {
  constructor(dataDir) {
    this.dataDir = dataDir;
    this.stateFile = path.join(dataDir, "state.json");
  }

  async init() {
    await fs.mkdir(this.dataDir, { recursive: true });

    try {
      await fs.access(this.stateFile);
    } catch {
      await this.writeState(INITIAL_STATE);
    }
  }

  async readState() {
    const content = await fs.readFile(this.stateFile, "utf8");
    return normalizeState(JSON.parse(content));
  }

  async writeState(state) {
    await fs.writeFile(this.stateFile, JSON.stringify(normalizeState(state), null, 2));
  }

  async listTemplates() {
    const state = await this.readState();
    return Object.values(state.templates);
  }

  async getTemplate(name) {
    const state = await this.readState();
    return state.templates[name] || null;
  }

  async getSettings() {
    const state = await this.readState();
    return state.settings;
  }

  async saveSettings(nextSettings) {
    const state = await this.readState();
    state.settings = {
      ...state.settings,
      ...nextSettings
    };
    await this.writeState(state);
    return state.settings;
  }

  async updateLastSyncAt(lastSyncAt) {
    const state = await this.readState();
    state.settings.lastSyncAt = lastSyncAt;
    await this.writeState(state);
    return state.settings;
  }

  async saveSnapshot({ name, type, content, source, actor = "system", note = "" }) {
    const state = await this.readState();
    const existing = state.templates[name];
    const contentHash = hashContent(content);
    const latestVersion = existing?.versions?.at(-1);

    if (latestVersion && latestVersion.contentHash === contentHash) {
      return { changed: false, template: existing, version: latestVersion };
    }

    const version = {
      id: createVersionId(),
      createdAt: nowIso(),
      source,
      actor,
      note,
      contentHash,
      changeSummary: summarizeTemplateChange(latestVersion?.content, content),
      content
    };

    const template = {
      name,
      type,
      currentVersionId: version.id,
      updatedAt: version.createdAt,
      versions: [...(existing?.versions || []), version]
    };

    state.templates[name] = template;
    state.auditLogs.unshift({
      id: createVersionId(),
      type: "snapshot_saved",
      templateName: name,
      templateType: type,
      versionId: version.id,
      actor,
      source,
      note,
      changeSummary: version.changeSummary,
      createdAt: version.createdAt
    });

    await this.writeState(state);

    return { changed: true, template, version };
  }

  async addAuditLog(entry) {
    const state = await this.readState();
    state.auditLogs.unshift({
      id: createVersionId(),
      createdAt: nowIso(),
      ...entry
    });
    await this.writeState(state);
  }

  async listAuditLogs(limit = 100) {
    const state = await this.readState();
    return state.auditLogs.slice(0, limit);
  }
}
