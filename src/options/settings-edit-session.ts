import { sendRuntimeMessage } from "../shared/messages";
import { VERTEX_TOKEN_URL } from "../shared/vertex";
import { VertexEditor } from "./vertex-editor";
import { PROVIDERS, listProviders } from "../shared/providers";
import { DISTRIBUTION_API_MODEL, IS_DISTRIBUTION } from "../shared/distribution-policy";
import { defaultProviderSettings, mergeSettings } from "../shared/schema";
import { redactSecrets } from "../shared/secrets";
import {
  FONT_FAMILY_OPTIONS,
  FONT_SCALE_OPTIONS,
  normalizeFontScale,
  resolveFontFamilyCss,
  sanitizeCustomFontFamily,
  type FontFamilyPreset,
  type FontScale,
} from "../shared/typography";
import { PROVIDER_IDS, SUMMARY_PROVIDER_IDS, type ApiSummaryProviderId } from "../shared/types";
import type {
  ExtensionSettings,
  ExplanationSettings,
  ProviderId,
  ProviderSetting,
  SummaryProviderId,
} from "../shared/types";

export interface OptionsSettingsEditSession {
  start(): Promise<void>;
}

export interface OptionsSettingsEditSessionDependencies {
  document: Document;
  sendMessage: typeof sendRuntimeMessage;
  permissions: Pick<typeof chrome.permissions, "contains" | "request">;
}

const SUMMARY_APIS = PROVIDER_IDS.filter((id): id is ApiSummaryProviderId => id !== "custom");

function requireElement<T extends HTMLElement>(document: Document, id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing Options element #${id}`);
  return element as T;
}

function providerFields<T extends string, E extends HTMLElement>(
  document: Document,
  providers: readonly T[],
  fieldId: (id: T) => string,
): Record<T, E> {
  return Object.fromEntries(providers.map(id => [
    id, requireElement<E>(document, fieldId(id)),
  ])) as Record<T, E>;
}

function existingSummaryKey(settings: ExtensionSettings, id: ApiSummaryProviderId): string | undefined {
  const key = settings.summary[`${id}ApiKey`]?.trim();
  return key && key !== settings.providerSettings[id].apiKey?.trim() ? key : undefined;
}

function toOptionalString(value: string): string | undefined {
  return value.trim() || undefined;
}

class OptionsSettingsEditSessionImpl implements OptionsSettingsEditSession {
  private readonly providerSelect: HTMLSelectElement;
  private readonly apiKeys: Record<ProviderId, HTMLInputElement>;
  private readonly vertex: VertexEditor;
  private readonly legacyKeys: Record<ApiSummaryProviderId, HTMLInputElement>;
  private readonly modelField: HTMLElement;
  private readonly modelSelect: HTMLSelectElement;
  private readonly customModelField: HTMLElement;
  private readonly customModelInput: HTMLInputElement;
  private readonly customUrlField: HTMLDetailsElement;
  private readonly customUrlInput: HTMLInputElement;
  private readonly concurrencyInput: HTMLInputElement;
  private readonly cacheEnabledInput: HTMLInputElement;
  private readonly customPromptInput: HTMLTextAreaElement;
  private readonly glossaryInput: HTMLTextAreaElement | null;
  private readonly fontFamilySelect: HTMLSelectElement | null;
  private readonly customFontFamilyField: HTMLElement | null;
  private readonly customFontFamilyInput: HTMLInputElement | null;
  private readonly fontScaleSelect: HTMLSelectElement | null;
  private readonly fontPreview: HTMLElement | null;
  private readonly unsavedIndicator: HTMLElement | null;
  private readonly explanationProvider: HTMLSelectElement;
  private readonly explanationModel: HTMLSelectElement;
  private readonly explanationCustomModel: HTMLInputElement;
  private explanationModels: ExplanationSettings["models"] = {};
  private displayedExplanationProvider?: ProviderId;
  private readonly summaryAutoGenerateInput: HTMLInputElement;
  private readonly summaryProviderSelect: HTMLSelectElement;
  private readonly summaryFields: Record<SummaryProviderId, HTMLElement>;
  private readonly summaryModels: Record<ApiSummaryProviderId, HTMLSelectElement>;
  private readonly summaryClaudeModelInput: HTMLInputElement;
  private readonly summaryClaudeModels: HTMLDataListElement;
  private readonly summaryPromptInput: HTMLTextAreaElement;
  private readonly clearCacheButton: HTMLButtonElement;
  private readonly saveButton: HTMLButtonElement;
  private readonly toast: HTMLElement;
  private readonly providerSaveControls: Array<
    HTMLSelectElement | HTMLInputElement | HTMLButtonElement
  >;

  private savedSettingsBaseline: ExtensionSettings | null = null;
  private baselineFormSignature: string | null = null;
  private translationModels: Partial<Record<ProviderId, string>> = {};
  private displayedProviderId: ProviderId | null = null;
  private saveInProgress = false;

  constructor(private readonly dependencies: OptionsSettingsEditSessionDependencies) {
    const { document } = dependencies;
    this.providerSelect = requireElement<HTMLSelectElement>(document, "provider");
    this.apiKeys = providerFields(document, PROVIDER_IDS, id => `api-key-${id}`);
    this.vertex = new VertexEditor(document, () => this.updateUnsavedState());
    this.legacyKeys = providerFields(document, SUMMARY_APIS, id => `summary-${id}-api-key`);
    this.modelField = requireElement(document, "model-field");
    this.modelSelect = requireElement<HTMLSelectElement>(document, "model");
    this.customModelField = requireElement(document, "custom-model-field");
    this.customModelInput = requireElement<HTMLInputElement>(document, "custom-model");
    this.customUrlField = requireElement(document, "custom-url-field");
    this.customUrlInput = requireElement<HTMLInputElement>(document, "custom-url");
    this.concurrencyInput = requireElement<HTMLInputElement>(document, "concurrency");
    this.cacheEnabledInput = requireElement<HTMLInputElement>(document, "cache-enabled");
    this.customPromptInput = requireElement<HTMLTextAreaElement>(document, "custom-prompt");
    this.glossaryInput = document.getElementById("glossary") as HTMLTextAreaElement | null;
    this.fontFamilySelect = document.getElementById("font-family") as HTMLSelectElement | null;
    this.customFontFamilyField = document.getElementById("custom-font-family-field");
    this.customFontFamilyInput = document.getElementById("custom-font-family") as HTMLInputElement | null;
    this.fontScaleSelect = document.getElementById("font-scale") as HTMLSelectElement | null;
    this.fontPreview = document.getElementById("font-preview");
    this.unsavedIndicator = document.getElementById("unsaved-indicator");
    this.explanationProvider = requireElement(document, "explanation-provider");
    this.explanationModel = requireElement(document, "explanation-model");
    this.explanationCustomModel = requireElement(document, "explanation-custom-model");
    this.summaryAutoGenerateInput = requireElement<HTMLInputElement>(
      document,
      "summary-auto-generate",
    );
    this.summaryProviderSelect = requireElement<HTMLSelectElement>(document, "summary-provider");
    this.summaryFields = providerFields(document, SUMMARY_PROVIDER_IDS, id => `summary-${id}-fields`);
    this.summaryModels = providerFields(document, SUMMARY_APIS, id => `summary-${id}-model`);
    this.summaryClaudeModelInput = requireElement<HTMLInputElement>(
      document,
      "summary-claude-model",
    );
    this.summaryClaudeModels = requireElement<HTMLDataListElement>(document, "summary-claude-models");
    this.summaryPromptInput = requireElement<HTMLTextAreaElement>(document, "summary-prompt");
    this.clearCacheButton = requireElement<HTMLButtonElement>(document, "clear-cache-btn");
    this.saveButton = requireElement<HTMLButtonElement>(document, "save-btn");
    this.toast = requireElement(document, "toast");
    this.providerSaveControls = [
      this.providerSelect,
      ...Object.values(this.apiKeys),
      this.summaryProviderSelect,
      ...Object.values(this.summaryModels),
      this.summaryClaudeModelInput,
      this.modelSelect,
      this.customModelInput,
      this.customUrlInput,
      this.explanationProvider,
      this.explanationModel,
      this.explanationCustomModel,
      this.saveButton,
    ];
  }

  async start(): Promise<void> {
    this.bindEvents();
    requireElement(this.dependencies.document, "distribution-model-note").classList.toggle("hidden", !IS_DISTRIBUTION);
    await this.loadSettings();
  }

  private bindEvents(): void {
    const { document } = this.dependencies;
    this.providerSelect.addEventListener("change", () => {
      this.changeProvider();
      this.updateUnsavedState();
    });
    this.explanationProvider.addEventListener("change", () => {
      this.explanationModels = this.readExplanationModels();
      this.renderExplanationModel(this.explanationProvider.value as ProviderId);
      this.updateUnsavedState();
    });
    this.summaryProviderSelect.addEventListener("change", () => {
      this.showSummaryProviderFields(this.readSummaryProvider());
      this.updateUnsavedState();
    });
    this.saveButton.addEventListener("click", () => {
      void this.save();
    });
    this.clearCacheButton.addEventListener("click", () => {
      void this.clearCache();
    });

    document.querySelectorAll<HTMLButtonElement>("[data-toggle-password]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const targetId = btn.getAttribute("data-toggle-password");
        if (!targetId) return;
        const input = document.getElementById(targetId) as HTMLInputElement | null;
        if (!input) return;
        const revealed = input.type === "password";
        input.type = revealed ? "text" : "password";
        btn.textContent = revealed ? "Hide" : "Show";
        btn.setAttribute("aria-pressed", String(revealed));
      });
    });

    document.querySelectorAll<HTMLButtonElement>("[data-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const preset = btn.getAttribute("data-preset")?.trim();
        if (!preset) return;
        const current = this.customPromptInput.value.trim();
        if (!current.includes(preset)) {
          this.customPromptInput.value = current ? `${current}\n${preset}` : preset;
          this.updateUnsavedState();
        }
      });
    });

    const dirtyInputs: Array<HTMLElement | null> = [
      ...Object.values(this.apiKeys),
      ...Object.values(this.legacyKeys),
      this.modelSelect,
      this.customModelInput,
      this.customUrlInput,
      this.concurrencyInput,
      this.cacheEnabledInput,
      this.customPromptInput,
      this.glossaryInput,
      this.fontFamilySelect,
      this.customFontFamilyInput,
      this.fontScaleSelect,
      this.explanationModel,
      this.explanationCustomModel,
      this.summaryAutoGenerateInput,
      this.summaryClaudeModelInput,
      ...Object.values(this.summaryModels),
      this.summaryPromptInput,
    ];
    for (const control of dirtyInputs) {
      if (!control) continue;
      const onEdit = () => {
        if (control === this.fontFamilySelect || control === this.customFontFamilyInput || control === this.fontScaleSelect) {
          this.renderTypographyPreview();
        }
        this.updateUnsavedState();
      };
      control.addEventListener("input", onEdit);
      control.addEventListener("change", onEdit);
    }
  }

  private populateTypographyControls(): void {
    if (this.fontFamilySelect) {
      this.populateModelChoices(
        this.fontFamilySelect,
        FONT_FAMILY_OPTIONS.map((item) => ({ id: item.id, label: item.label })),
      );
    }
    if (this.fontScaleSelect) {
      this.populateModelChoices(
        this.fontScaleSelect,
        FONT_SCALE_OPTIONS.map((item) => ({ id: item.id, label: item.label })),
      );
    }
  }

  private renderTypographyPreview(): void {
    const preset = (this.fontFamilySelect?.value || "default") as FontFamilyPreset;
    const customFont = this.customFontFamilyInput?.value ?? "";
    const scale = (this.fontScaleSelect?.value || "md") as FontScale;

    this.customFontFamilyField?.classList.toggle("hidden", preset !== "custom");
    if (!this.fontPreview) return;

    const cssFont = resolveFontFamilyCss(preset, customFont);
    if (cssFont) {
      this.fontPreview.style.fontFamily = cssFont;
    } else {
      this.fontPreview.style.removeProperty("font-family");
    }
    this.fontPreview.style.fontSize = scale === "sm" ? "13px" : scale === "lg" ? "16px" : "14.5px";
  }

  private currentFormSignature(): string | null {
    if (!this.savedSettingsBaseline || !this.displayedProviderId) return null;
    return JSON.stringify(mergeSettings(this.createSettingsSnapshot()));
  }

  private captureBaselineSignature(): void {
    this.baselineFormSignature = this.currentFormSignature();
    this.updateUnsavedState();
  }

  private hasUnsavedChanges(): boolean {
    if (this.baselineFormSignature === null) return false;
    const current = this.currentFormSignature();
    return current !== null && current !== this.baselineFormSignature;
  }

  private updateUnsavedState(): void {
    this.saveButton.disabled = this.saveInProgress || this.vertex.busy;
    this.renderKeyStatus();
    const dirty = this.hasUnsavedChanges();
    this.unsavedIndicator?.classList.toggle("hidden", !dirty);
  }

  private showToast(message: string): void {
    this.toast.textContent = message;
    this.toast.classList.add("show");
    const ownerWindow = this.dependencies.document.defaultView;
    if (ownerWindow) {
      ownerWindow.setTimeout(() => this.toast.classList.remove("show"), 2000);
    } else {
      setTimeout(() => this.toast.classList.remove("show"), 2000);
    }
  }

  private setProviderSaveControlsDisabled(disabled: boolean): void {
    this.vertex.setDisabled(disabled);
    for (const control of this.providerSaveControls) {
      const fixedInDistribution = IS_DISTRIBUTION && (
        (this.displayedProviderId === "gemini" && control === this.modelSelect) ||
        (this.displayedExplanationProvider === "gemini" && control === this.explanationModel) ||
        control === this.summaryModels.gemini
      );
      control.disabled = disabled || fixedInDistribution;
    }
    this.apiKeys.vertex.disabled = disabled || !this.savedSettingsBaseline?.providerSettings.vertex.apiKey?.trim();
    for (const id of SUMMARY_APIS) {
      this.legacyKeys[id].disabled = disabled || !this.savedSettingsBaseline || !existingSummaryKey(this.savedSettingsBaseline, id);
    }
  }

  private populateModelChoices(
    container: HTMLSelectElement | HTMLDataListElement,
    models: Array<{ id: string; label: string }>,
  ): void {
    container.innerHTML = "";
    for (const model of models) {
      const option = this.dependencies.document.createElement("option");
      option.value = model.id;
      option.textContent = model.label;
      container.appendChild(option);
    }
  }

  private populateProviders(): void {
    this.providerSelect.innerHTML = "";
    this.explanationProvider.innerHTML = "";
    for (const provider of listProviders()) {
      const option = this.dependencies.document.createElement("option");
      option.value = provider.id;
      option.textContent = provider.name;
      this.providerSelect.appendChild(option);
      this.explanationProvider.appendChild(option.cloneNode(true));
    }
  }

  private readExplanationModels(): ExplanationSettings["models"] {
    const models = {...this.explanationModels};
    const provider = this.displayedExplanationProvider;
    if (provider) {
      const model = provider === "custom" ? this.explanationCustomModel.value.trim() : this.explanationModel.value;
      if (model) models[provider] = model;
      else delete models[provider];
    }
    return models;
  }

  private hideKey(input: HTMLInputElement): void {
    input.type = "password";
    const toggle = this.dependencies.document.querySelector<HTMLButtonElement>(`[data-toggle-password="${input.id}"]`);
    if (!toggle) return;
    toggle.setAttribute("aria-pressed", "false");
    toggle.textContent = "Show";
  }

  private loadProviderSettings(settings: ExtensionSettings): void {
    for (const id of PROVIDER_IDS) {
      const input = this.apiKeys[id];
      this.hideKey(input);
      input.value = settings.providerSettings[id].apiKey ?? "";
      this.translationModels[id] = settings.providerSettings[id].model;
    }
    this.vertex.load(settings.providerSettings.vertex.vertexAccount);
    const legacy = !!this.apiKeys.vertex.value.trim();
    this.apiKeys.vertex.disabled = !legacy;
    requireElement(this.dependencies.document, "vertex-legacy").classList.toggle("hidden", !legacy);
    this.customUrlInput.value = settings.providerSettings.custom.customUrl ?? "";
    if (this.customUrlInput.value || this.apiKeys.custom.value) this.customUrlField.open = true;

    // Preserve distinct summary-only keys from earlier versions. A duplicate
    // of the main key should follow future replacements of that key.
    let hasOverrides = false;
    for (const id of SUMMARY_APIS) {
      const input = this.legacyKeys[id];
      const saved = existingSummaryKey(settings, id);
      this.hideKey(input);
      input.value = saved ?? "";
      input.disabled = !saved;
      input.closest(".key-row")!.classList.toggle("hidden", !saved);
      hasOverrides ||= !!saved;
    }
    requireElement(this.dependencies.document, "legacy-summary-keys").classList.toggle("hidden", !hasOverrides);
    this.providerSelect.value = settings.currentProvider;
    this.renderTranslationModel(settings.currentProvider);
    this.loadExplanation(settings);
  }

  private readSummaryKey(id: ApiSummaryProviderId): string | undefined {
    if (!this.savedSettingsBaseline || !existingSummaryKey(this.savedSettingsBaseline, id)) return undefined;
    const key = toOptionalString(this.legacyKeys[id].value);
    return key === this.apiKeys[id].value.trim() ? undefined : key;
  }

  private renderKeyStatus(): void {
    const baseline = this.savedSettingsBaseline;
    if (!baseline) return;
    const { document } = this.dependencies;
    const showStatus = (input: HTMLInputElement, saved?: string) => {
      const status = requireElement(document, input.id + "-status");
      const value = input.value.trim();
      const changed = value !== (saved?.trim() ?? "");
      const label = changed ? (value ? "Edited" : "Will clear") : (value ? "Saved" : "Not set");
      if (status.textContent === label) return;
      status.dataset.state = changed ? "changed" : value ? "saved" : "empty";
      status.textContent = label;
    };
    this.vertex.render(!!this.apiKeys.vertex.value.trim());
    for (const id of PROVIDER_IDS) showStatus(this.apiKeys[id], baseline.providerSettings[id].apiKey);
    for (const id of SUMMARY_APIS) showStatus(this.legacyKeys[id], existingSummaryKey(baseline, id));

    const showHelp = (elementId: string, provider: ProviderId | SummaryProviderId | null) => {
      const help = requireElement(document, elementId);
      let message = "";
      let target = "";
      if (provider === null) {
        message = "Your previous provider is unavailable. Choose a provider and save to resume summaries.";
      } else if (provider === "claude") {
        message = "Requires a native host and signed-in Claude CLI.";
      } else if (provider === "custom") {
        if (PROVIDERS[provider].requiresUrl && !this.customUrlInput.value.trim()) {
          message = "Set the custom API URL";
          target = "custom-url";
        }
      } else if (provider !== "vertex" || !this.vertex.reference) {
        if (elementId === "summary-provider-help" && this.readSummaryKey(provider)) {
          message = "Using a separate summary key";
          target = this.legacyKeys[provider].id;
        } else if (!this.apiKeys[provider].value.trim()) {
          message = provider === "vertex" ? "Choose a service account JSON" : "Add a key in API Providers";
          target = provider === "vertex" ? "vertex-choose-json" : this.apiKeys[provider].id;
        }
      }
      if (help.textContent === message && help.dataset.target === target) return;
      help.dataset.target = target;
      if (!target) {
        help.textContent = message;
        return;
      }
      const link = document.createElement("a");
      link.href = "#" + target;
      link.textContent = message;
      link.addEventListener("click", () => {
        const details = document.getElementById(target)?.closest("details");
        if (details) details.open = true;
      });
      help.replaceChildren(link);
    };
    showHelp("translation-key-help", this.providerSelect.value as ProviderId);
    showHelp("explanation-key-help", this.explanationProvider.value as ProviderId);
    showHelp("summary-provider-help", this.readSummaryProvider());
  }

  private renderExplanationModel(provider: ProviderId): void {
    const {document} = this.dependencies;
    this.displayedExplanationProvider = provider;
    this.explanationProvider.value = provider;
    const custom = provider === "custom";
    const pinned = IS_DISTRIBUTION && provider === "gemini";
    requireElement(document, "explanation-model-field").classList.toggle("hidden", custom);
    requireElement(document, "explanation-custom-field").classList.toggle("hidden", !custom);
    const models = PROVIDERS[provider].models.filter(model => !pinned || model.id === DISTRIBUTION_API_MODEL);
    this.populateModelChoices(this.explanationModel, models);
    this.explanationModel.disabled = this.saveInProgress || pinned;
    if (custom) this.explanationCustomModel.value = this.explanationModels.custom ?? "";
    else this.explanationModel.value = pinned ? DISTRIBUTION_API_MODEL
      : this.explanationModels[provider] || PROVIDERS[provider].defaultModel;
    if (custom) this.customUrlField.open = true;
  }

  private loadExplanation(settings: ExtensionSettings): void {
    this.explanationModels = {...settings.explanation?.models};
    this.renderExplanationModel(settings.explanation?.provider ?? settings.currentProvider);
  }

  private readTranslationModel(provider: ProviderId): string {
    if (IS_DISTRIBUTION && provider === "gemini") return DISTRIBUTION_API_MODEL;
    return provider === "custom" ? this.customModelInput.value : this.modelSelect.value;
  }

  private renderTranslationModel(provider: ProviderId): void {
    this.displayedProviderId = provider;
    const custom = provider === "custom";
    const pinned = IS_DISTRIBUTION && provider === "gemini";
    this.modelField.classList.toggle("hidden", custom);
    this.customModelField.classList.toggle("hidden", !custom);
    this.modelSelect.disabled = this.saveInProgress || pinned;
    if (custom) {
      this.customUrlField.open = true;
      this.customModelInput.value = this.translationModels.custom ?? "";
      return;
    }
    const models = PROVIDERS[provider].models.filter(model => !pinned || model.id === DISTRIBUTION_API_MODEL);
    this.populateModelChoices(this.modelSelect, models);
    this.modelSelect.value = pinned ? DISTRIBUTION_API_MODEL
      : this.translationModels[provider] || PROVIDERS[provider].defaultModel;
  }

  private readProviderSettings(): Record<ProviderId, ProviderSetting> {
    const result = defaultProviderSettings();
    for (const id of PROVIDER_IDS) {
      const model = id === this.displayedProviderId ? this.readTranslationModel(id) : this.translationModels[id];
      result[id] = {
        apiKey: toOptionalString(this.apiKeys[id].value),
        model: toOptionalString(model ?? ""),
        customUrl: id === "custom" ? toOptionalString(this.customUrlInput.value) : undefined,
      };
    }
    const account = this.vertex.reference;
    if (account) result.vertex.vertexAccount = account;
    return result;
  }

  private populateSummaryModels(): void {
    for (const id of SUMMARY_APIS) {
      const pinned = IS_DISTRIBUTION && id === "gemini";
      const options = pinned
        ? PROVIDERS[id].models.filter(model => model.id === DISTRIBUTION_API_MODEL)
        : [{ id: "", label: "Use this provider's translation model" }, ...PROVIDERS[id].models];
      this.populateModelChoices(this.summaryModels[id], options);
      this.summaryModels[id].disabled = pinned;
    }
    this.populateModelChoices(this.summaryClaudeModels, [
      { id: "opus", label: "Latest Opus alias" },
      { id: "sonnet", label: "Latest Sonnet alias" },
      { id: "haiku", label: "Latest Haiku alias" },
      { id: "fable", label: "Latest Fable alias" },
      ...PROVIDERS.anthropic.models,
    ]);
  }

  private readSummaryProvider(): SummaryProviderId | null {
    return SUMMARY_PROVIDER_IDS.find(id => id === this.summaryProviderSelect.value) ?? null;
  }

  private showSummaryProviderFields(providerId: SummaryProviderId | null): void {
    this.summaryAutoGenerateInput.disabled = providerId === null;
    if (providerId === null) this.summaryAutoGenerateInput.checked = false;
    for (const id of SUMMARY_PROVIDER_IDS) {
      this.summaryFields[id].classList.toggle("hidden", providerId !== id);
    }
  }

  private changeProvider(): void {
    if (!this.displayedProviderId) return;
    this.translationModels[this.displayedProviderId] = this.readTranslationModel(this.displayedProviderId);
    this.renderTranslationModel(this.providerSelect.value as ProviderId);
  }

  private async loadSettings(): Promise<void> {
    try {
      const response = await this.dependencies.sendMessage({ type: "settings/get" });
      if (!response.ok || !("settings" in response)) {
        this.showToast("Failed to load settings");
        return;
      }

      const settings = IS_DISTRIBUTION ? mergeSettings(response.settings) : response.settings;
      this.savedSettingsBaseline = settings;
      this.populateProviders();
      this.loadProviderSettings(settings);
      this.concurrencyInput.value = String(settings.maxConcurrency);
      this.customPromptInput.value = settings.customPrompt ?? "";
      if (this.glossaryInput) this.glossaryInput.value = settings.glossary ?? "";
      this.cacheEnabledInput.checked = settings.cacheEnabled;

      this.populateTypographyControls();
      if (this.fontFamilySelect) this.fontFamilySelect.value = settings.fontFamily ?? "default";
      if (this.customFontFamilyInput) this.customFontFamilyInput.value = settings.customFontFamily ?? "";
      if (this.fontScaleSelect) this.fontScaleSelect.value = settings.fontScale ?? "md";
      this.renderTypographyPreview();

      this.populateSummaryModels();
      this.summaryAutoGenerateInput.checked = settings.summary.autoGenerate;
      if (settings.summary.provider === null) {
        const placeholder = this.dependencies.document.createElement("option");
        placeholder.value = "";
        placeholder.textContent = "Choose a provider";
        placeholder.disabled = true;
        placeholder.hidden = true;
        this.summaryProviderSelect.prepend(placeholder);
      }
      this.summaryProviderSelect.value = settings.summary.provider ?? "";
      this.showSummaryProviderFields(settings.summary.provider);
      this.summaryClaudeModelInput.value = settings.summary.claudeModel ?? "";
      for (const id of SUMMARY_APIS) {
        this.summaryModels[id].value = settings.summary[`${id}Model`] ?? "";
      }
      this.summaryPromptInput.value = settings.summary.prompt;
      this.captureBaselineSignature();
    } catch {
      this.showToast("Failed to load settings");
    }
  }

  private originPatternFromCustomUrl(value: string): string {
    const url = new URL(value);
    if (url.protocol !== "https:") {
      throw new Error("Custom URL must use HTTPS");
    }
    return `${url.protocol}//${url.hostname}/*`;
  }

  private async ensureOriginPermissions(origins: string[]): Promise<boolean> {
    const permission = { origins };
    const alreadyGranted = await new Promise<boolean>((resolve) => {
      this.dependencies.permissions.contains(permission, resolve);
    });
    if (alreadyGranted) return true;

    return new Promise<boolean>((resolve) => {
      this.dependencies.permissions.request(permission, resolve);
    });
  }

  private createSettingsSnapshot(): ExtensionSettings {
    const baseline = this.savedSettingsBaseline;
    if (!baseline) throw new Error("Settings baseline is unavailable");

    const glossary = this.glossaryInput ? toOptionalString(this.glossaryInput.value) : baseline.glossary;
    const rawFontFamily = this.fontFamilySelect
      ? (this.fontFamilySelect.value as FontFamilyPreset)
      : baseline.fontFamily;
    const fontFamily = rawFontFamily && rawFontFamily !== "default" ? rawFontFamily : undefined;
    const customFontFamily = fontFamily === "custom"
      ? sanitizeCustomFontFamily(
          this.customFontFamilyInput ? this.customFontFamilyInput.value : baseline.customFontFamily,
        )
      : undefined;
    const fontScale = normalizeFontScale(
      this.fontScaleSelect ? this.fontScaleSelect.value : baseline.fontScale,
    );
    const snapshot: ExtensionSettings = {
      currentProvider: this.providerSelect.value as ProviderId,
      providerSettings: this.readProviderSettings(),
      explanation: {
        provider: this.explanationProvider.value as ProviderId,
        models: this.readExplanationModels(),
      },
      cacheEnabled: this.cacheEnabledInput.checked,
      maxConcurrency: parseInt(this.concurrencyInput.value) || 3,
      customPrompt: this.customPromptInput.value.trim(),
      ...(glossary ? { glossary } : {}),
      ...(fontFamily ? { fontFamily } : {}),
      ...(customFontFamily ? { customFontFamily } : {}),
      ...(fontScale ? { fontScale } : {}),
      summary: {
        ...baseline.summary,
        provider: this.readSummaryProvider(),
        autoGenerate: this.summaryAutoGenerateInput.checked,
        prompt: this.summaryPromptInput.value.trim(),
        claudeModel: this.summaryClaudeModelInput.value.trim() || undefined,
        geminiApiKey: this.readSummaryKey("gemini"),
        geminiModel: this.summaryModels.gemini.value || undefined,
        vertexApiKey: this.readSummaryKey("vertex"),
        vertexModel: this.summaryModels.vertex.value || undefined,
        openaiApiKey: this.readSummaryKey("openai"),
        openaiModel: toOptionalString(this.summaryModels.openai.value),
        anthropicApiKey: this.readSummaryKey("anthropic"),
        anthropicModel: toOptionalString(this.summaryModels.anthropic.value),
      },
    };
    return IS_DISTRIBUTION ? mergeSettings(snapshot) : snapshot;
  }

  private async save(): Promise<void> {
    if (this.saveInProgress || this.vertex.busy || !this.savedSettingsBaseline || !this.displayedProviderId) return;
    const snapshot = this.createSettingsSnapshot();

    this.saveInProgress = true;
    this.setProviderSaveControlsDisabled(true);

    let staged = false;
    try {
      const origins: string[] = [];
      const customUrl = snapshot.providerSettings.custom.customUrl;
      if (customUrl) {
        try {
          origins.push(this.originPatternFromCustomUrl(customUrl));
        } catch {
          this.showToast("Custom URL must use HTTPS");
          return;
        }
      }
      if (snapshot.providerSettings.vertex.vertexAccount) {
        origins.push(new URL(VERTEX_TOKEN_URL).origin + "/*");
      }
      if (origins.length && !await this.ensureOriginPermissions([...new Set(origins)])) {
        this.showToast(snapshot.providerSettings.vertex.vertexAccount
          ? "Permission denied. Allow Google OAuth and any configured custom server to save."
          : "Custom API permission denied");
        return;
      }
      await this.vertex.stage();
      staged = true;
      const response = await this.dependencies.sendMessage({
        type: "settings/update",
        settings: snapshot,
        previousVertexAccountId: this.savedSettingsBaseline.providerSettings.vertex.vertexAccount?.id,
      });
      if (!response.ok || !("settings" in response)) {
        this.showSaveFailure(response.ok ? undefined : response.error, snapshot);
        return;
      }

      const settings = IS_DISTRIBUTION ? mergeSettings(response.settings) : response.settings;
      staged = false;
      this.savedSettingsBaseline = settings;
      this.loadProviderSettings(settings);
      if (this.fontFamilySelect) this.fontFamilySelect.value = settings.fontFamily ?? "default";
      if (this.customFontFamilyInput) this.customFontFamilyInput.value = settings.customFontFamily ?? "";
      if (this.fontScaleSelect) this.fontScaleSelect.value = settings.fontScale ?? "md";
      this.renderTypographyPreview();
      this.captureBaselineSignature();
      this.showToast("Settings saved");
    } catch (error) {
      this.showSaveFailure(error, snapshot);
    } finally {
      if (staged) await this.vertex.discardStaged().catch(() => this.showToast("Could not remove the unused local Vertex key."));
      this.saveInProgress = false;
      this.setProviderSaveControlsDisabled(false);
    }
  }

  private showSaveFailure(error: unknown, snapshot: ExtensionSettings): void {
    const detail = (typeof error === "string"
      ? error
      : error instanceof Error ? error.message : "").trim();
    const secrets = [
      ...Object.values(this.savedSettingsBaseline?.providerSettings ?? {})
        .map((provider) => provider.apiKey),
      ...Object.values(snapshot.providerSettings).map((provider) => provider.apiKey),
      ...SUMMARY_APIS.flatMap(id => [
        this.savedSettingsBaseline?.summary[`${id}ApiKey`],
        snapshot.summary[`${id}ApiKey`],
        this.legacyKeys[id].value,
      ]),
      ...Object.values(this.apiKeys).map(input => input.value),
    ].flatMap((secret) => secret ? [secret, secret.trim()] : [])
      .filter(Boolean)
      .sort((left, right) => right.length - left.length);
    // The shared redactor skips short strings; suppress details in that case.
    const safeDetail = secrets.some((secret) => secret.length <= 4)
      ? ""
      : redactSecrets(detail, secrets);
    this.showToast(safeDetail
      ? `Failed to save settings: ${safeDetail}`
      : "Failed to save settings");
  }

  private async clearCache(): Promise<void> {
    try {
      const response = await this.dependencies.sendMessage({ type: "cache/clear" });
      this.showToast(response.ok ? "Cache cleared" : "Failed to clear cache");
    } catch {
      this.showToast("Failed to clear cache");
    }
  }
}

export function createOptionsSettingsEditSession(
  dependencies: OptionsSettingsEditSessionDependencies,
): OptionsSettingsEditSession {
  return new OptionsSettingsEditSessionImpl(dependencies);
}
