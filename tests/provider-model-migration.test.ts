import assert from "node:assert/strict";
import test from "node:test";
import { defaultSettings, mergeSettings } from "../src/shared/schema";
import { PROVIDERS } from "../src/shared/providers";

const legacySettings = () => ({
  currentProvider: "openai",
  providerSettings: {
    gemini: { apiKey: "synthetic-gemini-key", model: "gemini-flash-latest" },
    vertex: { apiKey: "synthetic-vertex-key", model: "gemini-3.6-flash" },
    openai: { apiKey: "synthetic-openai-key", model: "gpt-5.6-sol" },
    anthropic: { apiKey: "synthetic-anthropic-key", model: "claude-opus-4-8" },
    custom: {
      apiKey: "synthetic-custom-key",
      model: "private-model-v7",
      customUrl: "https://custom.example.test/v1/chat/completions",
    },
  },
  cacheEnabled: true,
  maxConcurrency: 2,
  customPrompt: "Preserve scientific qualifications.",
  summary: {
    provider: "claude",
    autoGenerate: true,
    prompt: "Summarize the supplied evidence.",
    codexModel: "gpt-5.5",
    claudeModel: "opus",
    geminiModel: "gemini-flash-latest",
    geminiApiKey: "synthetic-summary-gemini-key",
    vertexModel: "gemini-3.6-flash",
    vertexApiKey: "synthetic-summary-vertex-key",
  },
});

test("known OpenAI model migrations preserve balanced and economical choices", () => {
  for (const [previous, current] of [
    ["gpt-6-astra", "gpt-6.3-astra"],
    ["gpt-6.1-sol", "gpt-6.2-sol"],
    ["gpt-5.6-sol", "gpt-6.2-sol"],
    ["gpt-5.6-terra", "gpt-6.1-terra"],
    ["gpt-5.6-luna", "gpt-6-luna"],
    ["gpt-4.1", "gpt-6.2-sol"],
    ["gpt-4o", "gpt-6.2-sol"],
    ["gpt-4o-mini", "gpt-6-luna"],
    ["o3-mini", "gpt-6.2-sol"],
  ]) {
    const raw = legacySettings();
    raw.providerSettings.openai.model = previous;
    const migrated = mergeSettings(raw);
    assert.equal(migrated.providerSettings.openai.model, current, previous);
    assert.equal(migrated.providerSettings.openai.apiKey, raw.providerSettings.openai.apiKey);
    assert.equal(migrated.currentProvider, "openai");
  }
});

test("known Anthropic model migrations retain Fable, Opus, Sonnet and Haiku roles", () => {
  for (const [previous, current] of [
    ["claude-fable-5-1", "claude-fable-5-2"],
    ["claude-opus-4-8", "claude-opus-5-5"],
    ["claude-sonnet-5", "claude-sonnet-5-5"],
    ["claude-haiku-4-5-20251001", "claude-haiku-5-5"],
    ["claude-opus-4-20250514", "claude-opus-5-5"],
    ["claude-sonnet-4-20250514", "claude-sonnet-5-5"],
    ["claude-haiku-4-20250414", "claude-haiku-5-5"],
  ]) {
    const raw = legacySettings();
    raw.currentProvider = "anthropic";
    raw.providerSettings.anthropic.model = previous;
    const migrated = mergeSettings(raw);
    assert.equal(migrated.providerSettings.anthropic.model, current, previous);
    assert.equal(migrated.providerSettings.anthropic.apiKey, raw.providerSettings.anthropic.apiKey);
    assert.equal(migrated.currentProvider, "anthropic");
  }
});

test("model refresh preserves every key, provider, custom endpoint and unrelated setting", () => {
  const raw = legacySettings();
  const migrated = mergeSettings(raw);
  assert.equal(migrated.providerSettings.openai.model, "gpt-6.2-sol");
  assert.equal(migrated.providerSettings.anthropic.model, "claude-opus-5-5");
  assert.equal(migrated.providerSettings.vertex.model, "gemini-3.8-flash");
  assert.equal(migrated.summary.vertexModel, "gemini-3.8-flash");
  for (const provider of ["gemini", "vertex", "openai", "anthropic", "custom"] as const) {
    assert.equal(migrated.providerSettings[provider].apiKey, raw.providerSettings[provider].apiKey);
  }
  assert.deepEqual(migrated.providerSettings.custom, raw.providerSettings.custom);
  assert.equal(migrated.summary.geminiApiKey, raw.summary.geminiApiKey);
  assert.equal(migrated.summary.vertexApiKey, raw.summary.vertexApiKey);
  assert.equal("codexModel" in migrated.summary, false);
  assert.equal(migrated.summary.claudeModel, "opus");
  assert.equal(migrated.summary.provider, "claude");
  assert.equal(migrated.summary.autoGenerate, true);
  assert.equal(migrated.summary.prompt, raw.summary.prompt);
  assert.equal(migrated.currentProvider, raw.currentProvider);
  assert.equal(migrated.cacheEnabled, raw.cacheEnabled);
  assert.equal(migrated.maxConcurrency, raw.maxConcurrency);
  assert.equal(migrated.customPrompt, raw.customPrompt);
  assert.deepEqual(mergeSettings(migrated), migrated);
});

test("every listed model survives normalization across translation, explanation and summary", () => {
  for (const provider of ["gemini", "vertex", "openai", "anthropic"] as const) {
    const field = `${provider}Model` as const;
    for (const { id: model } of PROVIDERS[provider].models) {
      const settings = mergeSettings({
        currentProvider: provider,
        providerSettings: { [provider]: { model } },
        explanation: { provider, models: { [provider]: model } },
        summary: { provider, [field]: model },
      });
      assert.equal(settings.providerSettings[provider].model, model);
      assert.equal(settings.explanation?.models[provider], model);
      assert.equal(settings.summary[field], model);
    }
  }
});

test("removing Codex never silently selects a paid API or runs another CLI", () => {
  const raw = legacySettings();
  raw.summary.provider = "codex";
  const migrated = mergeSettings(raw);
  assert.equal(migrated.summary.provider, null);
  assert.equal(migrated.summary.autoGenerate, false);
  assert.equal(migrated.summary.prompt, raw.summary.prompt);
  assert.equal(migrated.summary.geminiApiKey, raw.summary.geminiApiKey);
  assert.equal(migrated.summary.vertexApiKey, raw.summary.vertexApiKey);
  assert.equal(migrated.summary.claudeModel, raw.summary.claudeModel);
  assert.equal("codexModel" in migrated.summary, false);
  assert.deepEqual(mergeSettings(migrated), migrated);
  assert.equal(defaultSettings().summary.provider, "gemini");
  assert.equal(defaultSettings().summary.claudeModel, "opus");
});
