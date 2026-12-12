import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { chromium } from "playwright";

const {version} = JSON.parse(readFileSync("manifest.json", "utf8"));
const extension = resolve("release", "paperlens-" + version);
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
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

test("shared extension in a fresh browser profile", {timeout: 110000}, async t => {
  const context = await chromium.launchPersistentContext("", {
    channel: "chromium", headless: true, viewport: {width: 1100, height: 820},
    args: ["--disable-extensions-except=" + extension, "--load-extension=" + extension],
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
  assert.equal((await call("settings/update", {settings: config})).ok, true);

  let current;
  const logs = [];
  const errors = [];
  const page = await context.newPage();
  page.setDefaultTimeout(7000);
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", msg => { if (msg.type() === "error") errors.push(msg.text()); });
  await context.route("**/*", async route => {
    const request = route.request();
    const url = request.url();
    if (url.startsWith(base) && request.resourceType() === "document") {
      return route.fulfill({contentType: "text/html;charset=utf-8", body: html(samples[current])});
    }
    if (!url.startsWith("https://generativelanguage.googleapis.com/")) return route.fulfill({status: 204});
    const stream = url.includes(":streamGenerateContent");
    const prompt = request.postDataJSON().contents[0].parts[0].text;
    const pieces = stream ? prompt.split(/<<<PARA_\d+>>>\n/).slice(1).map(s => s.trim()) : [];
    const count = logs.push({stream, prompt, pieces});
    const paragraphs = pieces.map((s, i) => {
      const id = "PARA_" + (i + 1);
      if (s === source.join(" ")) return {id, translation: full, alignment: [
        {original: source[0], translated: "월요일에 기준값을 측정했다."},
        {original: source[2], translated: "금요일에 연구를 마쳤다."},
      ]};
      if (s.includes("PL_KEEP_1")) return {id, translation: "센서 [[PL_KEEP_1]]의 값이 안정적이었다.", alignment: []};
      if (s.includes("Pressure")) return {id, translation: "압력이 일정했다.", alignment: [{original:s, translated:53}]};
      if (s.includes("Measurements continued")) return {id, translation: "같은 조건에서 계속 측정했다.", alignment: []};
      return {id, translation: "완료한 번역 " + i, alignment: []};
    });
    if (current === "article" && pieces.length > 1) {
      paragraphs.splice(1, 1);
      paragraphs.reverse();
    }
    if (current === "missing" && count < 3) paragraphs.pop();
    if (current === "pause" && count === 2) await delay(2000);
    const text = stream ? JSON.stringify({paragraphs}) : summary;
    const body = JSON.stringify({candidates:[{content:{parts:[{text}]},finishReason:"STOP"}],
      usageMetadata:{promptTokenCount:44,candidatesTokenCount:25}});
    await route.fulfill({contentType: stream ? "text/event-stream" : "application/json",
      body: stream ? "data: " + body + "\n\n" : body}).catch(() => {});
  });

  async function open(name) {
    current = name;
    logs.length = 0;
    await page.goto(base + name);
    await page.bringToFront();
  }
  const toggle = () => call("tabs/toggle-translate");
  const block = id => page.locator("#" + id + " + .paperlens-translation");
  const hud = page.locator("#paperlens-token-widget");
  const settled = count => page.waitForFunction(n =>
    document.querySelectorAll(".paperlens-translation:not(.paperlens-streaming,.paperlens-skeleton,.paperlens-error)").length === n, count);

  await t.test("keeps exact text and original nodes, repairs missing IDs and protects editor drafts", async () => {
    await open("article");
    await page.evaluate(() => { window.original = document.querySelector("#a").firstChild; });
    assert.equal((await toggle()).ok, true);
    await settled(4);
    assert.equal(await block("a").textContent(), full);
    assert.equal(await block("b").textContent(), "압력이 일정했다.");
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
