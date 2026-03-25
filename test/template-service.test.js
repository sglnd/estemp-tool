import test from "node:test";
import assert from "node:assert/strict";
import { summarizeTemplateChange, stableStringify } from "../src/utils.js";

test("stableStringify keeps object order deterministic", () => {
  const left = { b: 1, a: { d: 2, c: 3 } };
  const right = { a: { c: 3, d: 2 }, b: 1 };

  assert.equal(stableStringify(left), stableStringify(right));
});

test("summarizeTemplateChange returns top-level change summary", () => {
  const previousTemplate = {
    index_patterns: ["logs-*"],
    template: {
      settings: {
        number_of_shards: 1
      }
    }
  };

  const nextTemplate = {
    index_patterns: ["logs-*"],
    composed_of: ["logs-base"],
    template: {
      settings: {
        number_of_shards: 3
      }
    }
  };

  assert.equal(
    summarizeTemplateChange(previousTemplate, nextTemplate),
    "added: composed_of; changed: template"
  );
});
