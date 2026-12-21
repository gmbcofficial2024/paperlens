import { readSettings, writeSettings } from "../shared/storage";
import { loadVertexAccount, removeVertexAccount } from "../shared/vertex-account";
import { createVertexAuth } from "./vertex-auth";
import { getCached, putCached, clearCache } from "../shared/cache";
import { buildSystemPrompt, buildUserPrompt } from "../shared/prompts";
import { buildExplanationPrompt, EXPLANATION_SYSTEM_PROMPT, explanationProvider } from "../shared/explanation";
import {
  buildSummaryPrompt,
  SUMMARY_SYSTEM_PROMPT,
} from "../shared/summary-prompts";
import {validStreamRequest, readingSettings, runtimeRequestError, isExtensionPageSender, translationConfigurationKey, assertTranslationConfiguration, explanationConfiguration} from "../shared/runtime-policy";
import { dispatchSummaryProviderOnce } from "../summary/flow";
import { PROVIDERS } from "../shared/providers";
import {
  createProviderStreamDecoder,
  parseProviderResponse,
  prepareProviderRequest,
} from "../shared/provider-protocol";
import { redactSecrets } from "../shared/secrets";
import { parseSectionTranslationJson, parseTranslationJson } from "../shared/translation-json";
import type { RuntimeRequest, RuntimeResponse } from "../shared/messages";
import type { StreamRequest, StreamMessage } from "../shared/stream-protocol";
import type { ApiSummaryProviderId, ExtensionSettings, TranslationResult, SummaryResult, TokenUsage, SentenceAlignment, ParagraphResult, ProviderSetting, TabReadingStatus } from "../shared/types";
import type { ProviderCallOptions, ProviderPayloadResult } from "../shared/provider-protocol";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

// Never deliver the credentials-bearing storage record to a content script.
void chrome.storage.local.setAccessLevel?.({accessLevel: "TRUSTED_CONTEXTS"}).catch(() => {
  console.error("PaperLens could not restrict local storage access.");
});

async function notifyReadingSettings(settings: ExtensionSettings): Promise<void> {
  const {fontFamily, customFontFamily, fontScale} = settings;
  const [tabs, explanationConfig] = await Promise.all([chrome.tabs.query({}), explanationConfiguration(settings)]);
  await Promise.allSettled(tabs.filter(tab => tab.id != null).map(tab =>
    sendTabMessage(tab.id!, {type: "paperlens/typography", fontFamily, customFontFamily, fontScale, explanationConfig})));
}

function toErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}

function sanitizeErrorBody(body: string, settings: ExtensionSettings): string {
  const providerKeys = (["gemini", "vertex", "openai", "anthropic", "custom"] as const)
    .map((pid) => settings.providerSettings[pid].apiKey);
  return redactSecrets(body, [
    ...providerKeys,
    settings.summary.geminiApiKey,
    settings.summary.vertexApiKey,
    settings.summary.openaiApiKey,
    settings.summary.anthropicApiKey,
  ].flatMap(key => [key, key?.trim()]), 200);
}

// ---------------------------------------------------------------------------
// Active-tab content script injection
// ---------------------------------------------------------------------------

const CONTENT_SCRIPT_FILE = "content.js";
const CONTENT_CSS_FILE = "content.css";

function sendTabMessage<T = unknown>(tabId: number, message: unknown): Promise<T> {
  return new Promise((resolve, reject) => {
    chrome.tabs.sendMessage(tabId, message, (response) => {
      const err = chrome.runtime.lastError;
      if (err) {
        reject(new Error(err.message));
        return;
      }
      resolve(response as T);
    });
  });
}

async function isContentScriptReady(tabId: number): Promise<boolean> {
  try {
    const response = await sendTabMessage<{ ok?: boolean }>(tabId, { type: "paperlens/ping" });
    return response?.ok === true;
  } catch {
    return false;
  }
}

function assertInjectableTab(tab: chrome.tabs.Tab): asserts tab is chrome.tabs.Tab & { id: number } {
  if (tab.id == null) {
    throw new Error("No active tab found.");
  }

  if (!tab.url || !/^https?:\/\//.test(tab.url)) {
    throw new Error("PaperLens can only run on regular web pages.");
  }
}

async function ensureContentScript(tabId: number): Promise<void> {
  if (await isContentScriptReady(tabId)) return;

  await chrome.scripting.insertCSS({
    target: { tabId },
    files: [CONTENT_CSS_FILE],
  });
  await chrome.scripting.executeScript({
    target: { tabId },
    files: [CONTENT_SCRIPT_FILE],
  });

  if (!(await isContentScriptReady(tabId))) {
    throw new Error("PaperLens content script did not initialize.");
  }
}

async function toggleActiveTabTranslation(): Promise<void> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  assertInjectableTab(tab);
  await ensureContentScript(tab.id);
  await sendTabMessage(tab.id, { type: "toggle-translate" });
}

async function stopActiveTabTranslation(): Promise<void> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  assertInjectableTab(tab);
  if (await isContentScriptReady(tab.id)) {
    await sendTabMessage(tab.id, { type: "stop-translate" });
  }
}

async function queryActiveTabStatus(): Promise<TabReadingStatus> {
  const empty: TabReadingStatus = {
    injectable: false,
    loaded: false,
    active: false,
    visible: false,
    inProgress: false,
    done: 0,
    total: 0,
    hasSummary: false,
    summaryRunning: false,
  };
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || tab.id == null || !tab.url || !/^https?:\/\//.test(tab.url)) {
    return empty;
  }
  try {
    const response = await sendTabMessage<{ ok?: boolean; status?: Omit<TabReadingStatus, "injectable" | "loaded"> }>(
      tab.id,
      { type: "paperlens/status" },
    );
    if (response?.ok && response.status) {
      return { injectable: true, loaded: true, ...response.status };
    }
  } catch {
    // Content script has not been injected into this tab yet.
  }
  return { ...empty, injectable: true };
}

async function summarizeActiveTab(): Promise<void> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  assertInjectableTab(tab);
  await ensureContentScript(tab.id);
  await sendTabMessage(tab.id, { type: "summarize-paper" });
}

// ---------------------------------------------------------------------------
// Provider API calls (non-streaming) - now accept systemPrompt + userPrompt
// ---------------------------------------------------------------------------

const vertexAuth = createVertexAuth();

function vertexRequestError(status: number): Error {
  const detail = status === 401 ? "Authentication expired. Retry the request."
    : status === 403 ? "Check the Vertex AI API and the service account's permissions."
    : status === 404 ? "Check model availability in the global location."
    : status === 429 ? "Quota or rate limit reached."
    : "Check the project, model and account settings.";
  return new Error(`Google Vertex AI ${status}: ${detail}`);
}

async function fetchPreparedProviderResponse(
  options: ProviderCallOptions,
  settings: ExtensionSettings,
  signal?: AbortSignal,
): Promise<Response> {
  // A saved service account takes precedence for every Vertex operation,
  // including old summary overrides. Never retry a failed exchange with a key.
  const account = options.provider === "vertex" ? settings.providerSettings.vertex.vertexAccount : undefined;
  const auth = account ? await vertexAuth.authorize(account) : undefined;
  signal?.throwIfAborted();
  const prepared = prepareProviderRequest(options, auth);
  let response: Response;
  try {
    response = await fetch(prepared.url, {
      ...prepared.init, signal,
      ...(auth ? {redirect: "error", credentials: "omit"} : {}),
    });
  } catch (error) {
    if (auth) throw new Error("Vertex AI request failed. Check the network connection.");
    throw new Error(
      `${PROVIDERS[options.provider].name}: ${sanitizeErrorBody(toErrorMessage(error), settings)}`,
    );
  }

  if (!response.ok) {
    if (auth) {
      if (response.status === 401) vertexAuth.clear();
      throw vertexRequestError(response.status);
    }
    const body = await response.text();
    throw new Error(
      `${PROVIDERS[options.provider].name} ${response.status}: ${sanitizeErrorBody(body, settings)}`,
    );
  }
  return response;
}

async function fetchProviderPayload(
  options: ProviderCallOptions,
  settings: ExtensionSettings,
  signal?: AbortSignal,
): Promise<ProviderPayloadResult> {
  const response = await fetchPreparedProviderResponse(options, settings, signal);
  try {
    return parseProviderResponse(options.provider, await response.json());
  } catch (error) {
    if (options.provider === "vertex" && settings.providerSettings.vertex.vertexAccount) {
      throw new Error("Vertex AI returned an invalid or incomplete response.");
    }
    throw new Error(
      `${PROVIDERS[options.provider].name}: ${sanitizeErrorBody(toErrorMessage(error), settings)}`,
    );
  }
}

function translationCallOptions(
  systemPrompt: string,
  userPrompt: string,
  settings: ExtensionSettings,
  stream: boolean,
): ProviderCallOptions {
  const provider = settings.currentProvider;
  return {
    provider,
    setting: settings.providerSettings[provider],
    systemPrompt,
    userPrompt,
    outputMode: "json",
    stream,
  };
}

async function dispatchTranslation(
  systemPrompt: string,
  userPrompt: string,
  settings: ExtensionSettings,
): Promise<TranslationResult> {
  const result = await fetchProviderPayload(
    translationCallOptions(systemPrompt, userPrompt, settings, false),
    settings,
  );
  return {
    ...parseTranslationJson(result.text),
    ...(result.usage ? { usage: result.usage } : {}),
  };
}

// ---------------------------------------------------------------------------
// Summary provider calls
// ---------------------------------------------------------------------------

const NATIVE_SUMMARY_HOST = "com.paperlens.summary_host";

interface NativeSummaryRequest {
  provider: "claude";
  prompt: string;
  systemPrompt: string;
  claudeModel?: string;
}

interface NativeSummaryResponse {
  ok?: boolean;
  summary?: string;
  error?: string;
}

function sendNativeSummaryMessage(request: NativeSummaryRequest): Promise<NativeSummaryResponse> {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendNativeMessage(NATIVE_SUMMARY_HOST, request, (response) => {
      const err = chrome.runtime.lastError;
      if (err) {
        reject(new Error(err.message));
        return;
      }
      resolve((response ?? {}) as NativeSummaryResponse);
    });
  });
}

async function callNativeSummary(
  provider: "claude",
  prompt: string,
  settings: ExtensionSettings,
): Promise<SummaryResult> {
  const response = await sendNativeSummaryMessage({
    provider,
    prompt,
    systemPrompt: SUMMARY_SYSTEM_PROMPT,
    claudeModel: settings.summary.claudeModel,
  });

  if (!response.ok) {
    throw new Error(
      response.error ||
      `Native summary host is not available. Register ${NATIVE_SUMMARY_HOST} first.`,
    );
  }

  const summary = response.summary?.trim();
  if (!summary) {
    throw new Error("Summary provider returned an empty response.");
  }
  return { summary };
}

function buildApiSummarySetting(
  provider: ApiSummaryProviderId,
  settings: ExtensionSettings,
): ProviderSetting {
  return {
    apiKey: settings.summary[`${provider}ApiKey`]?.trim() || settings.providerSettings[provider].apiKey,
    model: settings.summary[`${provider}Model`]?.trim()
      || settings.providerSettings[provider].model
      || PROVIDERS[provider].defaultModel,
  };
}

async function callApiSummary(
  provider: ApiSummaryProviderId,
  prompt: string,
  settings: ExtensionSettings,
): Promise<SummaryResult> {
  const result = await fetchProviderPayload({
    provider,
    setting: buildApiSummarySetting(provider, settings),
    systemPrompt: SUMMARY_SYSTEM_PROMPT,
    userPrompt: prompt,
    outputMode: "text",
    stream: false,
  }, settings);
  const summary = result.text.trim();
  if (!summary) {
    throw new Error(`${PROVIDERS[provider].name} summary returned an empty response.`);
  }
  return {
    summary,
    ...(result.usage ? { usage: result.usage } : {}),
  };
}

async function dispatchSummary(title: string | undefined, articleText: string, settings: ExtensionSettings, kind?: "paper" | "article", sourceScope?: "loaded-page" | "abstract-only"): Promise<SummaryResult> {
  const prompt = buildSummaryPrompt({
    customPrompt: settings.summary.prompt,
    title,
    articleText,
    kind,
    sourceScope,
  });

  return dispatchSummaryProviderOnce(settings.summary.provider, prompt, {
    native: (provider, fullPrompt) =>
      callNativeSummary(provider, fullPrompt, settings),
    api: (provider, fullPrompt) =>
      callApiSummary(provider, fullPrompt, settings),
  });
}

// ---------------------------------------------------------------------------
// Streaming provider calls - now accept systemPrompt + userPrompt
// ---------------------------------------------------------------------------

async function fetchProviderStream(
  options: ProviderCallOptions,
  settings: ExtensionSettings,
  onChunk: (delta: string) => void,
  signal?: AbortSignal,
): Promise<ProviderPayloadResult> {
  const response = await fetchPreparedProviderResponse(options, settings, signal);
  if (!response.body) {
    throw new Error(`${PROVIDERS[options.provider].name} returned no response stream.`);
  }

  const decoder = createProviderStreamDecoder(options.provider, onChunk);
  const reader = response.body.getReader();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      decoder.push(value);
    }
    return decoder.finish();
  } catch (error) {
    if (options.provider === "vertex" && settings.providerSettings.vertex.vertexAccount) {
      throw new Error("Vertex AI returned an invalid or incomplete stream.");
    }
    throw new Error(
      `${PROVIDERS[options.provider].name}: ${sanitizeErrorBody(toErrorMessage(error), settings)}`,
    );
  } finally {
    reader.releaseLock();
  }
}

async function dispatchStream(
  systemPrompt: string,
  userPrompt: string,
  settings: ExtensionSettings,
  onChunk: (delta: string) => void,
  signal?: AbortSignal,
): Promise<{ fullText: string; usage?: TokenUsage }> {
  const result = await fetchProviderStream(
    translationCallOptions(systemPrompt, userPrompt, settings, true),
    settings,
    onChunk,
    signal,
  );
  return {
    fullText: result.text,
    ...(result.usage ? { usage: result.usage } : {}),
  };
}

// ---------------------------------------------------------------------------
// Message router (non-streaming)
// ---------------------------------------------------------------------------

// Serialize settings commits so that an old options tab cannot replace or
// delete a newer signing key. Only release the old key after a successful save.
let settingsQueue = Promise.resolve();

function saveSettings(message: Extract<RuntimeRequest, {type: "settings/update"}>) {
  const commit = settingsQueue.then(async () => {
    const previous = (await readSettings()).providerSettings.vertex.vertexAccount;
    const next = message.settings.providerSettings.vertex.vertexAccount;
    if (previous?.id !== message.previousVertexAccountId) {
      throw new Error("Vertex account changed in another window. Reload Settings.");
    }
    if (next && (next.id !== previous?.id || next.projectId !== previous?.projectId)) {
      await loadVertexAccount(next);
    }
    const saved = await writeSettings(message.settings);
    if (previous?.id !== next?.id) {
      vertexAuth.clear();
      if (previous) {
        await removeVertexAccount(previous.id).catch(() => {
          console.warn("Could not remove the previous local Vertex key.");
        });
      }
    }
    return saved;
  });
  settingsQueue = commit.then(() => undefined, () => undefined);
  return commit;
}

chrome.runtime.onMessage.addListener((message: RuntimeRequest, sender, sendResponse) => {
  const requestError = runtimeRequestError(message, sender, chrome.runtime.id);
  if (requestError) {
    sendResponse({ok: false, error: requestError});
    return false;
  }
  void (async () => {
    try {
      switch (message.type) {
        case "settings/get": {
          const settings = await readSettings();
          const publicSettings = readingSettings(settings);
          [publicSettings.translationConfigKey, publicSettings.explanationConfig] = await Promise.all([
            translationConfigurationKey(settings), explanationConfiguration(settings),
          ]);
          const selected = settings.providerSettings[settings.currentProvider];
          const trusted = isExtensionPageSender(sender, chrome.runtime.id);
          const options = trusted && new URL(sender.url!).pathname === "/options.html";
          sendResponse({
            ok: true, settings: options ? settings : publicSettings,
            ...(trusted && !options ? {hasKey: !!(selected.vertexAccount || selected.apiKey?.trim())} : {}),
          } satisfies RuntimeResponse);
          return;
        }
        case "settings/update": {
          const settings = await saveSettings(message);
          void notifyReadingSettings(settings).catch(() => undefined);
          sendResponse({ ok: true, settings } as RuntimeResponse);
          return;
        }
        case "translate/paragraph": {
          const settings = await readSettings();
          const sysPrompt = buildSystemPrompt(settings.customPrompt, settings.glossary);
          const usrPrompt = buildUserPrompt([message.text]);
          const result = await dispatchTranslation(sysPrompt, usrPrompt, settings);
          sendResponse({ ok: true, result } as RuntimeResponse);
          return;
        }
        case "summary/generate": {
          const settings = await readSettings();
          const result = await dispatchSummary(message.title, message.articleText, settings, message.kind, message.sourceScope);
          sendResponse({ ok: true, result } as RuntimeResponse);
          return;
        }
        case "cache/get": {
          const entry = await getCached(message.hash);
          sendResponse({ ok: true, entry } as RuntimeResponse);
          return;
        }
        case "cache/put": {
          await putCached(message.entry);
          sendResponse({ ok: true } as RuntimeResponse);
          return;
        }
        case "cache/clear": {
          await clearCache();
          sendResponse({ ok: true } as RuntimeResponse);
          return;
        }
        case "tabs/toggle-translate": {
          await toggleActiveTabTranslation();
          sendResponse({ ok: true } as RuntimeResponse);
          return;
        }
        case "tabs/stop-translate": {
          await stopActiveTabTranslation();
          sendResponse({ ok: true } as RuntimeResponse);
          return;
        }
        case "tabs/summarize-paper": {
          await summarizeActiveTab();
          sendResponse({ ok: true } as RuntimeResponse);
          return;
        }
        case "tabs/page-status": {
          const status = await queryActiveTabStatus();
          sendResponse({ ok: true, status } as RuntimeResponse);
          return;
        }
        case "toggle-translate": {
          await toggleActiveTabTranslation();
          sendResponse({ ok: true } as RuntimeResponse);
          return;
        }
        default: {
          const _exhaustive: never = message;
          sendResponse({ ok: false, error: `Unknown message type: ${(_exhaustive as RuntimeRequest).type}` } as RuntimeResponse);
        }
      }
    } catch (error) {
      sendResponse({ ok: false, error: toErrorMessage(error) } as RuntimeResponse);
    }
  })();
  return true;
});

// ---------------------------------------------------------------------------
// Keepalive (while ports are connected)
// ---------------------------------------------------------------------------

let keepaliveInterval: ReturnType<typeof setInterval> | null = null;

function startKeepalive() {
  if (keepaliveInterval) return;
  keepaliveInterval = setInterval(() => {
    chrome.storage.session.get("_keepalive");
  }, 25000);
}

function stopKeepalive() {
  if (keepaliveInterval) {
    clearInterval(keepaliveInterval);
    keepaliveInterval = null;
  }
}

let connectedPorts = 0;

// ---------------------------------------------------------------------------
// Streaming via Port
// ---------------------------------------------------------------------------

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== "paperlens-stream") return;
  if (port.sender?.id !== chrome.runtime.id || port.sender?.tab?.id == null ||
      (port.sender.url && !/^https?:\/\//.test(port.sender.url))) {
    port.disconnect();
    return;
  }

  connectedPorts++;
  startKeepalive();

  let disconnectCounted = false;
  port.onDisconnect.addListener(() => {
    if (disconnectCounted) return;
    disconnectCounted = true;
    connectedPorts--;
    if (connectedPorts <= 0) {
      connectedPorts = 0;
      stopKeepalive();
    }
  });

  port.onMessage.addListener((msg: StreamRequest) => {
    if (!validStreamRequest(msg)) {
      port.postMessage({type: "stream-error", error: "Invalid PaperLens stream request."} satisfies StreamMessage);
      return;
    }
    if (msg.type === "stream/translate" || msg.type === "stream/explain") {
      void (async () => {
        const controller = new AbortController();
        const abortOnDisconnect = () => controller.abort();
        port.onDisconnect.addListener(abortOnDisconnect);
        try {
          const settings = await readSettings();
          const onChunk = (delta: string) => {
            try {
              port.postMessage({ type: "stream-chunk", delta } satisfies StreamMessage);
            } catch {
              controller.abort();
            }
          };
          if (msg.type === "stream/explain") {
            if (msg.configurationKey !== (await explanationConfiguration(settings)).key) {
              throw new Error("Explanation settings changed. Reload this page.");
            }
            if (controller.signal.aborted) return;
            const { text, usage } = await fetchProviderStream({
              ...explanationProvider(settings),
              systemPrompt: EXPLANATION_SYSTEM_PROMPT,
              userPrompt: buildExplanationPrompt(msg, settings),
              outputMode: "text",
              stream: true,
            }, settings, onChunk, controller.signal);
            if (!text.trim()) throw new Error("Empty explanation.");
            port.postMessage({type: "stream-explanation-done", fullText: text.trim(), usage} satisfies StreamMessage);
            return;
          }
          const sysPrompt = buildSystemPrompt(settings.customPrompt, settings.glossary);
          const usrPrompt = buildUserPrompt([msg.text]);
          const { fullText, usage } = await dispatchStream(sysPrompt, usrPrompt, settings, onChunk, controller.signal);

          const parsed = parseTranslationJson(fullText);
          try {
            port.postMessage({
              type: "stream-done",
              fullText: parsed.translation,
              alignment: parsed.alignment,
              usage,
            } satisfies StreamMessage);
          } catch {
            // Port disconnected
          }
        } catch (error) {
          try {
            port.postMessage({
              type: "stream-error",
              error: toErrorMessage(error),
            } satisfies StreamMessage);
          } catch {
            // Port disconnected
          }
        } finally {
          port.onDisconnect.removeListener(abortOnDisconnect);
        }
      })();
    } else if (msg.type === "stream/translate-section") {
      // Section-level streaming
      void (async () => {
        const controller = new AbortController();
        const abortOnDisconnect = () => controller.abort();
        port.onDisconnect.addListener(abortOnDisconnect);
        try {
          const settings = await readSettings();
          const sysPrompt = buildSystemPrompt(settings.customPrompt, settings.glossary);
          await assertTranslationConfiguration(settings, msg.configurationKey);
          const usrPrompt = buildUserPrompt(msg.paragraphTexts);
          const { fullText, usage } = await dispatchStream(sysPrompt, usrPrompt, settings, (delta) => {
            try {
              port.postMessage({ type: "stream-chunk", delta } satisfies StreamMessage);
            } catch {
              // Port disconnected
            }
          }, controller.signal);

          const paragraphs = parseSectionTranslationJson(fullText, msg.paragraphTexts.length);
          try {
            port.postMessage({
              type: "stream-section-done",
              paragraphs,
              usage,
            } satisfies StreamMessage);
          } catch {
            // Port disconnected
          }
        } catch (error) {
          try {
            port.postMessage({
              type: "stream-error",
              error: toErrorMessage(error),
            } satisfies StreamMessage);
          } catch {
            // Port disconnected
          }
        } finally {
          port.onDisconnect.removeListener(abortOnDisconnect);
        }
      })();
    }
  });
});

// ---------------------------------------------------------------------------
// Command handler
// ---------------------------------------------------------------------------

chrome.commands.onCommand.addListener((command) => {
  if (command === "toggle-translate") {
    void (async () => {
      try {
        await toggleActiveTabTranslation();
      } catch (error) {
        console.error(toErrorMessage(error));
      }
    })();
    return;
  }

  if (command === "summarize-paper") {
    void (async () => {
      try {
        await summarizeActiveTab();
      } catch (error) {
        console.error(toErrorMessage(error));
      }
    })();
  }
});

console.log("PaperLens service worker loaded");
