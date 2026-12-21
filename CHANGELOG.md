# Changelog

## 2.2.0

- Explain a translated paragraph on demand. Choose its provider and model independently and review terms and sentence highlights inline.
- Manage credentials once per provider in Settings. Existing distinct summary keys remain available until cleared.
- Support Vertex AI service account JSON for translation, paragraph explanations and summaries. Signing keys stay in the browser profile. Registered accounts take priority over legacy Vertex API keys.
- Add Gemini Helium, GPT-6.3 Astra and GPT-6.1 Terra, and preserve explicit Terra selections. Shared Releases continue to fix only the Gemini API model to `gemini-flash-latest`.
- Remove Codex CLI summaries from the extension and native host. Previous Codex selections pause automatic summaries until a new provider is chosen and automatic generation is enabled again. The four APIs and optional Claude CLI remain available.

## 2.1.0

- Document how to keep technical terms in English using **Additional Translation Instructions** and **Terminology Glossary** in the bundled installation guide.
- This release updates the version and documentation only. The extension code, default prompts, saved settings format and permissions are unchanged from 2.0.0.

## 2.0.0

- Match translated paragraphs by request-local ID throughout streaming and final rendering. Multi-paragraph responses must include an `id` such as `PARA_1`. Missing, ambiguous or invalid items are retried individually and can incur additional charges. Single-paragraph responses may omit the ID. Version 1 translation caches are no longer reused.
- Keep the complete translation when alignment is partial. Use CSS highlights and ranges to preserve original text nodes on supported browsers. Add keyboard sentence navigation, Korean language tags, accessible progress and reduced motion.
- Scope ancillary headings forward, recover short paragraphs and protect scientific captions. Filter navigation, author metadata and article cards. Stop before contacting a provider when the detected article body is missing from the result.
- Exclude editable content from translation and summary. Honor inherited HTML translation modes for inline translations and preserve line breaks.
- Keep stopped translations paused through page changes, show unresolved paragraph counts and resume on request. Show capture scope on the summary card and reduce repeated document scans.
- Restrict storage access and credential-bearing settings responses, validate stream requests and evict older cache entries before writes near the storage limit.
- Update Zod to 4.6.7 with dynamic compilation disabled for Manifest V3 and update the test DOM library to linkedom 0.18.15.
- Test the packaged extension in a clean Chromium profile before release. Preserve provider choices, user keys, local typography preferences and the shared Gemini Flash Latest policy.

## 1.2.1

- Refresh provider model catalogs to the latest official lineups (checked 2026-11-23): add Gemini 4 (`gemini-4-carbon`, `gemini-4-neon`, `gemini-4-hydrogen`) alongside `gemini-3.8-flash` and `gemini-3.5-flash-lite` on Vertex AI (with `gemini-4-hydrogen` default and `thinkingConfig.thinkingLevel = "LOW"` on Gemini 4 models) and in source Gemini API builds, update OpenAI to `gpt-6.2-astra`, `gpt-6.2-sol` (default, also native Codex summary default), and `gpt-6-luna`, and update Anthropic to `claude-fable-5-2`, `claude-opus-5-5`, `claude-sonnet-5-5`, and `claude-haiku-5-5` (with `thinking.type = "disabled"` for fast low-latency Haiku output).
- Migrate saved older model presets cleanly (`gemini-3.1-pro-preview` -> `gemini-4-neon`, `gemini-4-argon` -> `gemini-4-carbon`, `gpt-6-astra` -> `gpt-6.2-astra`, `gpt-6.1-sol`/`gpt-6.1-terra` -> `gpt-6.2-sol`, `claude-fable-5-1` -> `claude-fable-5-2`, `claude-haiku-4-5-20251001` -> `claude-haiku-5-5`, and previous Codex default `gpt-6.1-sol` -> `gpt-6.2-sol`) while preserving every provider selection, credential, custom server setting, and economical Flash/Flash-Lite tier. Shared Releases continue fixing only Google Gemini API to `gemini-flash-latest`.
- Add Reading Appearance typography controls in Settings: Korean/academic font family presets (Pretendard, Malgun Gothic, Noto Sans KR, NanumGothic, Serif/Myeongjo, System UI, Match article page font, plus sanitized custom installed local font names with zero external network requests), persistent default font scale (`Small` / `Default` / `Large`) applied to both inline translations and the summary card, live typography preview in Settings, and live updates to open article tabs without invalidating translation caches.

## 1.2.0

- Prioritize visible viewport sections first, use a smaller initial three-paragraph batch for faster first-paint translation, and stream paragraph translations incrementally as chunks arrive.
- Add an immediate Stop control in both the floating reading HUD and extension popup that cancels in-flight requests/retries, removes unfinished skeletons while keeping completed translations, and shows Shadow DOM page toasts for stops, empty pages, and API/auth errors.
- Upgrade reading ergonomics with click-to-pin sentence pair highlighting (`Escape`/re-click/outside click to unpin without interfering with links or text selection), floating HUD reading modes (bilingual, focus, source-only), and translation font-scale controls (`A-` / `A` / `A+`).
- Enhance the research workflow with Summary card close and Obsidian-ready Markdown note copy (YAML frontmatter with title, source URL, DOI, type, and clipped date), HUD summary jump/trigger, and a configurable terminology glossary (`source = target` or verbatim keep-English terms) injected into translation prompts and cache keys.
- Polish popup and settings UX with live active-tab status badges, missing API key warnings, API key Show/Hide toggles across all providers, academic domain prompt presets, and an unsaved-changes indicator.

## 1.1.9

- Separate inline translation target selection from full-document summary extraction so papers keep data tables and scientific measurements in summaries while translating only readable prose, figure descriptions, vertical list items, and descriptive table captions in place.
- Honor publisher profile exclusions, visually hidden accessibility labels, standalone equation tables/math blocks, code listings, figure action links, horizontal tab/navigation lists, and publication metadata badges/dates/DOIs/metrics/licenses across extraction and translation.
- Preserve host page UI/UX with layout-safe contained placement for `li`, `dd`, `caption`, and flex/grid children, safe summary insertion outside headers/lists/figures/tables, DOM-preserving text-node sentence highlighting around inline links and MathML/MathJax/KaTeX, and defensive light/dark-compatible translation styling.
- Refactor content extraction into modular `journal-profiles`, `content-policy`, and `translation-targets` modules with single-pass DOM ordering and shared candidate ranking.
- Improve default Korean translation and seven-section summary prompts for clearer grounding, stricter sentence alignment, and more natural academic prose.

## 1.1.8

- Add OpenAI and Anthropic API summaries for papers and ordinary articles, using the current translation model catalog and the existing safe summary prompt and response handling.
- Allow a separate summary key and model for each API provider. Blank overrides reuse that provider's saved translation settings; provider choices and credentials remain separate.
- Offer current Codex and Claude model suggestions while retaining arbitrary native model IDs and rolling aliases. Shared Releases still fix only Gemini API to Flash Latest.
- Keep all summary keys inside trusted extension settings and redact them from page settings and provider errors. Verify routing, text responses, usage, missing keys and settings roundtrips without paid API calls.

## 1.1.7

- Exclude the reported Nature magazine header, including its teaser, publication identifiers, date, byline and author-popup content, from translation and summary source.
- Retain its title for document identity and article-boundary discovery. Strip the header even when an accepted source wrapper also contains body text.
- Preserve scientific article introductions, body passages and footer conditions, and verify both provider payloads without altering original source nodes.

## 1.1.6

- Refresh OpenAI choices to GPT-6 Astra, GPT-6.1 Sol and GPT-6 Luna; use compatible reasoning and sampling options for each model.
- Refresh Anthropic choices to Fable 5.1, Opus 5.5, Sonnet 5.5 and Haiku 4.5. Sonnet 5.5 uses its supported no-up-front-thinking mode; Opus and Fable retain adaptive thinking.
- Update Vertex Flash to Gemini 3.8 Flash and the native Codex summary default to GPT-6.1 Sol. Keep the Gemini API Release policy fixed to Flash Latest.
- Migrate recognized older model presets while preserving provider selections, all credentials, custom endpoints/models and explicit native choices other than the former Codex default.
- Use the same model registry for live canary choices and allow a bounded reasoning budget. Live model requests remain an explicitly invoked, separately billed check.

## 1.1.5

- Exclude site-wide headers and footers while preserving article-owned introductory text, conclusions, scientific notes, captions and tables in translation and summary source.
- Keep scientific Footnotes and Endnotes; continue excluding navigation, sharing controls, related articles, references and author/funding metadata by default.
- Verify source ownership and original-node preservation across constructed publisher layouts and the shared translation/summary reading session.

## 1.1.4

- Fix settings saving and credential display when Chrome opens the options page in a tab. Check the sender's extension ID and exact extension-page URL instead of treating every tab as a content script; unknown and web senders remain unable to change settings or read keys.
- Show sanitized save-error details while preserving unsaved drafts and redacting saved and edited API keys.
- Default new Windows installations, including agents with no designated working folder, to the Windows Documents Known Folder under `PaperLens\extension`. Keep explicit installation paths and existing loaded extension folders for updates.

- Use the elevated Windows sandbox with root-read-only permissions for Codex native summaries, verified with CLI 0.160.1. Windows commands may read files outside the temporary summary folder; writes and command network access remain blocked. Non-Windows retains the root-deny/temporary-folder-read profile.
- Require a regular Codex sandbox setup marker before launching from the browser, using explicit `CODEX_HOME` or the Windows OS user profile. HOME/USERPROFILE overrides cannot redirect the default marker check.
- Document the tested local sandbox setup/verification command, the direct setup entry point's persistent global configuration change, and the source-host update procedure. Native-host source changes do not require reinstalling the browser extension.

## 1.1.3

- Fix only the Google Gemini API model to `gemini-flash-latest` in shared Releases, preserving translation and summary provider choices.
- Restore Vertex AI, OpenAI, Anthropic and custom translation model selection, Vertex summaries, and normal custom-server permissions.
- Keep Gemini model enforcement at the final request boundary without blocking or altering other providers' requests.
- Correct the installation and agent instructions to describe the Gemini-only model restriction. Users who saved provider changes in 1.1.2 can select their intended provider again.

## 1.1.2

- Fix the shared Release's API translation, summary and connection tests to Gemini Flash Latest (`gemini-flash-latest`).
- Normalize legacy API provider and Gemini model selections while preserving Gemini keys and optional Codex/Claude native summaries; never reuse another provider's credentials for Gemini.
- Show the fixed model in Release Settings and enforce the same restriction at the API request boundary. Source development builds retain their provider/model choices.
- Update the user and AI-agent installation instructions for the fixed Release model.

## 1.1.1

- Prepare the first public GitHub distribution with the MIT project license, release checksums, Windows install/update helper, and automated release checks.
- Fix Frontiers article ownership so journal cards and promotional text do not replace the scientific abstract.
- Label forthcoming Frontiers pages as abstract-only when the loaded page provides that evidence, and carry the scope into the summary.
- Place the summary in the article's reading column and exclude its loading state from source-coverage checks.
- Preserve legitimate nested articles without headings.

## 1.1.0

- Add structured inline summaries for papers and ordinary articles, with copying, folding and source-scope information.
- Reconcile article text across headings, short passages, lists, quotations, tables and captions.
- Observe newly loaded article content during active translation and offer explicit summary refresh when its source changes.
- Use user-supplied Gemini API keys for the default installation and keep optional Codex/Claude native summaries.
- Generate a self-contained browser ZIP with installation, privacy and third-party license documents.
