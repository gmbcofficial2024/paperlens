# Optional Claude CLI summaries on Windows

Use this guide only if you want Claude CLI to generate summaries. The browser ZIP can use the supported APIs without a native host. Claude CLI sends the summary prompt and article text to its authenticated model service.

## Requirements

- Windows with PowerShell, Node on the browser's `PATH`, and Chrome or Edge.
- An authenticated Claude CLI installation with `claude.exe` on the browser's `PATH`. It must support the flags in `native-host/paperlens-summary-host.js`, including `--safe-mode` and `--no-session-persistence`.
- The full PaperLens source checkout in a permanent directory. The host launcher uses files from this checkout.
- A loaded PaperLens extension. Use the browser Release or build from source with `npm ci` and `npm run build` and load `dist/`.

The host passes the article on standard input and runs Claude in a temporary directory. It disables tools, MCP, browser integration and session persistence and removes the temporary working directory after the request.

## Register for your own extension ID

Open `chrome://extensions` (or `edge://extensions`), enable Developer mode, and copy the ID shown on your own PaperLens card. In PowerShell at the source checkout, replace the placeholder with that actual ID:

```powershell
./scripts/register-native-host.ps1 -ExtensionId '<your-PaperLens-extension-ID>' -Browser Chrome
```

Use `-Browser Edge` for Edge. For separate Chrome and Edge installations, pass their IDs as an array and both browser names. The script validates IDs, generates a host manifest pointing to this checkout's launcher, and registers it under the current user's browser registry key. Do not use a manifest or extension ID copied from someone else's computer.

The generated file is `native-host/com.paperlens.summary_host.json`. It contains your local path and extension ID and is ignored by Git. Generate it on your own computer; the public repository and browser ZIP do not supply a preconfigured registration. Re-register if you move the source checkout or load an extension from a new directory whose ID changes.

Select **Claude CLI** under **Paper & Article Summary** in PaperLens Settings, choose the model your CLI supports, and click **Save Settings**. Run Alt+S on an article. API translation remains separately configured.

If Chrome reports that the host is unavailable, confirm that the saved provider, extension ID, browser registration, checkout path, Node executable and authenticated CLI are all correct. Restart the browser after changing its `PATH` environment. The extension's API key fields do not authenticate the CLI.

The browser ZIP does not include the native host. Update the source checkout separately to update a registered host. If you keep the same paths and extension ID, the existing registration still works.

## Remove the optional host registration

```powershell
./scripts/unregister-native-host.ps1 -Browser Chrome
```

Repeat with `-Browser Edge` if registered there. Choose an API summary provider in Settings afterwards. Unregistering the host does not delete your CLI account, authentication data or source checkout.
