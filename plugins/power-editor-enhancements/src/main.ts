import {
  addIcon,
  debounce,
  Editor,
  MarkdownPostProcessorContext,
  MarkdownView,
  Menu,
  Modal,
  Notice,
  Plugin,
  setIcon,
  TFile,
} from "obsidian";
import { Extension, Prec, Range, RangeSetBuilder } from "@codemirror/state";
import { Decoration, DecorationSet, EditorView, ViewPlugin, ViewUpdate, WidgetType } from "@codemirror/view";
import { buildCss } from "./css";
import { CODE_SCHEMES } from "./code-schemes";
import { toHue } from "../../../shared/flexoki";
import { LEGACY_ID, LEGACY_NAME, readLegacySettings, retirePlugins } from "../../../shared/takeover";
import { applyNativeHighlight, emojiForHex, markToNativeFilter, openNativePopover, withoutNonNativeItems } from "./highlights";
import { ICONS, iconForAddIcon } from "./icons";
import { applyEdit, hasSignifier, LineEdit, parseLine, setBulletEdit, signifierEdit } from "./lines";
import { Bullet, cloneDefaults, NATIVE, Settings, Signifier } from "./settings";
import { BujoSettingTab } from "./settings-tab";
import { wysiwygEditing } from "./wysiwyg";

const OLD_PLUGINS: [string, string][] = [
  ["bujo-bullets", "BuJo Bullets"],
  ["bujo-power-editor", "BuJo for Power Editor"],
  ["outline-jump", "Outline Jump for Power Editor"],
  [LEGACY_ID, LEGACY_NAME],
];
const LIST_LINE = /^\s*(?:>\s?)*\s*(?:[-*+]|\d+[.)])[ \t]/;

/** The checkbox drawn in place of "- [c]" on the line being edited. It uses
 *  Obsidian's own classes, so it is styled like every other checkbox and
 *  Power Editor's click handler ticks it (with its done date). */
class ActiveBoxWidget extends WidgetType {
  constructor(readonly char: string) {
    super();
  }
  eq(o: ActiveBoxWidget) {
    return o.char === this.char;
  }
  toDOM() {
    const label = createEl("label", { cls: "task-list-label pef-active-task" });
    const box = label.createEl("input", { cls: "task-list-item-checkbox", attr: { type: "checkbox", "data-task": this.char } });
    box.checked = this.char !== " ";
    return label;
  }
  ignoreEvent() {
    return false;
  }
}

const TASK_PREFIX = /^(\s*(?:>\s?)*\s*)((?:[-*+]|\d+[.)])\s+\[(.)\])(?=\s|$)/;

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export default class PowerEditorEnhancements extends Plugin {
  settings!: Settings;
  private styleEl: HTMLStyleElement | null = null;
  private editorExt: Extension[] = [];
  private barObservers = new Map<HTMLElement, MutationObserver>(); // view container -> watcher
  private checklistObservers = new Map<Element, MutationObserver>(); // Checklist button -> watcher

  async onload() {
    await this.loadSettings();
    for (const name of Object.keys(ICONS)) addIcon(`bujo-${name}`, iconForAddIcon(name));
    addIcon(
      "bujo-logo",
      `<g transform="scale(4.1667)" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">` +
        `<circle cx="5" cy="6" r="1.6" fill="currentColor" stroke="none"/><path d="M10 6h10"/>` +
        `<path d="M3.6 10.6l2.8 2.8M6.4 10.6l-2.8 2.8"/><path d="M10 12h10"/>` +
        `<path d="M4 16.4l2.2 1.6L4 19.6"/><path d="M10 18h10"/></g>`
    );

    this.applyStyles();
    this.addSettingTab(new BujoSettingTab(this.app, this));

    this.syncLinkFix();
    this.rebuildEditorExtension();
    this.registerEditorExtension(this.editorExt);
    this.registerMarkdownPostProcessor((el, ctx) => this.postProcess(el, ctx));
    this.registerCommands();

    // "Remove link" on a link's right-click menu
    this.registerDomEvent(document, "mousedown", (e) => (this.lastPress = { x: e.clientX, y: e.clientY }), { capture: true });
    this.registerEvent(this.app.workspace.on("editor-menu", (menu, editor) => this.addRemoveLinkItem(menu, editor)));

    // "Remove embed" on an embed's right-click menu
    this.registerDomEvent(document, "contextmenu", (e) => this.onEmbedMenu(e), { capture: true });
    // a click on an embed leaves it collapsed
    this.registerDomEvent(document, "click", (e) => this.onEmbedClick(e));

    // right-click on a checkbox in Live Preview / Power Editor's live checkboxes
    this.registerDomEvent(document, "contextmenu", (e) => this.onEditorCheckboxMenu(e), { capture: true });

    this.app.workspace.onLayoutReady(() => {
      this.syncCodeLangs();
      this.scanToolbars();
      void this.retireOldPlugins();
    });
    this.registerEvent(this.app.workspace.on("layout-change", () => this.scanToolbars()));
    this.registerEvent(
      this.app.workspace.on("active-leaf-change", () => {
        this.scanToolbars();
        this.queueButtonState();
      })
    );
  }

  onunload() {
    this.unpatchHighlights?.();
    this.removeCodeLangs();
    this.restoreModalDoc?.();
    this.styleEl?.remove();
    document.body.removeClass("bujo-pe", "bujo-style-classic", "bujo-style-box", "pef-outline-fix", "pef-mobile-icons", "pef-parent-bullets", "pef-links", "pef-native-hl", "pee-wysiwyg", "pee-compact-code", "pee-cs-light", "pee-cs-dark");
    document.body.style.removeProperty("--bujo-scale");
    for (const mo of [...this.barObservers.values(), ...this.checklistObservers.values()]) mo.disconnect();
    this.barObservers.clear();
    this.checklistObservers.clear();
    document.querySelectorAll(".bujo-ped-btn").forEach((b) => b.remove());
  }

  /* ---------------- settings ---------------- */

  async loadSettings() {
    // a fresh install starts from the settings Power Editor Fixes saved
    const saved = (await this.loadData()) ?? (await readLegacySettings(this)) ?? {};
    const d = cloneDefaults();
    this.settings = Object.assign(d, saved);
    // fill fields a hand-edited or older data.json may lack
    const bulletBase: Bullet = { char: " ", name: "", icon: "dot", color: "", text: "normal" };
    this.settings.bullets = (this.settings.bullets ?? []).map((b: Partial<Bullet>) => ({ ...bulletBase, ...b }));
    this.settings.signifiers = (this.settings.signifiers ?? []).map((g: Partial<Signifier>) => ({ symbol: "", name: "", color: "", ...g }));
    if (typeof this.settings.markScale !== "number") this.settings.markScale = 1;
    if (typeof this.settings.notePosition !== "number") this.settings.notePosition = 2;
    if (typeof this.settings.mobileIcons !== "boolean") this.settings.mobileIcons = true;
    if (typeof this.settings.activeCheckbox !== "boolean") this.settings.activeCheckbox = true;
    if (typeof this.settings.parentBullets !== "boolean") this.settings.parentBullets = true;
    if (typeof this.settings.mermaidLang !== "boolean") this.settings.mermaidLang = true;
    if (typeof this.settings.nativeHighlights !== "boolean") this.settings.nativeHighlights = true;
    if (typeof this.settings.linkFix !== "boolean") this.settings.linkFix = true;
    if (typeof this.settings.hiddenMarkup !== "boolean") this.settings.hiddenMarkup = true;
    if (typeof this.settings.compactCode !== "boolean") this.settings.compactCode = true;
    for (const k of ["codeSchemeLight", "codeSchemeDark"] as const) {
      if (!CODE_SCHEMES[this.settings[k]]) this.settings[k] = "";
    }
    // colours are Flexoki hue names; older saves held hex codes
    for (const b of this.settings.bullets) b.color = toHue(b.color);
    for (const g of this.settings.signifiers) g.color = toHue(g.color);
    // settings now kept by Obsidian Enhancements and Power Connect Enhancements
    for (const k of ["headingLight", "headingDark", "titleLight", "titleDark", "headingColors", "headingHues", "titleHue", "removeEmptiedFolders"]) delete (this.settings as unknown as Record<string, unknown>)[k];
    if (!Array.isArray(this.settings.retiredPlugins)) this.settings.retiredPlugins = [];
    delete (this.settings as { oldPluginHandled?: boolean }).oldPluginHandled;
  }

  private refreshSoon = debounce(() => this.refresh(), 300, true);

  async saveSettings() {
    await this.saveData(this.settings);
    this.refreshSoon();
  }

  /** Re-apply everything that depends on settings. */
  refresh() {
    this.bulletCache = null;
    this.applyStyles();
    this.rebuildEditorExtension();
    this.app.workspace.updateOptions();
    this.rerenderReadingViews();
    this.registerCommands();
    this.syncHighlightPatch();
    if (this.settings.toolbarButton) this.scanToolbars();
    else document.querySelectorAll(".bujo-ped-btn").forEach((b) => b.remove());
  }

  private applyStyles() {
    const s = this.settings;
    document.body.addClass("bujo-pe");
    document.body.toggleClass("bujo-style-classic", s.style === "classic");
    document.body.toggleClass("bujo-style-box", s.style === "box");
    document.body.toggleClass("pef-outline-fix", s.outlineFix);
    document.body.toggleClass("pef-mobile-icons", s.mobileIcons);
    document.body.toggleClass("pef-parent-bullets", s.parentBullets);
    document.body.toggleClass("pef-links", s.linkFix);
    document.body.toggleClass("pef-native-hl", s.nativeHighlights);
    document.body.toggleClass("pee-wysiwyg", s.hiddenMarkup);
    document.body.toggleClass("pee-compact-code", s.compactCode);
    document.body.toggleClass("pee-cs-light", !!s.codeSchemeLight);
    document.body.toggleClass("pee-cs-dark", !!s.codeSchemeDark);
    document.body.style.setProperty("--bujo-scale", String(s.markScale));
    if (!this.styleEl) {
      this.styleEl = document.head.createEl("style", { attr: { id: "bujo-pe-dynamic" } });
    }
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
    return `bujo-${ICONS[b.icon] ? b.icon : "dot"}`;
  }

  signifiers(): Signifier[] {
    return this.settings.signifiers.filter((g) => g.symbol.trim().length > 0);
  }

  /* ---------------- the plugins this one replaces ---------------- */

  /** Turn off the plugins this one replaces, once each. */
  private async retireOldPlugins() {
    const rest = "Power Connect Enhancements and Obsidian Enhancements have the rest of Power Editor Fixes.";
    if (await retirePlugins(this, OLD_PLUGINS, this.settings.retiredPlugins, rest)) await this.saveData(this.settings);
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

  /* ---------------- the menu ---------------- */

  private addBulletItems(menu: Menu, current: { isList: boolean; isTask: boolean; char: string | null } | null, pick: (char: string | null) => void, withNote: boolean) {
    const NOTE_POSITION = this.settings.notePosition; // index among the bullets; default third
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
      if (withNote && n === NOTE_POSITION) addNote();
      const c = b.char === "" ? " " : b.char;
      menu.addItem((i) =>
        i
          .setTitle(b.name)
          .setIcon(this.menuIcon(b))
          .setChecked(!!current?.isTask && current.char === c)
          .setSection("bujo-bullets")
          .onClick(() => pick(c))
      );
    });
    if (withNote && bullets.length <= NOTE_POSITION) addNote();
  }


  openMenu(editor: Editor, at: { x: number; y: number }) {
    const menu = new Menu();
    const lineText = editor.getLine(editor.getCursor().line);
    const current = parseLine(lineText);
    this.addBulletItems(menu, current, (c) => this.setBullet(editor, c), true);
    const sigs = this.signifiers();
    for (const g of sigs) {
      menu.addItem((i) => {
        i.setTitle(`${g.symbol}  ${g.name}`)
          .setChecked(hasSignifier(lineText, g.symbol))
          .setSection("bujo-signifiers")
          .onClick(() => this.toggleSignifier(editor, g.symbol));
      });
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
          setting?.openTabById(this.manifest.id);
        })
    );
    menu.showAtPosition(at);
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
    for (const id of this.commandIds) (this as { removeCommand?: (id: string) => void }).removeCommand?.(id);
    this.commandIds = [];
    const add: typeof this.addCommand = (cmd) => {
      this.commandIds.push(cmd.id);
      return this.addCommand(cmd);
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
    this.settings.signifiers.forEach((g) => {
      if (!g.symbol) return;
      const id = Array.from(g.symbol).map((ch) => ch.codePointAt(0)!.toString(16)).join("-");
      add({
        id: `toggle-signifier-${id}`,
        name: `Toggle signifier: ${g.name} ${g.symbol}`,
        editorCallback: (editor) => this.toggleSignifier(editor, g.symbol),
      });
    });
  }

  /* ---------------- Power Editor toolbar ---------------- */

  /** Power Editor (re)builds a `.ped-toolbar` as a direct child of each
   *  markdown view's container. Watch those containers (children only, not
   *  the editor inside) and add our button whenever a toolbar appears. */
  scanToolbars() {
    this.syncCodeLangs(); // Power Editor may have (re)loaded since the last scan
    this.syncHighlightPatch();
    for (const map of [this.barObservers, this.checklistObservers] as Map<Element, MutationObserver>[]) {
      for (const [el, mo] of map) {
        if (!el.isConnected) {
          mo.disconnect();
          map.delete(el);
        }
      }
    }
    for (const leaf of this.app.workspace.getLeavesOfType("markdown")) {
      const view = leaf.view;
      if (!(view instanceof MarkdownView)) continue;
      const c = view.containerEl;
      if (!this.barObservers.has(c)) {
        const mo = new MutationObserver(() => this.addToolbarButton(view));
        mo.observe(c, { childList: true });
        this.barObservers.set(c, mo);
      }
      this.addToolbarButton(view);
    }
  }

  /* ---------------- Link dialog ----------------
     Obsidian 1.10 gave every Modal a read-only `doc` (the window's
     document). Power Editor's Link dialog stores its own `doc` (the note
     being edited) in its constructor, so it throws and never opens. A
     setter lets such an assignment keep its value on that one dialog;
     Obsidian's own modal code reads modalEl.doc, so it is unaffected. */

  private restoreModalDoc: (() => void) | null = null;

  syncLinkFix() {
    if (!this.settings.linkFix) {
      this.restoreModalDoc?.();
      this.restoreModalDoc = null;
      return;
    }
    if (this.restoreModalDoc) return;
    let owner: object | null = Modal.prototype;
    while (owner && !Object.getOwnPropertyDescriptor(owner, "doc")) owner = Object.getPrototypeOf(owner);
    const desc = owner && Object.getOwnPropertyDescriptor(owner, "doc");
    if (!owner || !desc?.get || desc.set) return;
    const host = owner;
    Object.defineProperty(host, "doc", {
      ...desc,
      set(this: any, value: unknown) {
        Object.defineProperty(this, "doc", { value, writable: true, configurable: true, enumerable: true });
        if (this.plugin?.manifest?.id === "powereditor" && typeof this.insert === "function") improveLinkModal(this);
      },
    });
    this.restoreModalDoc = () => Object.defineProperty(host, "doc", desc);
  }

  private lastPress: { x: number; y: number } | null = null;

  private addRemoveLinkItem(menu: Menu, editor: Editor) {
    if (!this.settings.linkFix) return;
    const cm = (editor as any).cm as EditorView | undefined;
    let pos = editor.getCursor("from");
    if (cm && this.lastPress) {
      const at = cm.posAtCoords(this.lastPress, false);
      if (at != null) pos = editor.offsetToPos(at);
    }
    const found = linkAt(editor.getLine(pos.line), pos.ch);
    if (!found) return;
    menu.addItem((i) =>
      i
        .setTitle("Remove link")
        .setIcon("unlink")
        .setSection("selection")
        .onClick(() => editor.replaceRange(found.text, { line: pos.line, ch: found.start }, { line: pos.line, ch: found.end }))
    );
  }

  /* ---------------- native highlight colours ----------------
     Power Editor's highlight popover, block menu and highlight cleanup all
     reach its methods through `this`, so wrapping them on the instance is
     enough: the popover offers Obsidian's six colours, and the two menus
     lose Gray and Brown, which have no native colour. Whatever <mark> they
     still write is rewritten by markToNativeFilter. */

  private unpatchHighlights: (() => void) | null = null;
  private highlightOwner: unknown = null;

  syncHighlightPatch() {
    const ped = (this.app as any).plugins?.plugins?.powereditor;
    const want = this.settings.nativeHighlights && !!ped?.openColorPopover;
    if (this.unpatchHighlights && (!want || this.highlightOwner !== ped)) {
      this.unpatchHighlights();
      this.unpatchHighlights = null;
    }
    if (!want || this.unpatchHighlights) return;
    const own = (k: string) => Object.prototype.hasOwnProperty.call(ped, k);
    const saved: [string, boolean, unknown][] = ["openColorPopover", "applyColor", "openBlockMenu", "showHighlightSweepMenu"].map((k) => [k, own(k), ped[k]]);
    const orig = Object.fromEntries(saved.map(([k, , f]) => [k, f])) as Record<string, (...a: unknown[]) => unknown>;
    ped.openColorPopover = function (this: any, ed: Editor, anchor: HTMLElement, mode: string) {
      if (mode !== "hl") return orig.openColorPopover.call(this, ed, anchor, mode);
      openNativePopover(this, ed, anchor);
    };
    // applyColor parks the selection by its own output's length, so its
    // highlights are written natively here rather than rewritten afterwards
    ped.applyColor = function (this: any, ed: Editor, mode: string, hex: string | null) {
      if (mode !== "hl") return orig.applyColor.call(this, ed, mode, hex);
      applyNativeHighlight(ed, this, hex ? emojiForHex(hex) : null, !hex);
    };
    for (const k of ["openBlockMenu", "showHighlightSweepMenu"]) {
      if (typeof orig[k] !== "function") continue;
      ped[k] = function (this: unknown, ...a: unknown[]) {
        return withoutNonNativeItems(() => orig[k].apply(this, a));
      };
    }
    this.highlightOwner = ped;
    this.unpatchHighlights = () => {
      for (const [k, wasOwn, f] of saved) {
        if (wasOwn) ped[k] = f;
        else delete ped[k];
      }
    };
  }

  /** Obsidian selects an embed's source a moment after a click on it, which
   *  shows the note's name beside the embed (a block embed even moves down a
   *  line for it). It checks defaultPrevented first, so marking the click
   *  stops that and nothing else: links, checkboxes and buttons inside the
   *  embed keep their click, and Power Editor's image bar still opens. */
  private onEmbedClick(e: MouseEvent) {
    if (!this.settings.linkFix || e.defaultPrevented || e.button !== 0 || e.shiftKey) return;
    const t = e.target;
    if (!(t instanceof Element)) return;
    const embed = t.closest(".cm-content .internal-embed");
    if (!embed) return;
    const own = t.closest("a, button, input, label, select, textarea, [contenteditable=true], .interactive-child");
    if (own && embed.contains(own)) return;
    e.preventDefault();
  }

  /** Right-click on an embed in the editor (a note, block, drawing, image
   *  or PDF shown in place): a menu that removes it, or opens it. */
  private onEmbedMenu(e: MouseEvent) {
    if (!this.settings.linkFix) return;
    const t = e.target;
    if (!(t instanceof Element)) return;
    const embed = t.closest(".cm-content .internal-embed, .cm-content .cm-embed-block");
    if (!embed) return;
    const cmEl = embed.closest(".cm-editor");
    const cm = cmEl instanceof HTMLElement ? EditorView.findFromDOM(cmEl) : null;
    if (!cm) return;
    let pos: number;
    try {
      pos = cm.posAtDOM(embed);
    } catch {
      return;
    }
    const doc = cm.state.doc;
    const src = embed.getAttribute("src") ?? embed.querySelector(".internal-embed")?.getAttribute("src") ?? null;
    // the embed's own line, or (for a block widget) the line it starts on
    const spans = (n: number) => {
      const line = doc.line(n);
      const out: { from: number; to: number; target: string }[] = [];
      for (const m of line.text.matchAll(/!\[\[([^\]|]+)(?:\|[^\]]*)?\]\]|!\[[^\]]*\]\(([^)]*)\)/g)) {
        const from = line.from + (m.index ?? 0);
        out.push({ from, to: from + m[0].length, target: (m[1] ?? m[2] ?? "").trim() });
      }
      return out;
    };
    const n = doc.lineAt(Math.min(pos, doc.length)).number;
    const found = [n, n + 1, n - 1]
      .filter((k) => k >= 1 && k <= doc.lines)
      .flatMap(spans)
      .sort((a, b) => Math.abs(a.from - pos) - Math.abs(b.from - pos))
      .find((s) => !src || s.target === src || s.target.startsWith(src) || src.startsWith(s.target)) ;
    if (!found) return;
    e.preventDefault();
    e.stopPropagation();
    const menu = new Menu();
    const ped = (this.app as any).plugins?.plugins?.powereditor;
    const view = this.app.workspace.getActiveViewOfType(MarkdownView);
    if (ped?.openLinkDialog && view && (view.editor as any).cm === cm) {
      menu.addItem((i) =>
        i
          .setTitle("Edit embed…")
          .setIcon("pencil")
          .onClick(() => {
            const ed = view.editor;
            ed.setSelection(ed.offsetToPos(found.from), ed.offsetToPos(found.to));
            ped.openLinkDialog(ed);
          })
      );
    }
    menu.addItem((i) =>
      i
        .setTitle("Remove embed")
        .setIcon("trash-2")
        .onClick(() => {
          const line = doc.lineAt(found.from);
          const rest = (line.text.slice(0, found.from - line.from) + line.text.slice(found.to - line.from)).trim();
          // an embed on a line of its own takes the line with it
          const range = rest ? { from: found.from, to: found.to } : { from: line.from, to: Math.min(line.to + 1, doc.length) };
          cm.dispatch({ changes: { ...range, insert: "" }, userEvent: "delete" });
        })
    );
    menu.addItem((i) =>
      i
        .setTitle("Open")
        .setIcon("file")
        .onClick(() => {
          const file = this.app.workspace.getActiveFile();
          void this.app.workspace.openLinkText(found.target, file?.path ?? "", true);
        })
    );
    menu.showAtMouseEvent(e);
  }

  /* ---------------- extra code block languages ----------------
     Power Editor keeps its code block languages in a private array that
     both its "Code block" menu and its language picker read. Its picker
     filters that array, so a filter call made while the picker opens is
     where the array can be found; entries pushed into it then show up in
     both lists and in the block's language label. */

  private codeLangs: { owner: unknown; list: [string, string][] | null } | null = null;

  syncCodeLangs() {
    const ped = (this.app as any).plugins?.plugins?.powereditor;
    if (!this.settings.mermaidLang || !ped?.pickLanguageForFence) return this.removeCodeLangs();
    if (this.codeLangs?.owner !== ped) this.codeLangs = { owner: ped, list: findCodeLangs(ped) };
    const list = this.codeLangs?.list;
    if (!list || list.some(([v]) => v === "mermaid")) return;
    const after = list.findIndex(([v]) => v === "markdown");
    list.splice(after < 0 ? list.length : after + 1, 0, ["mermaid", "Mermaid"]);
  }

  removeCodeLangs() {
    const list = this.codeLangs?.list;
    const i = list?.findIndex(([v, label]) => v === "mermaid" && label === "Mermaid") ?? -1;
    if (list && i >= 0) list.splice(i, 1);
  }

  private addToolbarButton(view: MarkdownView) {
    if (!this.settings.toolbarButton) return;
    const bar = view.containerEl.querySelector(":scope > .ped-toolbar");
    if (!bar || bar.querySelector(":scope > .bujo-ped-btn")) return;
    const btn = createEl("button", {
      cls: "ped-btn bujo-ped-btn",
      attr: { "aria-label": "BuJo bullets & signifiers" },
    });
    setIcon(btn, "bujo-logo");
    btn.addEventListener("pointerdown", (e) => e.preventDefault()); // keep the editor's selection
    btn.addEventListener("click", () => {
      if (view.getMode() !== "source") return;
      const r = btn.getBoundingClientRect();
      this.openMenu(view.editor, { x: r.left, y: r.bottom + 4 });
    });
    const anchor = bar.querySelector(':scope > button[aria-label="Checklist"]');
    if (anchor) {
      anchor.insertAdjacentElement("afterend", btn);
      // Power Editor lights Checklist on any "- [c]" line; on a BuJo line the
      // BuJo button lights instead, so take Checklist's highlight back off.
      const mo = new MutationObserver(() => {
        if (anchor.classList.contains("is-active") && this.onBujoLine(view)) anchor.classList.remove("is-active");
      });
      mo.observe(anchor, { attributes: true, attributeFilter: ["class"] });
      this.checklistObservers.get(anchor)?.disconnect();
      this.checklistObservers.set(anchor, mo);
    } else bar.appendChild(btn);
    this.updateButtonState(view);
  }

  /** Whether the cursor's line carries one of the drawn BuJo bullets. */
  private onBujoLine(view: MarkdownView): boolean {
    if (view.getMode() !== "source") return false;
    const ed = view.editor;
    const p = parseLine(ed.getLine(ed.getCursor().line) ?? "");
    if (!p.isTask) return false;
    const b = this.bullets().find((x) => (x.char === "" ? " " : x.char) === p.char);
    return !!b && b.icon !== NATIVE;
  }

  private updateButtonState(view: MarkdownView) {
    const btn = view.containerEl.querySelector(":scope > .ped-toolbar > .bujo-ped-btn");
    if (!btn) return;
    const on = this.onBujoLine(view);
    btn.toggleClass("is-active", on);
    if (on) view.containerEl.querySelector(':scope > .ped-toolbar > button[aria-label="Checklist"]')?.removeClass("is-active");
  }

  private queueButtonState = debounce(
    () => {
      const view = this.app.workspace.getActiveViewOfType(MarkdownView);
      if (view) this.updateButtonState(view);
    },
    60,
    true
  );

  /* ---------------- right-click on a checkbox ---------------- */

  private onEditorCheckboxMenu(e: MouseEvent) {
    if (!this.settings.checkboxMenu) return;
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
    }, true);
    menu.showAtMouseEvent(e);
  }

  /* ---------------- reading view ---------------- */

  private postProcess(el: HTMLElement, ctx: MarkdownPostProcessorContext) {
    if (!el.querySelector("li")) return;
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
      }, true);
      menu.showAtMouseEvent(e);
    });
  }

  private sigRx: { re: RegExp; names: Map<string, string> } | null | undefined;

  /** Built once per settings change; reset in rebuildEditorExtension. */
  private signifierRegex(): { re: RegExp; names: Map<string, string> } | null {
    if (this.sigRx !== undefined) return this.sigRx;
    this.sigRx = this.buildSignifierRegex();
    return this.sigRx;
  }

  private buildSignifierRegex(): { re: RegExp; names: Map<string, string> } | null {
    const sigs = this.signifiers().slice().sort((a, b) => b.symbol.length - a.symbol.length);
    if (!sigs.length) return null;
    const names = new Map(sigs.map((g) => [g.symbol, g.name]));
    return { re: new RegExp(sigs.map((g) => escapeRe(g.symbol)).join("|"), "gu"), names };
  }

  /** Wrap signifiers in list items' text: one walk over the section, rather
   *  than one per list item (which re-walked nested lists at every level). */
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
      rx.re.lastIndex = 0; // matchAll starts where the last test() left the shared regex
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

  /* ---------------- live preview signifiers ---------------- */

  private rebuildEditorExtension() {
    this.editorExt.length = 0;
    this.sigRx = undefined;
    this.editorExt.push(
      EditorView.updateListener.of((u) => {
        if (this.settings.toolbarButton && (u.selectionSet || u.docChanged || u.focusChanged)) this.queueButtonState();
      })
    );
    if (this.settings.activeCheckbox) this.editorExt.push(Prec.highest(activeCheckboxPlugin()));
    if (this.settings.nativeHighlights) this.editorExt.push(markToNativeFilter());
    if (this.settings.hiddenMarkup) this.editorExt.push(wysiwygEditing());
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
    /** After typing, rescan only the lines the change touched: mapping keeps
     *  every other mark where it was, so a keystroke costs one line, not the
     *  whole screen. */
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

/** Power Editor hides "- [ ]" while you edit a task line and is meant to put
 *  its own checkbox there ("Live checkboxes while editing"). From the second
 *  line you click into on, its box and Obsidian's both end up empty, so the
 *  line shows no checkbox at all. This draws one, at the highest precedence so
 *  it wins over both, on every task line the selection touches. */
function activeCheckboxPlugin() {
  const build = (view: EditorView): DecorationSet => {
    const b = new RangeSetBuilder<Decoration>();
    if (!document.body.classList.contains("ped-wys")) return b.finish(); // nothing is hidden without Power Editor
    const doc = view.state.doc;
    const lines = new Set<number>();
    for (const r of view.state.selection.ranges) {
      for (const v of view.visibleRanges) {
        // only lines both selected and on screen: Select All in a long note
        // must not walk every line
        const from = Math.max(r.from, v.from);
        const to = Math.min(r.to, v.to);
        if (from > to) continue;
        const a = doc.lineAt(from).number;
        const z = doc.lineAt(to).number;
        for (let n = a; n <= z; n++) lines.add(n);
      }
    }
    for (const n of [...lines].sort((x, y) => x - y)) {
      const line = doc.line(n);
      const m = TASK_PREFIX.exec(line.text);
      if (!m) continue;
      const from = line.from + m[1].length;
      b.add(from, from + m[2].length, Decoration.replace({ widget: new ActiveBoxWidget(m[3]) }));
    }
    return b.finish();
  };
  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      constructor(view: EditorView) {
        this.decorations = build(view);
      }
      update(u: ViewUpdate) {
        if (u.docChanged || u.selectionSet || u.viewportChanged) this.decorations = build(u.view);
      }
    },
    { decorations: (v) => v.decorations }
  );
}

/** Open Power Editor's language picker on a stand-in one-line note, catch the
 *  language array its list is filtered from, and close the picker again. */
function findCodeLangs(ped: any): [string, string][] | null {
  const proto = Array.prototype as any;
  const filter = proto.filter;
  let list: [string, string][] | null = null;
  proto.filter = function (this: unknown[], ...args: unknown[]) {
    const first = this[0];
    if (!list && Array.isArray(first) && first[1] === "Plain text" && this.length > 10) list = this as [string, string][];
    return filter.apply(this, args);
  };
  try {
    const fake = { getValue: () => "```", getLine: () => "```", focus() {}, replaceRange() {} };
    ped.pickLanguageForFence(fake, 0);
  } catch {
    /* a Power Editor that changed shape: leave its list alone */
  } finally {
    proto.filter = filter;
    try {
      ped.closeLangPicker?.();
    } catch {
      /* nothing open */
    }
  }
  return list;
}

/** The link around column `ch` of a line: a wikilink or a markdown link (not
 *  an embed), its span, and the text it shows. */
export function linkAt(line: string, ch: number): { start: number; end: number; text: string } | null {
  const res = [/(?<!!)\[\[([^\]|]+)(?:\|([^\]]*))?\]\]/g, /(?<![!\]])\[((?:[^\]\\]|\\.)*)\]\(([^)]*)\)/g];
  for (const [n, re] of res.entries()) {
    let m: RegExpExecArray | null;
    while ((m = re.exec(line))) {
      const start = m.index;
      const end = start + m[0].length;
      if (ch < start || ch > end) continue;
      const text = n === 0 ? (m[2] ?? m[1].replace(/#\^?/, " > ")).trim() : m[1];
      return { start, end, text };
    }
  }
  return null;
}

/** Extend Power Editor's Link dialog: a Remove link button when it is
 *  editing a link, and an Address that is a [[wikilink]] (what "Copy link
 *  to block" gives) written as a wikilink rather than wrapped in (...). */
function improveLinkModal(modal: any) {
  modal.pefEmbed = false;
  const onOpen = modal.onOpen;
  modal.onOpen = function (this: any, ...args: unknown[]) {
    onOpen.apply(this, args);
    const setEmbed = addEmbedToggle(this);
    if (openOnEmbed(this, setEmbed)) return;
    const from = this.replaceFrom;
    const to = this.replaceTo;
    if (!from || !to || from.line !== to.line || from.ch === to.ch) return;
    let line = "";
    try {
      line = this.doc.line(from.line);
    } catch {
      return;
    }
    if (typeof line !== "string") return;
    const found = linkAt(line, from.ch);
    if (!found || found.start !== from.ch || found.end !== to.ch) return;
    const btns: HTMLElement | null = this.contentEl.querySelector(".ped-modal-btns");
    if (!btns) return;
    const remove = createEl("button", { text: "Remove link", cls: "mod-warning pef-link-remove" });
    btns.prepend(remove);
    remove.addEventListener("click", () => {
      this.close();
      this.doc.replace(from, to, found.text);
    });
  };
  // with Embed on, the note search lists every file (drawings, images, PDFs)
  const populate = modal.populate;
  modal.populate = function (this: any, query: string) {
    if (!this.pefEmbed) return populate.call(this, query);
    const vault = this.app.vault;
    const getMd = vault.getMarkdownFiles;
    vault.getMarkdownFiles = () => vault.getFiles();
    try {
      return populate.call(this, query);
    } finally {
      vault.getMarkdownFiles = getMd;
    }
  };
  const insert = modal.insert;
  modal.insert = function (this: any, ...args: unknown[]) {
    const address = (this.address ?? "").trim();
    const wiki = /^!?\[\[([^\]|]+)(?:\|[^\]]*)?\]\]$/.exec(address);
    const display = (this.text ?? "").trim();
    const write = (out: string) => {
      this.close();
      this.doc.replace(this.replaceFrom, this.replaceTo, out);
    };
    if (this.pefEmbed) {
      if (this.picked) return write(`![[${this.app.metadataCache.fileToLinktext(this.picked, this.view?.file?.path ?? "", true)}]]`);
      if (wiki) return write(`![[${wiki[1]}]]`);
      if (address) return write(`![${display}](${address})`);
      return insert.apply(this, args); // lets Power Editor say what is missing
    }
    if (!this.picked && wiki) return write(display && display !== wiki[1] ? `[[${wiki[1]}|${display}]]` : `[[${wiki[1]}]]`);
    return insert.apply(this, args);
  };
}

/** When the dialog opened on an embed (the cursor or selection inside
 *  ![[…]]), edit that embed: Embed on, its target as the Address, and a
 *  Remove embed button. */
function openOnEmbed(modal: any, setEmbed: (on: boolean) => void): boolean {
  const from = modal.replaceFrom;
  const to = modal.replaceTo;
  if (!from || !to || from.line !== to.line) return false;
  let line: unknown;
  try {
    line = modal.doc.line(from.line);
  } catch {
    return false;
  }
  if (typeof line !== "string") return false;
  const found = embedAt(line, from.ch, to.ch);
  if (!found) return false;
  const start = { line: from.line, ch: found.start };
  const end = { line: from.line, ch: found.end };
  modal.replaceFrom = start;
  modal.replaceTo = end;
  modal.picked = null;
  modal.text = "";
  modal.address = /^[a-z]+:\/\//i.test(found.target) ? found.target : `[[${found.target}]]`;
  const inputs: HTMLInputElement[] = Array.from(modal.contentEl.querySelectorAll(".setting-item-control input[type=text]"));
  if (inputs[0]) inputs[0].value = "";
  if (inputs[1]) inputs[1].value = modal.address;
  setEmbed(true);
  modal.titleEl?.setText("Embed");
  const btns: HTMLElement | null = modal.contentEl.querySelector(".ped-modal-btns");
  if (btns) {
    const remove = createEl("button", { text: "Remove embed", cls: "mod-warning pef-link-remove" });
    btns.prepend(remove);
    remove.addEventListener("click", () => {
      modal.close();
      const rest = (line as string).slice(0, found.start) + (line as string).slice(found.end);
      // an embed alone on its line takes the line with it
      if (!rest.trim()) modal.doc.replace({ line: from.line, ch: 0 }, { line: from.line, ch: (line as string).length }, "");
      else modal.doc.replace(start, end, "");
    });
  }
  return true;
}

/** An "Embed" switch in the Link dialog: writes ![[…]] (a note, a block,
 *  an Excalidraw drawing, an image or a PDF shown in place) instead of a link. */
function addEmbedToggle(modal: any): (on: boolean) => void {
  const anchor: HTMLElement | null = modal.contentEl.querySelector(".ped-label");
  const row = createDiv({ cls: "setting-item pef-embed-toggle" });
  const info = row.createDiv({ cls: "setting-item-info" });
  info.createDiv({ cls: "setting-item-name", text: "Embed" });
  info.createDiv({ cls: "setting-item-description", text: "Show the note, block, drawing or image in place, instead of a link to it." });
  const control = row.createDiv({ cls: "setting-item-control" });
  const toggle = control.createDiv({ cls: "checkbox-container" });
  toggle.createEl("input", { type: "checkbox", attr: { tabindex: "0" } });
  const set = (on: boolean) => {
    modal.pefEmbed = on;
    toggle.toggleClass("is-enabled", on);
    const search: HTMLInputElement | null = modal.contentEl.querySelector(".ped-link-search");
    search?.setAttr("placeholder", on ? "Search notes, drawings and files by name…" : "Search notes by name…");
    modal.populate(search?.value ?? "");
  };
  toggle.addEventListener("click", () => set(!modal.pefEmbed));
  if (anchor) anchor.before(row);
  else modal.contentEl.append(row);
  return set;
}

/** The embed (![[…]] or ![…](…)) on a line that covers [from, to], if any. */
export function embedAt(line: string, from: number, to = from): { start: number; end: number; target: string } | null {
  for (const m of line.matchAll(/!\[\[([^\]|]+)(?:\|[^\]]*)?\]\]|!\[[^\]]*\]\(([^)]*)\)/g)) {
    const start = m.index ?? 0;
    const end = start + m[0].length;
    if (from >= start && to <= end) return { start, end, target: (m[1] ?? m[2] ?? "").trim() };
  }
  return null;
}
