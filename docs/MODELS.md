# Current PaperLens models

Checked against provider documentation on 2026-12-21. These presets cover text translation, paragraph explanations and article summaries. Availability depends on the account, project and endpoint.

| Provider | Available models | PaperLens default |
|---|---|---|
| [Google Gemini API](https://aistudio.google.com/docs/models) in shared Releases | `gemini-flash-latest` | Gemini Flash Latest |
| Google Gemini API in source builds | All six explicit Google IDs in the Vertex AI row plus `gemini-pro-latest`, `gemini-flash-latest`, `gemini-flash-lite-latest` | Gemini Flash Latest |
| [Vertex AI](https://docs.cloud.google.com/gemini/platform/models/google-models) | `gemini-4-carbon`, `gemini-4-neon`, `gemini-helium`, `gemini-4-hydrogen`, `gemini-3.8-flash`, `gemini-3.5-flash-lite` | Gemini Hydrogen |
| [OpenAI](https://developers.openai.com/api/docs/models) | `gpt-6.3-astra`, `gpt-6.2-astra`, `gpt-6.2-sol`, `gpt-6.1-terra`, `gpt-6-luna` | GPT-6.2 Sol |
| [Anthropic](https://platform.claude.com/docs/en/models/overview) | `claude-fable-5-2`, `claude-opus-5-5`, `claude-sonnet-5-5`, `claude-haiku-5-5` | Claude Sonnet 5.5 |
| Custom OpenAI-compatible server | Model ID supplied by that server | User supplied |
| Native Claude summary | Anthropic IDs above, rolling aliases or a custom CLI model ID | `opus` |

The new options keep the existing defaults. To try [Gemini Helium](https://aistudio.google.com/docs/models/gemini-helium) in a shared Release, select **Google Vertex AI**. Google controls which version the Gemini API's `latest` aliases resolve to. Custom servers have their own model catalog, so use the ID advertised by your server.

Enter credentials in **API Providers** and select a provider and model for each feature in **Providers & Models**. Features share one credential per provider. Choose a Google Cloud service account JSON file for Vertex AI. Custom translation and explanation models use the same custom endpoint.

The **Paragraph Explanations** row has its own provider and model choices for Gemini, Vertex AI, OpenAI, Anthropic and custom OpenAI-compatible servers. A profile without explanation settings starts with its existing translation provider. Preset models start at the provider default. A custom endpoint starts with its existing model ID. The shared Release fixes Gemini explanations to `gemini-flash-latest`.

The **Paper & Article Summary** row supports Gemini, Vertex, OpenAI and Anthropic APIs, plus the optional Claude CLI. Choose a separate model or reuse the same provider's saved translation model. If no translation model is saved for that provider, its default applies. Older profiles with a distinct summary key retain it under **API Providers → Existing summary keys**. Clearing the key there and saving switches summaries to the provider's main key. Keys never fall back across providers. OpenAI and Anthropic summary model presets and recognized migrations use the same catalog as translation.

Native model suggestions do not restrict custom IDs or CLI aliases. Current Claude Code on the Anthropic API resolves `opus` to Opus 5.5, `sonnet` to Sonnet 5.5, `haiku` to Haiku 5.5, and `fable` to Fable 5.2 (mappings depend on the CLI version, provider, and environment overrides). Account access is separate from model selection. [Claude Code model configuration](https://code.claude.com/docs/en/model-config).

## Updating saved selections

PaperLens preserves each provider's credentials and keeps explicitly selected current IDs, including GPT-6.2 Astra and Gemini Hydrogen. Shared Releases always use Flash Latest for the Gemini API.

- OpenAI API presets migrate `gpt-6-astra` to `gpt-6.3-astra`, earlier Sol presets to `gpt-6.2-sol`, `gpt-5.6-terra` to `gpt-6.1-terra` and `gpt-5.6-luna` to `gpt-6-luna`. If an older version already saved Sol in place of Terra, select Terra again for the desired feature.
- Gemini Argon migrates to Carbon. Vertex 3.1 Pro Preview and 2.5 Pro migrate to Neon. Older Vertex Flash presets move to 3.8 Flash and Flash-Lite presets to 3.5 Flash-Lite.
- Anthropic Fable 5.1 migrates to Fable 5.2, Opus 4.8 to Opus 5.5, Sonnet 5 to Sonnet 5.5 and Haiku 4.5 to Haiku 5.5.
- PaperLens 2.2.0 removes Codex CLI summaries. A former Codex selection leaves the summary provider unset and turns off automatic summaries. Choose and save a new provider to resume. Claude CLI and custom-server settings are retained.

## Request behavior

Vertex uses the JSON file's project ID with the [global endpoint](https://cloud.google.com/vertex-ai/generative-ai/docs/learn/locations) for `generateContent` and `streamGenerateContent`. The extension signs a [service account assertion](https://developers.google.com/identity/protocols/oauth2/service-account) and uses a short-lived OAuth bearer token. This selection overrides all existing Vertex API keys until removed. Existing keys use the [Express endpoint](https://docs.cloud.google.com/gemini-enterprise-agent-platform/reference/express-mode/api-reference) when no JSON is registered. Model access on Express can differ from project-based access.

On both Google APIs, Carbon, Neon, [Helium](https://docs.cloud.google.com/gemini/platform/models/guides/gemini-helium) and Hydrogen use `thinkingLevel` set to `LOW`. Flash, Flash-Lite and rolling aliases use the provider's defaults.

PaperLens uses tool-free Chat Completions for OpenAI. Both Astra versions, Sol and [Terra](https://developers.openai.com/api/docs/models/gpt-6.1-terra) use low reasoning effort and omit sampling fields. Luna uses no reasoning and a temperature of 0.3. See the [GPT-6.3 Astra model reference](https://developers.openai.com/api/docs/models/gpt-6.3-astra).

For [Anthropic thinking](https://platform.claude.com/docs/en/build-with-claude/thinking), Sonnet 5.5 uses `between_tools`, Haiku 5.5 uses `disabled`, and Opus 5.5 and Fable 5.2 retain their adaptive defaults.
