import type { FontFamilyPreset, FontScale } from "./typography";

export const PROVIDER_IDS = ["gemini", "vertex", "openai", "anthropic", "custom"] as const;
export type ProviderId = (typeof PROVIDER_IDS)[number];
export const SUMMARY_PROVIDER_IDS = ["codex", "claude", "gemini", "vertex", "openai", "anthropic"] as const;
export type SummaryProviderId = (typeof SUMMARY_PROVIDER_IDS)[number];
export type ApiSummaryProviderId = Extract<SummaryProviderId, ProviderId>;

export interface ProviderSetting {
  apiKey?: string;
  model?: string;
  customUrl?: string;
}

export interface ExtensionSettings {
  translationConfigKey?: string;
  currentProvider: ProviderId;
  providerSettings: Record<ProviderId, ProviderSetting>;
  cacheEnabled: boolean;
  maxConcurrency: number;
  customPrompt: string;
  glossary?: string;
  fontFamily?: FontFamilyPreset;
  customFontFamily?: string;
  fontScale?: FontScale;
  summary: SummarySettings;
}

export interface TabReadingStatus {
  injectable: boolean;
  loaded: boolean;
  active: boolean;
  visible: boolean;
  inProgress: boolean;
  stopped?: boolean;
  failed?: number;
  done: number;
  total: number;
  hasSummary: boolean;
  summaryRunning: boolean;
}

export interface SummarySettings {
  provider: SummaryProviderId;
  autoGenerate: boolean;
  prompt: string;
  codexModel?: string;
  claudeModel?: string;
  geminiModel?: string;
  geminiApiKey?: string;
  vertexApiKey?: string;
  vertexModel?: string;
  openaiApiKey?: string;
  openaiModel?: string;
  anthropicApiKey?: string;
  anthropicModel?: string;
}

export interface SentenceAlignment {
  original: string;
  translated: string;
}

export interface ParagraphResult {
  translation: string;
  alignment: SentenceAlignment[];
}

export interface TranslationResult {
  translation: string;
  alignment: SentenceAlignment[];
  usage?: TokenUsage;
}

export interface SummaryResult {
  summary: string;
  usage?: TokenUsage;
}

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
}

export interface CacheEntry {
  hash: string;
  paragraphs: ParagraphResult[];
  timestamp: number;
  size: number;
}

export interface CacheIndex {
  entries: Array<{ hash: string; timestamp: number; size: number }>;
}
