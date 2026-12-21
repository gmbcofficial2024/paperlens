import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { generateKeyPairSync } from "node:crypto";
import { resolve } from "node:path";
import { chromium } from "playwright";

const {version} = JSON.parse(readFileSync("manifest.json", "utf8"));
const extension = resolve(process.env.PAPERLENS_TEST_RELEASE_DIR || "release", "paperlens-" + version);
// A synthetic document on an already granted origin lets the extension use
// scripting.executeScript without adding test-only permissions to the ZIP.
const base = "https://api.openai.com/paperlens-test/";
const source = ["On Monday we measured the baseline.", "The reading fell 42 percent.", "On Friday the study ended."];
const full = "월요일에 기준값을 측정했다. 수치가 42% 낮아졌다. 금요일에 연구를 마쳤다.";
const article = '<div class="column"><div class="article-body">' +
  '<p id="a">' + source.join(" ") + '</p>' +
  '<p id="b">The result stayed stable.<br>Pressure remained unchanged.</p>' +
  '<p id="c">Measurements continued under the same conditions.</p>' +
  '<div contenteditable="plaintext-only"><p id="draft">Private draft for the next meeting.</p></div>' +
  '<div role="textbox"><p>Private notes in a custom editor.</p></div>' +
  '<div translate="no"><p id="no">Protected paragraph to leave alone.</p>' +
  '<p id="yes" translate="yes">Readers may translate this one.</p></div>' +
  '</div><h2>Subjects</h2><p>Category labels for navigation.</p></div>';
const samples = {
  article,
  unheaded: '<section><p id="previous">The first sample was kept at room temperature.</p></section>' +
    '<section><p id="new-section">The second sample was heated in a sealed chamber.</p></section>',
  scope: '<h2>Results</h2><p id="before">The sensor <span translate="no">LabTerm</span> remained stable.</p>' +
    '<p id="after">We repeated this measurement under the same conditions.</p>' +
    '<h2>Discussion</h2><p id="other">Another group reported different observations.</p>',
  pause: Array.from({length: 12}, (_, i) => '<p>Paragraph ' + i + ' describes independent control measurements.</p>').join(""),
  literal: '<p>The sensor <span translate="no">LabTerm</span> remained stable.</p>',
  missing: '<p id="first">The first paragraph describes all observations.</p>' +
    '<p id="second">The second paragraph reports an independent result.</p>',
  blocked: '<div class="article-body"><h2>References</h2><p>First plausible citation text.</p>' +
    '<p>Second plausible citation text.</p></div><section><h2>News</h2><p>Read our other story.</p></section>',
};
const html = body => '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Measurement report</title>' +
  '<style>body{font:16px/1.5 Arial;margin:24px}article{max-width:680px}p{margin:12px 0}</style></head>' +
  '<body><main><article><h1>Measurement report</h1>' + body + '</article></main></body></html>';
const summary = "## 1. 핵심 요약\n\n기준값과 비교해 측정값이 42% 낮아졌다.\n\n## 2. 주요 근거\n\n- 월요일에 기준값을 측정했다.\n- 금요일까지 같은 조건을 유지했다.";
const explanation = [
  "## 문단의 흐름",
  "월요일에 측정한 값을 비교의 기준으로 삼았습니다. 이후 측정값이 그 기준에서 42% 떨어졌고, 연구는 금요일에 끝났습니다.",
  "## 이해의 열쇠",
  "**baseline**은 변화의 크기를 계산할 때 출발점으로 쓰는 값입니다. 월요일 값을 100으로 놓으면 42만큼 줄어든 셈이므로 이후 값은 58입니다.",
  "## 해석할 때 주의할 점",
  "금요일은 연구가 끝난 날입니다. 42% 감소가 정확히 언제 일어났는지, 무엇이 감소를 일으켰는지는 이 문단만으로 알 수 없습니다.",
].join("\n");
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

test("shared extension in a fresh browser profile", {timeout: 110000}, async t => {
  const context = await chromium.launchPersistentContext("", {
    channel: "chromium", headless: true, viewport: {width: 1100, height: 820},
    // Fail closed if a service worker request escapes Playwright's mock routes.
    args: ["--host-resolver-rules=MAP * ~NOTFOUND", "--no-proxy-server",
      "--disable-extensions-except=" + extension, "--load-extension=" + extension],
    ignoreDefaultArgs: ["--disable-extensions"],
  });
  t.after(() => context.close());
  const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
  const settings = context.pages()[0];
  await settings.goto("chrome-extension://" + new URL(worker.url()).host + "/options.html");
  const call = (type, props = {}) => settings.evaluate(({type, props}) =>
    chrome.runtime.sendMessage({type, ...props}), {type, props});
  const saved = await call("settings/get");
  assert.equal(saved.settings.summary.geminiModel, "gemini-flash-latest");
  const config = saved.settings;
  config.cacheEnabled = false;
  config.maxConcurrency = 1;
  config.currentProvider = config.summary.provider = "gemini";
  config.providerSettings.gemini.apiKey = "synthetic-test-only";
  config.providerSettings.openai.model = "gpt-6.2-sol";
  assert.equal((await call("settings/update", {settings: config})).ok, true);

  const vertex = {tokens: 0, urls: [], fail: false, rejected: false};
  let current;
  let explanationMode = "normal";
  const logs = [];
  const errors = [];
  const page = await context.newPage();
  page.setDefaultTimeout(7000);
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", msg => { if (msg.type() === "error") errors.push(msg.text()); });
  await context.route(/^https?:\/\//, async route => {
    const request = route.request();
    const url = request.url();
    if (url.startsWith(base) && request.resourceType() === "document") {
      return route.fulfill({contentType: "text/html;charset=utf-8", body: html(samples[current])});
    }
    if (url === "https://oauth2.googleapis.com/token") {
      vertex.tokens++;
      const body = new URLSearchParams(request.postData());
      if (!body.get("assertion") || body.has("private_key") || vertex.rejected) {
        return route.fulfill({status:400, body:"sensitive token endpoint error"});
      }
      return route.fulfill({json:{access_token:"test-vertex-token", expires_in:3600}});
    }
    if (url.startsWith("https://aiplatform.googleapis.com/")) {
      vertex.urls.push(url);
      if (vertex.fail || url.includes("key=") || request.headers().authorization !== "Bearer test-vertex-token") {
        return route.fulfill({status:401, body:"sensitive test-vertex-token"});
      }
      const payload = request.postDataJSON();
      const streaming = url.endsWith("?alt=sse");
      const text = payload.generationConfig.responseMimeType
        ? JSON.stringify({translation:streaming ? "센서 [[PL_KEEP_1]]의 값은 안정적이었다." : "테스트 번역", alignment:[]})
        : streaming ? explanation : summary;
      const result = JSON.stringify({candidates:[{content:{parts:[{text}]},finishReason:"STOP"}]});
      return route.fulfill({contentType:streaming ? "text/event-stream" : "application/json",
        body:streaming ? "data: " + result + "\n\n" : result});
    }
    const openai = url === "https://api.openai.com/v1/chat/completions";
    if (!openai && !url.startsWith("https://generativelanguage.googleapis.com/")) return route.fulfill({status: 204});
    const payload = request.postDataJSON();
    const stream = openai ? Boolean(payload.stream) : url.includes(":streamGenerateContent");
    const explain = stream && !payload.generationConfig?.responseMimeType;
    const prompt = openai ? payload.messages.at(-1).content : payload.contents[0].parts[0].text;
    const pieces = stream ? prompt.split(/<<<PARA_\d+>>>\n/).slice(1).map(s => s.trim()) : [];
    const count = logs.push({stream, prompt, pieces, explain, model: payload.model});
    if (explain && explanationMode === "error") return route.fulfill({status: 429, body: "Busy"});
    if (explain && explanationMode === "slow") await delay(800);
    if (openai) {
      if (request.headers().authorization !== "Bearer synthetic-other-test-only") {
        return route.fulfill({status:401, body:"Unexpected test credentials"});
      }
      if (!stream) {
        const content = payload.response_format ? JSON.stringify({translation:"연결 성공", alignment:[]}) : summary;
        return route.fulfill({json:{choices:[{message:{content},finish_reason:"stop"}]}});
      }
      const data = JSON.stringify({choices:[{delta:{content:explanation},finish_reason:"stop"}]});
      return route.fulfill({contentType:"text/event-stream",body:"data: " + data + "\n\ndata: [DONE]\n\n"}).catch(() => {});
    }
    const paragraphs = pieces.map((s, i) => {
      const id = "PARA_" + (i + 1);
      if (s === source.join(" ")) return {id, translation: full, alignment: [
        {original: source[0], translated: "월요일에 기준값을 측정했다."},
        {original: source[2], translated: "금요일에 연구를 마쳤다."},
      ]};
      if (s.includes("PL_KEEP_1")) return {id, translation: "센서 [[PL_KEEP_1]]의 값이 안정적이었다.", alignment: []};
      if (s.includes("Pressure")) return {id, translation: "측정값은 안정적이었고 압력도 일정했다.", alignment: [{original:s, translated:53}]};
      if (s.includes("Measurements continued")) return {id, translation: "같은 조건에서 계속 측정했다.", alignment: []};
      return {id, translation: "완료한 번역 " + i, alignment: []};
    });
    if (current === "article" && pieces.length > 1) {
      paragraphs.splice(1, 1);
      paragraphs.reverse();
    }
    if (current === "missing" && count < 3) paragraphs.pop();
    if (current === "pause" && count === 2) await delay(2000);
    const text = explain ? explanation + (explanationMode === "markup" ? '\n<img src=x onerror="alert(1)">' : "")
      : stream ? JSON.stringify({paragraphs}) : summary;
    const body = JSON.stringify({candidates:[{content:{parts:[{text}]},finishReason:"STOP"}],
      usageMetadata:{promptTokenCount:44,candidatesTokenCount:25}});
    await route.fulfill({contentType: stream ? "text/event-stream" : "application/json",
      body: stream ? "data: " + body + "\n\n" : body}).catch(() => {});
  });

  async function open(name) {
    current = name;
    explanationMode = "normal";
    logs.length = 0;
    await page.goto(base + name);
    await page.bringToFront();
  }
  const toggle = () => call("tabs/toggle-translate");
  const block = id => page.locator("#" + id + " + .paperlens-translation");
  const hud = page.locator("#paperlens-token-widget");
  const settled = count => page.waitForFunction(n =>
    document.querySelectorAll(".paperlens-translation:not(.paperlens-streaming,.paperlens-skeleton,.paperlens-error)").length === n, count);

  await t.test("saves provider keys once and routes independent feature selections after reload", async test => {
    const viewport = settings.viewportSize();
    test.after(async () => {
      await settings.setViewportSize(viewport);
      await call("settings/update", {settings:config});
    });
    await settings.reload();
    await settings.locator('#provider option[value="openai"]').waitFor({state:"attached", timeout:4000});
    assert.equal(await settings.locator("#legacy-summary-keys").isVisible(), false);
    assert.equal(await settings.locator('#api-providers input[type="password"]:visible').count(), 3);
    assert.equal(await settings.locator('#feature-models input[type="password"], #feature-models input[type="url"]').count(), 0);
    assert.equal(await settings.locator("#api-key-gemini-status").textContent(), "Saved");
    await settings.selectOption("#explanation-provider", "openai");
    await settings.locator("#explanation-key-help a").click();
    assert.equal(await settings.evaluate(() => document.activeElement.id), "api-key-openai");
    await settings.fill("#api-key-openai", "synthetic-other-test-only");
    assert.equal(await settings.locator("#api-key-openai-status").textContent(), "Edited");
    assert.equal(await settings.locator("#explanation-key-help").textContent(), "");
    await settings.selectOption("#explanation-model", "gpt-6-luna");
    await settings.selectOption("#summary-provider", "openai");
    await settings.selectOption("#summary-openai-model", "gpt-6.3-astra");
    await settings.selectOption("#provider", "openai");
    await settings.selectOption("#model", "gpt-6.1-terra");
    await settings.fill("#api-key-anthropic", "synthetic-inactive-test-only");
    assert.equal((await call("settings/get")).settings.providerSettings.openai.apiKey, undefined);
    await settings.click("#save-btn");
    await settings.waitForFunction(() => document.getElementById("api-key-openai-status").textContent === "Saved");
    await settings.reload();
    await settings.locator('#provider option[value="openai"]').waitFor({state:"attached", timeout:4000});
    const stored = (await call("settings/get")).settings;
    assert.equal(stored.providerSettings.openai.apiKey, "synthetic-other-test-only");
    assert.equal(stored.providerSettings.gemini.apiKey, "synthetic-test-only");
    assert.equal(stored.providerSettings.anthropic.apiKey, "synthetic-inactive-test-only");
    assert.equal(stored.summary.openaiApiKey, undefined);
    assert.equal(stored.summary.provider, "openai");
    assert.equal(stored.explanation.provider, "openai");
    assert.equal(stored.currentProvider, "openai");
    assert.equal(await settings.inputValue("#model"), "gpt-6.1-terra");
    assert.equal(await settings.inputValue("#explanation-model"), "gpt-6-luna");
    assert.equal(await settings.inputValue("#summary-openai-model"), "gpt-6.3-astra");
    assert.equal(await settings.locator("#api-key-openai").getAttribute("type"), "password");
    assert.equal(logs.length, 0);
    await settings.click("#test-connection-btn");
    await settings.waitForFunction(() => document.querySelector("#connection-status").textContent.includes("responded successfully"), null, {timeout:4000});
    assert.equal(logs.at(-1).model, "gpt-6.1-terra");
    const result = await call("summary/generate", {articleText: "The sensor was stable."});
    assert.equal(result.result?.summary, summary);
    assert.equal(logs.at(-1).model, "gpt-6.3-astra");
    await settings.setViewportSize({width:360, height:800});
    assert.equal(await settings.evaluate(() => document.documentElement.scrollWidth), 360);
    await settings.selectOption("#explanation-provider", "custom");
    assert.equal(await settings.locator("#custom-url").isVisible(), true);
    await settings.fill("#api-key-openai", "");
    assert.equal(await settings.locator("#api-key-openai-status").textContent(), "Will clear");
    assert.equal(await settings.locator("#summary-provider-help a").getAttribute("href"), "#api-key-openai");
    assert.equal(await settings.evaluate(() => document.documentElement.scrollWidth), 360);
    assert.equal(logs.length, 2);
  });

  await t.test("a removed summary provider requires an explicit replacement across reloads", async test => {
    test.after(async () => { await call("settings/update", {settings:config}); });
    const legacy = structuredClone(config);
    Object.assign(legacy.summary, {provider:"codex", codexModel:"old-model", autoGenerate:true});
    await settings.evaluate(saved => chrome.storage.local.set({paperlens_settings_v1:saved}), legacy);
    await settings.reload();
    await settings.locator('#summary-provider option[value=""]').waitFor({state:"attached",timeout:4000});
    assert.equal(await settings.locator('#summary-provider option[value="codex"], #summary-codex-model').count(), 0);
    assert.equal(await settings.inputValue("#summary-provider"), "");
    assert.equal(await settings.isChecked("#summary-auto-generate"), false);
    assert.equal(await settings.isDisabled("#summary-auto-generate"), true);
    assert.match(await settings.textContent("#summary-provider-help"), /Choose a provider/);
    const before = logs.length;
    const blocked = await call("summary/generate", {articleText:"Do not send this."});
    assert.equal(blocked.ok, false);
    assert.match(blocked.error, /Paper & Article Summary/);
    await settings.click("#save-btn");
    await settings.waitForFunction(async () => {
      const saved = (await chrome.storage.local.get("paperlens_settings_v1")).paperlens_settings_v1;
      return saved.summary.provider === null && !("codexModel" in saved.summary);
    }, null, {timeout:4000});
    await settings.reload();
    await settings.locator('#summary-provider option[value=""]').waitFor({state:"attached",timeout:4000});
    assert.equal(await settings.inputValue("#summary-provider"), "");
    await settings.selectOption("#summary-provider", "openai");
    assert.equal(await settings.isDisabled("#summary-auto-generate"), false);
    assert.equal(await settings.isChecked("#summary-auto-generate"), false);
    await settings.selectOption("#summary-openai-model", "gpt-6.3-astra");
    await settings.click("#save-btn");
    await settings.waitForFunction(async () =>
      (await chrome.storage.local.get("paperlens_settings_v1")).paperlens_settings_v1.summary.provider === "openai",
    null, {timeout:4000});
    assert.equal(logs.length, before);
    assert.equal((await call("settings/get")).settings.providerSettings.gemini.apiKey, "synthetic-test-only");
  });

  await t.test("keeps distinct old summary keys until explicitly cleared in API Providers", async test => {
    test.after(async () => { await call("settings/update", {settings:config}); });
    const existing = structuredClone(config);
    existing.summary.geminiApiKey = "synthetic-separate-only";
    existing.summary.provider = "gemini";
    assert.equal((await call("settings/update", {settings:existing})).ok, true);
    await settings.reload();
    await settings.locator("#summary-provider-help a").click({timeout:4000});
    assert.equal(await settings.locator("#legacy-summary-keys input:visible").count(), 1);
    assert.equal(await settings.evaluate(() => document.activeElement.id), "summary-gemini-api-key");
    await settings.fill("#summary-gemini-api-key", "");
    assert.equal(await settings.locator("#summary-provider-help").textContent(), "");
    await settings.click("#save-btn");
    await settings.locator("#legacy-summary-keys").waitFor({state:"hidden",timeout:4000});
    const stored = (await call("settings/get")).settings;
    assert.equal(stored.providerSettings.gemini.apiKey, "synthetic-test-only");
    assert.equal(stored.summary.geminiApiKey, undefined);
    assert.equal(stored.summary.provider, "gemini");
    await settings.reload();
    await settings.locator('#provider option[value="gemini"]').waitFor({state:"attached",timeout:4000});
    assert.equal(await settings.locator("#legacy-summary-keys").isVisible(), false);
  });

  await t.test("keeps exact text and original nodes, repairs missing IDs and protects editor drafts", async () => {
    await open("article");
    await page.evaluate(() => { window.original = document.querySelector("#a").firstChild; });
    assert.equal((await toggle()).ok, true);
    await settled(4);
    assert.equal(await block("a").textContent(), full);
    assert.equal(await block("b").textContent(), "측정값은 안정적이었고 압력도 일정했다.");
    assert.equal(await block("c").textContent(), "같은 조건에서 계속 측정했다.");
    assert.equal(await page.evaluate(() => document.querySelector("#a").firstChild === window.original), true);
    assert.equal(logs.length, 2);
    assert.equal(logs[1].pieces.length, 1);
    assert.match(logs[1].pieces[0], /stable\.\s+Pressure/);
    assert.doesNotMatch(logs.map(item => item.prompt).join(" "), /Protected paragraph|Category labels|Private/);
    assert.equal(await page.locator('[contenteditable] .paperlens-translation, [role=textbox] .paperlens-translation').count(), 0);
    assert.equal(await page.locator('#yes[data-paperlens-id]').count(), 1);
    assert.equal((await call("tabs/summarize-paper")).ok, true);
    await page.waitForSelector("#paperlens-paper-summary:not(.paperlens-summary-loading)");
    assert.equal(await page.locator("#paperlens-paper-summary:lang(ko) .paperlens-summary-coverage").count(), 1);
    assert.equal(await page.locator(".paperlens-translation:lang(ko)").count(), 4);
    assert.match(logs.at(-1).prompt, /42 percent/);
    assert.doesNotMatch(logs.at(-1).prompt, /Category labels|Private/);
    await page.locator("#draft").evaluate(el => { el.textContent = "Private live edits should stay on this device."; });
    await delay(600);
    assert.equal(logs.length, 3);
    assert.equal(await hud.locator("progress").getAttribute("max"), "1");
    assert.equal(await hud.locator('[data-mode=bilingual]').getAttribute("aria-pressed"), "true");
    await hud.locator(".next-sentence").press("Enter");
    assert.equal(await block("a").locator(".paperlens-highlight-pinned").count(), 1);
    await page.keyboard.press("Escape");
    assert.equal(await block("a").locator(".paperlens-highlight-pinned").count(), 0);
    await page.locator("#a").click({position:{x:12, y:10}});
    assert.equal(await block("a").locator(".paperlens-highlight-pinned").count(), 1);
    await page.keyboard.press("Escape");
    await page.setViewportSize({width:320, height:720});
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.setViewportSize({width:1100, height:820});
    if (process.env.PAPERLENS_PREVIEW) await page.screenshot({path: process.env.PAPERLENS_PREVIEW});
  });

  const explainButton = target => target.getByRole("button", {name: "문단 해설", exact: true});
  const heading = target => target.getByRole("heading", {name: "문단의 흐름"});
  const panel = target => target.getByRole("group", {name: "문단 해설"});

  await t.test("Vertex JSON imports and signs locally for all features and never falls back on OAuth errors", async test => {
    const legacy = structuredClone(config);
    legacy.providerSettings.vertex.apiKey = "old-express-key";
    legacy.summary.vertexApiKey = "old-summary-key";
    test.after(async () => {
      const {settings:current} = await call("settings/get");
      await call("settings/update", {settings:config,previousVertexAccountId:current.providerSettings.vertex.vertexAccount?.id});
    });
    await call("settings/update", {settings:legacy});
    await settings.reload();
    await settings.locator('#provider option[value="vertex"]').waitFor({state:"attached",timeout:4000});
    const pem = generateKeyPairSync("rsa", {modulusLength:2048}).privateKey.export({type:"pkcs8",format:"pem"});
    const fixture = (project = "research-demo") => ({
      name:"account.json", mimeType:"application/json", buffer:Buffer.from(JSON.stringify({
        type:"service_account", project_id:project, client_email:"reader@" + project + ".iam.gserviceaccount.com",
        private_key:pem, token_uri:"https://oauth2.googleapis.com/token",
      })),
    });
    const status = async value => settings.waitForFunction(
      expected => document.getElementById("vertex-json-status").textContent === expected, value, {timeout:5000});
    const keys = () => settings.evaluate(async () => {
      const db = await new Promise(resolve => {
        const request = indexedDB.open("paperlens-vertex");
        request.onsuccess = () => resolve(request.result);
      });
      try {
        const rows = await new Promise(resolve => {
          const request = db.transaction("accounts").objectStore("accounts").getAll();
          request.onsuccess = () => resolve(request.result);
        });
        return rows.map(row => [row.projectId, row.key.extractable, row.key.usages.join(), "private_key" in row]);
      } finally {
        db.close();
      }
    });
    await status("Legacy key");
    assert.equal(await settings.locator("#api-key-vertex").isVisible(), false);
    const choose = settings.waitForEvent("filechooser", {timeout:4000});
    await settings.click("#vertex-choose-json");
    await (await choose).setFiles(fixture());
    await status("Ready");
    for (const id of ["provider", "explanation-provider", "summary-provider"]) await settings.selectOption("#" + id, "vertex");
    await settings.selectOption("#model", "gemini-4-neon");
    await settings.selectOption("#explanation-model", "gemini-helium");
    await settings.selectOption("#summary-vertex-model", "gemini-4-carbon");
    assert.equal(await settings.locator("#summary-provider-help").textContent(), "");
    assert.equal((await call("settings/get")).settings.providerSettings.vertex.vertexAccount, undefined);
    // Native permission dialogs are unavailable headlessly. Test both responses
    // without granting any browser permission or contacting a live service.
    await settings.evaluate(() => {
      chrome.permissions.request = (permission, respond) => {
        window.requestedOrigins = permission.origins;
        respond(Boolean(window.acceptOAuth));
      };
    });
    await settings.click("#save-btn");
    await settings.waitForFunction(() => document.getElementById("toast").textContent.includes("Permission denied"), null, {timeout:4000});
    assert.deepEqual(await settings.evaluate(() => window.requestedOrigins), ["https://oauth2.googleapis.com/*"]);
    assert.equal((await call("settings/get")).settings.providerSettings.vertex.vertexAccount, undefined);
    await status("Ready");
    await settings.evaluate(() => { window.acceptOAuth = true; });
    await settings.click("#save-btn");
    await status("Saved");
    assert.equal(vertex.tokens, 0);
    const saved = (await call("settings/get")).settings;
    const ref = saved.providerSettings.vertex.vertexAccount;
    assert.deepEqual(Object.keys(ref).sort(), ["id","projectId"]);
    assert.equal(ref.projectId, "research-demo");
    assert.equal(saved.providerSettings.vertex.apiKey, "old-express-key");
    assert.equal(saved.summary.vertexApiKey, "old-summary-key");
    assert.deepEqual(await keys(), [["research-demo",false,"sign",false]]);
    await settings.reload();
    await status("Saved");
    await settings.setViewportSize({width:360,height:760});
    assert.equal(await settings.evaluate(() => document.documentElement.scrollWidth), 360);
    await settings.setViewportSize({width:1100,height:960});
    if (process.env.PAPERLENS_VERTEX_PREVIEW) {
      await settings.evaluate(() => scrollTo(0,0));
      await settings.screenshot({path:process.env.PAPERLENS_VERTEX_PREVIEW});
    }
    await settings.setViewportSize({width:1100,height:820});
    await settings.click("#test-connection-btn");
    await settings.waitForFunction(() => document.querySelector("#connection-status").textContent.includes("responded successfully"), null, {timeout:4000});
    await open("literal");
    await toggle();
    await settled(1);
    const target = page.locator(".paperlens-translation");
    await explainButton(target).click();
    await heading(target).waitFor();
    assert.match(await target.textContent(), /LabTerm/);
    assert.equal((await call("summary/generate", {articleText:"Test paragraph."})).result?.summary, summary);
    const prefix = "https://aiplatform.googleapis.com/v1/projects/research-demo/locations/global/publishers/google/models/";
    assert.deepEqual(vertex.urls, [
      prefix + "gemini-4-neon:generateContent", prefix + "gemini-4-neon:streamGenerateContent?alt=sse",
      prefix + "gemini-helium:streamGenerateContent?alt=sse", prefix + "gemini-4-carbon:generateContent",
    ]);
    assert.equal(vertex.tokens, 1);
    const storage = await settings.evaluate(async () => JSON.stringify(await chrome.storage.local.get(null)));
    assert.doesNotMatch(storage, /BEGIN PRIVATE|private_key|gserviceaccount|test-vertex-token|assertion/);
    vertex.fail = true;
    const denied = await call("summary/generate", {articleText:"Test paragraph."});
    assert.match(denied.error, /401/);
    assert.doesNotMatch(denied.error, /test-vertex-token|sensitive/);
    vertex.fail = false;
    vertex.rejected = true;
    const rejected = await call("summary/generate", {articleText:"Test paragraph."});
    assert.match(rejected.error, /authentication failed/);
    assert.doesNotMatch(rejected.error, /sensitive/);
    assert.equal(vertex.tokens, 2);
    assert.equal(vertex.urls.length, 5);
    vertex.rejected = false;
    await settings.setInputFiles("#vertex-json", {name:"bad.json",mimeType:"application/json",buffer:Buffer.from("secret-bad-data")});
    await settings.locator("#vertex-json-error").waitFor({timeout:4000});
    assert.doesNotMatch(await settings.locator("#vertex-json-error").textContent(), /secret-bad-data/);
    await status("Saved");
    await settings.evaluate(() => { chrome.permissions.request = (_, respond) => respond(true); });
    await settings.setInputFiles("#vertex-json", fixture("another-project"));
    await status("Ready");
    await settings.click("#save-btn");
    await status("Saved");
    assert.deepEqual(await keys(), [["another-project",false,"sign",false]]);
    const stale = await call("settings/update", {settings:saved,previousVertexAccountId:ref.id});
    assert.equal(stale.ok, false);
    assert.match(stale.error, /another window/);
    await settings.click("#vertex-remove-json");
    await status("Will clear");
    await settings.click("#save-btn");
    await status("Legacy key");
    assert.deepEqual(await keys(), []);
    const restored = (await call("settings/get")).settings;
    assert.equal(restored.providerSettings.vertex.vertexAccount, undefined);
    assert.equal(restored.providerSettings.vertex.apiKey, "old-express-key");
    assert.equal(restored.summary.vertexApiKey, "old-summary-key");
  });

  await t.test("explains a paragraph on trusted activation only, with scoped context and independent highlighting", async () => {
    await open("article");
    await toggle();
    await settled(4);
    const a = block("a"), b = block("b");
    const button = explainButton(a);
    await button.evaluate(el => el.click());
    assert.equal(await button.getAttribute("aria-expanded"), "false");
    assert.match(await button.getAttribute("title"), /Gemini Flash Latest/);
    assert.equal(logs.length, 2);
    await button.press("Enter");
    await heading(a).waitFor();
    assert.equal(await a.textContent(), full);
    assert.equal(await a.locator("strong").textContent(), "baseline");
    assert.equal(await a.getByRole("heading").count(), 3);
    assert.equal(logs.length, 3);
    assert.deepEqual(JSON.parse(logs[2].prompt), {paragraph:source.join(" ")});
    assert.equal(await panel(b).count(), 0);
    await page.mouse.move(970, 725);
    if (process.env.PAPERLENS_EXPLANATION_PREVIEW) {
      const second = await b.boundingBox();
      await page.screenshot({path:process.env.PAPERLENS_EXPLANATION_PREVIEW,
        clip:{x:0,y:0,width:second.x * 2 + second.width,height:second.y + second.height + 20}});
    }
    await a.locator(".paperlens-sentence").first().click();
    await button.click();
    assert.equal(await button.getAttribute("aria-expanded"), "false");
    assert.equal(await a.locator(".paperlens-highlight-pinned").count(), 1);
    await button.click();
    await heading(a).waitFor();
    assert.equal(logs.length, 3);
    await page.keyboard.press("Escape");
    await page.setViewportSize({width:320,height:720});
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.setViewportSize({width:1100,height:820});
    explanationMode = "markup";
    await explainButton(b).click();
    await heading(b).waitFor();
    const request = JSON.parse(logs.at(-1).prompt);
    assert.equal(request.previous, source.join(" "));
    assert.match(request.paragraph, /stable\.\s+Pressure/);
    assert.doesNotMatch(logs.at(-1).prompt, /42%|LabTerm|Private|Category labels|같은 조건/);
    assert.match(await panel(b).textContent(), /<img/);
    assert.equal(await b.locator("img").count(), 0);
    await call("tabs/summarize-paper");
    await page.waitForSelector("#paperlens-paper-summary:not(.paperlens-summary-loading)");
    assert.equal(logs.length, 5);
    assert.doesNotMatch(logs.at(-1).prompt, /문단의 흐름|이해의 열쇠|출발점|alert\(1\)/);
    await page.locator("#a").evaluate(el => {el.textContent = "The baseline was measured again after repairs.";});
    await heading(b).waitFor({state:"detached"});
    await settled(4);
    assert.equal(await b.textContent(), "측정값은 안정적이었고 압력도 일정했다.");
    assert.equal(logs.filter(item => item.explain).length, 2);
  });

  await t.test("uses only masked context within the same section and cancels or retries explicitly", async () => {
    await open("scope");
    await toggle();
    await settled(3);
    const first = block("before"), after = block("after"), other = block("other");
    await explainButton(after).click();
    await heading(after).waitFor();
    assert.equal(await after.locator(".paperlens-explanation").count(), 1);
    assert.match(JSON.parse(logs.at(-1).prompt).previous, /\[비공개 부분\]/);
    explanationMode = "error";
    await explainButton(other).click();
    const retry = other.getByRole("button", {name:"다시 시도"});
    await retry.waitFor();
    assert.match(await panel(other).textContent(), /요청 한도/);
    assert.equal(JSON.parse(logs.at(-1).prompt).previous, undefined);
    const previousCount = logs.length;
    await explainButton(other).click();
    await explainButton(other).click();
    await retry.waitFor();
    assert.equal(logs.length, previousCount);
    explanationMode = "normal";
    await retry.click();
    await heading(other).waitFor();
    assert.equal(logs.length, previousCount + 1);
    explanationMode = "slow";
    await explainButton(first).click();
    const cancel = first.getByRole("button", {name:"생성 중단"});
    await cancel.waitFor();
    for (let i=0; i<40 && logs.length < previousCount + 2; i++) await delay(10);
    assert.equal(logs.length, previousCount + 2);
    await cancel.click();
    await delay(900);
    assert.equal(await explainButton(first).getAttribute("aria-expanded"), "false");
    assert.match(JSON.parse(logs.at(-1).prompt).paragraph, /\[비공개 부분\]/);
    assert.doesNotMatch(logs.map(item => item.prompt).join(" "), /LabTerm/);
    assert.equal(await first.locator(".heading").count(), 0);
    assert.match(await first.textContent(), /LabTerm/);
  });

  await t.test("does not send context from an adjacent section without a heading", async () => {
    await open("unheaded");
    await toggle();
    await settled(2);
    const target = block("new-section");
    await explainButton(target).click();
    await heading(target).waitFor();
    assert.deepEqual(JSON.parse(logs.at(-1).prompt), {paragraph: "The second sample was heated in a sealed chamber."});
  });

  await t.test("changes only the explanation model on an open tab and preserves the translation cache", async test => {
    test.after(async () => {
      config.cacheEnabled = false;
      await call("settings/update", {settings:config});
    });
    config.cacheEnabled = true;
    await call("settings/update", {settings:config});
    await open("literal");
    await toggle();
    await settled(1);
    const target = page.locator(".paperlens-translation");
    await explainButton(target).click();
    await heading(target).waitFor();
    await settings.reload();
    await settings.locator('#explanation-provider option[value="openai"]').waitFor({state:"attached",timeout:4000});
    await settings.selectOption("#explanation-provider", "openai");
    await settings.selectOption("#explanation-model", "gpt-6-luna");
    await settings.fill("#api-key-openai", "synthetic-other-test-only");
    await settings.locator("#save-btn").click();
    await page.locator('.paperlens-explanation button[title*="GPT-6 Luna"]').waitFor();
    assert.equal(await heading(target).count(), 0);
    assert.equal(logs.length, 2);
    const persisted = (await call("settings/get")).settings;
    assert.equal(persisted.currentProvider, "gemini");
    assert.equal(persisted.providerSettings.gemini.apiKey, "synthetic-test-only");
    assert.equal(persisted.providerSettings.openai.apiKey, "synthetic-other-test-only");
    assert.equal(persisted.providerSettings.openai.model, "gpt-6.2-sol");
    assert.equal(persisted.explanation.models.openai, "gpt-6-luna");
    if (process.env.PAPERLENS_SETTINGS_PREVIEW) {
      const viewport = settings.viewportSize();
      await settings.reload();
      await settings.locator('#provider option[value="openai"]').waitFor({state:"attached",timeout:4000});
      await settings.setViewportSize({width:1100, height:1000});
      await settings.evaluate(() => scrollTo(0,0));
      await settings.screenshot({path:process.env.PAPERLENS_SETTINGS_PREVIEW});
      await settings.setViewportSize(viewport);
    }
    await explainButton(target).click();
    await heading(target).waitFor();
    assert.equal(logs.at(-1).model, "gpt-6-luna");
    assert.equal(logs.length, 3);
    await open("literal");
    await toggle();
    await settled(1);
    assert.equal(logs.length, 0);
    assert.equal(await explainButton(target).getAttribute("aria-expanded"), "false");
    await explainButton(target).click();
    await heading(target).waitFor();
    assert.equal(logs.length, 1);
    assert.equal(logs[0].model, "gpt-6-luna");
    assert.doesNotMatch(logs[0].prompt, /LabTerm/);
  });

  await t.test("restores protected inline text without sending it", async () => {
    await open("literal");
    await toggle();
    await settled(1);
    assert.doesNotMatch(logs[0].prompt, /LabTerm/);
    assert.match(await page.locator(".paperlens-translation").textContent(), /LabTerm/);
  });

  await t.test("reports a persistent gap and retries just that paragraph on demand", async () => {
    await open("missing");
    await toggle();
    const retry = block("second").locator(".paperlens-retry-btn");
    await retry.waitFor();
    assert.equal((await call("tabs/page-status")).status.failed, 1);
    assert.equal(await block("first").textContent(), "완료한 번역 0");
    assert.equal(logs.length, 2);
    await retry.click();
    await settled(2);
    assert.equal(logs.length, 3);
    assert.deepEqual(logs[2].pieces, [logs[0].pieces[1]]);
    assert.equal((await call("tabs/page-status")).status.failed, 0);
  });

  await t.test("fails closed if only peripheral content remains", async () => {
    await open("blocked");
    await toggle();
    await call("tabs/summarize-paper");
    await page.waitForSelector(".paperlens-summary-error");
    assert.match(await page.locator(".paperlens-summary-body").textContent(), /본문을 확인하지 못했습니다/);
    assert.equal(logs.length, 0);
  });

  await t.test("stays stopped after a DOM mutation until explicitly resumed", async () => {
    await open("pause");
    await toggle();
    for (let i = 0; i < 80 && logs.length < 2; i++) await delay(50);
    assert.equal(logs.length, 2);
    await hud.locator(".stop-btn").click();
    await page.locator("main").evaluate(el => el.classList.add("reading"));
    await delay(750);
    assert.equal(logs.length, 2);
    assert.equal(await page.locator(".paperlens-translation").count(), 3);
    assert.equal((await call("tabs/page-status")).status.stopped, true);
    await hud.locator(".resume-btn").click();
    await settled(12);
    assert.equal((await call("tabs/page-status")).status.stopped, false);
  });
  await t.test("evicts before the real storage limit and preserves settings", async () => {
    const hash = i => String(i).padStart(64, "0");
    for (let i = 0; i < 11; i++) {
      const written = await call("cache/put", {entry:{hash:hash(i),timestamp:1,size:0,
        paragraphs:[{translation:"a".repeat(1010000),alignment:[]}]}});
      assert.equal(written.ok, true, written.error);
    }
    assert.equal((await call("cache/get", {hash: hash(0)})).entry, null);
    assert.ok((await call("cache/get", {hash: hash(10)})).entry);
    assert.equal((await call("settings/get")).settings.maxConcurrency, 1);
  });
  assert.deepEqual(errors, []);
});
