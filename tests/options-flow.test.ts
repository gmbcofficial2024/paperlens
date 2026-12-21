import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { parseHTML } from "linkedom";
import {
  createOptionsSettingsEditSession,
  type OptionsSettingsEditSessionDependencies,
} from "../src/options/settings-edit-session";
import type { RuntimeRequest, RuntimeResponse } from "../src/shared/messages";
import { mergeSettings } from "../src/shared/schema";
import type { ExtensionSettings, ProviderId } from "../src/shared/types";

interface PendingUpdate {
  settings: ExtensionSettings;
  responded: boolean;
  respond(response: RuntimeResponse): void;
  reject(error: Error): void;
}

class FakeOptionsRuntime {
  readonly updateCalls: PendingUpdate[] = [];
  readonly cacheResponses: Array<{ ok: true } | { ok: false; error: string } | Error> = [];
  cacheClearCalls = 0;

  constructor(private readonly initialSettings: ExtensionSettings) {}

  readonly sendMessage = (async (message: RuntimeRequest): Promise<RuntimeResponse> => {
    if (message.type === "settings/get") {
      return { ok: true, settings: this.initialSettings };
    }
    if (message.type === "settings/update") {
      return new Promise<RuntimeResponse>((resolve, reject) => {
        const call: PendingUpdate = {
          settings: message.settings,
          responded: false,
          respond(response) {
            if (call.responded) return;
            call.responded = true;
            queueMicrotask(() => resolve(response));
          },
          reject(error) {
            if (call.responded) return;
            call.responded = true;
            queueMicrotask(() => reject(error));
          },
        };
        this.updateCalls.push(call);
      });
    }
    if (message.type === "cache/clear") {
      this.cacheClearCalls++;
      const response = this.cacheResponses.shift() ?? { ok: true as const };
      if (response instanceof Error) throw response;
      return response;
    }
    return { ok: false, error: `Unexpected runtime request: ${message.type}` };
  }) as OptionsSettingsEditSessionDependencies["sendMessage"];
}

class FakePermissions {
  readonly containsCalls: chrome.permissions.Permissions[] = [];
  readonly requestCalls: chrome.permissions.Permissions[] = [];

  constructor(
    private readonly containsResult = true,
    private readonly requestResult = true,
  ) {}

  contains(
    permissions: chrome.permissions.Permissions,
    callback: (result: boolean) => void,
  ): void {
    this.containsCalls.push(permissions);
    queueMicrotask(() => callback(this.containsResult));
  }

  request(
    permissions: chrome.permissions.Permissions,
    callback: (granted: boolean) => void,
  ): void {
    this.requestCalls.push(permissions);
    queueMicrotask(() => callback(this.requestResult));
  }
}

interface OptionsHarness {
  document: Document;
  window: Window;
  runtime: FakeOptionsRuntime;
  permissions: FakePermissions;
}

function initialSettings(): ExtensionSettings {
  return {
    currentProvider: "gemini",
    providerSettings: {
      gemini: { apiKey: "saved-gemini", model: "gemini-flash-latest" },
      vertex: { apiKey: "saved-vertex", model: "gemini-4-hydrogen" },
      openai: { apiKey: "saved-openai", model: "gpt-6.2-sol" },
      anthropic: { apiKey: "saved-anthropic", model: "claude-sonnet-5-5" },
      custom: {},
    },
    cacheEnabled: true,
    maxConcurrency: 3,
    customPrompt: "Translate faithfully.",
    summary: {
      provider: "gemini",
      autoGenerate: false,
      prompt: "Summarize faithfully.",
      geminiModel: "gemini-flash-latest",
      vertexModel: "gemini-4-hydrogen",
    },
  };
}

function normalizedSettings(): ExtensionSettings {
  return {
    ...initialSettings(),
    providerSettings: {
      gemini: { apiKey: "normalized-gemini", model: "gemini-pro-latest" },
      vertex: { apiKey: "normalized-vertex", model: "gemini-4-neon" },
      openai: { apiKey: "normalized-openai", model: "gpt-6.2-sol" },
      anthropic: { apiKey: "normalized-anthropic", model: "claude-haiku-5-5" },
      custom: {
        apiKey: "normalized-custom",
        model: "normalized-model",
        customUrl: "https://normalized.example.test/v1/chat/completions",
      },
    },
    summary: {
      ...initialSettings().summary,
      prompt: "Normalized saved summary.",
    },
  };
}

async function createHarness(
  permissionResults: { contains?: boolean; request?: boolean } = {},
  settings = initialSettings(),
): Promise<OptionsHarness> {
  const html = await readFile("options.html", "utf8");
  const parsed = parseHTML(html);
  const selectPrototype = Object.getPrototypeOf(
    parsed.document.createElement("select"),
  ) as object;
  Object.defineProperty(selectPrototype, "value", {
    configurable: true,
    get(this: HTMLSelectElement): string {
      return Array.from(this.options).find((option) => option.selected)?.value ?? "";
    },
    set(this: HTMLSelectElement, value: string) {
      const options = Array.from(this.options);
      options.forEach((option) => option.removeAttribute("selected"));
      const selected = options.find((option) => option.value === value);
      if (selected) selected.selected = true;
    },
  });
  Object.defineProperty(parsed.window, "setTimeout", {
    configurable: true,
    value: () => 0,
  });

  const document = parsed.document as unknown as Document;
  const window = parsed.window as unknown as Window;
  const runtime = new FakeOptionsRuntime(settings);
  const permissions = new FakePermissions(
    permissionResults.contains ?? true,
    permissionResults.request ?? true,
  );
  const session = createOptionsSettingsEditSession({
    document,
    sendMessage: runtime.sendMessage,
    permissions: permissions as OptionsSettingsEditSessionDependencies["permissions"],
  });
  await session.start();

  return { document, window, runtime, permissions };
}

function element<T extends Element>(harness: OptionsHarness, selector: string): T {
  const found = harness.document.querySelector<T>(selector);
  assert.ok(found, `Missing Options element ${selector}`);
  return found;
}

function dispatch(harness: OptionsHarness, target: Element, type: string): void {
  target.dispatchEvent(new harness.window.Event(type, { bubbles: true }));
}

function selectProvider(harness: OptionsHarness, providerId: ProviderId): void {
  const provider = element<HTMLSelectElement>(harness, "#provider");
  provider.value = providerId;
  dispatch(harness, provider, "change");
}

function click(harness: OptionsHarness, selector: string): void {
  dispatch(harness, element(harness, selector), "click");
}

function toastText(harness: OptionsHarness): string {
  return element<HTMLElement>(harness, "#toast").textContent ?? "";
}

async function flushMicrotasks(rounds = 20): Promise<void> {
  for (let round = 0; round < rounds; round++) {
    await Promise.resolve();
  }
}

async function waitFor(condition: () => boolean, label: string): Promise<void> {
  for (let attempt = 0; attempt < 200; attempt++) {
    if (condition()) return;
    await flushMicrotasks(2);
  }
  assert.fail(`Timed out waiting for ${label}`);
}

function editCustomDraft(
  harness: OptionsHarness,
  values: { apiKey: string; model: string; customUrl: string },
): void {
  selectProvider(harness, "custom");
  element<HTMLInputElement>(harness, "#api-key-custom").value = values.apiKey;
  element<HTMLInputElement>(harness, "#custom-model").value = values.model;
  element<HTMLInputElement>(harness, "#custom-url").value = values.customUrl;
}

test("legacy OpenAI Luna loads as its current replacement", async () => {
  const legacy = initialSettings();
  legacy.currentProvider = "openai";
  legacy.providerSettings.openai.model = "gpt-5.6-luna";
  const harness = await createHarness({}, mergeSettings(legacy));

  assert.equal(harness.document.getElementById("summary-codex-model"), null);
  const model = element<HTMLSelectElement>(harness, "#model");
  assert.equal(model.value, "gpt-6-luna");
  assert.ok([...model.options].some((option) => option.value === "gpt-6-luna"));
  assert.equal(element<HTMLInputElement>(harness, "#api-key-openai").value, "saved-openai");
});

test("native summary suggestions show current models while arbitrary saved IDs remain editable and survive Save", async () => {
  const baseline = initialSettings();
  baseline.summary.provider = "claude";
  baseline.summary.claudeModel = "private-claude-deployment";
  const harness = await createHarness({}, baseline);
  const input = element<HTMLInputElement>(harness, "#summary-claude-model");
  assert.equal(input.value, "private-claude-deployment");
  assert.equal(input.disabled, false);
  const listId = input.getAttribute("list");
  assert.ok(listId, "Native model input should offer suggestions without restricting values");
  const datalist = element<HTMLDataListElement>(harness, `#${listId}`);
  assert.deepEqual([...datalist.querySelectorAll("option")].map((option) => option.value), [
    "opus", "sonnet", "haiku", "fable", "claude-fable-5-2", "claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5",
  ]);
  input.value = "  edited-private-claude-deployment  ";
  click(harness, "#save-btn");
  await waitFor(() => harness.runtime.updateCalls.length === 1, "custom native model Save");
  assert.equal(harness.runtime.updateCalls[0].settings.summary.claudeModel, "edited-private-claude-deployment");
  harness.runtime.updateCalls[0].respond({ ok: true, settings: harness.runtime.updateCalls[0].settings });
  await waitFor(() => !element<HTMLButtonElement>(harness, "#save-btn").disabled, "native controls after Save");
  assert.equal(element<HTMLInputElement>(harness, "#summary-claude-model").value, "  edited-private-claude-deployment  ");
});

test("a matching old summary key follows the provider key without copying any other credentials", async () => {
  const settings = initialSettings();
  settings.summary.geminiApiKey = settings.providerSettings.gemini.apiKey;
  settings.summary.openaiApiKey = "only-for-summaries";
  delete settings.providerSettings.openai.apiKey;
  const harness = await createHarness({}, settings);
  const gemini = element<HTMLInputElement>(harness, "#api-key-gemini");
  const status = element(harness, "#api-key-gemini-status");
  assert.equal(element<HTMLInputElement>(harness, "#summary-gemini-api-key").disabled, true);
  assert.equal(element<HTMLInputElement>(harness, "#summary-openai-api-key").disabled, false);
  assert.equal(element<HTMLInputElement>(harness, "#api-key-openai").value, "");
  assert.equal(status.textContent, "Saved");
  gemini.value = " changed-key ";
  dispatch(harness, gemini, "input");
  assert.equal(status.textContent, "Edited");
  click(harness, '[data-toggle-password="api-key-gemini"]');
  assert.equal(gemini.type, "text");
  click(harness, "#save-btn");
  await waitFor(() => harness.runtime.updateCalls.length === 1, "save rotated key");
  const update = harness.runtime.updateCalls[0];
  assert.equal(update.settings.providerSettings.gemini.apiKey, "changed-key");
  assert.equal(update.settings.summary.geminiApiKey, undefined);
  assert.equal(update.settings.summary.openaiApiKey, "only-for-summaries");
  assert.equal(update.settings.providerSettings.openai.apiKey, undefined);
  update.respond({ok: true, settings: update.settings});
  await waitFor(() => !gemini.disabled, "unlock after rotating key");
  assert.equal(status.textContent, "Saved");
  assert.equal(gemini.type, "password");
  assert.equal(element(harness, "#unsaved-indicator").classList.contains("hidden"), true);
});

test("provider switching preserves raw drafts and never updates before explicit Save", async () => {
  const harness = await createHarness();
  const apiKey = element<HTMLInputElement>(harness, "#api-key-gemini");

  apiKey.value = "  unsaved-gemini  ";
  editCustomDraft(harness, {
    apiKey: "  unsaved-custom  ",
    model: "  unsaved-model  ",
    customUrl: "https://custom.example.test/v1/chat/completions",
  });
  selectProvider(harness, "gemini");

  assert.equal(apiKey.value, "  unsaved-gemini  ");
  assert.equal(harness.runtime.updateCalls.length, 0);
  selectProvider(harness, "custom");
  assert.equal(element<HTMLInputElement>(harness, "#api-key-custom").value, "  unsaved-custom  ");
  assert.equal(element<HTMLInputElement>(harness, "#custom-model").value, "  unsaved-model  ");
  assert.equal(
    element<HTMLInputElement>(harness, "#custom-url").value,
    "https://custom.example.test/v1/chat/completions",
  );
  assert.equal(harness.runtime.updateCalls.length, 0);
});

test("invalid Custom URL retains raw drafts and avoids permission and settings writes", async () => {
  const harness = await createHarness();
  editCustomDraft(harness, {
    apiKey: "  invalid-url-key  ",
    model: "  invalid-url-model  ",
    customUrl: "http://custom.example.test/v1/chat/completions",
  });

  click(harness, "#save-btn");
  await waitFor(
    () => !element<HTMLButtonElement>(harness, "#save-btn").disabled,
    "controls after invalid URL",
  );

  assert.equal(toastText(harness), "Custom URL must use HTTPS");
  assert.equal(harness.permissions.containsCalls.length, 0);
  assert.equal(harness.permissions.requestCalls.length, 0);
  assert.equal(harness.runtime.updateCalls.length, 0);
  selectProvider(harness, "gemini");
  selectProvider(harness, "custom");
  assert.equal(element<HTMLInputElement>(harness, "#api-key-custom").value, "  invalid-url-key  ");
  assert.equal(element<HTMLInputElement>(harness, "#custom-model").value, "  invalid-url-model  ");
  assert.equal(
    element<HTMLInputElement>(harness, "#custom-url").value,
    "http://custom.example.test/v1/chat/completions",
  );
});

test("permission denial retains raw drafts and avoids settings writes", async () => {
  const harness = await createHarness({ contains: false, request: false });
  editCustomDraft(harness, {
    apiKey: "  denied-key  ",
    model: "  denied-model  ",
    customUrl: "https://denied.example.test/v1/chat/completions",
  });

  click(harness, "#save-btn");
  await waitFor(
    () => toastText(harness) === "Custom API permission denied",
    "permission denial feedback",
  );

  assert.equal(harness.runtime.updateCalls.length, 0);
  assert.deepEqual(harness.permissions.containsCalls, [{
    origins: ["https://denied.example.test/*"],
  }]);
  assert.deepEqual(harness.permissions.requestCalls, [{
    origins: ["https://denied.example.test/*"],
  }]);
  selectProvider(harness, "gemini");
  selectProvider(harness, "custom");
  assert.equal(element<HTMLInputElement>(harness, "#api-key-custom").value, "  denied-key  ");
  assert.equal(element<HTMLInputElement>(harness, "#custom-model").value, "  denied-model  ");
});

test("pending Save locks provider edits, ignores overlap, and preserves drafts after an unsuccessful response", async () => {
  const harness = await createHarness();
  const provider = element<HTMLSelectElement>(harness, "#provider");
  const apiKey = element<HTMLInputElement>(harness, "#api-key-gemini");
  const model = element<HTMLSelectElement>(harness, "#model");
  const customModel = element<HTMLInputElement>(harness, "#custom-model");
  const customUrl = element<HTMLInputElement>(harness, "#custom-url");
  const save = element<HTMLButtonElement>(harness, "#save-btn");
  const summaryPrompt = element<HTMLTextAreaElement>(harness, "#summary-prompt");

  apiKey.value = "  pending-gemini  ";
  editCustomDraft(harness, {
    apiKey: "  pending-custom  ",
    model: "  pending-model  ",
    customUrl: "https://pending.example.test/v1/chat/completions",
  });
  selectProvider(harness, "gemini");
  click(harness, "#save-btn");
  await waitFor(() => harness.runtime.updateCalls.length === 1, "pending settings update");

  for (const control of [provider, apiKey, model, customModel, customUrl, save]) {
    assert.equal(control.disabled, true);
  }
  assert.equal(summaryPrompt.disabled, false);
  click(harness, "#save-btn");
  await flushMicrotasks();
  assert.equal(harness.runtime.updateCalls.length, 1);

  harness.runtime.updateCalls[0].respond({ ok: false, error: "storage failed" });
  await waitFor(() => !save.disabled, "controls after unsuccessful save");
  assert.equal(toastText(harness), "Failed to save settings: storage failed");
  selectProvider(harness, "custom");
  assert.equal(element<HTMLInputElement>(harness, "#api-key-custom").value, "  pending-custom  ");
  assert.equal(customModel.value, "  pending-model  ");
  assert.equal(customUrl.value, "https://pending.example.test/v1/chat/completions");
  selectProvider(harness, "gemini");
  assert.equal(apiKey.value, "  pending-gemini  ");
});

test("runtime rejection preserves raw drafts and re-enables provider controls", async () => {
  const harness = await createHarness();
  const apiKey = element<HTMLInputElement>(harness, "#api-key-gemini");
  const save = element<HTMLButtonElement>(harness, "#save-btn");
  apiKey.value = "  retry-gemini  ";

  click(harness, "#save-btn");
  await waitFor(() => harness.runtime.updateCalls.length === 1, "rejected settings update");
  harness.runtime.updateCalls[0].reject(new Error("runtime unavailable"));
  await waitFor(() => !save.disabled, "controls after runtime rejection");

  assert.equal(toastText(harness), "Failed to save settings: runtime unavailable");
  assert.equal(apiKey.value, "  retry-gemini  ");
  assert.equal(element<HTMLSelectElement>(harness, "#provider").disabled, false);
});

for (const failureKind of ["response", "exception"] as const) {
  test(`${failureKind} save errors show inert detail and redact baseline, draft, and pending summary credentials`, async () => {
    const settings = initialSettings();
    settings.providerSettings.custom.apiKey = "saved-custom";
    settings.summary.geminiApiKey = "saved-summary-gemini";
    settings.summary.vertexApiKey = "saved-summary-vertex";
    settings.summary.openaiApiKey = "saved-summary-openai";
    settings.summary.anthropicApiKey = "saved-summary-anthropic";
    settings.summary.claudeModel = "preserved-native-model";
    const harness = await createHarness({}, settings);
    const drafts: Record<ProviderId, string> = {
      gemini: "  draft-gemini  ",
      vertex: "  draft-vertex  ",
      openai: "  draft-openai  ",
      anthropic: "  draft-anthropic  ",
      custom: "  draft+custom/key=  ",
    };
    for (const providerId of Object.keys(drafts) as ProviderId[]) {
      selectProvider(harness, providerId);
      element<HTMLInputElement>(harness, `#api-key-${providerId}`).value = drafts[providerId];
    }
    const summaryGemini = element<HTMLInputElement>(harness, "#summary-gemini-api-key");
    const summaryVertex = element<HTMLInputElement>(harness, "#summary-vertex-api-key");
    const summaryOpenai = element<HTMLInputElement>(harness, "#summary-openai-api-key");
    const summaryAnthropic = element<HTMLInputElement>(harness, "#summary-anthropic-api-key");
    summaryGemini.value = "  submitted-summary-gemini  ";
    summaryVertex.value = "  submitted-summary-vertex  ";
    summaryOpenai.value = "  submitted-summary-openai  ";
    summaryAnthropic.value = "  submitted-summary-anthropic  ";
    click(harness, "#save-btn");
    await waitFor(() => harness.runtime.updateCalls.length === 1, "pending private settings update");
    summaryGemini.value = "pending-summary-gemini";
    summaryVertex.value = "pending-summary-vertex";
    summaryOpenai.value = "pending-summary-openai";
    summaryAnthropic.value = "pending-summary-anthropic";

    const secrets = [
      ...Object.values(settings.providerSettings).map((provider) => provider.apiKey!),
      settings.summary.geminiApiKey,
      settings.summary.vertexApiKey,
      settings.summary.openaiApiKey,
      settings.summary.anthropicApiKey,
      ...Object.values(drafts).flatMap((draft) => [draft, draft.trim()]),
      "submitted-summary-gemini",
      "submitted-summary-vertex",
      "submitted-summary-openai",
      "submitted-summary-anthropic",
      summaryGemini.value,
      summaryVertex.value,
      summaryOpenai.value,
      summaryAnthropic.value,
    ];
    const encodedCustom = encodeURIComponent(drafts.custom.trim());
    const formEncodedCustom = new URLSearchParams({ key: drafts.custom }).toString().slice(4);
    const detail = `storage unavailable <img src=x onerror=alert(1)> ${secrets.join(" | ")} | ${encodedCustom} | ${formEncodedCustom}`;
    if (failureKind === "response") {
      harness.runtime.updateCalls[0].respond({ ok: false, error: detail });
    } else {
      harness.runtime.updateCalls[0].reject(new Error(detail));
    }
    const save = element<HTMLButtonElement>(harness, "#save-btn");
    await waitFor(() => !save.disabled, "controls after detailed failure");

    const toast = element<HTMLElement>(harness, "#toast");
    assert.ok(toastText(harness).startsWith("Failed to save settings: storage unavailable"));
    assert.ok(toastText(harness).includes("<img src=x onerror=alert(1)>"));
    assert.ok(toastText(harness).includes("[REDACTED]"));
    assert.equal(toast.children.length, 0);
    for (const secret of [...secrets, encodedCustom, formEncodedCustom]) {
      assert.equal(toastText(harness).includes(secret), false, `Leaked credential ${secret}`);
    }
    for (const providerId of Object.keys(drafts) as ProviderId[]) {
      selectProvider(harness, providerId);
      assert.equal(element<HTMLInputElement>(harness, `#api-key-${providerId}`).value, drafts[providerId]);
    }
    assert.equal(summaryGemini.value, "pending-summary-gemini");
    assert.equal(summaryVertex.value, "pending-summary-vertex");
    click(harness, "#save-btn");
    await waitFor(() => harness.runtime.updateCalls.length === 2, "retry after detailed failure");
    assert.equal(harness.runtime.updateCalls[1].settings.summary.claudeModel, "preserved-native-model");
    harness.runtime.updateCalls[1].respond({ ok: false, error: "" });
    await waitFor(() => !save.disabled, "controls after retry failure");
  });
}

test("save failures without meaningful or safely redacted detail keep the generic feedback", async () => {
  const harness = await createHarness();
  const save = element<HTMLButtonElement>(harness, "#save-btn");
  click(harness, "#save-btn");
  await waitFor(() => harness.runtime.updateCalls.length === 1, "empty response error");
  harness.runtime.updateCalls[0].respond({ ok: false, error: "   " });
  await waitFor(() => !save.disabled, "controls after empty response error");
  assert.equal(toastText(harness), "Failed to save settings");

  click(harness, "#save-btn");
  await waitFor(() => harness.runtime.updateCalls.length === 2, "empty exception");
  harness.runtime.updateCalls[1].reject(new Error(""));
  await waitFor(() => !save.disabled, "controls after empty exception");
  assert.equal(toastText(harness), "Failed to save settings");

  element<HTMLInputElement>(harness, "#api-key-gemini").value = "a+b";
  click(harness, "#save-btn");
  await waitFor(() => harness.runtime.updateCalls.length === 3, "short credential failure");
  harness.runtime.updateCalls[2].respond({ ok: false, error: "Rejected key a%2Bb" });
  await waitFor(() => !save.disabled, "controls after short credential failure");
  assert.equal(toastText(harness), "Failed to save settings");
});

test("successful Save normalizes every provider draft without overwriting pending summary edits", async () => {
  const harness = await createHarness();
  const apiKey = element<HTMLInputElement>(harness, "#api-key-gemini");
  const model = element<HTMLSelectElement>(harness, "#model");

  apiKey.value = "  draft-gemini  ";
  model.value = "gemini-pro-latest";
  selectProvider(harness, "vertex");
  element<HTMLInputElement>(harness, "#api-key-vertex").value = "  draft-vertex  ";
  model.value = "gemini-4-neon";
  selectProvider(harness, "openai");
  element<HTMLInputElement>(harness, "#api-key-openai").value = "  draft-openai  ";
  model.value = "gpt-6.2-astra";
  selectProvider(harness, "anthropic");
  element<HTMLInputElement>(harness, "#api-key-anthropic").value = "  draft-anthropic  ";
  model.value = "claude-fable-5-2";
  editCustomDraft(harness, {
    apiKey: "  draft-custom  ",
    model: "  draft-custom-model  ",
    customUrl: "  https://save.example.test/v1/chat/completions  ",
  });
  selectProvider(harness, "gemini");

  click(harness, "#save-btn");
  await waitFor(() => harness.runtime.updateCalls.length === 1, "successful settings update");
  const sent = harness.runtime.updateCalls[0].settings.providerSettings;
  assert.deepEqual(sent, {
    gemini: { apiKey: "draft-gemini", model: "gemini-pro-latest", customUrl: undefined },
    vertex: { apiKey: "draft-vertex", model: "gemini-4-neon", customUrl: undefined },
    openai: { apiKey: "draft-openai", model: "gpt-6.2-astra", customUrl: undefined },
    anthropic: {
      apiKey: "draft-anthropic",
      model: "claude-fable-5-2",
      customUrl: undefined,
    },
    custom: {
      apiKey: "draft-custom",
      model: "draft-custom-model",
      customUrl: "https://save.example.test/v1/chat/completions",
    },
  });

  const summaryPrompt = element<HTMLTextAreaElement>(harness, "#summary-prompt");
  summaryPrompt.value = "Edited while Save is pending.";
  harness.runtime.updateCalls[0].respond({ ok: true, settings: normalizedSettings() });
  await waitFor(
    () => !element<HTMLButtonElement>(harness, "#save-btn").disabled,
    "controls after successful save",
  );

  assert.equal(summaryPrompt.value, "Edited while Save is pending.");
  const expected: Record<ProviderId, { apiKey: string; model: string; customUrl?: string }> = {
    gemini: { apiKey: "normalized-gemini", model: "gemini-pro-latest" },
    vertex: { apiKey: "normalized-vertex", model: "gemini-4-neon" },
    openai: { apiKey: "normalized-openai", model: "gpt-6.2-sol" },
    anthropic: { apiKey: "normalized-anthropic", model: "claude-haiku-5-5" },
    custom: {
      apiKey: "normalized-custom",
      model: "normalized-model",
      customUrl: "https://normalized.example.test/v1/chat/completions",
    },
  };
  for (const providerId of Object.keys(expected) as ProviderId[]) {
    selectProvider(harness, providerId);
    assert.equal(element<HTMLInputElement>(harness, `#api-key-${providerId}`).value, expected[providerId].apiKey);
    if (providerId === "custom") {
      assert.equal(
        element<HTMLInputElement>(harness, "#custom-model").value,
        expected[providerId].model,
      );
      assert.equal(
        element<HTMLInputElement>(harness, "#custom-url").value,
        expected[providerId].customUrl,
      );
    } else {
      assert.equal(model.value, expected[providerId].model);
    }
  }
});

test("Clear Cache sends one request per click and reports exact success and failure feedback", async () => {
  const harness = await createHarness();
  harness.runtime.cacheResponses.push(
    { ok: true },
    { ok: false, error: "cache unavailable" },
  );

  click(harness, "#clear-cache-btn");
  await waitFor(() => toastText(harness) === "Cache cleared", "cache success feedback");
  assert.equal(harness.runtime.cacheClearCalls, 1);

  click(harness, "#clear-cache-btn");
  await waitFor(
    () => toastText(harness) === "Failed to clear cache",
    "cache failure feedback",
  );
  assert.equal(harness.runtime.cacheClearCalls, 2);
  assert.equal(harness.runtime.updateCalls.length, 0);
});
