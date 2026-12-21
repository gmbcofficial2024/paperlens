import { z } from "zod";
import { applyDistributionPolicy } from "./distribution-policy";
import {
  PROVIDER_IDS,
  SUMMARY_PROVIDER_IDS,
  type ExtensionSettings,
  type ExplanationSettings,
  type ProviderSetting,
  type ProviderId,
  type SummarySettings,
} from "./types";
import { DEFAULT_PROVIDER, PROVIDERS } from "./providers";
import {
  DEFAULT_CLAUDE_SUMMARY_MODEL,
  DEFAULT_SUMMARY_PROMPT,
  LEGACY_DEFAULT_SUMMARY_PROMPTS,
} from "./summary-prompts";
import { normalizeOptionalVertexModel, VERTEX_PROJECT_ID } from "./vertex";
import {
  FONT_FAMILY_PRESETS,
  FONT_SCALES,
  normalizeFontScale,
  sanitizeCustomFontFamily,
  type FontFamilyPreset,
} from "./typography";

// Extension pages and the service worker run under Manifest V3 CSP.
// Disable dynamic compilation before constructing the validation schemas.
z.config({jitless: true});

const GEMINI_MODEL_MIGRATIONS: Record<string, string> = {
  "gemini-4-argon": "gemini-4-carbon",
};

const OPENAI_MODEL_MIGRATIONS: Record<string, string> = {
  "gpt-6-astra": "gpt-6.3-astra",
  "gpt-6.1-sol": "gpt-6.2-sol",
  "gpt-6-sol": "gpt-6.2-sol",
  "gpt-5.6-sol": "gpt-6.2-sol",
  "gpt-5.6-terra": "gpt-6.1-terra",
  "gpt-5.6-luna": "gpt-6-luna",
  "gpt-4.1": "gpt-6.2-sol",
  "gpt-4o": "gpt-6.2-sol",
  "gpt-4o-mini": "gpt-6-luna",
  "o3-mini": "gpt-6.2-sol",
};

const ANTHROPIC_MODEL_MIGRATIONS: Record<string, string> = {
  "claude-fable-5-1": "claude-fable-5-2",
  "claude-fable-5": "claude-fable-5-2",
  "claude-opus-4-8": "claude-opus-5-5",
  "claude-sonnet-5": "claude-sonnet-5-5",
  "claude-haiku-4-5-20251001": "claude-haiku-5-5",
  "claude-opus-4-20250514": "claude-opus-5-5",
  "claude-sonnet-4-20250514": "claude-sonnet-5-5",
  "claude-haiku-4-20250414": "claude-haiku-5-5",
};

const providerSettingSchema = z.object({
  apiKey: z.string().optional(),
  model: z.string().optional(),
  customUrl: z.string().optional(),
});

const providerSettingsSchema = z.object({
  gemini: providerSettingSchema,
  vertex: providerSettingSchema.extend({
    vertexAccount: z.object({
      id: z.uuid(),
      projectId: z.string().regex(VERTEX_PROJECT_ID),
    }).optional(),
  }),
  openai: providerSettingSchema,
  anthropic: providerSettingSchema,
  custom: providerSettingSchema,
});

const summarySettingsSchema = z.object({
  provider: z.enum(SUMMARY_PROVIDER_IDS).nullable().default("gemini"),
  autoGenerate: z.boolean().default(false),
  prompt: z.string().default(DEFAULT_SUMMARY_PROMPT),
  claudeModel: z.string().default(DEFAULT_CLAUDE_SUMMARY_MODEL),
  geminiModel: z.string().optional(),
  geminiApiKey: z.string().optional(),
  vertexApiKey: z.string().optional(),
  vertexModel: z.string().optional(),
  openaiApiKey: z.string().optional(),
  openaiModel: z.string().optional(),
  anthropicApiKey: z.string().optional(),
  anthropicModel: z.string().optional(),
});

const explanationSettingsSchema = z.object({
  provider: z.enum(PROVIDER_IDS),
  models: z.partialRecord(z.enum(PROVIDER_IDS), z.string()).default({}),
});

export const settingsSchema = z.object({
  explanation: explanationSettingsSchema.optional(),
  currentProvider: z.enum(PROVIDER_IDS).default(DEFAULT_PROVIDER),
  providerSettings: providerSettingsSchema.default({
    gemini: {},
    vertex: {},
    openai: {},
    anthropic: {},
    custom: {},
  }),
  cacheEnabled: z.boolean().default(true),
  maxConcurrency: z.number().int().min(1).max(10).default(3),
  customPrompt: z.string().default(""),
  glossary: z.string().max(20_000).optional(),
  fontFamily: z.enum(FONT_FAMILY_PRESETS).optional(),
  customFontFamily: z.string().max(160).optional(),
  fontScale: z.enum(FONT_SCALES).optional(),
  summary: summarySettingsSchema.default({
    provider: "gemini",
    autoGenerate: false,
    prompt: DEFAULT_SUMMARY_PROMPT,
    claudeModel: DEFAULT_CLAUDE_SUMMARY_MODEL,
  }),
});

export function defaultProviderSettings(): Record<ProviderId, ProviderSetting> {
  return { gemini: {}, vertex: {}, openai: {}, anthropic: {}, custom: {} };
}

export function defaultSettings(): ExtensionSettings {
  return applyDistributionPolicy(settingsSchema.parse({
    providerSettings: defaultProviderSettings(),
    explanation: { provider: DEFAULT_PROVIDER, models: {} },
  }));
}

function normalizeFixedModel(
  provider: "gemini" | "openai" | "anthropic",
  model: string | undefined,
  migrations: Record<string, string> = {},
): string | undefined {
  const trimmed = model?.trim();
  if (!trimmed) return undefined;
  const migrated = migrations[trimmed] ?? trimmed;
  return PROVIDERS[provider].models.some(({ id }) => id === migrated)
    ? migrated
    : PROVIDERS[provider].defaultModel;
}

function mergeExplanationSettings(
  raw: unknown,
  currentProvider: unknown,
  providers: Record<ProviderId, ProviderSetting>,
): ExplanationSettings {
  // Seed older profiles from their existing provider. Subsequent saves retain
  // independent model choices even when the translation provider changes.
  const initial = z.enum(PROVIDER_IDS).safeParse(currentProvider);
  const fallback = initial.success ? initial.data : DEFAULT_PROVIDER;
  const parsed = explanationSettingsSchema.safeParse(raw);
  if (!parsed.success) {
    const custom = fallback === "custom" && providers.custom.model?.trim();
    return {provider: fallback, models: custom ? {custom} : {}};
  }
  const {provider, models} = parsed.data;
  const normalized = {
    gemini: normalizeFixedModel("gemini", models.gemini, GEMINI_MODEL_MIGRATIONS),
    vertex: normalizeOptionalVertexModel(models.vertex),
    openai: normalizeFixedModel("openai", models.openai, OPENAI_MODEL_MIGRATIONS),
    anthropic: normalizeFixedModel("anthropic", models.anthropic, ANTHROPIC_MODEL_MIGRATIONS),
    custom: models.custom?.trim(),
  };
  return {provider, models: Object.fromEntries(Object.entries(normalized).filter(([, model]) => model))};
}

export function mergeSettings(raw: unknown): ExtensionSettings {
  const defaults = defaultSettings();
  const obj = (raw != null && typeof raw === "object") ? raw as Record<string, unknown> : {};
  const ps = (obj.providerSettings != null && typeof obj.providerSettings === "object")
    ? obj.providerSettings as Record<string, unknown>
    : {};
  const providerSettings = migrateProviderSettings(defaults.providerSettings, ps);
  const summary = mergeSummarySettings(defaults.summary, obj.summary);
  const rawFontFamily = typeof obj.fontFamily === "string" && (FONT_FAMILY_PRESETS as readonly string[]).includes(obj.fontFamily)
    ? (obj.fontFamily as FontFamilyPreset)
    : undefined;
  const fontFamily = rawFontFamily && rawFontFamily !== "default" ? rawFontFamily : undefined;
  const customFontFamily = fontFamily === "custom"
    ? sanitizeCustomFontFamily(typeof obj.customFontFamily === "string" ? obj.customFontFamily : undefined)
    : undefined;
  const fontScale = normalizeFontScale(typeof obj.fontScale === "string" ? obj.fontScale : undefined);
  const mergedInput: Record<string, unknown> = {
    ...defaults,
    ...obj,
    providerSettings,
    explanation: mergeExplanationSettings(obj.explanation, obj.currentProvider, providerSettings),
    summary,
  };
  if (fontFamily) mergedInput.fontFamily = fontFamily;
  else delete mergedInput.fontFamily;
  if (customFontFamily) mergedInput.customFontFamily = customFontFamily;
  else delete mergedInput.customFontFamily;
  if (fontScale) mergedInput.fontScale = fontScale;
  else delete mergedInput.fontScale;
  return applyDistributionPolicy(settingsSchema.parse(mergedInput));
}

function mergeSummarySettings(defaults: SummarySettings, rawSummary: unknown): SummarySettings {
  const raw = (rawSummary != null && typeof rawSummary === "object")
    ? rawSummary as Partial<Omit<SummarySettings, "provider">> & { provider?: SummarySettings["provider"] | "codex" }
    : {};
  // Never redirect an existing summary to another service without the user's choice.
  const provider = raw.provider === "codex" ? null : raw.provider;
  const vertexModel = normalizeOptionalVertexModel(raw.vertexModel ?? defaults.vertexModel);
  return {
    ...defaults,
    ...raw,
    provider: provider === undefined ? defaults.provider : provider,
    autoGenerate: provider === null ? false : raw.autoGenerate ?? defaults.autoGenerate,
    ...(raw.geminiModel === "gemini-4-argon" ? { geminiModel: "gemini-4-carbon" } : {}),
    vertexModel,
    openaiModel: normalizeFixedModel("openai", raw.openaiModel, OPENAI_MODEL_MIGRATIONS),
    anthropicModel: normalizeFixedModel("anthropic", raw.anthropicModel, ANTHROPIC_MODEL_MIGRATIONS),
    prompt: typeof raw.prompt === "string" && raw.prompt.trim()
      && !LEGACY_DEFAULT_SUMMARY_PROMPTS.includes(raw.prompt.trim())
      ? raw.prompt
      : defaults.prompt,
  };
}

function migrateProviderSettings(
  defaults: Record<ProviderId, ProviderSetting>,
  rawProviderSettings: Record<string, unknown>,
): Record<ProviderId, ProviderSetting> {
  const merged = {
    ...defaults,
    ...rawProviderSettings,
  } as Record<ProviderId, ProviderSetting>;

  const gemini = {
    ...defaults.gemini,
    ...(rawProviderSettings.gemini != null && typeof rawProviderSettings.gemini === "object"
      ? rawProviderSettings.gemini as ProviderSetting
      : {}),
  };

  const vertex = {
    ...defaults.vertex,
    ...(rawProviderSettings.vertex != null && typeof rawProviderSettings.vertex === "object"
      ? rawProviderSettings.vertex as ProviderSetting
      : {}),
  };

  return {
    ...merged,
    gemini: {
      ...gemini,
      model: normalizeFixedModel("gemini", gemini.model, GEMINI_MODEL_MIGRATIONS),
    },
    vertex: {
      ...vertex,
      model: normalizeOptionalVertexModel(vertex.model),
    },
    openai: {
      ...defaults.openai,
      ...(rawProviderSettings.openai != null && typeof rawProviderSettings.openai === "object"
        ? rawProviderSettings.openai as ProviderSetting
        : {}),
      model: normalizeFixedModel(
        "openai",
        rawProviderSettings.openai != null && typeof rawProviderSettings.openai === "object"
          ? (rawProviderSettings.openai as ProviderSetting).model
          : undefined,
        OPENAI_MODEL_MIGRATIONS,
      ),
    },
    anthropic: {
      ...defaults.anthropic,
      ...(rawProviderSettings.anthropic != null && typeof rawProviderSettings.anthropic === "object"
        ? rawProviderSettings.anthropic as ProviderSetting
        : {}),
      model: normalizeFixedModel(
        "anthropic",
        rawProviderSettings.anthropic != null && typeof rawProviderSettings.anthropic === "object"
          ? (rawProviderSettings.anthropic as ProviderSetting).model
          : undefined,
        ANTHROPIC_MODEL_MIGRATIONS,
      ),
    },
  };
}
