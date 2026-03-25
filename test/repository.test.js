import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Repository } from "../src/storage/repository.js";

test("repository upgrades older state and persists settings", async () => {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "estemptool-"));
  const stateFile = path.join(dataDir, "state.json");

  await fs.writeFile(
    stateFile,
    JSON.stringify({
      templates: {},
      auditLogs: []
    })
  );

  const repository = new Repository(dataDir);
  await repository.init();

  const initialSettings = await repository.getSettings();
  assert.equal(initialSettings.esBaseUrl, "");
  assert.equal(initialSettings.esApiKey, "");

  await repository.saveSettings({
    esBaseUrl: "http://localhost:9200",
    esUsername: "elastic",
    esPassword: "secret"
  });

  const savedSettings = await repository.getSettings();
  assert.equal(savedSettings.esBaseUrl, "http://localhost:9200");
  assert.equal(savedSettings.esUsername, "elastic");
  assert.equal(savedSettings.esPassword, "secret");
});
