export class TemplateService {
  constructor({ repository, esClient, config }) {
    this.repository = repository;
    this.esClient = esClient;
    this.config = config;
  }

  shouldManageTemplate(name) {
    if (this.config.excludeHiddenTemplates && name.startsWith(".")) {
      return false;
    }

    if (this.config.managedTemplates.length === 0) {
      return true;
    }

    return this.config.managedTemplates.includes(name);
  }

  async initializeSettings() {
    const savedSettings = await this.repository.getSettings();
    const runtimeSettings = {
      esBaseUrl: savedSettings.esBaseUrl || this.config.esBaseUrl,
      esApiKey: savedSettings.esApiKey || this.config.esApiKey,
      esUsername: savedSettings.esUsername || this.config.esUsername,
      esPassword: savedSettings.esPassword || this.config.esPassword,
      autoSyncEnabled: savedSettings.autoSyncEnabled ?? this.config.autoSyncEnabled,
      autoSyncMinutes: Number(savedSettings.autoSyncMinutes ?? this.config.autoSyncMinutes) || 0,
      autoSyncHours: Number(savedSettings.autoSyncHours ?? this.config.autoSyncHours) || 24
    };

    await this.repository.saveSettings(runtimeSettings);
    this.esClient.configure(runtimeSettings);
    return runtimeSettings;
  }

  async getSettings() {
    return this.repository.getSettings();
  }

  async updateSettings(nextSettings) {
    const autoSyncEnabled =
      typeof nextSettings.autoSyncEnabled === "boolean"
        ? nextSettings.autoSyncEnabled
        : String(nextSettings.autoSyncEnabled || "").trim() === "true";

    const autoSyncMinutes = Number(nextSettings.autoSyncMinutes) || 0;
    const autoSyncHours = Number(nextSettings.autoSyncHours) || 24;

    const sanitizedSettings = {
      esBaseUrl: String(nextSettings.esBaseUrl || "").trim(),
      esApiKey: String(nextSettings.esApiKey || "").trim(),
      esUsername: String(nextSettings.esUsername || "").trim(),
      esPassword: String(nextSettings.esPassword || "").trim(),
      autoSyncEnabled,
      autoSyncMinutes,
      autoSyncHours
    };

    if (!sanitizedSettings.esBaseUrl) {
      const error = new Error("esBaseUrl is required");
      error.statusCode = 400;
      throw error;
    }

    if (sanitizedSettings.autoSyncMinutes < 0 || sanitizedSettings.autoSyncHours <= 0) {
      const error = new Error("auto sync interval is invalid");
      error.statusCode = 400;
      throw error;
    }

    const savedSettings = await this.repository.saveSettings(sanitizedSettings);
    this.esClient.configure(savedSettings);
    return savedSettings;
  }

  async getConnectionStatus() {
    const settings = await this.repository.getSettings();
    const clusterInfo = await this.esClient.getClusterInfo();

    return {
      settings,
      clusterName: clusterInfo.cluster_name || "",
      version: clusterInfo.version?.number || "",
      connectedAt: new Date().toISOString()
    };
  }

  async syncAllTemplates(actor = "system") {
    const templates = await this.esClient.listAllTemplates();
    const managedTemplates = templates.filter((template) => this.shouldManageTemplate(template.name));
    const changes = [];

    for (const template of managedTemplates) {
      const result = await this.repository.saveSnapshot({
        ...template,
        source: "scheduled_sync",
        actor
      });

      if (result.changed) {
        changes.push({
          name: template.name,
          type: template.type,
          versionId: result.version.id,
          changeSummary: result.version.changeSummary,
          createdAt: result.version.createdAt
        });
      }
    }

    await this.repository.addAuditLog({
      type: "sync_completed",
      actor,
      templateCount: managedTemplates.length,
      changedCount: changes.length
    });

    await this.repository.updateLastSyncAt(new Date().toISOString());

    return {
      checkedCount: managedTemplates.length,
      changedCount: changes.length,
      changes
    };
  }

  async listTemplates() {
    const templates = await this.repository.listTemplates();
    return templates
      .map((template) => ({
        name: template.name,
        type: template.type,
        updatedAt: template.updatedAt,
        currentVersionId: template.currentVersionId,
        versionCount: template.versions.length,
        latestChange: template.versions.at(-1)?.changeSummary || ""
      }))
      .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
  }

  async getTemplate(name) {
    return this.repository.getTemplate(name);
  }

  async rollbackTemplate(name, versionId, actor = "system") {
    const template = await this.repository.getTemplate(name);

    if (!template) {
      const error = new Error(`Template ${name} not found`);
      error.statusCode = 404;
      throw error;
    }

    const targetVersion = template.versions.find((version) => version.id === versionId);

    if (!targetVersion) {
      const error = new Error(`Version ${versionId} not found for template ${name}`);
      error.statusCode = 404;
      throw error;
    }

    await this.esClient.putTemplate({
      name: template.name,
      type: template.type,
      content: targetVersion.content
    });

    const snapshotResult = await this.repository.saveSnapshot({
      name: template.name,
      type: template.type,
      content: targetVersion.content,
      source: "rollback",
      actor,
      note: `rollback to ${versionId}`
    });

    await this.repository.addAuditLog({
      type: "rollback_executed",
      templateName: template.name,
      templateType: template.type,
      targetVersionId: versionId,
      resultingVersionId: snapshotResult.version.id,
      actor
    });

    return {
      templateName: template.name,
      targetVersionId: versionId,
      resultingVersionId: snapshotResult.version.id,
      appliedAt: snapshotResult.version.createdAt
    };
  }

  async listAuditLogs(limit = 100) {
    return this.repository.listAuditLogs(limit);
  }
}
