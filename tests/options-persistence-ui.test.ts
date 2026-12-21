import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { parseHTML } from "linkedom";

async function loadOptionsDocument() {
  const html = await readFile("options.html", "utf8");
  return parseHTML(html).document;
}

test("API Providers explains how to save keys and where they persist", async () => {
  const document = await loadOptionsDocument();
  const panel = document.querySelector("#api-providers")!;
  assert.match(panel.textContent ?? "", /Save Settings/);
  const help = panel.querySelector("#translation-key-storage-help")!;
  assert.equal(help.classList.contains("hidden"), false);
  assert.match(help.textContent ?? "", /local to this browser profile/i);
  assert.match(help.textContent ?? "", /not synced/i);
  assert.match(help.textContent ?? "", /removing the extension deletes its keys/i);
});

test("only API Providers contains credentials and the custom endpoint", async () => {
  const document = await loadOptionsDocument();
  const panel = document.querySelector("#api-providers")!;
  assert.equal(panel.querySelector("h2")?.textContent, "API Providers");
  assert.doesNotMatch(document.body.textContent ?? "", /Start with one API key/i);
  assert.equal(document.getElementById("explanation-api-key"), null);
  assert.equal(document.getElementById("api-quick-start-help"), null);
  for (const input of document.querySelectorAll('input[type="password"], input[type="url"]')) {
    assert.equal(input.closest("#api-providers"), panel);
  }
  for (const provider of ["gemini", "vertex", "openai", "anthropic", "custom"]) {
    const id = `api-key-${provider}`;
    const field = panel.querySelector<HTMLInputElement>(`#${id}`)!;
    assert.equal(field.type, "password");
    assert.equal(field.getAttribute("autocomplete"), "off");
    assert.ok(panel.querySelector(`[data-toggle-password="${id}"]`));
  }
  assert.ok(panel.querySelector("#custom-url"));
  assert.equal(panel.querySelector<HTMLInputElement>("#vertex-json")?.type, "file");
  assert.match(panel.querySelector("#vertex-json")?.getAttribute("accept") ?? "", /\.json/);
  assert.equal(panel.querySelector("#vertex-choose-json")?.textContent, "Choose JSON");
  assert.ok(panel.querySelector("#vertex-legacy.hidden #api-key-vertex"));
  assert.equal(panel.querySelector("#legacy-summary-keys")?.classList.contains("hidden"), true);
  const features = document.getElementById("feature-models")!;
  for (const id of ["provider", "model", "explanation-provider", "explanation-model", "summary-provider", "summary-gemini-model"]) {
    assert.ok(features.querySelector(`select#${id}`));
  }
  assert.equal(features.querySelector('input[type="password"], input[type="url"]'), null);
  const ids = [...document.querySelectorAll("[id]")].map(element => element.id);
  assert.equal(new Set(ids).size, ids.length);
});
