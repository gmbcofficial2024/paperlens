import { PROVIDERS } from "./providers";

export const VERTEX_PROJECT_ID = /^[a-z][a-z0-9-]{4,28}[a-z0-9]$/;
export const VERTEX_TOKEN_URL = "https://oauth2.googleapis.com/token";

export interface VertexApiKeyUrlOptions {
  apiKey?: string;
  model?: string;
  stream: boolean;
}

const VERTEX_MODEL_MIGRATIONS: Record<string, string> = {
  "gemini-4-argon": "gemini-4-carbon",
  "gemini-3.1-pro-preview": "gemini-4-neon",
  "gemini-3.5-flash": "gemini-3.8-flash",
  "gemini-3.6-flash": "gemini-3.8-flash",
  "gemini-3.7-flash": "gemini-3.8-flash",
  "gemini-3.1-flash-lite": "gemini-3.5-flash-lite",
  "gemini-flash-latest": "gemini-3.8-flash",
  "gemini-pro-latest": "gemini-4-neon",
  "gemini-flash-lite-latest": "gemini-3.5-flash-lite",
  "gemini-2.5-flash": "gemini-3.8-flash",
  "gemini-2.5-pro": "gemini-4-neon",
  "gemini-2.5-flash-lite": "gemini-3.5-flash-lite",
};

function extractModelId(model: string): string {
  const match = model.match(/\/models\/([^/:?#]+)/i);
  return match ? decodeURIComponent(match[1]) : model;
}

export function normalizeVertexModelForSettings(model?: string): string {
  const trimmed = model?.trim();
  if (!trimmed) return PROVIDERS.vertex.defaultModel;

  const modelId = extractModelId(trimmed).toLowerCase().replace(/^google\//, "");
  const migrated = VERTEX_MODEL_MIGRATIONS[modelId] ?? modelId;
  return PROVIDERS.vertex.models.some((known) => known.id === migrated)
    ? migrated
    : PROVIDERS.vertex.defaultModel;
}

export function normalizeVertexModel(model?: string): string {
  return normalizeVertexModelForSettings(model);
}

export function normalizeOptionalVertexModel(model?: string): string | undefined {
  const trimmed = model?.trim();
  return trimmed ? normalizeVertexModelForSettings(trimmed) : undefined;
}

function requireVertexApiKey(apiKey?: string): string {
  const trimmed = apiKey?.trim();
  if (!trimmed) {
    throw new Error("Vertex authentication failed. Choose a service account JSON in API Providers.");
  }
  return trimmed;
}

export function buildVertexApiKeyUrl(options: VertexApiKeyUrlOptions): string {
  const method = options.stream ? "streamGenerateContent" : "generateContent";
  const model = encodeURIComponent(normalizeVertexModel(options.model));
  const url = new URL(`https://aiplatform.googleapis.com/v1/publishers/google/models/${model}:${method}`);
  url.searchParams.set("key", requireVertexApiKey(options.apiKey));
  if (options.stream) {
    url.searchParams.set("alt", "sse");
  }
  return url.toString();
}

export function buildVertexProjectUrl(projectId: string, model: string, stream: boolean): string {
  if (!VERTEX_PROJECT_ID.test(projectId)) throw new Error("Invalid Vertex project ID.");
  const method = stream ? "streamGenerateContent?alt=sse" : "generateContent";
  return `https://aiplatform.googleapis.com/v1/projects/${projectId}/locations/global/publishers/google/models/${encodeURIComponent(normalizeVertexModel(model))}:${method}`;
}

export function googleGenerationConfig(model?: string, responseMimeType?: string): Record<string, unknown> {
  const config: Record<string, unknown> = {};
  if (responseMimeType) config.responseMimeType = responseMimeType;
  // Helium uses the same thinking controls as Gemini 4 but has no version prefix.
  if (model && (model === "gemini-helium" || model.startsWith("gemini-4-"))) {
    config.thinkingConfig = { thinkingLevel: "LOW" };
  }
  return config;
}

export function buildVertexBody(
  systemPrompt: string,
  userPrompt: string,
  responseMimeType?: string,
  model?: string,
): Record<string, unknown> {
  const normalizedModel = model ? normalizeVertexModel(model) : undefined;
  return {
    systemInstruction: { parts: [{ text: systemPrompt }] },
    contents: [{ role: "user", parts: [{ text: userPrompt }] }],
    generationConfig: googleGenerationConfig(normalizedModel, responseMimeType),
  };
}
