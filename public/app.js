const state = {
  settings: null,
  templates: [],
  selectedTemplate: null,
  selectedVersionId: null
};

const settingsForm = document.querySelector("#settings-form");
const templateList = document.querySelector("#template-list");
const templateCount = document.querySelector("#template-count");
const templateFilter = document.querySelector("#template-filter");
const detailTitle = document.querySelector("#detail-title");
const detailMeta = document.querySelector("#detail-meta");
const emptyState = document.querySelector("#empty-state");
const detailContent = document.querySelector("#detail-content");
const versionList = document.querySelector("#version-list");
const selectedContent = document.querySelector("#selected-content");
const rollbackButton = document.querySelector("#rollback-button");
const selectedVersionMeta = document.querySelector("#selected-version-meta");
const selectedVersionCard = document.querySelector("#selected-version-card");
const contentEmptyState = document.querySelector("#content-empty-state");
const diffCount = document.querySelector("#diff-count");
const diffEmptyState = document.querySelector("#diff-empty-state");
const diffList = document.querySelector("#diff-list");
const statusMessage = document.querySelector("#status-message");
const openJsonModalButton = document.querySelector("#open-json-modal-button");
const closeJsonModalButton = document.querySelector("#close-json-modal-button");
const jsonModal = document.querySelector("#json-modal");
const jsonModalMeta = document.querySelector("#json-modal-meta");
const connectionPill = document.querySelector("#connection-pill");
const scheduleLabel = document.querySelector("#schedule-label");
const lastSyncAt = document.querySelector("#last-sync-at");
const nextSyncAt = document.querySelector("#next-sync-at");
const saveSettingsButton = document.querySelector("#save-settings-button");
const syncButton = document.querySelector("#sync-button");

function prettyJson(value) {
  return JSON.stringify(value || {}, null, 2);
}

function stableCopy(value) {
  if (Array.isArray(value)) {
    return value.map(stableCopy);
  }

  if (value && typeof value === "object") {
    return Object.keys(value)
      .sort()
      .reduce((result, key) => {
        result[key] = stableCopy(value[key]);
        return result;
      }, {});
  }

  return value;
}

function stableStringify(value) {
  return JSON.stringify(stableCopy(value));
}

function formatTime(value, fallback) {
  if (!value) {
    return fallback;
  }

  return new Date(value).toLocaleString();
}

function openJsonModal() {
  jsonModal.classList.remove("hidden");
  document.body.classList.add("modal-open");
}

function closeJsonModal() {
  jsonModal.classList.add("hidden");
  document.body.classList.remove("modal-open");
}

function formatValue(value) {
  if (value === undefined) {
    return "undefined";
  }

  if (typeof value === "string") {
    return value;
  }

  return JSON.stringify(value);
}

function collectDiffs(currentValue, selectedValue, currentPath = []) {
  if (stableStringify(currentValue) === stableStringify(selectedValue)) {
    return [];
  }

  const currentIsObject =
    currentValue !== null && typeof currentValue === "object" && !Array.isArray(currentValue);
  const selectedIsObject =
    selectedValue !== null && typeof selectedValue === "object" && !Array.isArray(selectedValue);

  if (currentIsObject && selectedIsObject) {
    const keys = [...new Set([...Object.keys(currentValue), ...Object.keys(selectedValue)])].sort();
    return keys.flatMap((key) => collectDiffs(currentValue[key], selectedValue[key], [...currentPath, key]));
  }

  return [
    {
      path: currentPath.join(".") || "(root)",
      kind:
        currentValue === undefined
          ? "added"
          : selectedValue === undefined
            ? "removed"
            : "changed",
      currentValue,
      selectedValue
    }
  ];
}

function renderDiffs(currentVersion, selectedVersion) {
  if (!currentVersion || !selectedVersion) {
    diffCount.textContent = "0 项";
    diffEmptyState.classList.remove("hidden");
    diffList.innerHTML = "";
    return;
  }

  const diffs = collectDiffs(currentVersion.content, selectedVersion.content);
  diffCount.textContent = `${diffs.length} 项`;

  if (diffs.length === 0) {
    diffEmptyState.classList.remove("hidden");
    diffList.innerHTML = "";
    return;
  }

  diffEmptyState.classList.add("hidden");
  diffList.innerHTML = diffs
    .map(
      (diff) => `
        <article class="diff-item diff-item-${diff.kind}">
          <div class="diff-item-top">
            <div class="diff-path">${diff.path}</div>
            <span class="diff-badge diff-badge-${diff.kind}">${
              diff.kind === "added" ? "新增" : diff.kind === "removed" ? "删除" : "修改"
            }</span>
          </div>
          <div class="diff-columns">
            <div>
              <span class="diff-label">当前版本</span>
              <code class="diff-code">${formatValue(diff.currentValue)}</code>
            </div>
            <div>
              <span class="diff-label">选中版本</span>
              <code class="diff-code">${formatValue(diff.selectedValue)}</code>
            </div>
          </div>
        </article>
      `
    )
    .join("");
}

async function request(url, options = {}) {
  const response = await fetch(url, options);
  const payload = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(payload.error || "Request failed");
  }

  return payload;
}

function setStatus(message, type = "info") {
  statusMessage.textContent = message;
  statusMessage.dataset.type = type;
}

function fillSettingsForm(settings) {
  settingsForm.elements.esBaseUrl.value = settings.esBaseUrl || "";
  settingsForm.elements.esApiKey.value = settings.esApiKey || "";
  settingsForm.elements.esUsername.value = settings.esUsername || "";
  settingsForm.elements.esPassword.value = settings.esPassword || "";
  settingsForm.elements.autoSyncEnabled.checked = Boolean(settings.autoSyncEnabled);
  settingsForm.elements.autoSyncMinutes.value = String(settings.autoSyncMinutes ?? 0);
  settingsForm.elements.autoSyncHours.value = String(settings.autoSyncHours ?? 24);
}

function renderTemplateList() {
  const keyword = templateFilter.value.trim().toLowerCase();
  const visibleTemplates = state.templates.filter((template) => template.name.toLowerCase().includes(keyword));

  templateCount.textContent = `${visibleTemplates.length} 个`;

  if (state.templates.length === 0) {
    templateList.innerHTML = `<div class="empty-list">还没有 template 记录。先点击“立即同步”。</div>`;
    return;
  }

  if (visibleTemplates.length === 0) {
    templateList.innerHTML = `<div class="empty-list">没有匹配当前筛选条件的 template。</div>`;
    return;
  }

  templateList.innerHTML = visibleTemplates
    .map((template) => {
      const activeClass = state.selectedTemplate?.name === template.name ? "template-item active" : "template-item";
      return `
        <button class="${activeClass}" data-template-name="${template.name}">
          <span class="template-item-title">${template.name}</span>
          <span class="template-item-meta">${template.type} · ${template.versionCount} 个版本</span>
          <span class="template-item-meta">${template.latestChange || "暂无变更说明"}</span>
        </button>
      `;
    })
    .join("");

  for (const button of templateList.querySelectorAll("[data-template-name]")) {
    button.addEventListener("click", () => loadTemplateDetail(button.dataset.templateName));
  }
}

function renderTemplateDetail() {
  if (!state.selectedTemplate) {
    emptyState.classList.remove("hidden");
    detailContent.classList.add("hidden");
    detailTitle.textContent = "选择一个 template";
    detailMeta.textContent = "同步后会在这里展示历史版本";
    return;
  }

  emptyState.classList.add("hidden");
  detailContent.classList.remove("hidden");

  const template = state.selectedTemplate;
  const currentVersion = template.versions.find((version) => version.id === template.currentVersionId) || template.versions.at(-1);
  const selectedVersion = template.versions.find((version) => version.id === state.selectedVersionId) || null;

  detailTitle.textContent = template.name;
  detailMeta.textContent = `${template.type} · 当前版本 ${template.currentVersionId} · 共 ${template.versions.length} 个历史版本`;
  rollbackButton.disabled = !selectedVersion || selectedVersion.id === template.currentVersionId;

  if (selectedVersion) {
    contentEmptyState.classList.add("hidden");
    selectedVersionCard.classList.remove("hidden");
    selectedVersionMeta.textContent = `${selectedVersion.id} · ${new Date(selectedVersion.createdAt).toLocaleString()}`;
    jsonModalMeta.textContent = `${template.name} · ${selectedVersion.id}`;
    selectedContent.textContent = prettyJson(selectedVersion.content);
    openJsonModalButton.disabled = false;
  } else {
    contentEmptyState.classList.remove("hidden");
    selectedVersionCard.classList.add("hidden");
    selectedVersionMeta.textContent = "";
    jsonModalMeta.textContent = "";
    selectedContent.textContent = "";
    openJsonModalButton.disabled = true;
    closeJsonModal();
  }

  renderDiffs(currentVersion, selectedVersion);

  versionList.innerHTML = [...template.versions]
    .reverse()
    .map((version) => {
      const isCurrent = version.id === template.currentVersionId;
      const isSelected = version.id === selectedVersion?.id;

      return `
        <button class="version-item ${isSelected ? "selected" : ""}" data-version-id="${version.id}">
          <span class="version-row">
            <strong>${version.id}</strong>
            ${isCurrent ? '<span class="pill">当前</span>' : ""}
          </span>
          <span class="version-row muted">${new Date(version.createdAt).toLocaleString()}</span>
          <span class="version-row">${version.changeSummary || "无摘要"}</span>
          <span class="version-row muted">${version.source || "unknown"} · ${version.actor || "system"}</span>
        </button>
      `;
    })
    .join("");

  for (const button of versionList.querySelectorAll("[data-version-id]")) {
    button.addEventListener("click", () => {
      state.selectedVersionId = button.dataset.versionId;
      renderTemplateDetail();
    });
  }
}

async function loadSettings() {
  state.settings = await request("/api/settings");
  fillSettingsForm(state.settings);
}

async function refreshConnectionStatus() {
  try {
    const status = await request("/api/connection-status");
    const versionLabel = status.version ? ` · ${status.version}` : "";
    connectionPill.textContent = `已连接 ${status.clusterName || "ES"}${versionLabel}`;
    connectionPill.dataset.state = "ok";
  } catch (error) {
    connectionPill.textContent = "连接失败";
    connectionPill.dataset.state = "error";
  }
}

async function refreshSystemStatus() {
  try {
    const status = await request("/api/system-status");
    scheduleLabel.textContent = status.scheduleLabel || "未设置";
    lastSyncAt.textContent = formatTime(status.lastSyncAt, "暂无记录");
    nextSyncAt.textContent = status.autoSyncEnabled ? formatTime(status.nextSyncAt, "等待计算") : "未启用";
  } catch (error) {
    scheduleLabel.textContent = "读取失败";
    lastSyncAt.textContent = "读取失败";
    nextSyncAt.textContent = "读取失败";
  }
}

async function loadTemplates() {
  const payload = await request("/api/templates");
  state.templates = payload.items || [];
  renderTemplateList();

  if (state.selectedTemplate) {
    const stillExists = state.templates.some((item) => item.name === state.selectedTemplate.name);
    if (stillExists) {
      await loadTemplateDetail(state.selectedTemplate.name);
      return;
    }
  }

  if (state.templates.length > 0) {
    await loadTemplateDetail(state.templates[0].name);
    return;
  }

  state.selectedTemplate = null;
  state.selectedVersionId = null;
  renderTemplateDetail();
}

async function loadTemplateDetail(name) {
  const template = await request(`/api/templates/${encodeURIComponent(name)}`);
  state.selectedTemplate = template;
  state.selectedVersionId = null;
  renderTemplateList();
  renderTemplateDetail();
}

async function saveSettings() {
  const payload = {
    esBaseUrl: settingsForm.elements.esBaseUrl.value,
    esApiKey: settingsForm.elements.esApiKey.value,
    esUsername: settingsForm.elements.esUsername.value,
    esPassword: settingsForm.elements.esPassword.value,
    autoSyncEnabled: settingsForm.elements.autoSyncEnabled.checked,
    autoSyncMinutes: Number(settingsForm.elements.autoSyncMinutes.value || 0),
    autoSyncHours: Number(settingsForm.elements.autoSyncHours.value || 24)
  };

  const settings = await request("/api/settings", {
    method: "PUT",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(payload)
  });

  state.settings = settings;
  fillSettingsForm(settings);
  const scheduleLabel =
    !settings.autoSyncEnabled
      ? "自动同步已关闭"
      : settings.autoSyncMinutes > 0
        ? `已设置为每 ${settings.autoSyncMinutes} 分钟同步一次`
        : `已设置为每 ${settings.autoSyncHours} 小时同步一次`;

  setStatus(`ES 配置已保存，${scheduleLabel}。`, "success");
  await refreshConnectionStatus();
  await refreshSystemStatus();
}

async function syncTemplates() {
  const result = await request("/api/sync", { method: "POST" });
  setStatus(`同步完成：检查 ${result.checkedCount} 个，变化 ${result.changedCount} 个。`, "success");
  await loadTemplates();
  await refreshConnectionStatus();
  await refreshSystemStatus();
}

async function rollbackSelectedVersion() {
  if (!state.selectedTemplate || !state.selectedVersionId) {
    return;
  }

  const confirmed = window.confirm(`确认将 ${state.selectedTemplate.name} 回退到版本 ${state.selectedVersionId} 吗？`);
  if (!confirmed) {
    return;
  }

  await request(`/api/templates/${encodeURIComponent(state.selectedTemplate.name)}/rollback`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ versionId: state.selectedVersionId })
  });

  setStatus(`已回退 ${state.selectedTemplate.name} 到版本 ${state.selectedVersionId}。`, "success");
  await loadTemplates();
  await refreshSystemStatus();
}

saveSettingsButton.addEventListener("click", async () => {
  try {
    await saveSettings();
  } catch (error) {
    setStatus(error.message, "error");
  }
});

syncButton.addEventListener("click", async () => {
  try {
    await syncTemplates();
  } catch (error) {
    setStatus(error.message, "error");
  }
});

templateFilter.addEventListener("input", () => {
  renderTemplateList();
});

openJsonModalButton.addEventListener("click", () => {
  if (!openJsonModalButton.disabled) {
    openJsonModal();
  }
});

closeJsonModalButton.addEventListener("click", () => {
  closeJsonModal();
});

jsonModal.addEventListener("click", (event) => {
  if (event.target.dataset.closeJsonModal === "true") {
    closeJsonModal();
  }
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !jsonModal.classList.contains("hidden")) {
    closeJsonModal();
  }
});

rollbackButton.addEventListener("click", async () => {
  try {
    await rollbackSelectedVersion();
  } catch (error) {
    setStatus(error.message, "error");
  }
});

async function bootstrap() {
  try {
    await loadSettings();
    await loadTemplates();
    await refreshConnectionStatus();
    await refreshSystemStatus();
    setStatus("页面已就绪。先保存配置，再点击“立即同步”。");
  } catch (error) {
    setStatus(error.message, "error");
    renderTemplateDetail();
  }
}

bootstrap();
