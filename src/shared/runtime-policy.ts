import type {ExplanationConfig, ExtensionSettings} from "./types";
import {z} from "zod";
import {settingsSchema} from "./schema";
import {hashText} from "./cache";
import {PROVIDERS} from "./providers";
import {CONTEXT_LIMIT, explanationProvider} from "./explanation";

export async function translationConfigurationKey(settings: ExtensionSettings): Promise<string> {
  const provider = settings.currentProvider;
  const setting = settings.providerSettings[provider];
  const glossary = settings.glossary?.trim() || undefined;
  return hashText(JSON.stringify({
    provider,
    model: setting.model || PROVIDERS[provider].defaultModel,
    endpoint: provider === "custom" ? setting.customUrl : undefined,
    customPrompt: settings.customPrompt,
    ...(glossary ? { glossary } : {}),
  }));
}

export async function explanationConfiguration(settings: ExtensionSettings): Promise<ExplanationConfig> {
  const {provider, setting: {model, customUrl}} = explanationProvider(settings);
  const key = await hashText(JSON.stringify({
    task: "explain", provider, model, customUrl, customPrompt: settings.customPrompt, glossary: settings.glossary?.trim() || undefined,
  }));
  const definition = PROVIDERS[provider];
  const label = definition.models.find(choice => choice.id === model)?.label ?? definition.name;
  return {key, label: provider === "vertex" ? "Vertex AI · " + label : label};
}

export async function assertTranslationConfiguration(settings: ExtensionSettings, key?: string): Promise<void> {
  if (key && key !== await translationConfigurationKey(settings)) {
    throw new Error("PaperLens settings changed. Reload this page to start with the saved provider settings.");
  }
}

const paragraph = z.object({translation: z.string(), alignment: z.array(z.object({original: z.string(), translated: z.string()}))});
const sourceText = z.string().min(1).max(64 * 1024 * 1024);
const cacheHash = z.string().regex(/^[a-f0-9]{64}$/);
const streamLimit = 4 * 1024 * 1024;
const streamText = z.string().min(1).max(streamLimit);
const streamId = z.string().min(1).max(256);
const streamSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("stream/explain"),
    text: streamText.trim().min(1),
    previous: z.string().max(CONTEXT_LIMIT).optional(),
    configurationKey: cacheHash,
  }),
  z.object({type: z.literal("stream/translate"), text: streamText, paragraphId: streamId}),
  z.object({
    type: z.literal("stream/translate-section"),
    paragraphTexts: z.array(streamText).min(1).max(8),
    paragraphIds: z.array(streamId).min(1).max(8),
    configurationKey: z.string().max(256).optional(),
  }),
]);

export function validStreamRequest(message: unknown): boolean {
  const result = streamSchema.safeParse(message);
  if (!result.success) return false;
  if (result.data.type !== "stream/translate-section") return true;
  const {paragraphIds, paragraphTexts} = result.data;
  return paragraphIds.length === paragraphTexts.length && new Set(paragraphIds).size === paragraphIds.length &&
    paragraphTexts.reduce((sum, text) => sum + text.length, 0) <= streamLimit;
}

const requestSchema = z.discriminatedUnion("type", [
  z.object({type: z.literal("settings/get")}),
  z.object({type: z.literal("settings/update"), settings: settingsSchema, previousVertexAccountId: z.uuid().optional()}),
  z.object({type: z.literal("translate/paragraph"), text: sourceText, paragraphId: z.string().max(256)}),
  z.object({type: z.literal("summary/generate"), title: z.string().max(10000).optional(), articleText: sourceText, kind: z.enum(["paper", "article"]).optional(), sourceScope: z.enum(["loaded-page", "abstract-only"]).optional()}),
  z.object({type: z.literal("cache/get"), hash: cacheHash}),
  z.object({type: z.literal("cache/put"), entry: z.object({hash: cacheHash, paragraphs: z.array(paragraph).min(1).max(8), timestamp: z.number().finite(), size: z.number().finite().nonnegative()})}),
  z.object({type: z.literal("cache/clear")}),
  z.object({type: z.literal("tabs/toggle-translate")}),
  z.object({type: z.literal("tabs/stop-translate")}),
  z.object({type: z.literal("tabs/summarize-paper")}),
  z.object({type: z.literal("tabs/page-status")}),
  z.object({type: z.literal("toggle-translate")}),
]);

export function readingSettings(settings: ExtensionSettings): ExtensionSettings {
  const providerSettings = {...settings.providerSettings};
  for (const key of Object.keys(providerSettings) as Array<keyof typeof providerSettings>) {
    providerSettings[key] = {model: providerSettings[key].model};
  }
  const {geminiApiKey, vertexApiKey, openaiApiKey, anthropicApiKey, ...summary} = settings.summary;
  const {explanation, ...visible} = settings;
  return {...visible, providerSettings, summary};
}

interface RuntimeSender {
  id?: string;
  url?: string;
  tab?: unknown;
}

export function isExtensionPageSender(sender: RuntimeSender, extensionId: string): boolean {
  if (sender.id !== extensionId || !sender.url) return false;
  try {
    const url = new URL(sender.url);
    return url.protocol === "chrome-extension:"
      && url.hostname === extensionId
      && !url.username && !url.password && !url.port
      && ["/options.html", "/popup.html"].includes(url.pathname);
  } catch {
    return false;
  }
}

export function runtimeRequestError(message: unknown, sender: RuntimeSender, extensionId: string): string | null {
  if (sender.id && sender.id !== extensionId) return "Unauthorized extension sender.";
  const parsed = requestSchema.safeParse(message);
  if (!parsed.success) return "Invalid PaperLens request.";
  if (!isExtensionPageSender(sender, extensionId) && ["settings/update", "cache/clear", "tabs/toggle-translate", "tabs/stop-translate", "tabs/summarize-paper", "tabs/page-status", "toggle-translate"].includes(parsed.data.type)) {
    return "This action requires a PaperLens extension page.";
  }
  return null;
}
