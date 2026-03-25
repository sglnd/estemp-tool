function buildHeaders(config) {
  const headers = {
    Accept: "application/json",
    "Content-Type": "application/json"
  };

  if (config.esApiKey) {
    headers.Authorization = `ApiKey ${config.esApiKey}`;
  } else if (config.esUsername && config.esPassword) {
    const credentials = Buffer.from(`${config.esUsername}:${config.esPassword}`).toString("base64");
    headers.Authorization = `Basic ${credentials}`;
  }

  return headers;
}

export class ESClient {
  constructor(config) {
    this.configure(config);
  }

  configure(config) {
    this.baseUrl = (config.esBaseUrl || "").replace(/\/+$/, "");
    this.headers = buildHeaders(config);
  }

  async request(path, options = {}) {
    if (!this.baseUrl) {
      const error = new Error("ES base URL is not configured");
      error.statusCode = 400;
      throw error;
    }

    const response = await fetch(`${this.baseUrl}${path}`, {
      ...options,
      headers: {
        ...this.headers,
        ...(options.headers || {})
      }
    });

    if (!response.ok) {
      const body = await response.text();
      throw new Error(`ES request failed: ${response.status} ${response.statusText} - ${body}`);
    }

    if (response.status === 204) {
      return null;
    }

    return response.json();
  }

  async listComposableTemplates() {
    const result = await this.request("/_index_template");
    return (result.index_templates || []).map((item) => ({
      name: item.name,
      type: "composable",
      content: item.index_template
    }));
  }

  async listLegacyTemplates() {
    const result = await this.request("/_template");
    return Object.entries(result).map(([name, content]) => ({
      name,
      type: "legacy",
      content
    }));
  }

  async listAllTemplates() {
    const [composable, legacy] = await Promise.all([
      this.listComposableTemplates(),
      this.listLegacyTemplates()
    ]);

    return [...composable, ...legacy];
  }

  async getClusterInfo() {
    return this.request("/");
  }

  async putTemplate(template) {
    if (template.type === "composable") {
      await this.request(`/_index_template/${encodeURIComponent(template.name)}`, {
        method: "PUT",
        body: JSON.stringify(template.content)
      });
      return;
    }

    await this.request(`/_template/${encodeURIComponent(template.name)}`, {
      method: "PUT",
      body: JSON.stringify(template.content)
    });
  }
}
