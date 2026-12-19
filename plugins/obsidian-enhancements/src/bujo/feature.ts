import { addIcon, debounce, Editor, EditorPosition, EditorSuggest, EditorSuggestContext, EditorSuggestTriggerInfo, MarkdownPostProcessorContext, MarkdownView, Menu, Notice, Plugin, TFile } from "obsidian";
import { Extension, Range } from "@codemirror/state";
import { Decoration, DecorationSet, EditorView, ViewPlugin, ViewUpdate } from "@codemirror/view";
import { buildCss } from "./css";
import { toHue } from "../../../../shared/flexoki";
import { LEGACY_ID, readLegacySettings } from "../../../../shared/takeover";
import { ICONS, iconForAddIcon } from "./icons";
import { applyEdit, applyTrigger, findTrigger, hasSignifier, LineEdit, matchSignifiers, parseLine, setBulletEdit, signifierEdit } from "./lines";
import { Bullet, CARRIED_KEYS, cloneDefaults, GLYPH, NATIVE, Settings, Signifier } from "./settings";

/** The plugin that held the bullet journal before Obsidian Enhancements. */
export const PEE_ID = "power-editor-enhancements";
export const PEE_NAME = "Power Editor Enhancements";

const LIST_LINE = /^\s*(?:>\s?)*\s*(?:[-*+]|\d+[.)])[ \t]/;
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** BuJo settings from a saved value, filling what an older or hand-edited
 *  data.json lacks. With nothing saved yet, carries on with the bullets set
 *  up in Power Editor Enhancements (or, before that, Power Editor Fixes). */
export async function loadBujoSettings(plugin: Plugin, saved: unknown): Promise<Settings> {
  const d = cloneDefaults();
  let from = saved && typeof saved === "object" ? (saved as Partial<Settings>) : null;
  if (!from) {
    const old = (await readLegacySettings(plugin, PEE_ID)) ?? (await readLegacySettings(plugin, LEGACY_ID));
    from = {};
    if (old) for (const k of CARRIED_KEYS) if (k in old) (from as Record<string, unknown>)[k] = old[k];
  }
  const s: Settings = Object.assign(d, from);
  const bulletBase: Bullet = { char: " ", name: "", icon: "dot", glyph: "", color: "", text: "normal" };
  s.bullets = (Array.isArray(s.bullets) ? s.bullets : []).map((b: Partial<Bullet>) => ({ ...bulletBase, ...b }));
  s.signifiers = (Array.isArray(s.signifiers) ? s.signifiers : []).map((g: Partial<Signifier>) => ({ symbol: "", name: "", color: "", ...g }));
  if (typeof s.enabled !== "boolean") s.enabled = true;
  if (typeof s.markScale !== "number") s.markScale = 1;
  if (typeof s.notePosition !== "number") s.notePosition = 2;
  if (typeof s.editorMenu !== "boolean") s.editorMenu = true;
  if (typeof s.checkboxMenu !== "boolean") s.checkboxMenu = true;
  if (typeof s.trigger !== "string") s.trigger = ";";
  // colours are Flexoki hue names; older saves held hex codes
  for (const b of s.bullets) b.color = toHue(b.color);
  for (const g of s.signifiers) g.color = toHue(g.color);
  return s;
}

/** Bullet journal bullets and signifiers, drawn in reading view and Live
 *  Preview, with a menu and commands to set them. Part of Obsidian
 *  Enhancements: the plugin owns the settings and saves them. */
export class BujoFeature {
  private styleEl: HTMLStyleElement | null = null;
  private editorExt: Extension[] = [];
  private lastPress: { x: number; y: number } | null = null;
  private app;

  constructor(public plugin: Plugin, public settings: Settings) {
    this.app = plugin.app;
  }

  get manifest() {
    return this.plugin.manifest;
  }

  load() {
    const p = this.plugin;
    for (const name of Object.keys(ICONS)) addIcon(`bujo-${name}`, iconForAddIcon(name));
    addIcon(
      "bujo-logo",
      `<g transform="scale(4.1667)" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">` +
        `<circle cx="5" cy="6" r="1.6" fill="currentColor" stroke="none"/><path d="M10 6h10"/>` +
        `<path d="M3.6 10.6l2.8 2.8M6.4 10.6l-2.8 2.8"/><path d="M10 12h10"/>` +
        `<path d="M4 16.4l2.2 1.6L4 19.6"/><path d="M10 18h10"/></g>`
    );
    this.applyStyles();
    this.rebuildEditorExtension();
    p.registerEditorExtension(this.editorExt);
    p.registerMarkdownPostProcessor((el, ctx) => this.postProcess(el, ctx));
    this.registerCommands();
    p.registerEditorSuggest(new SignifierSuggest(this));
    // the BuJo item in the editor's right-click menu opens where the click was
    p.registerDomEvent(document, "mousedown", (e) => (this.lastPress = { x: e.clientX, y: e.clientY }), { capture: true });
    p.registerEvent(this.app.workspace.on("editor-menu", (menu, editor) => this.addEditorMenuItem(menu, editor)));
    // right-click on a checkbox in Live Preview
    p.registerDomEvent(document, "contextmenu", (e) => this.onEditorCheckboxMenu(e), { capture: true });
  }

  unload() {
    this.styleEl?.remove();
    this.styleEl = null;
    document.body.removeClass("bujo-d", "bujo-style-classic", "bujo-style-box");
    document.body.style.removeProperty("--bujo-scale");
  }

  /** Called after the plugin saved changed settings. */
  refreshSoon = debounce(() => this.refresh(), 300, true);

  /** Re-apply everything that depends on settings. */
  refresh() {
    this.bulletCache = null;
    this.applyStyles();
    this.rebuildEditorExtension();
    this.app.workspace.updateOptions();
    this.rerenderReadingViews();
    this.registerCommands();
  }

  private applyStyles() {
    const s = this.settings;
    if (!s.enabled) return this.unload();
    document.body.addClass("bujo-d");
    document.body.toggleClass("bujo-style-classic", s.style === "classic");
    document.body.toggleClass("bujo-style-box", s.style === "box");
    document.body.style.setProperty("--bujo-scale", String(s.markScale));
    if (!this.styleEl) this.styleEl = document.head.createEl("style", { attr: { id: "bujo-display-dynamic" } });
    this.styleEl.textContent = buildCss(s);
  }

  private rerenderReadingViews() {
    for (const leaf of this.app.workspace.getLeavesOfType("markdown")) {
      const v = leaf.view;
      if (v instanceof MarkdownView && v.getMode() === "preview") v.previewMode.rerender(true);
    }
  }

  private bulletCache: Bullet[] | null = null;

  /** The usable bullets, one per character; cached until settings change. */
  bullets(): Bullet[] {
    if (this.bulletCache) return this.bulletCache;
    const seen = new Set<string>();
    return (this.bulletCache = this.settings.bullets.filter((b) => {
      const c = b.char === "" ? " " : b.char;
      if (c.length !== 1 || seen.has(c)) return false;
      seen.add(c);
      return true;
    }));
  }

  menuIcon(b: Bullet): string {
    if (b.icon === NATIVE) return b.char === " " || b.char === "" ? "square" : "square-check";
    if (b.icon === GLYPH) return "type";
    return `bujo-${ICONS[b.icon] ? b.icon : "dot"}`;
  }

  /** Menu title: a glyph bullet shows its symbol, as the icon set cannot. */
  menuTitle(b: Bullet): string {
    return b.icon === GLYPH && b.glyph.trim() ? `${b.glyph.trim()}  ${b.name}` : b.name;
  }

  signifiers(): Signifier[] {
    return this.settings.signifiers.filter((g) => g.symbol.trim().length > 0);
  }

  /* ---------------- editing ---------------- */

  private selectedLines(editor: Editor): number[] {
    const a = editor.getCursor("from");
    const b = editor.getCursor("to");
    let last = b.line;
    if (last > a.line && b.ch === 0) last--;
    const lines: number[] = [];
    for (let l = a.line; l <= last; l++) lines.push(l);
    return lines;
  }

  private applyLineEdits(editor: Editor, edits: [number, LineEdit | null][]) {
    const changes = edits
      .filter((x): x is [number, LineEdit] => x[1] !== null)
      .map(([line, e]) => ({ from: { line, ch: e.from }, to: { line, ch: e.to }, text: e.insert }));
    if (changes.length) editor.transaction({ changes });
  }

  setBullet(editor: Editor, char: string | null) {
    const lines = this.selectedLines(editor);
    const multi = lines.length > 1;
    this.applyLineEdits(
      editor,
      lines.map((l) => {
        const text = editor.getLine(l);
        if (multi && text.trim() === "") return [l, null];
        return [l, setBulletEdit(text, char)];
      })
    );
  }

  toggleSignifier(editor: Editor, symbol: string) {
    const lines = this.selectedLines(editor).filter((l, _i, all) => all.length === 1 || editor.getLine(l).trim() !== "");
    const add = !lines.every((l) => hasSignifier(editor.getLine(l), symbol));
    this.applyLineEdits(
      editor,
      lines.map((l) => [l, signifierEdit(editor.getLine(l), symbol, add, this.settings.signifierPosition)])
    );
  }

  /* ---------------- menus ---------------- */

  private addBulletItems(menu: Menu, current: { isList: boolean; isTask: boolean; char: string | null } | null, pick: (char: string | null) => void) {
    const notePosition = this.settings.notePosition;
    const addNote = () =>
      menu.addItem((i) =>
        i
          .setTitle("Note")
          .setIcon("bujo-dot")
          .setChecked(!!current && current.isList && !current.isTask)
          .setSection("bujo-bullets")
          .onClick(() => pick(null))
      );
    const bullets = this.bullets();
    bullets.forEach((b, n) => {
      if (n === notePosition) addNote();
      const c = b.char === "" ? " " : b.char;
      menu.addItem((i) =>
        i
          .setTitle(this.menuTitle(b))
          .setIcon(this.menuIcon(b))
          .setChecked(!!current?.isTask && current.char === c)
          .setSection("bujo-bullets")
          .onClick(() => pick(c))
      );
    });
    if (bullets.length <= notePosition) addNote();
  }

  openMenu(editor: Editor, at: { x: number; y: number }) {
    const menu = new Menu();
    const lineText = editor.getLine(editor.getCursor().line);
    this.addBulletItems(menu, parseLine(lineText), (c) => this.setBullet(editor, c));
    for (const g of this.signifiers()) {
      menu.addItem((i) =>
        i
          .setTitle(`${g.symbol}  ${g.name}`)
          .setChecked(hasSignifier(lineText, g.symbol))
          .setSection("bujo-signifiers")
          .onClick(() => this.toggleSignifier(editor, g.symbol))
      );
    }
    menu.addItem((i) =>
      i
        .setTitle("BuJo settings…")
        .setIcon("settings")
        .setSection("bujo-settings")
        .onClick(() => {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const setting = (this.app as any).setting;
          setting?.open();
          setting?.openTabById(this.plugin.manifest.id);
        })
    );
    menu.showAtPosition(at);
  }

  private addEditorMenuItem(menu: Menu, editor: Editor) {
    if (!this.settings.enabled || !this.settings.editorMenu) return;
    const at = this.lastPress ?? this.cursorPoint(editor);
    menu.addItem((i) =>
      i
        .setTitle("Bullets & signifiers…")
        .setIcon("bujo-logo")
        .setSection("bujo")
        .onClick(() => window.setTimeout(() => this.openMenu(editor, at), 0))
    );
  }

  private cursorPoint(editor: Editor): { x: number; y: number } {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const cm = (editor as any).cm as EditorView | undefined;
    const r = cm?.coordsAtPos(editor.posToOffset(editor.getCursor()));
    if (r) return { x: r.left, y: r.bottom + 4 };
    return { x: window.innerWidth / 2, y: window.innerHeight / 3 };
  }

  private commandIds: string[] = [];

  /** (Re)register the commands; bullets and signifiers can change in settings. */
  private registerCommands() {
    // removeCommand arrived in Obsidian 1.7; before it, re-adding an id replaces it anyway
    for (const id of this.commandIds) (this.plugin as { removeCommand?: (id: string) => void }).removeCommand?.(id);
    this.commandIds = [];
    if (!this.settings.enabled) return;
    const add: typeof this.plugin.addCommand = (cmd) => {
      this.commandIds.push(cmd.id);
      return this.plugin.addCommand(cmd);
    };
    add({
      id: "open-menu",
      name: "Open bullets & signifiers menu",
      icon: "bujo-logo",
      editorCallback: (editor) => this.openMenu(editor, this.cursorPoint(editor)),
    });
    for (const b of this.bullets()) {
      const c = b.char === "" ? " " : b.char;
      const id = c === " " ? "space" : c.charCodeAt(0).toString(16);
      add({
        id: `set-bullet-${id}`,
        name: `Set bullet: ${b.name} [${c}]`,
        icon: this.menuIcon(b),
        editorCallback: (editor) => this.setBullet(editor, c),
      });
    }
    add({
      id: "set-bullet-note",
      name: "Set bullet: Note (plain list item)",
      icon: "bujo-dot",
      editorCallback: (editor) => this.setBullet(editor, null),
    });
    for (const g of this.signifiers()) {
      const id = Array.from(g.symbol).map((ch) => ch.codePointAt(0)!.toString(16)).join("-");
      add({
        id: `toggle-signifier-${id}`,
        name: `Toggle signifier: ${g.name} ${g.symbol}`,
        editorCallback: (editor) => this.toggleSignifier(editor, g.symbol),
      });
    }
  }

  /* ---------------- right-click on a checkbox ---------------- */

  private onEditorCheckboxMenu(e: MouseEvent) {
    if (!this.settings.enabled || !this.settings.checkboxMenu) return;
    const t = e.target;
    if (!(t instanceof HTMLInputElement) || !t.classList.contains("task-list-item-checkbox")) return;
    const cmEl = t.closest(".cm-editor");
    if (!(cmEl instanceof HTMLElement)) return; // reading view is handled by the post-processor
    const cm = EditorView.findFromDOM(cmEl);
    if (!cm) return;
    let pos: number;
    try {
      pos = cm.posAtDOM(t);
    } catch {
      return;
    }
    const line = cm.state.doc.lineAt(pos);
    const parsed = parseLine(line.text);
    if (!parsed.isTask) return;
    e.preventDefault();
    e.stopPropagation();
    const menu = new Menu();
    this.addBulletItems(menu, parsed, (c) => {
      const now = cm.state.doc.lineAt(Math.min(line.from, cm.state.doc.length));
      const edit = setBulletEdit(now.text, c);
      if (edit) cm.dispatch({ changes: { from: now.from + edit.from, to: now.from + edit.to, insert: edit.insert } });
    });
    menu.showAtMouseEvent(e);
  }

  /* ---------------- reading view ---------------- */

  private postProcess(el: HTMLElement, ctx: MarkdownPostProcessorContext) {
    if (!this.settings.enabled || !el.querySelector("li")) return;
    this.markSignifiersIn(el);
    if (!this.settings.checkboxMenu || !el.querySelector("li.task-list-item")) return;
    // one listener per rendered section, not one per checkbox
    el.addEventListener("contextmenu", (e: MouseEvent) => {
      const box = e.target;
      if (!(box instanceof HTMLInputElement) || !box.classList.contains("task-list-item-checkbox")) return;
      const li = box.closest("li.task-list-item");
      if (!li || !el.contains(li)) return;
      const info = ctx.getSectionInfo(el);
      const rel = li.getAttribute("data-line");
      if (!info || rel === null) return;
      const lineNo = info.lineStart + Number(rel);
      const file = this.app.vault.getAbstractFileByPath(ctx.sourcePath);
      if (!(file instanceof TFile)) return;
      e.preventDefault();
      e.stopPropagation();
      const menu = new Menu();
      const parsed = { isList: true, isTask: true, char: li.getAttribute("data-task") || " " };
      this.addBulletItems(menu, parsed, (c) => {
        void this.app.vault.process(file, (data) => {
          const lines = data.split("\n");
          const text = lines[lineNo];
          if (text === undefined || !parseLine(text).isTask) {
            new Notice("BuJo: the note changed, so that bullet was not updated.");
            return data;
          }
          lines[lineNo] = applyEdit(text, setBulletEdit(text, c));
          return lines.join("\n");
        });
      });
      menu.showAtMouseEvent(e);
    });
  }

  private sigRx: { re: RegExp; names: Map<string, string> } | null | undefined;

  /** Built once per settings change; reset in rebuildEditorExtension. */
  private signifierRegex(): { re: RegExp; names: Map<string, string> } | null {
    if (this.sigRx !== undefined) return this.sigRx;
    const sigs = this.signifiers().slice().sort((a, b) => b.symbol.length - a.symbol.length);
    if (!sigs.length) return (this.sigRx = null);
    const names = new Map(sigs.map((g) => [g.symbol, g.name]));
    return (this.sigRx = { re: new RegExp(sigs.map((g) => escapeRe(g.symbol)).join("|"), "gu"), names });
  }

  /** Wrap signifiers in list items' text, in one walk over the section. */
  private markSignifiersIn(el: HTMLElement) {
    const rx = this.signifierRegex();
    if (!rx) return;
    const texts: Text[] = [];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => {
        const p = n.parentElement;
        if (!p?.closest("li") || p.closest("code, pre, .bujo-signifier, .math")) return NodeFilter.FILTER_REJECT;
        rx.re.lastIndex = 0;
        return rx.re.test((n as Text).data) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
      },
    });
    for (let n = walker.nextNode(); n; n = walker.nextNode()) texts.push(n as Text);
    for (const node of texts) {
      const s = node.data;
      const frag = document.createDocumentFragment();
      let last = 0;
      rx.re.lastIndex = 0;
      for (const m of s.matchAll(rx.re)) {
        const i = m.index ?? 0;
        if (i > last) frag.append(s.slice(last, i));
        const span = createSpan({ cls: "bujo-signifier", text: m[0] });
        span.setAttr("data-bujo-signifier", m[0]);
        if (this.settings.signifierTooltips) span.setAttr("aria-label", rx.names.get(m[0]) ?? "");
        frag.append(span);
        last = i + m[0].length;
      }
      if (last < s.length) frag.append(s.slice(last));
      node.replaceWith(frag);
    }
  }

  /* ---------------- Live Preview signifiers ---------------- */

  private rebuildEditorExtension() {
    this.editorExt.length = 0;
    this.sigRx = undefined;
    if (!this.settings.enabled) return;
    const rx = this.signifierRegex();
    if (!rx) return;
    const tips = this.settings.signifierTooltips;
    const marks = new Map<string, Decoration>();
    const markFor = (sym: string) => {
      let d = marks.get(sym);
      if (!d) {
        const attributes: Record<string, string> = { "data-bujo-signifier": sym };
        if (tips) attributes["aria-label"] = rx.names.get(sym) ?? "";
        d = Decoration.mark({ class: "bujo-signifier", attributes });
        marks.set(sym, d);
      }
      return d;
    };
    /** Marks for the signifiers on the list lines between from and to. */
    const scan = (doc: EditorView["state"]["doc"], from: number, to: number) => {
      const out: Range<Decoration>[] = [];
      let pos = doc.lineAt(from).from;
      while (pos <= to) {
        const line = doc.lineAt(pos);
        if (LIST_LINE.test(line.text)) {
          rx.re.lastIndex = 0;
          for (const m of line.text.matchAll(rx.re)) {
            const start = line.from + (m.index ?? 0);
            out.push(markFor(m[0]).range(start, start + m[0].length));
          }
        }
        pos = line.to + 1;
      }
      return out;
    };
    const build = (view: EditorView): DecorationSet =>
      Decoration.set(view.visibleRanges.flatMap(({ from, to }) => scan(view.state.doc, from, to)));
    /** After typing, rescan only the lines the change touched. */
    const patch = (deco: DecorationSet, u: ViewUpdate): DecorationSet => {
      const doc = u.state.doc;
      let out = deco.map(u.changes);
      u.changes.iterChangedRanges((_fa, _ta, fromB, toB) => {
        const from = doc.lineAt(fromB).from;
        const to = doc.lineAt(toB).to;
        out = out.update({ filterFrom: from, filterTo: to, filter: () => false, add: scan(doc, from, to), sort: true });
      });
      return out;
    };
    this.editorExt.push(
      ViewPlugin.fromClass(
        class {
          decorations: DecorationSet;
          constructor(view: EditorView) {
            this.decorations = build(view);
          }
          update(u: ViewUpdate) {
            if (u.viewportChanged) this.decorations = build(u.view);
            else if (u.docChanged) this.decorations = patch(this.decorations, u);
          }
        },
        { decorations: (v) => v.decorations }
      )
    );
  }
}

/** Typing the trigger (";" by default) in a list item pops up the
 *  signifiers; picking one toggles it where the settings put signifiers. */
class SignifierSuggest extends EditorSuggest<Signifier> {
  constructor(private bujo: BujoFeature) {
    super(bujo.plugin.app);
    this.setInstructions([
      { command: "↑↓", purpose: "to choose" },
      { command: "↵", purpose: "to add or remove" },
      { command: "esc", purpose: "to type it as text" },
    ]);
  }

  onTrigger(cursor: EditorPosition, editor: Editor): EditorSuggestTriggerInfo | null {
    const s = this.bujo.settings;
    if (!s.enabled || !s.trigger || !this.bujo.signifiers().length) return null;
    const m = findTrigger(editor.getLine(cursor.line), cursor.ch, s.trigger);
    if (!m) return null;
    return { start: { line: cursor.line, ch: m.start }, end: cursor, query: m.query };
  }

  getSuggestions(ctx: EditorSuggestContext): Signifier[] {
    return matchSignifiers(this.bujo.signifiers(), ctx.query);
  }

  renderSuggestion(g: Signifier, el: HTMLElement) {
    el.addClass("bujo-suggest-item");
    el.createSpan({ cls: "bujo-suggest-symbol", text: g.symbol });
    el.createSpan({ cls: "bujo-suggest-name", text: g.name || g.symbol });
    const ctx = this.context;
    if (ctx && hasSignifier(ctx.editor.getLine(ctx.start.line), g.symbol)) el.createSpan({ cls: "bujo-suggest-note", text: "remove" });
  }

  selectSuggestion(g: Signifier) {
    const ctx = this.context;
    if (!ctx) return;
    const { editor, start, end } = ctx;
    const line = editor.getLine(start.line);
    const r = applyTrigger(line, start.ch, end.ch, g.symbol, this.bujo.settings.signifierPosition);
    editor.transaction({
      changes: [{ from: { line: start.line, ch: 0 }, to: { line: start.line, ch: line.length }, text: r.line }],
      selection: { from: { line: start.line, ch: r.cursor } },
    });
    this.close();
  }
}
