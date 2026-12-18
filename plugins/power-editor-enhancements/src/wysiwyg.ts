// True WYSIWYG editing on top of Power Editor's hidden formatting.
//
// Power Editor hides markdown's formatting characters even at the cursor,
// but every key still acted on the characters underneath. Here one rule
// covers every edit, whatever made it (a key, a phone keyboard, cut, paste):
//
//   Only text you can see is edited. Formatting is a property of that text.
//
// - The cursor is never inside hidden markup or a line's prefix ("## ",
//   "- [ ] ", "> "), however it got there.
// - A deletion removes visible characters only. Markup goes when the text it
//   formats is gone, and stays, whole, while any of it is left.
// - Backspace at the start of a list item or quote removes its bullet,
//   checkbox or quote bar (a nested item moves out a level). At the start of
//   a heading it pulls the heading up: an empty line above is removed, text
//   above is joined.
// - Enter never cuts through markup: it breaks outside it, or splits the
//   formatting in two.
// - HTML tags around text (<mark>, <u>, <span style>, ...) stay hidden and
//   their text is edited in place, like bold.

import { editorLivePreviewField, finishRenderMath, renderMath } from "obsidian";
import { syntaxTree } from "@codemirror/language";
import { Annotation, ChangeSet, EditorSelection, EditorState, Extension, findClusterBreak, Line, Prec, Range, Transaction } from "@codemirror/state";
import { Decoration, DecorationSet, EditorView, keymap, ViewPlugin, ViewUpdate, WidgetType } from "@codemirror/view";
import { atomAround, canonical, LineModel, modelLine, Part, prepareEnter, repairDelete, runAt, Tok } from "./wysiwyg-model";

/** Only where Power Editor hides the markup: Live Preview with its
 *  WYSIWYG marks on. */
function active(state: EditorState): boolean {
  return document.body.hasClass("ped-wys") && state.field(editorLivePreviewField, false) === true;
}

const models = new WeakMap<EditorState, Map<number, LineModel>>();

function lineModel(state: EditorState, line: Line): LineModel {
  let cache = models.get(state);
  if (!cache) models.set(state, (cache = new Map()));
  let m = cache.get(line.number);
  if (m) return m;
  const toks: Tok[] = [];
  syntaxTree(state).iterate({
    from: line.from,
    to: line.to,
    enter: (n) => {
      if (n.node.firstChild || n.from >= line.to || n.to <= line.from || n.from === n.to) return;
      toks.push({ from: n.from, to: n.to, cls: n.name.split("_"), text: state.sliceDoc(n.from, n.to) });
    },
  });
  toks.sort((a, b) => a.from - b.from);
  m = modelLine(toks, line.from, line.to);
  cache.set(line.number, m);
  return m;
}

function clusterBefore(line: Line, p: number): number {
  return line.from + findClusterBreak(line.text, p - line.from, false);
}
function clusterAfter(line: Line, p: number): number {
  return line.from + findClusterBreak(line.text, p - line.from, true);
}

/* ---------------- where the cursor may stand ---------------- */

/** The open or close markup of an element that p is strictly inside. */
function partAround(m: LineModel, p: number): { part: Part; closing: boolean } | null {
  for (const e of m.els) {
    if (e.open.from < p && p < e.open.to) return { part: e.open, closing: false };
    if (e.close.from < p && p < e.close.to) return { part: e.close, closing: true };
  }
  return null;
}

/** Where a cursor that a move or click put at head should really stand. */
function settle(state: EditorState, head: number, old: number, pointer: boolean, depth = 0): number {
  const line = state.doc.lineAt(head);
  const m = lineModel(state, line);
  if (m.prefix && head < m.start) {
    // in the line's prefix: on to the text, or, moving left, back a line
    if (!pointer && depth < 2 && head < old && old <= m.start && old >= line.from && line.number > 1) return settle(state, line.from - 1, old, false, depth + 1);
    head = m.start;
  }
  const atom = atomAround(m, head);
  if (atom) {
    // an object is passed in one step; a formula opens for editing on a click
    if (old > atom.from && old < atom.to) return head;
    if (pointer) return atom.kind === "math" ? head : head - atom.from < atom.to - head ? atom.from : atom.to;
    if (old === atom.from) head = atom.to;
    else if (old === atom.to) head = atom.from;
    else head = head - atom.from < atom.to - head ? atom.from : atom.to;
  }
  const run = runAt(m, head);
  if (!run) return head;
  // a click belongs to the text before it, like a move to the right: typing
  // there continues that text's formatting (but not a link)
  const bias: -1 | 1 = !pointer && head < old ? 1 : -1;
  const at = canonical(m, run, bias);
  // a move that only crossed hidden markup moves on by one visible character
  if (!pointer && depth < 2 && at === old && head !== old && old >= run.from && old <= run.to) {
    if (head < old) {
      if (run.from > m.start) return settle(state, clusterBefore(line, run.from), old, false, depth + 1);
      return line.number > 1 ? settle(state, line.from - 1, old, false, depth + 1) : at;
    }
    if (run.to < line.to) return settle(state, clusterAfter(line, run.to), old, false, depth + 1);
    return line.number < state.doc.lines ? settle(state, line.to + 1, old, false, depth + 1) : at;
  }
  return at;
}

const settleSelection = EditorState.transactionFilter.of((tr) => {
  if (tr.docChanged || !tr.selection) return tr;
  const pointer = tr.isUserEvent("select.pointer");
  if (!pointer && !tr.isUserEvent("select")) return tr;
  const state = tr.startState;
  if (!active(state)) return tr;
  const before = state.selection;
  let changed = false;
  const ranges = tr.selection.ranges.map((r, i) => {
    const old = (before.ranges[i] ?? before.main).head;
    if (!r.empty && state.doc.lineAt(r.head).from === r.head) return r; // whole-line selections keep their edge
    const head = settle(state, r.head, old, pointer);
    if (head === r.head) return r;
    changed = true;
    return r.empty ? EditorSelection.cursor(head) : EditorSelection.range(r.anchor, head);
  });
  if (!changed) return tr;
  return [tr, { selection: EditorSelection.create(ranges, tr.selection.mainIndex), sequential: true }];
});

const settled = Annotation.define<boolean>();

/** The catch-all: whatever put the cursor inside markup or a prefix (a
 *  command, another plugin, an edit), it is moved out. */
const keepOut = EditorView.updateListener.of((u) => {
  if (!(u.selectionSet || u.docChanged) || u.view.composing) return;
  if (u.transactions.some((t) => t.annotation(settled))) return;
  const state = u.state;
  const sel = state.selection;
  if (sel.ranges.length !== 1 || !sel.main.empty || !active(state)) return;
  const p = sel.main.head;
  const line = state.doc.lineAt(p);
  const m = lineModel(state, line);
  let q = p;
  if (m.prefix && p < m.start) q = m.start;
  else {
    const a = partAround(m, p);
    const run = a && runAt(m, p);
    if (a && run) q = canonical(m, run, a.closing ? -1 : 1);
  }
  if (q === p) return;
  const view = u.view;
  // not inside the update that is running
  Promise.resolve().then(() => {
    if (view.state !== state) return;
    view.dispatch({ selection: { anchor: q }, annotations: settled.of(true) });
  });
});

/* ---------------- Enter ---------------- */

function onlyCursor(state: EditorState): number | null {
  const sel = state.selection;
  return sel.ranges.length === 1 && sel.main.empty ? sel.main.head : null;
}

/** Enter: move out of hidden markup, or split the formatting, then let
 *  Obsidian's own Enter (list continuation and so on) run. */
function enter(view: EditorView): boolean {
  const state = view.state;
  const p = onlyCursor(state);
  if (p === null || !active(state)) return false;
  const line = state.doc.lineAt(p);
  const m = lineModel(state, line);
  // before a heading's text: open a line above it, the heading stays
  if (m.prefix?.heading && p <= m.start && m.start < line.to) {
    view.dispatch({ changes: { from: line.from, insert: "\n" }, selection: { anchor: m.start + 1 }, scrollIntoView: true, userEvent: "input" });
    return true;
  }
  const prep = prepareEnter(m, p, (a, b) => state.sliceDoc(a, b)) ?? { cursor: p };
  if (!prep.change && prep.cursor === p) return false;
  // no "select" event: the cursor is placed on purpose
  view.dispatch(prep.change ? { changes: prep.change, selection: { anchor: prep.cursor }, userEvent: "input" } : { selection: { anchor: prep.cursor }, annotations: settled.of(true) });
  return false;
}

/* ---------------- deleting ---------------- */

interface Plan {
  pieces: Part[];
  cursor: number; // in the old document
}

/** Backspace at the start of a line's text. */
function blockBackspace(state: EditorState, line: Line, m: LineModel): Plan | null {
  const px = m.prefix;
  if (px?.list) {
    const ind = px.indent;
    if (ind && ind.to > ind.from) {
      // a nested item moves out one level
      const text = state.sliceDoc(ind.from, ind.to);
      const n = text.endsWith("\t") ? 1 : Math.min(text.length, text.length % 4 === 0 ? 4 : 2);
      return { pieces: [{ from: ind.to - n, to: ind.to }], cursor: m.start };
    }
    return { pieces: [{ from: px.list.from, to: px.to }], cursor: px.list.from };
  }
  if (px && !px.heading && px.quotes.length) {
    const q = px.quotes[px.quotes.length - 1];
    return { pieces: [{ from: q.from, to: px.to }], cursor: q.from };
  }
  if (line.number === 1) return px ? { pieces: [{ from: px.from, to: px.to }], cursor: px.from } : null;
  const prev = state.doc.line(line.number - 1);
  // a heading with an empty line above keeps its place in the outline
  if (px && !prev.text.trim()) return { pieces: [{ from: prev.from, to: line.from }], cursor: m.start };
  return { pieces: [{ from: prev.to, to: m.start }], cursor: prev.to };
}

/** What really goes when [from, to) is deleted. dir: -1 Backspace, 1 Delete,
 *  0 a selection. null = leave the edit as it is. */
function planDelete(state: EditorState, from: number, to: number, dir: -1 | 0 | 1, inserting: boolean): Plan | null {
  const doc = state.doc;
  let l1 = doc.lineAt(from);
  let l2 = doc.lineAt(to);
  let m1 = lineModel(state, l1);
  let cursor = from;

  // an object goes whole, unless its source is being edited
  const head0 = state.selection.main.head;
  const m2a = l1.number === l2.number ? m1 : lineModel(state, l2);
  for (const a of m1.atoms) if (a.from < from && from < a.to && (to > a.to || !(head0 > a.from && head0 < a.to))) from = a.from;
  for (const a of m2a.atoms) if (a.from < to && to < a.to && (from < a.from || !(head0 > a.from && head0 < a.to))) to = a.to;
  for (const a of m1.atoms) if (dir && a.from <= from && to <= a.to && !(head0 > a.from && head0 < a.to)) {
    from = a.from;
    to = a.to;
    cursor = from;
  }

  if (l1.number === l2.number && !inserting) {
    const hiddenOnly = (a: number, b: number) => m1.runs.some((r) => r.from <= a && b <= r.to);
    if (dir && m1.prefix && to <= m1.start) {
      // only a piece of the prefix: Backspace at the start of the text
      if (dir > 0 || to !== m1.start) return null;
      return blockBackspace(state, l1, m1);
    }
    if (dir && hiddenOnly(from, to)) {
      // only hidden markup: the key is meant for the visible character beyond it
      const run = m1.runs.find((r) => r.from <= from && to <= r.to)!;
      if (dir < 0) {
        if (run.from <= m1.start) {
          const plan = blockBackspace(state, l1, m1);
          if (!plan) return { pieces: [], cursor: state.selection.main.head };
          if (plan.pieces.length !== 1 || plan.pieces[0].to !== m1.start || plan.pieces[0].from >= l1.from) return plan;
          // a join with the line above: handled as one below
          from = plan.pieces[0].from;
          to = plan.pieces[0].to;
        } else {
          to = run.from;
          from = clusterBefore(l1, run.from);
        }
        cursor = from;
      } else {
        if (run.to >= l1.to) {
          if (l1.number === doc.lines) return { pieces: [], cursor: state.selection.main.head };
          from = l1.to;
          to = l1.to + 1;
        } else {
          from = run.to;
          to = clusterAfter(l1, run.to);
        }
        cursor = state.selection.main.head;
      }
      l1 = doc.lineAt(from);
      l2 = doc.lineAt(to);
      m1 = lineModel(state, l1);
    }
  }

  if (l1.number !== l2.number) {
    // lines are joined: the text of the last one joins the first and takes
    // its kind, unless the first is an empty plain line, which just goes
    const m2 = lineModel(state, l2);
    if (m2.prefix && to <= m2.start) {
      const firstGoes = !m1.prefix && from === l1.from;
      if (firstGoes) to = l2.from;
      else to = m2.start;
    }
  } else if (m1.prefix && from < m1.start && to > m1.start) {
    // the line keeps its kind when its first characters are deleted
    from = m1.start;
    cursor = Math.max(cursor, from);
  }
  if (to <= from) return { pieces: [], cursor };

  const ms: LineModel[] = [];
  for (let n = l1.number; n <= l2.number; n++) ms.push(n === l1.number ? m1 : lineModel(state, doc.line(n)));
  const pieces = repairDelete(ms, from, to, inserting) ?? [{ from, to }];
  if (!inserting && pieces.length === 1 && pieces[0].from === from && pieces[0].to === to) {
    // what the deletion brings together becomes one again: "[a](u)" next to
    // "[b](u)" is "[ab](u)", as it was before Enter split it
    const mEnd = ms[ms.length - 1];
    const same = (a: Part, b: Part) => state.sliceDoc(a.from, a.to) === state.sliceDoc(b.from, b.to);
    for (;;) {
      const a = m1.els.find((e) => e.close.to === pieces[0].from && e.split);
      const b = a && mEnd.els.find((e) => e.open.from === pieces[0].to && e.kind === a.kind && same(e.open, a.open) && same(e.close, a.close));
      if (!a || !b) break;
      pieces[0] = { from: a.close.from, to: b.open.to };
    }
  }
  if (pieces.length && dir <= 0) cursor = pieces[0].from;
  if (dir < 0) {
    // Backspace from after a link stays after it
    const head = state.selection.main.head;
    const gone = (x: Part) => pieces.some((pc) => pc.from <= x.from && x.to <= pc.to);
    for (let e; (e = m1.els.find((e) => (e.kind === "link" || e.kind === "wikilink") && (e.close.from === cursor || pieces.some((pc) => pc.from === cursor && pc.to === e.close.from)) && e.close.to <= head && !gone(e.close))); ) cursor = e.close.to;
  }
  return { pieces, cursor };
}

const EDITS = ["delete", "input.type", "input.paste", "input.drop", "input"];

/** Every deletion, and every selection typed or pasted over, goes through
 *  planDelete. */
const visibleEdits = EditorState.transactionFilter.of((tr) => {
  if (!tr.docChanged || tr.annotation(settled) || !EDITS.some((e) => tr.isUserEvent(e))) return tr;
  const state = tr.startState;
  if (!active(state)) return tr;
  const changes: { from: number; to: number; insert: string }[] = [];
  tr.changes.iterChanges((fromA, toA, _fromB, _toB, ins) => changes.push({ from: fromA, to: toA, insert: ins.toString() }));
  if (changes.length !== 1) return tr;
  let { from, to, insert } = changes[0];
  // some commands replace text with itself plus more (Enter in a list
  // rewrites the line's last character): only what really goes counts
  const old = state.sliceDoc(from, to);
  let pre = 0;
  while (pre < old.length && pre < insert.length && old[pre] === insert[pre]) pre++;
  let suf = 0;
  while (suf < old.length - pre && suf < insert.length - pre && old[old.length - 1 - suf] === insert[insert.length - 1 - suf]) suf++;
  from += pre;
  to -= suf;
  insert = insert.slice(pre, insert.length - suf);
  if (to <= from) return tr;
  if (insert.includes("\n") && /^[ \t]+$/.test(state.sliceDoc(from, to))) {
    // Enter drops the spaces after the cursor. As in any editor, the line
    // breaks where the cursor is and the spaces start the new line.
    return {
      changes: { from, insert },
      selection: { anchor: from + insert.length },
      scrollIntoView: true,
      annotations: [settled.of(true), Transaction.userEvent.of(tr.annotation(Transaction.userEvent) ?? "input")],
    };
  }
  const head = state.selection.main.head;
  const dir: -1 | 0 | 1 = !state.selection.main.empty || insert ? 0 : tr.isUserEvent("delete.forward") ? 1 : tr.isUserEvent("delete.backward") || head >= to ? -1 : 1;
  const plan = planDelete(state, from, to, dir, insert.length > 0);
  if (!plan) return tr;
  const { pieces } = plan;
  if (!insert && pieces.length === 1 && pieces[0].from === changes[0].from && pieces[0].to === changes[0].to) return tr;
  const at = insert ? (pieces.length ? pieces[0].from : from) : plan.cursor;
  const specs: { from: number; to?: number; insert?: string }[] = pieces.map((pc) => ({ from: pc.from, to: pc.to }));
  if (insert) specs.push({ from: at, insert });
  const cs = ChangeSet.of(specs, state.doc.length);
  return {
    changes: cs,
    selection: { anchor: insert ? at + insert.length : cs.mapPos(at, -1) }, // nothing goes before an insertion
    scrollIntoView: true,
    annotations: [settled.of(true), Transaction.userEvent.of(tr.annotation(Transaction.userEvent) ?? "delete")],
  };
});

/* ---------------- HTML tags ---------------- */

const hide = Decoration.mark({ class: "pee-hidden" });
const ATTRS = /\b(style|class|color|title)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;

/** Hides the tags of <mark>text</mark> and the like and gives the text the
 *  tag's look, so it is edited in place. Obsidian draws such HTML itself
 *  while the cursor is elsewhere; this takes over where it shows source. */
const htmlTags = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = this.build(view);
    }
    update(u: ViewUpdate) {
      if (u.docChanged || u.viewportChanged || syntaxTree(u.state) !== syntaxTree(u.startState)) this.decorations = this.build(u.view);
    }
    build(view: EditorView): DecorationSet {
      const state = view.state;
      const out: Range<Decoration>[] = [];
      if (!active(state)) return Decoration.none;
      for (const v of view.visibleRanges) {
        for (let pos = v.from; pos <= v.to; ) {
          const line = state.doc.lineAt(pos);
          pos = line.to + 1;
          if (!line.text.includes("</")) continue;
          for (const e of lineModel(state, line).els) {
            if (e.kind !== "html" || !e.tag) continue;
            out.push(hide.range(e.open.from, e.open.to), hide.range(e.close.from, e.close.to));
            if (e.close.from <= e.open.to) continue;
            const attributes: Record<string, string> = {};
            const src = state.sliceDoc(e.open.from, e.open.to);
            ATTRS.lastIndex = 0;
            for (let a; (a = ATTRS.exec(src)); ) attributes[a[1].toLowerCase()] = a[2] ?? a[3] ?? "";
            out.push(Decoration.mark({ tagName: e.tag, attributes }).range(e.open.to, e.close.from));
          }
        }
      }
      return Decoration.set(out, true);
    }
  },
  { decorations: (v) => v.decorations }
);

/** A click on HTML that Obsidian has drawn puts the cursor at the letter
 *  clicked (Obsidian itself puts it at the end of the tag). */
function htmlMouseDown(e: MouseEvent, view: EditorView): boolean {
  if (e.button !== 0 || e.shiftKey || e.altKey || e.metaKey || e.ctrlKey || e.detail > 1 || !active(view.state)) return false;
  const box = e.target instanceof Element ? e.target.closest(".cm-html-embed") : null;
  if (!(box instanceof HTMLElement) || !view.contentDOM.contains(box)) return false;
  if (e.target instanceof Element && e.target.closest("a, button, input, img, audio, video, iframe")) return false;
  const doc = box.ownerDocument;
  const caret = doc.caretRangeFromPoint?.(e.clientX, e.clientY);
  if (!caret || !box.contains(caret.startContainer)) return false;
  const before = doc.createRange();
  before.selectNodeContents(box);
  before.setEnd(caret.startContainer, caret.startOffset);
  let left = before.toString().length;
  // walk the source from the tag's start, counting only text outside tags
  const state = view.state;
  let pos = view.posAtDOM(box);
  const line = state.doc.lineAt(pos);
  const text = line.text;
  let i = pos - line.from;
  for (;;) {
    while (text[i] === "<") {
      const close = text.indexOf(">", i);
      if (close < 0) return false;
      i = close + 1;
    }
    if (left <= 0 || i >= text.length) break;
    i++;
    left--;
  }
  pos = line.from + i;
  // after the last letter: before the closing tag, where typing continues it
  while (pos > line.from && text[pos - line.from - 1] === ">" && left <= 0 && text.lastIndexOf("</", pos - line.from) === text.lastIndexOf("<", pos - line.from - 1)) {
    pos = line.from + text.lastIndexOf("<", pos - line.from - 1);
  }
  e.preventDefault();
  view.focus();
  view.dispatch({ selection: { anchor: pos }, annotations: settled.of(true), scrollIntoView: true });
  return true;
}

/** Listens in the capture phase: Obsidian's own handler on the drawn HTML
 *  selects its whole source, so the next key would replace all of it. */
const htmlClicks = ViewPlugin.fromClass(
  class {
    private down = (e: MouseEvent) => {
      if (htmlMouseDown(e, this.view)) e.stopPropagation();
    };
    private click = (e: MouseEvent) => {
      if (e.target instanceof Element && e.target.closest(".cm-html-embed") && !e.target.closest("a, button, input, img, audio, video, iframe") && active(this.view.state)) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    constructor(readonly view: EditorView) {
      view.dom.addEventListener("mousedown", this.down, true);
      view.dom.addEventListener("click", this.click, true);
    }
    destroy() {
      this.view.dom.removeEventListener("mousedown", this.down, true);
      this.view.dom.removeEventListener("click", this.click, true);
    }
  }
);

/* ---------------- formulas ---------------- */

class MathWidget extends WidgetType {
  constructor(readonly src: string) {
    super();
  }
  eq(o: MathWidget) {
    return o.src === this.src;
  }
  toDOM() {
    const el = createSpan({ cls: "math math-inline is-loaded pee-math" });
    try {
      el.appendChild(renderMath(this.src, false));
      void finishRenderMath();
    } catch {
      el.setText(this.src);
    }
    return el;
  }
  ignoreEvent() {
    return false;
  }
}

/** Obsidian shows a formula's source as soon as the cursor touches it. With
 *  the cursor beside it, not in it, this keeps the formula drawn. */
const mathBeside = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = this.build(view);
    }
    update(u: ViewUpdate) {
      if (u.docChanged || u.selectionSet || syntaxTree(u.state) !== syntaxTree(u.startState)) this.decorations = this.build(u.view);
    }
    build(view: EditorView): DecorationSet {
      const state = view.state;
      const sel = state.selection;
      if (sel.ranges.length !== 1 || !sel.main.empty || !active(state)) return Decoration.none;
      const p = sel.main.head;
      const line = state.doc.lineAt(p);
      if (!line.text.includes("$")) return Decoration.none;
      const out: Range<Decoration>[] = [];
      for (const a of lineModel(state, line).atoms) {
        if (a.kind !== "math" || (p !== a.from && p !== a.to) || a.to - a.from < 3) continue;
        out.push(Decoration.replace({ widget: new MathWidget(state.sliceDoc(a.from + 1, a.to - 1)) }).range(a.from, a.to));
      }
      return Decoration.set(out, true);
    }
  },
  { decorations: (v) => v.decorations }
);

export function wysiwygEditing(): Extension {
  return [settleSelection, visibleEdits, keepOut, Prec.highest(htmlTags), Prec.highest(mathBeside), htmlClicks, Prec.highest(keymap.of([{ key: "Enter", run: enter }]))];
}
