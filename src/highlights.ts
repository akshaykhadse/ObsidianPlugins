/* Native highlight colours.
   Obsidian 1.14 colours a highlight by a colour emoji right after its
   opening ==, as in ==🔴text==, in six colours. Power Editor writes
   <mark style="background:#…"> tags instead. This turns Power Editor's
   highlights into the native form. */

import { EditorState, TransactionSpec } from "@codemirror/state";
import type { Editor } from "obsidian";
import { Menu } from "obsidian";

export const NATIVE_HL: [name: string, emoji: string, rgbVar: string][] = [
  ["Red", "🔴", "--color-red-rgb"],
  ["Orange", "🟠", "--color-orange-rgb"],
  ["Yellow", "🟡", "--color-yellow-rgb"],
  ["Green", "🟢", "--color-green-rgb"],
  ["Blue", "🔵", "--color-blue-rgb"],
  ["Purple", "🟣", "--color-purple-rgb"],
];
const EMOJI = NATIVE_HL.map(([, e]) => e);
const LEAD_EMOJI = new RegExp(`^(?:${EMOJI.join("|")})`, "u");

/** The native colour emoji nearest a CSS hex colour, or "" for a grey
 *  (plain ==highlight==). */
export function emojiForHex(hex: string): string {
  const m = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(hex.trim());
  if (!m) return "";
  const h = m[1].length === 3 ? m[1].replace(/./g, "$&$&") : m[1];
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  if (d < 0.05) return ""; // grey
  let hue = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  hue = (hue * 60 + 360) % 360;
  if (hue < 15 || hue >= 330) return "🔴";
  if (hue < 40) return "🟠";
  if (hue < 70) return "🟡";
  if (hue < 170) return "🟢";
  if (hue < 235) return "🔵";
  return "🟣";
}

/** Power Editor writes **bold** etc. as HTML inside a <mark>; == takes Markdown. */
function htmlToMd(s: string): string {
  return s
    .replace(/<span style="color:[^"]*">([\s\S]*?)<\/span>/gi, "$1")
    .replace(/<(strong|b)>([\s\S]*?)<\/\1>/gi, "**$2**")
    .replace(/<(em|i)>([\s\S]*?)<\/\1>/gi, "*$2*")
    .replace(/<(s|del)>([\s\S]*?)<\/\1>/gi, "~~$2~~");
}

const MARK = /<mark style="background:\s*([^";]+)[^"]*">([^\n]*?)<\/mark>/gi;

/** Rewrite every coloured <mark> on a line as a native highlight. */
export function nativeLine(line: string): string {
  return line.replace(MARK, (_m, hex: string, body: string) => {
    const md = htmlToMd(body);
    // == does not close after a space, so whitespace moves outside
    const lead = /^\s*/.exec(md)![0];
    const tail = /\s*$/.exec(md)![0];
    return `${lead}==${emojiForHex(hex)}${md.trim()}==${tail}`;
  });
}

/** After any edit that is not typing, turn the <mark> tags it wrote into
 *  native highlights, in the same transaction (one undo step). */
export function markToNativeFilter() {
  return EditorState.transactionFilter.of((tr) => {
    if (!tr.docChanged || tr.isUserEvent("input.type") || tr.isUserEvent("delete")) return tr;
    const doc = tr.newDoc;
    const changes: { from: number; to: number; insert: string }[] = [];
    const seen = new Set<number>();
    tr.changes.iterChangedRanges((_fa, _ta, fromB, toB) => {
      for (let n = doc.lineAt(fromB).number, last = doc.lineAt(toB).number; n <= last; n++) {
        if (seen.has(n)) continue;
        seen.add(n);
        const line = doc.line(n);
        if (!/<mark style="background:/i.test(line.text)) continue;
        const next = nativeLine(line.text);
        if (next !== line.text) changes.push({ from: line.from, to: line.to, insert: next });
      }
    });
    if (!changes.length) return tr;
    return [tr, { changes, sequential: true } as TransactionSpec];
  });
}

/** Highlight the selection natively (emoji null: a plain ==highlight==;
 *  clear: remove highlights). Works line by line, as == cannot span lines. */
export function applyNativeHighlight(ed: Editor, ped: any, emoji: string | null, clear = false) {
  if (!ed.getSelection()) return;
  const { from, to } = typeof ped?.expandStyleSelection === "function" ? ped.expandStyleSelection(ed) : { from: ed.getCursor("from"), to: ed.getCursor("to") };
  const sel = ed.getRange(from, to);
  const out = sel
    .split("\n")
    .map((l) => {
      let body = l.replace(/<mark[^>]*>([\s\S]*?)<\/mark>/gi, (_m, b: string) => htmlToMd(b)).replace(/==([^\n]+?)==/g, (_m, b: string) => b.replace(LEAD_EMOJI, ""));
      if (clear || !body.trim()) return body;
      const lead = /^\s*/.exec(body)![0];
      const tail = /\s*$/.exec(body)![0];
      body = body.trim();
      return `${lead}==${emoji ?? ""}${body}==${tail}`;
    })
    .join("\n");
  ed.replaceRange(out, from, to);
  const parts = out.split("\n");
  const end = parts.length === 1 ? { line: from.line, ch: from.ch + parts[0].length } : { line: from.line + parts.length - 1, ch: parts[parts.length - 1].length };
  ed.setSelection(from, end);
}

/** Run fn with Menu items titled after a colour that has no native
 *  highlight (Gray, Brown backgrounds) left out. */
export function withoutNonNativeItems<T>(fn: () => T): T {
  const proto = Menu.prototype as any;
  const addItem = proto.addItem;
  proto.addItem = function (this: Menu, cb: (item: any) => unknown) {
    let made: any;
    const res = addItem.call(this, (item: any) => {
      made = item;
      return cb(item);
    });
    const title = made?.titleEl?.textContent ?? made?.dom?.textContent ?? "";
    if (/^(?:gray|grey|brown) background$|^convert to (?:gray|grey|brown) background$/i.test(title.trim())) {
      made?.dom?.remove?.();
      const items: unknown[] | undefined = (this as any).items;
      const i = items?.indexOf(made) ?? -1;
      if (items && i >= 0) items.splice(i, 1);
    }
    return res;
  };
  try {
    return fn();
  } finally {
    proto.addItem = addItem;
  }
}

/** The six-colour highlight popover, in Power Editor's own look. */
export function openNativePopover(ped: any, ed: Editor, anchor: HTMLElement) {
  if (ped.colorPop) {
    ped.closeColorPopover();
    return;
  }
  if (!ed.getSelection()) return;
  const pop = document.body.createDiv({ cls: "ped-colorpop pef-hl-pop" });
  ped.colorPop = pop;
  pop.createDiv({ cls: "ped-colorpop-title", text: "Highlight color" });
  const grid = pop.createDiv({ cls: "ped-swatches" });
  const act = (el: HTMLElement, fn: () => void) =>
    el.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      fn();
      ped.closeColorPopover();
    });
  for (const [name, emoji, rgb] of NATIVE_HL) {
    const s = grid.createEl("button", { cls: "ped-swatch", attr: { "aria-label": name } });
    s.style.background = `rgba(var(${rgb}), 0.35)`;
    act(s, () => applyNativeHighlight(ed, ped, emoji));
  }
  const foot = pop.createDiv({ cls: "ped-colorpop-foot" });
  act(foot.createEl("button", { text: "Default ==", cls: "ped-colorpop-btn" }), () => applyNativeHighlight(ed, ped, null));
  act(foot.createEl("button", { text: "Clear", cls: "ped-colorpop-btn" }), () => applyNativeHighlight(ed, ped, null, true));
  const r = anchor.getBoundingClientRect();
  pop.style.left = Math.min(r.left, window.innerWidth - 232) + "px";
  pop.style.top = r.bottom + 6 + "px";
}

