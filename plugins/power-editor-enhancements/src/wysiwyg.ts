// Editing around the formatting Power Editor hides (see wysiwyg-model.ts).
//
// - The cursor never stops inside hidden markup, and each arrow press moves
//   past one visible character. A click right after a link puts the cursor
//   after the link's hidden "](url)", so typing there does not grow the link.
// - Enter never cuts through hidden markup: at the edge of a link or bold
//   text it breaks outside it; in the middle it closes the formatting before
//   the break and reopens it after ("[ab](u)" -> "[a](u)" / "[b](u)").
// - Backspace and Delete remove the next visible character, never a hidden
//   one; removing the last character of a link or bold text removes its
//   markup too. Backspace at the start of a heading makes it plain text.
// - Deleting or typing over a selection that covers part of a link or bold
//   text keeps the markup of the part that stays.

import { editorLivePreviewField } from "obsidian";
import { syntaxTree } from "@codemirror/language";
import { ChangeSet, EditorSelection, EditorState, Extension, findClusterBreak, Line, Prec, Transaction } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { canonical, growEmpty, LineModel, modelLine, Part, prepareEnter, repairDelete, runAt, Tok } from "./wysiwyg-model";

/** Only where Power Editor hides the markup: Live Preview with its
 *  WYSIWYG marks on. */
function active(state: EditorState): boolean {
  return document.body.hasClass("ped-wys") && state.field(editorLivePreviewField, false) === true;
}

function lineModel(state: EditorState, line: Line): LineModel {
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
  return modelLine(toks, line.from, line.to);
}

function clusterBefore(line: Line, p: number): number {
  return line.from + findClusterBreak(line.text, p - line.from, false);
}
function clusterAfter(line: Line, p: number): number {
  return line.from + findClusterBreak(line.text, p - line.from, true);
}

/** Where a cursor that a move or click put at head should really stand. */
function settle(state: EditorState, head: number, old: number, pointer: boolean, depth = 0): number {
  const line = state.doc.lineAt(head);
  const m = lineModel(state, line);
  const run = runAt(m, head);
  if (!run) return head;
  // a click belongs to the text before it, like a move to the right: typing
  // there continues that text's formatting (but not a link)
  const bias: -1 | 1 = !pointer && head < old ? 1 : -1;
  const at = canonical(m, run, bias);
  // a move that only crossed hidden markup moves on by one visible character
  if (!pointer && depth < 2 && at === old && head !== old && old >= run.from && old <= run.to) {
    if (head < old) {
      if (run.from > line.from) return settle(state, clusterBefore(line, run.from), old, false, depth + 1);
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
    const head = settle(state, r.head, old, pointer);
    if (head === r.head) return r;
    changed = true;
    return r.empty ? EditorSelection.cursor(head) : EditorSelection.range(r.anchor, head);
  });
  if (!changed) return tr;
  return [tr, { selection: EditorSelection.create(ranges, tr.selection.mainIndex), sequential: true }];
});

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
  const run = runAt(m, p);
  // before a heading's text: open a line above it, the heading stays
  if (m.header && run && run.from === line.from && p < line.to) {
    view.dispatch({ changes: { from: line.from, insert: "\n" }, selection: { anchor: run.to + 1 }, scrollIntoView: true, userEvent: "input" });
    return true;
  }
  const prep = prepareEnter(m, p, (a, b) => state.sliceDoc(a, b));
  if (!prep) return false;
  // no "select" event: the cursor is placed on purpose, settleSelection must not move it
  view.dispatch(prep.change ? { changes: prep.change, selection: { anchor: prep.cursor }, userEvent: "input" } : { selection: { anchor: prep.cursor } });
  return false;
}

function deleteChar(view: EditorView, forward: boolean): boolean {
  const state = view.state;
  const p = onlyCursor(state);
  if (p === null || !active(state)) return false;
  const line = state.doc.lineAt(p);
  const m = lineModel(state, line);
  const run = runAt(m, p);
  let q = p;
  if (run && (forward ? p < run.to : p > run.from)) {
    if (!forward && m.header && run.from === line.from) {
      // Backspace at the start of a heading: it becomes plain text
      view.dispatch({ changes: { from: m.header.from, to: m.header.to }, scrollIntoView: true, userEvent: "delete.backward" });
      return true;
    }
    q = forward ? run.to : run.from;
  }
  let del: Part;
  if (forward) {
    if (q === line.to) {
      if (q === p || line.number === state.doc.lines) return q === p ? false : true;
      del = { from: q, to: q + 1 };
    } else del = { from: q, to: clusterAfter(line, q) };
  } else {
    if (q === line.from) {
      if (q === p || line.number === 1) return q === p ? false : true;
      del = { from: q - 1, to: q };
    } else del = { from: clusterBefore(line, q), to: q };
  }
  const grown = growEmpty(m, del.from, del.to);
  if (q === p && grown.from === del.from && grown.to === del.to) return false; // the usual delete
  const removed = grown.to - grown.from;
  const cursor = grown.from !== del.from || grown.to !== del.to ? grown.from : forward ? p : p < grown.from ? p : p - removed;
  view.dispatch({
    changes: grown,
    selection: { anchor: Math.max(0, Math.min(cursor, state.doc.length - removed)) },
    scrollIntoView: true,
    userEvent: forward ? "delete.forward" : "delete.backward",
  });
  return true;
}

const EDITS = ["delete", "input.type", "input.paste", "input.drop", "move.drop"];

/** Deleting or typing over a selection keeps the markup it only partly covers. */
const repairEdits = EditorState.transactionFilter.of((tr) => {
  if (!tr.docChanged || !EDITS.some((e) => tr.isUserEvent(e))) return tr;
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
  const models: LineModel[] = [];
  const last = state.doc.lineAt(to).number;
  for (let n = state.doc.lineAt(from).number; n <= last; n++) models.push(lineModel(state, state.doc.line(n)));
  const pieces = repairDelete(models, from, to, insert.length > 0);
  if (!pieces) return tr;
  const at = pieces.length ? pieces[0].from : from;
  const specs: { from: number; to?: number; insert?: string }[] = pieces.map((pc) => ({ from: pc.from, to: pc.to }));
  if (insert) specs.push({ from: at, insert });
  const cs = ChangeSet.of(specs, state.doc.length);
  return {
    changes: cs,
    selection: { anchor: at + insert.length }, // nothing is deleted before at
    scrollIntoView: true,
    userEvent: tr.annotation(Transaction.userEvent),
  };
});

export function wysiwygEditing(): Extension {
  return [
    settleSelection,
    repairEdits,
    Prec.highest(
      keymap.of([
        { key: "Enter", run: enter },
        { key: "Backspace", run: (v) => deleteChar(v, false) },
        { key: "Delete", run: (v) => deleteChar(v, true) },
      ])
    ),
  ];
}
