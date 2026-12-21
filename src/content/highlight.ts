import type { SentenceAlignment } from "../shared/types";
import { EDITOR_SELECTOR } from "./content-policy";
import { isSourceHidden } from "./text-extraction";

const SENTENCE_CLASS = "paperlens-sentence";
const HIGHLIGHT_CLASS = "paperlens-highlight";
const PINNED_CLASS = "paperlens-highlight-pinned";
const ranges = new Map<string, Map<string, Range[]>>();

const SKIP_WRAP_SUBTREE_SELECTOR = [
  EDITOR_SELECTOR,
  ".paperlens-translation",
  ".paperlens-summary",
  "[data-paperlens-ui]",
  "script", "style", "template", "noscript", "svg", "canvas",
  "button", "input", "select", "textarea",
].join(",");

// Math elements remain part of sentence text for alignment offsets,
// but their internal DOM nodes are never mutated or wrapped.
const ATOMIC_UNWRAPPABLE_SELECTOR =
  "math, mjx-container, .MathJax, .katex, [role='math']";

// ---------------------------------------------------------------------------
// Safe text-node collection (skips PaperLens UI, hidden nodes, controls, math)
// ---------------------------------------------------------------------------

interface IndexedTextNode {
  node: Text;
  start: number;
  end: number;
}

function collectHighlightableTextNodes(root: HTMLElement): {
  nodes: IndexedTextNode[];
  fullText: string;
} {
  const hiddenCache = new WeakMap<Element, boolean>();
  const nodes: IndexedTextNode[] = [];
  const parts: string[] = [];
  let offset = 0;

  const stack: Array<{ node: Node; atomic: boolean }> = [...root.childNodes]
    .reverse()
    .map((node) => ({ node, atomic: false }));

  while (stack.length > 0) {
    const { node: current, atomic } = stack.pop()!;
    if (current.nodeType === 3) {
      const textNode = current as Text;
      const value = textNode.data;
      if (value.length > 0) {
        if (!atomic) {
          nodes.push({ node: textNode, start: offset, end: offset + value.length });
        }
        parts.push(value);
        offset += value.length;
      }
      continue;
    }
    if (current.nodeType !== 1) continue;
    const element = current as Element;
    if (element.matches(SKIP_WRAP_SUBTREE_SELECTOR) || isSourceHidden(element, hiddenCache)) {
      continue;
    }
    if (element.tagName === "BR") {
      parts.push("\n");
      offset++;
    }
    const childAtomic = atomic || element.matches(ATOMIC_UNWRAPPABLE_SELECTOR);
    for (let index = element.childNodes.length - 1; index >= 0; index -= 1) {
      stack.push({ node: element.childNodes[index], atomic: childAtomic });
    }
  }

  return { nodes, fullText: parts.join("") };
}

interface TextSliceOp {
  node: Text;
  localStart: number;
  localEnd: number;
  idx: number;
  className: string;
}

// Wrap text-node slices in-place without detaching or splitting surrounding
// publisher elements (<a>, <sup>, <em>, interactive widgets, math formulas).
function applyTextSliceWraps(
  indexedNodes: readonly IndexedTextNode[],
  spans: ReadonlyArray<{ idx: number; start: number; end: number; className: string }>,
): void {
  const opsByNode = new Map<Text, TextSliceOp[]>();

  for (const span of spans) {
    for (const entry of indexedNodes) {
      if (entry.end <= span.start) continue;
      if (entry.start >= span.end) break;

      const localStart = Math.max(0, span.start - entry.start);
      const localEnd = Math.min(entry.node.data.length, span.end - entry.start);
      if (localEnd <= localStart) continue;

      let ops = opsByNode.get(entry.node);
      if (!ops) {
        ops = [];
        opsByNode.set(entry.node, ops);
      }
      ops.push({
        node: entry.node,
        localStart,
        localEnd,
        idx: span.idx,
        className: span.className,
      });
    }
  }

  for (const [textNode, ops] of opsByNode) {
    const parent = textNode.parentNode;
    if (!parent) continue;

    ops.sort((a, b) => a.localStart - b.localStart);
    const data = textNode.data;
    const fragment = document.createDocumentFragment();
    let cursor = 0;

    for (const op of ops) {
      if (op.localStart < cursor) continue;
      if (op.localStart > cursor) {
        fragment.appendChild(document.createTextNode(data.slice(cursor, op.localStart)));
      }
      const wrapper = document.createElement("span");
      wrapper.className = op.className;
      wrapper.setAttribute("data-sentence-idx", String(op.idx));
      wrapper.textContent = data.slice(op.localStart, op.localEnd);
      fragment.appendChild(wrapper);
      cursor = op.localEnd;
    }

    if (cursor < data.length) {
      fragment.appendChild(document.createTextNode(data.slice(cursor)));
    }

    parent.replaceChild(fragment, textNode);
  }
}

// ---------------------------------------------------------------------------
// Fuzzy text matching
// ---------------------------------------------------------------------------

function normalizeWS(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

// Build mapping from normalized-char-index to original-char-index for a string.
// Handles non-breaking spaces (\u00A0) and other Unicode whitespace that
// normalizeWS collapses into regular ASCII space.
function buildNormMap(str: string): { norm: string; toOrig: number[] } {
  const norm = normalizeWS(str);
  const toOrig: number[] = [];
  let oi = 0;
  for (let ni = 0; ni < norm.length; ni++) {
    const nc = norm[ni];
    while (oi < str.length) {
      const oc = str[oi];
      if (oc === nc || (nc === " " && /\s/.test(oc))) break;
      oi++;
    }
    toOrig[ni] = oi;
    oi++;
  }
  toOrig[norm.length] = oi;
  return { norm, toOrig };
}

// Find `needle` within `haystack` starting from `searchFrom`, tolerating whitespace.
// Returns [startIndex, endIndex] in the ORIGINAL haystack, or null.
function findSentenceInText(
  haystack: string,
  needle: string,
  searchFrom: number,
): [number, number] | null {
  const normNeedle = normalizeWS(needle);
  if (!normNeedle) return null;

  const slice = haystack.slice(searchFrom);
  const { norm: normSlice, toOrig } = buildNormMap(slice);

  let normIdx = normSlice.indexOf(normNeedle);
  if (normIdx === -1) {
    normIdx = normSlice.toLowerCase().indexOf(normNeedle.toLowerCase());
  }
  if (normIdx === -1) return null;
  const endIdx = Math.min(normIdx + normNeedle.length, normSlice.length);
  return [searchFrom + toOrig[normIdx], searchFrom + toOrig[endIdx]];
}

function canHighlight(): boolean {
  return typeof CSS !== "undefined" && !!CSS.highlights && typeof Highlight !== "undefined" &&
    typeof document.createRange === "function";
}

function showOriginal(pair: string, idx: string, name: string): void {
  if (!canHighlight()) return;
  const list = ranges.get(pair)?.get(idx);
  if (list?.length) CSS.highlights.set(name, new Highlight(...list));
}

export function wrapSentences(
  originalEl: HTMLElement,
  translationEl: HTMLElement,
  alignment: SentenceAlignment[],
  fullTranslation = translationEl.textContent ?? "",
): void {
  translationEl.textContent = fullTranslation;
  if (!alignment.length) return;
  const {nodes, fullText} = collectHighlightableTextNodes(originalEl);
  const pair = originalEl.getAttribute("data-paperlens-id") ?? "pair-" + Math.random().toString(36).slice(2);
  const spans: Array<{idx: number; start: number; end: number; className: string}> = [];
  const fragment = document.createDocumentFragment();
  let from = 0;
  let to = 0;
  for (const [idx, item] of alignment.entries()) {
    if (typeof item?.original !== "string" || typeof item.translated !== "string") continue;
    const original = findSentenceInText(fullText, item.original, from);
    const translated = findSentenceInText(fullTranslation, item.translated, to);
    if (!original || !translated) continue;
    // Never reconstruct the paragraph from the model's optional alignment.
    // Keep every unmatched prefix, gap, punctuation mark and suffix verbatim.
    fragment.append(document.createTextNode(fullTranslation.slice(to, translated[0])));
    const span = document.createElement("span");
    span.className = SENTENCE_CLASS;
    span.setAttribute("data-sentence-idx", String(idx));
    span.textContent = fullTranslation.slice(translated[0], translated[1]);
    fragment.append(span);
    spans.push({idx, start: original[0], end: original[1], className: SENTENCE_CLASS});
    from = original[1];
    to = translated[1];
  }
  if (!spans.length) return;
  fragment.append(document.createTextNode(fullTranslation.slice(to)));
  translationEl.replaceChildren(fragment);
  originalEl.setAttribute("data-paperlens-pair", pair);
  translationEl.setAttribute("data-paperlens-pair", pair);
  if (!canHighlight()) {
    applyTextSliceWraps(nodes, spans);
    return;
  }
  const indexed = new Map<string, Range[]>();
  for (const {idx, start, end} of spans) {
    const pieces: Range[] = [];
    for (const part of nodes) {
      if (part.start >= end) break;
      if (part.end <= start) continue;
      const range = document.createRange();
      range.setStart(part.node, Math.max(0, start - part.start));
      range.setEnd(part.node, Math.min(end, part.end) - part.start);
      pieces.push(range);
    }
    indexed.set(String(idx), pieces);
  }
  ranges.set(pair, indexed);
}

// ---------------------------------------------------------------------------
// Document-level cross-highlight delegation (installed once)
// ---------------------------------------------------------------------------

let delegationInstalled = false;

export function enableCrossHighlight(): void {
  if (delegationInstalled) return;
  delegationInstalled = true;

  document.addEventListener("mouseover", onMouseOver, true);
  if (canHighlight()) document.addEventListener("mousemove", onMouseOver, true);
  document.addEventListener("mouseout", onMouseOut, true);
  document.addEventListener("click", onDocumentClick, true);
  document.addEventListener("keydown", onKeyDown, true);
}

function getSentenceSpan(e: Event): HTMLElement | null {
  const el = e.target as HTMLElement;
  if (!el?.closest || el.closest("[data-paperlens-ui='explanation']")) return null;
  const span = el.closest<HTMLElement>("." + SENTENCE_CLASS);
  if (span || !canHighlight() || !(e instanceof MouseEvent)) return span;
  const pairId = el.closest("[data-paperlens-pair]")?.getAttribute("data-paperlens-pair");
  const indexed = pairId && ranges.get(pairId);
  if (!indexed || !pairId) return null;
  const caret = document.caretPositionFromPoint?.(e.clientX, e.clientY);
  const fallback = caret ? null : document.caretRangeFromPoint?.(e.clientX, e.clientY);
  const node = caret?.offsetNode ?? fallback?.startContainer;
  const offset = caret?.offset ?? fallback?.startOffset;
  if (!node || offset === undefined) return null;
  for (const [idx, pieces] of indexed) {
    if (pieces.some(range => range.isPointInRange(node, offset) &&
        [...range.getClientRects()].some(r => e.clientX >= r.left && e.clientX <= r.right &&
          e.clientY >= r.top && e.clientY <= r.bottom))) {
      return document.querySelector<HTMLElement>('.paperlens-translation[data-paperlens-pair="' +
        CSS.escape(pairId) + '"] [data-sentence-idx="' + idx + '"]');
    }
  }
  return null;
}

let activePairId: string | null = null;
let activeIdx: string | null = null;
let pinnedPairId: string | null = null;
let pinnedIdx: string | null = null;

function querySentencePair(pairId: string, idx: string): NodeListOf<Element> {
  return document.querySelectorAll(
    `[data-paperlens-pair="${CSS.escape(pairId)}"] [data-sentence-idx="${CSS.escape(idx)}"]`,
  );
}

function onMouseOver(e: Event): void {
  const span = getSentenceSpan(e);
  if (!span) { clearActive(); return; }

  const idx = span.getAttribute("data-sentence-idx");
  if (idx === null) return;

  const pairEl = span.closest("[data-paperlens-pair]");
  if (!pairEl) return;
  const pairId = pairEl.getAttribute("data-paperlens-pair")!;

  if (activePairId === pairId && activeIdx === idx) return;

  if (activePairId !== null) {
    clearActive();
  }

  activePairId = pairId;
  activeIdx = idx;
  showOriginal(pairId, idx, HIGHLIGHT_CLASS);

  querySentencePair(pairId, idx).forEach((el) => el.classList.add(HIGHLIGHT_CLASS));
}

function onMouseOut(e: Event): void {
  const span = getSentenceSpan(e);
  if (!span) { clearActive(); return; }

  const me = e as MouseEvent;
  const related = me.relatedTarget as Node | null;
  if (related && span.contains(related)) return;

  if (related) {
    const relatedSpan = (related as HTMLElement).closest?.(`.${SENTENCE_CLASS}`);
    if (relatedSpan) {
      const relIdx = relatedSpan.getAttribute("data-sentence-idx");
      const relPair = relatedSpan.closest("[data-paperlens-pair]")?.getAttribute("data-paperlens-pair");
      if (relIdx === activeIdx && relPair === activePairId) return;
    }
  }

  clearActive();
}

function onDocumentClick(e: Event): void {
  const target = e.target as HTMLElement | null;
  if (!target?.closest) return;

  // Never intercept interactive publisher controls like citation links or buttons.
  if (target.closest("a, button, input, select, textarea, #paperlens-token-widget, [data-paperlens-ui='explanation']")) return;

  // Keep current pin intact while the user clicks a text selection rather than toggling.
  const selectionText = typeof window !== "undefined" ? window.getSelection?.()?.toString()?.trim() : "";
  if (selectionText) return;

  const span = getSentenceSpan(e);
  if (!span) {
    clearPinned();
    return;
  }

  const idx = span.getAttribute("data-sentence-idx");
  const pairId = span.closest("[data-paperlens-pair]")?.getAttribute("data-paperlens-pair");
  if (idx === null || !pairId) return;

  if (pinnedPairId === pairId && pinnedIdx === idx) {
    clearPinned();
    return;
  }

  pinSentence(pairId, idx);
}

export function navigateSentence(step: -1 | 1): string {
  const sentences = [...document.querySelectorAll<HTMLElement>(
    ".paperlens-translation:not(.paperlens-hidden) .paperlens-sentence[data-sentence-idx]")];
  if (!sentences.length) return "연결된 문장이 없습니다.";
  const current = sentences.findIndex(node => node.classList.contains(PINNED_CLASS));
  const index = current < 0 ? (step === 1 ? 0 : sentences.length - 1)
    : (current + step + sentences.length) % sentences.length;
  const sentence = sentences[index];
  const pair = sentence.closest("[data-paperlens-pair]")?.getAttribute("data-paperlens-pair");
  if (pair) pinSentence(pair, sentence.getAttribute("data-sentence-idx")!);
  sentence.scrollIntoView?.({block: "center", behavior: "instant"});
  return (index + 1) + " / " + sentences.length + " 문장";
}

function pinSentence(pairId: string, idx: string): void {
  clearPinned();
  showOriginal(pairId, idx, PINNED_CLASS);
  pinnedPairId = pairId;
  pinnedIdx = idx;
  querySentencePair(pairId, idx).forEach((el) => el.classList.add(PINNED_CLASS));
}

function onKeyDown(e: Event): void {
  const ke = e as KeyboardEvent;
  if (ke.key === "Escape" && pinnedPairId !== null) {
    clearPinned();
  }
}

function clearActive(): void {
  if (activePairId === null || activeIdx === null) return;

  querySentencePair(activePairId, activeIdx).forEach((el) => el.classList.remove(HIGHLIGHT_CLASS));

  if (canHighlight()) CSS.highlights.delete(HIGHLIGHT_CLASS);
  activePairId = null;
  activeIdx = null;
}

function clearPinned(): void {
  if (pinnedPairId === null || pinnedIdx === null) return;

  querySentencePair(pinnedPairId, pinnedIdx).forEach((el) => el.classList.remove(PINNED_CLASS));

  if (canHighlight()) CSS.highlights.delete(PINNED_CLASS);
  pinnedPairId = null;
  pinnedIdx = null;
}

// ---------------------------------------------------------------------------
// Cleanup
// ---------------------------------------------------------------------------

export function clearAllHighlights(): void {
  clearHighlightsWithin(document);
}

function elementsWithin(root: ParentNode, selector: string): Element[] {
  const elements = Array.from(root.querySelectorAll(selector));
  if (root instanceof Element && root.matches(selector)) {
    elements.unshift(root);
  }
  return elements;
}

function clearHighlightsWithin(root: ParentNode): void {
  clearActive();
  clearPinned();
  elementsWithin(root, `.${HIGHLIGHT_CLASS}, .${PINNED_CLASS}`).forEach((el) => {
    el.classList.remove(HIGHLIGHT_CLASS, PINNED_CLASS);
  });
}

export function unwrapSentenceSpansWithin(root: ParentNode): void {
  clearHighlightsWithin(root);
  elementsWithin(root, `.${SENTENCE_CLASS}`).forEach((span) => {
    const parent = span.parentNode;
    if (!parent) return;
    while (span.firstChild) {
      parent.insertBefore(span.firstChild, span);
    }
    parent.removeChild(span);
    parent.normalize();
  });
  elementsWithin(root, "[data-paperlens-pair]").forEach((el) => {
    ranges.delete(el.getAttribute("data-paperlens-pair")!);
    el.removeAttribute("data-paperlens-pair");
  });
}

export function unwrapSentenceSpans(): void {
  ranges.clear();
  unwrapSentenceSpansWithin(document);
}
