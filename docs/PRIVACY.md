# PaperLens privacy information

This document describes the shared unpacked extension in this repository. PaperLens has no hosted account service, telemetry endpoint, analytics or advertising code. API requests go directly from the extension to the provider you select. In the compiled shared Release, only Google Gemini's model is fixed to `gemini-flash-latest`; Google may update the model version behind that alias.

## Data used for translation, paragraph explanations and summary

When you start translation or API summary, PaperLens extracts article text accessible in the loaded page. Requests include the relevant source passages or full extracted summary document, headings, instructions and the model identifier. Summary requests also include the page title. Personal data or URLs present in captured source text are part of that input. These requests go to the configured provider: Google Gemini, Google Vertex AI, OpenAI, Anthropic, or your custom translation endpoint. PaperLens authenticates to the provider with its API key or a short-lived Vertex access token. Shared Releases fix Gemini's translation, explanation and summary models to `gemini-flash-latest`; other providers keep model selection, with recognized older presets migrated to current counterparts. Provider selections and credentials are retained. Source development builds also allow Gemini model selection.

PaperLens excludes detected editors, including editable HTML and text boxes, from translation and summary. Inline translation respects inherited HTML translate attributes. Protected inline terms are replaced with tokens before translation and restored locally. Summaries can include visible passages marked with `translate="no"`. This attribute does not mark text as confidential.

Translation can continue sending newly loaded article passages while its reading session is visible and active. Hiding translation pauses discovery of new passages. Stop cancels pending translation work and keeps completed paragraphs until you resume or leave the page. Requests already sent may still be processed and billed. If the model omits paragraph IDs or returns invalid results, PaperLens can retry affected passages individually, which can incur additional charges. If you enable summary before translation, starting translation also requests a summary. Otherwise summary is explicit. A changed source shows an update control rather than automatically sending a new full-summary request.

Clicking **문단 해설** on a translated paragraph requests a Korean explanation from the provider selected in **Paragraph Explanations**. The request includes the original paragraph, up to the last 600 characters of the preceding eligible paragraph in the same section, your terminology glossary and additional translation instructions. Protected inline terms in both passages are masked. This provider can differ from your translation and summary providers. It uses the key and, for custom servers, the HTTPS endpoint saved in **API Providers** for that provider. The explanation model is selected separately. Changing a shared key also affects other uses of that key.

Explaining another paragraph or retrying a failed request may incur charges. Hiding translations or canceling a request cannot undo processing already performed by a provider. Completed explanations stay in the page only. Expanding an existing explanation reuses it without a new request. PaperLens excludes explanations from translation cache entries and summary inputs.

API summaries support Gemini, Vertex, OpenAI and Anthropic directly. Features share each provider’s credentials. Older profiles retain distinct summary keys. A saved Vertex service account takes priority over both Vertex keys. Other saved summary keys still take priority for summaries. To use the main key, clear the corresponding entry under **API Providers → Existing summary keys** and save. A duplicate key matching the main key is consolidated on save. All keys are kept in trusted extension settings and excluded from the settings sent to page content scripts. Provider error text is sanitized to remove saved keys.

The optional **Test saved API connection** button sends a short test sentence and the saved translation credentials to the selected translation provider. Gemini requests use Flash Latest in the shared Release. It can incur a small API charge and does not send the active article as part of that check.

Source-scope notices describe captured text and evidence of partial access. PaperLens does not bypass paywalls or fetch unloaded sections, external PDF contents or supplemental files. Article content you can access after signing in can be processed like other loaded text. Provider handling, retention and billing follow your account and the provider's terms. Removing local data does not remove past provider requests. Avoid sending confidential content unless your chosen provider's handling is appropriate for it.

## Vertex AI service accounts

The JSON file contains a private key. Use a dedicated, minimally privileged account only on a trusted personal device when allowed by your organization. [Google recommends user authentication for client-side applications](https://cloud.google.com/iam/docs/best-practices-for-managing-service-account-keys). Do not share this file with other users or include it in the extension folder.

**Choose JSON** imports the private key locally as a non-extractable Web Crypto signing key. **Save Settings** persists it and the service account email in the extension's IndexedDB. The settings store holds only a random reference and the project ID for that account. PaperLens does not save the original JSON or PEM, send it to Google, or expose it to article scripts. Anyone who controls the extension profile may still be able to use the signing key.

When a Vertex feature runs, PaperLens sends a [signed assertion](https://developers.google.com/identity/protocols/oauth2/service-account) containing the account email and cloud-platform scope to `https://oauth2.googleapis.com/token`. It keeps the short-lived token in worker memory and sends it to `https://aiplatform.googleapis.com` with the article request for the JSON project in the [global location](https://cloud.google.com/vertex-ai/generative-ai/docs/learn/locations). The authentication endpoint receives no article text. PaperLens never retries authentication failures with a legacy API key.

**Remove** followed by **Save Settings** deletes the local signing key and restores any retained Vertex Express API keys. Clear those keys separately to remove them. Removing the credential locally does not revoke the key or existing access tokens at Google. Manage keys in [Google Cloud IAM](https://cloud.google.com/iam/docs/keys-create-delete).

## Browser-local storage

API keys, provider choices, model names and custom instructions are saved in `chrome.storage.local` after **Save Settings**. They are not synchronized by PaperLens between profiles or installations. Credentials are stored in your browser profile, not in the shared ZIP. Treat profile access as credential access. A Release update normalizes old Gemini model fields to Flash Latest and migrates recognized older presets for other providers. Supported provider choices, credentials, Claude CLI and custom-server settings are preserved. A removed summary provider leaves summaries inactive until you select and save a replacement. Credentials are never copied between providers.

When translation caching is enabled, translated paragraphs, sentence alignment, source hashes, timestamps and size metadata are stored locally to avoid repeated requests. Alignment includes original source sentences. PaperLens targets about 8 MiB of total local storage and evicts older translations before writing near the quota. Version 2 uses new cache keys. Older entries can remain until eviction or a manual cache clear. Only trusted extension contexts can access local storage directly. The settings page receives credentials, while article scripts and the popup receive filtered settings. The current summary and page-reading state are displayed in the page; the extension does not maintain a separate permanent summary history.

Use **Clear Cache** in Settings to remove cached translations. Disabling the cache stops its use but does not itself clear existing entries. To remove saved credentials, clear the provider's key and any **Existing summary keys** in **API Providers**, then save. Removing the extension removes its entire browser-local storage. Reload the article to clear inserted reading UI from that page.

## Permissions and optional native integration

- `storage`: local settings and translation cache.
- `activeTab` and `scripting`: run the reading layer in the current page after a user command.
- Provider host permissions allow requests to supported API servers. The Vertex JSON option requests optional access to the Google OAuth host when saving. Custom HTTPS endpoints request their own optional host permission.
- `nativeMessaging`: optional Claude CLI summary connection. The browser package includes this capability but does not install a native host. Normal Gemini API setup does not invoke a CLI.

If you deliberately install the optional Windows native host from the source checkout and choose Claude CLI, the summary prompt is passed to that local CLI. The CLI uses its own login and external model service; this is not offline processing. The host runs in a temporary working directory, applies its CLI isolation settings and attempts to remove that directory after the request. CLI authentication and any provider-side logs follow the CLI's own behavior and policies.

The [Windows native host](https://github.com/gmbcofficial2024/paperlens/blob/main/docs/NATIVE_INSTALL.md) accepts only Claude summary requests. It disables CLI tools, MCP, Chrome integration and session persistence. Updating the browser ZIP leaves any separately registered native host in place.

## Optional Windows installation and update helper

The separately downloaded Windows helper contacts GitHub to read public release metadata and download the extension ZIP and its checksum. Those requests expose normal connection information, including your IP address, to GitHub. The helper does not read or transmit your article text, browser profile, API keys or browser settings. It writes extension files to the selected installation directory and keeps a backup when replacing an existing installation. The extension itself does not automatically download or run updates. GitHub's own service policies govern release downloads.

The shared ZIP includes only browser runtime assets, installation/privacy documents and project/dependency licenses. It does not include browser settings, keys, native-host registration manifests, local extension IDs or workstation paths. For questions or issues, use the public repository's Issues page without including credentials or confidential article contents.
