import type { StreamMessage, StreamRequest } from "../shared/stream-protocol";
import { addUsage } from "./token-widget";

export interface ParagraphExplanation {
  dispose(): void;
  cancel(): void;
}

// A shared stylesheet keeps per-paragraph controls independent of publisher CSS.
const css = `
  :host { display: inline !important; color: inherit !important; font: inherit !important; letter-spacing: normal; }
  [hidden] { display: none !important }
  button {
    font: 600 12px/1.55 var(--pl-font-family, "Malgun Gothic", system-ui, sans-serif);
    cursor: pointer; border: 0; color: #12613f; background: transparent;
    display: inline-flex; align-items: center; vertical-align: middle;
    min-height: 26px; gap: 5px; padding: 3px 7px; border-radius: 5px;
  }
  .toggle { margin-inline-start: 5px; white-space: nowrap; background: #21845612; }
  button:hover, button[aria-expanded=true] { background: #20815423; }
  button:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
  .toggle::after {
    content: ""; width: 5px; height: 5px; border: solid currentColor;
    border-width: 0 1.5px 1.5px 0; margin: -2px 2px 0 3px; transform: rotate(45deg);
  }
  .toggle[aria-expanded=true]::after { transform: rotate(225deg); margin-top: 3px; }
  .note {
    display: block; padding: 12px 2px 5px; margin-top: 9px;
    border-top: 1px solid #23814c45; font-size: .96em; line-height: 1.75;
    word-break: keep-all; overflow-wrap: anywhere; text-align: left; user-select: text;
  }
  .body, .line, .status { display: block; }
  .body { white-space: pre-line; }
  .line + .line { margin-top: .32em; }
  .heading { font-size: .96em; font-weight: 700; color: #12613f; }
  .line + .heading { margin-top: .95em; }
  .status { font-size: 13px; }
  .body:not(:empty) + .status { margin-top: 10px; }
  .error { color: #ab331e; }
  .actions { display: flex; align-items: center; flex-wrap: wrap; margin-top: 8px; gap: 6px; }
  .actions button { background: #21845612; }
  .actions button:hover { text-decoration: underline; }
  .hint { font-size: 12px; opacity: .78; margin-inline-end: auto; }
  @media (prefers-color-scheme: dark) {
    button,.heading { color: inherit; }
    button,.toggle,.actions button { background: #45ad7b26; }
    .error { color: inherit; }
  }
  @media (forced-colors: active) { button { border: 1px solid ButtonText; } }
  @media print { button, .actions { display: none; } }
`;

let sharedSheet: CSSStyleSheet | undefined;

function styleControls(root: ShadowRoot): void {
  if ("adoptedStyleSheets" in root && typeof CSSStyleSheet !== "undefined") {
    if (!sharedSheet) {
      sharedSheet = new CSSStyleSheet();
      sharedSheet.replaceSync(css);
    }
    root.adoptedStyleSheets = [sharedSheet];
  } else {
    const style = document.createElement("style");
    style.textContent = css;
    root.append(style);
  }
}

function span(className: string, text = ""): HTMLSpanElement {
  const el = document.createElement("span");
  el.className = className;
  el.textContent = text;
  return el;
}

// Accept headings and plain text only. Never interpret markup or URLs from a model.
function renderText(body: HTMLElement, text: string): void {
  const fragment = document.createDocumentFragment();
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const heading = /^#{1,4}\s+(.+)$/.exec(line);
    const row = span(heading ? "line heading" : "line");
    if (heading) {
      row.setAttribute("role", "heading");
      row.setAttribute("aria-level", "4");
    }
    const value = heading?.[1] ?? line;
    for (const [i, part] of value.split(/\*\*([^*]+)\*\*/g).entries()) {
      if (i % 2 === 0) row.append(part);
      else {
        const strong = document.createElement("strong");
        strong.textContent = part;
        row.append(strong);
      }
    }
    fragment.append(row);
  }
  body.replaceChildren(fragment);
}

interface Options {
  block: HTMLElement;
  label: string;
  request: Extract<StreamRequest, {type: "stream/explain"}>;
  isCurrent: () => boolean;
}

export function attachExplanation({block, label, request, isCurrent}: Options): ParagraphExplanation {
  const host = span("paperlens-explanation");
  host.dataset.paperlensUi = "explanation";
  const root = host.attachShadow({mode: "open"});
  styleControls(root);
  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "toggle";
  toggle.textContent = "문단 해설";
  toggle.setAttribute("aria-controls", "explanation");
  const scope = request.previous ? "이 문단의 원문과 같은 절의 앞 문단 일부를" : "이 문단의 원문을";
  const notice = `${label}에 ${scope} 보냅니다. API 요금이 발생할 수 있습니다.`;
  toggle.title = notice;
  toggle.setAttribute("aria-description", notice);
  const panel = span("note");
  panel.id = "explanation";
  panel.setAttribute("role", "group");
  panel.setAttribute("aria-label", "문단 해설");
  const body = span("body");
  const status = span("status");
  status.setAttribute("role", "status");
  const actions = span("actions");
  const hint = span("hint", `${label} · AI 해설은 원문과 함께 확인하세요`);
  const action = document.createElement("button");
  action.type = "button";
  actions.append(hint, action);
  panel.append(body, status, actions);
  root.append(toggle, panel);
  block.append(host);

  let active: chrome.runtime.Port | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let complete = false;
  let disposed = false;

  function expand(open: boolean): void {
    panel.hidden = !open;
    toggle.setAttribute("aria-expanded", String(open));
  }
  expand(false);

  function disconnect(): void {
    const port = active;
    active = undefined;
    clearTimeout(timer);
    try { port?.disconnect(); } catch { /* Already disconnected. */ }
  }

  function cancel(): void {
    if (!active) return;
    disconnect();
    body.replaceChildren();
    status.textContent = "";
    expand(false);
  }

  function fail(reason: string): void {
    disconnect();
    body.replaceChildren();
    status.className = "status error";
    status.textContent = reason;
    action.textContent = "다시 시도";
    action.hidden = false;
  }

  function start(): void {
    if (disposed || active || complete || !host.isConnected || host.parentElement !== block) return;
    expand(true);
    if (!isCurrent()) {
      fail("원문이 변경됐습니다. 새로 번역된 문단에서 다시 시도하세요.");
      return;
    }
    status.className = "status";
    status.textContent = "문단을 풀어 쓰고 있습니다…";
    action.textContent = "생성 중단";
    action.hidden = false;
    try {
      const port = chrome.runtime.connect({name: "paperlens-stream"});
      active = port;
      timer = setTimeout(() => fail("응답 시간이 초과됐습니다."), 90_000);
      port.onDisconnect.addListener(() => {
        if (port === active) fail("연결이 끊겼습니다. 확장 프로그램과 페이지를 확인하세요.");
      });
      port.onMessage.addListener((message: StreamMessage) => {
        if (active !== port) return;
        if (!host.isConnected || host.parentElement !== block) return cancel();
        if (message.type === "stream-chunk") {
          body.append(message.delta);
          return;
        }
        if (!isCurrent()) {
          fail("원문이 변경됐습니다. 새로 번역된 문단에서 다시 시도하세요.");
          return;
        }
        if (message.type === "stream-error") {
          const error = message.error;
          fail(/settings changed/i.test(error) ? "설정이 변경됐습니다. 페이지를 새로고침하세요."
            : /401|403|API key/i.test(error) ? `해설 설정에서 ${label}의 API 키와 권한을 확인하세요.`
            : /Custom provider (model|URL)/i.test(error) ? "설정에서 해설 모델과 Custom API URL을 확인하세요."
            : /429/.test(error) ? "요청 한도에 도달했습니다. 잠시 뒤 다시 시도하세요."
            : "해설을 불러오지 못했습니다. 번역은 그대로 유지됩니다.");
          return;
        }
        if (message.type !== "stream-explanation-done" || !message.fullText?.trim()) {
          fail("해설 응답이 비어 있습니다.");
          return;
        }
        disconnect();
        complete = true;
        renderText(body, message.fullText);
        status.textContent = "";
        if (root.activeElement === action) toggle.focus({preventScroll: true});
        action.hidden = true;
        toggle.title = "문단 해설 펼치기 또는 접기";
        toggle.removeAttribute("aria-description");
        addUsage(message.usage);
      });
      port.postMessage(request);
    } catch {
      fail("확장 프로그램에 연결할 수 없습니다. 페이지를 새로고침하세요.");
    }
  }

  toggle.addEventListener("click", event => {
    event.stopPropagation();
    if (!event.isTrusted || disposed) return;
    if (active) cancel();
    else if (!panel.hidden) expand(false);
    else if (complete || status.classList.contains("error")) {
      expand(true);
      if (!isCurrent()) {
        complete = false;
        fail("원문이 변경됐습니다. 새로 번역된 문단에서 다시 시도하세요.");
      }
    } else start();
  });
  action.addEventListener("click", event => {
    event.stopPropagation();
    if (!event.isTrusted || disposed) return;
    toggle.focus({preventScroll: true});
    if (active) cancel();
    else start();
  });

  return {
    cancel,
    dispose() {
      disposed = true;
      disconnect();
      host.remove();
    },
  };
}
