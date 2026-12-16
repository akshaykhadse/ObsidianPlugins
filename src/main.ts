import {
  addIcon,
  debounce,
  Editor,
  MarkdownPostProcessorContext,
  MarkdownView,
  Menu,
  Notice,
  Plugin,
  setIcon,
  TFile,
} from "obsidian";
import { Extension, RangeSetBuilder } from "@codemirror/state";
import { Decoration, DecorationSet, EditorView, ViewPlugin, ViewUpdate } from "@codemirror/view";
import { buildCss } from "./css";
import { ICONS, iconForAddIcon } from "./icons";
import { applyEdit, hasSignifier, LineEdit, parseLine, setBulletEdit, signifierEdit } from "./lines";
import { Bullet, cloneDefaults, NATIVE, Settings, Signifier } from "./settings";
import { BujoSettingTab } from "./settings-tab";

const OLD_PLUGIN_ID = "bujo-bullets";
const LIST_LINE = /^\s*(?:>\s?)*\s*(?:[-*+]|\d+[.)])[ \t]/;

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export default class BujoPowerEditor extends Plugin {
  settings!: Settings;
  private styleEl: HTMLStyleElement | null = null;
  private editorExt: Extension[] = [];
  private barObservers = new Map<HTMLElement, MutationObserver>();
  private swallowClick = false;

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

    this.rebuildEditorExtension();
    this.registerEditorExtension(this.editorExt);
    this.registerMarkdownPostProcessor((el, ctx) => this.postProcess(el, ctx));
    this.registerCommands();

    // clicking a BuJo mark that has a "click switches to" partner ([.] <-> [X]).
    // On window, in the capture phase, so it runs before Obsidian's and Power
    // Editor's own checkbox handlers (Power Editor would make it [ ] / [x]).
    this.registerDomEvent(window, "mousedown", (e) => this.onBoxPress(e), { capture: true });
    this.registerDomEvent(
      window,
      "click",
      (e) => {
        if (!this.swallowClick) return;
        this.swallowClick = false;
        if (this.isBox(e.target)) {
          e.preventDefault();
          e.stopImmediatePropagation();
        }
      },
      { capture: true }
    );

    // right-click on a checkbox in Live Preview / Power Editor's live checkboxes
    this.registerDomEvent(document, "contextmenu", (e) => this.onEditorCheckboxMenu(e), { capture: true });

    this.app.workspace.onLayoutReady(() => {
      this.scanToolbars();
      void this.retireOldPlugin();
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
    this.styleEl?.remove();
    document.body.removeClass("bujo-pe", "bujo-style-classic", "bujo-style-box", "bujo-notes-dashes", "bujo-sig-tips");
    for (const mo of this.barObservers.values()) mo.disconnect();
    this.barObservers.clear();
    document.querySelectorAll(".bujo-ped-btn").forEach((b) => b.remove());
  }

  /* ---------------- settings ---------------- */

  async loadSettings() {
    const saved = (await this.loadData()) ?? {};
    this.settings = Object.assign(cloneDefaults(), saved);
    // v1 drew [ ] and [x] as BuJo marks; they are normal checkboxes now
    if ((saved.version ?? 1) < 2) {
      for (const b of this.settings.bullets) {
        if ((b.char === " " || b.char === "") && b.icon === "dot") b.icon = NATIVE;
        if (b.char === "x" && b.icon === "x") b.icon = NATIVE;
      }
    }
    // v3: done tasks are no longer struck through
    if ((saved.version ?? 1) < 3) {
      for (const b of this.settings.bullets) if (b.char === "x" && b.text === "faint-strike") b.text = "faint";
    }
    // v4: BuJo task [.] and BuJo done [X], next to the plain checkboxes
    if ((saved.version ?? 1) < 4) {
      const list = this.settings.bullets;
      if (!list.some((b) => b.char === "." || b.char === "X")) {
        const at = list.findIndex((b) => b.char === "x") + 1 || list.length;
        list.splice(at, 0, ...cloneDefaults().bullets.filter((b) => b.char === "." || b.char === "X"));
      }
    }
    // v5: [.] / [X] are the BuJo Task and Done; plain checkboxes are left to
    // Power Editor's checklist button and drop out of the BuJo menu
    if ((saved.version ?? 1) < 5) {
      const list = this.settings.bullets;
      const rename: Record<string, [string, string]> = {
        ".": ["BuJo task", "Task"],
        X: ["BuJo done", "Done"],
        " ": ["Task", "Checkbox"],
        x: ["Done", "Checkbox ticked"],
      };
      for (const b of list) {
        const r = rename[b.char];
        if (r && b.name === r[0]) b.name = r[1];
      }
      const bujo = list.filter((b) => b.char === "." || b.char === "X");
      const rest = list.filter((b) => !(b.char === "." || b.char === "X"));
      this.settings.bullets = [...bujo, ...rest];
    }
    // v6: only the BuJo task dot is smaller
    if ((saved.version ?? 1) < 6) {
      for (const b of this.settings.bullets) if (b.char === "." && b.icon === "dot") b.icon = "small-dot";
    }
    if ((saved.version ?? 1) < 6) {
      this.settings.version = 6;
      if (Object.keys(saved).length) await this.saveData(this.settings);
    }
  }

  private refreshSoon = debounce(() => this.refresh(), 300, true);

  async saveSettings() {
    await this.saveData(this.settings);
    this.refreshSoon();
  }

  /** Re-apply everything that depends on settings. */
  refresh() {
    this.applyStyles();
    this.rebuildEditorExtension();
    this.app.workspace.updateOptions();
    this.rerenderReadingViews();
    if (this.settings.toolbarButton) this.scanToolbars();
    else document.querySelectorAll(".bujo-ped-btn").forEach((b) => b.remove());
  }

  private applyStyles() {
    const s = this.settings;
    document.body.addClass("bujo-pe");
    document.body.toggleClass("bujo-style-classic", s.style === "classic");
    document.body.toggleClass("bujo-style-box", s.style === "box");
    document.body.toggleClass("bujo-notes-dashes", s.notesAsDashes);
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

  bullets(): Bullet[] {
    const seen = new Set<string>();
    return this.settings.bullets.filter((b) => {
      const c = b.char === "" ? " " : b.char;
      if (c.length !== 1 || seen.has(c)) return false;
      seen.add(c);
      return true;
    });
  }

  menuIcon(b: Bullet): string {
    if (b.icon === NATIVE) return b.char === " " || b.char === "" ? "square" : "square-check";
    return `bujo-${ICONS[b.icon] ? b.icon : "dot"}`;
  }

  signifiers(): Signifier[] {
    return this.settings.signifiers.filter((g) => g.symbol.trim().length > 0);
  }

  /* ---------------- the old BuJo Bullets plugin ---------------- */

  private async retireOldPlugin() {
    if (this.settings.oldPluginHandled) return;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const plugins = (this.app as any).plugins;
    try {
      if (plugins?.enabledPlugins?.has(OLD_PLUGIN_ID)) {
        await plugins.disablePluginAndSave(OLD_PLUGIN_ID);
        new Notice('BuJo for Power Editor turned off the old "BuJo Bullets" plugin, which it replaces.', 8000);
      }
    } catch (e) {
      console.error("bujo-power-editor: could not turn off bujo-bullets", e);
    }
    this.settings.oldPluginHandled = true;
    await this.saveData(this.settings);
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
    for (const b of this.bullets()) {
      const c = b.char === "" ? " " : b.char;
      if (b.icon === NATIVE && !(current?.isTask && current.char === c)) continue; // plain checkboxes stay out of the BuJo menu
      menu.addItem((i) =>
        i
          .setTitle(b.name)
          .setIcon(this.menuIcon(b))
          .setChecked(!!current?.isTask && current.char === c)
          .setSection("bujo-bullets")
          .onClick(() => pick(c))
      );
    }
    if (withNote) {
      menu.addItem((i) =>
        i
          .setTitle("Note")
          .setIcon("bujo-dash")
          .setChecked(!!current && current.isList && !current.isTask)
          .setSection("bujo-bullets")
          .onClick(() => pick(null))
      );
    }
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

  private registerCommands() {
    this.addCommand({
      id: "open-menu",
      name: "Open bullets & signifiers menu",
      icon: "bujo-logo",
      editorCallback: (editor) => this.openMenu(editor, this.cursorPoint(editor)),
    });
    for (const b of this.settings.bullets) {
      const c = b.char === "" ? " " : b.char;
      const id = c === " " ? "space" : c.charCodeAt(0).toString(16);
      this.addCommand({
        id: `set-bullet-${id}`,
        name: `Set bullet: ${b.name} [${c}]`,
        icon: this.menuIcon(b),
        editorCallback: (editor) => this.setBullet(editor, c),
      });
    }
    this.addCommand({
      id: "set-bullet-note",
      name: "Set bullet: Note (plain list item)",
      icon: "bujo-dash",
      editorCallback: (editor) => this.setBullet(editor, null),
    });
    this.settings.signifiers.forEach((g) => {
      if (!g.symbol) return;
      const id = Array.from(g.symbol).map((ch) => ch.codePointAt(0)!.toString(16)).join("-");
      this.addCommand({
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
    for (const [el, mo] of this.barObservers) {
      if (!el.isConnected) {
        mo.disconnect();
        this.barObservers.delete(el);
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
      this.register(() => mo.disconnect());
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

  /* ---------------- clicking a mark ---------------- */

  private isBox(t: EventTarget | null): t is HTMLInputElement {
    return t instanceof HTMLInputElement && t.classList.contains("task-list-item-checkbox");
  }

  private onBoxPress(e: MouseEvent) {
    if (e.button !== 0 || !this.isBox(e.target)) return;
    const box = e.target;
    const char = box.getAttribute("data-task") ?? "";
    const b = this.bullets().find((x) => x.char === char && x.clickTo && x.clickTo.length === 1);
    if (!b) return;
    const next = b.clickTo!;
    const cmEl = box.closest(".cm-editor");
    if (cmEl instanceof HTMLElement) {
      const cm = EditorView.findFromDOM(cmEl);
      if (!cm) return;
      let line;
      try {
        line = cm.state.doc.lineAt(cm.posAtDOM(box));
      } catch {
        return;
      }
      const p = parseLine(line.text);
      if (!p.isTask || p.char !== char) return;
      const edit = setBulletEdit(line.text, next);
      this.swallow(e);
      if (edit) cm.dispatch({ changes: { from: line.from + edit.from, to: line.from + edit.to, insert: edit.insert } });
      return;
    }
    const path = box.getAttribute("data-bujo-path");
    const lineNo = Number(box.getAttribute("data-bujo-line"));
    if (!path || Number.isNaN(lineNo)) return;
    const file = this.app.vault.getAbstractFileByPath(path);
    if (!(file instanceof TFile)) return;
    this.swallow(e);
    void this.app.vault.process(file, (data) => {
      const lines = data.split("\n");
      const text = lines[lineNo];
      if (text === undefined || parseLine(text).char !== char) return data;
      lines[lineNo] = applyEdit(text, setBulletEdit(text, next));
      return lines.join("\n");
    });
  }

  private swallow(e: MouseEvent) {
    e.preventDefault();
    e.stopImmediatePropagation();
    this.swallowClick = true;
    window.setTimeout(() => (this.swallowClick = false), 800);
  }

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
    const items = el.findAll("li");
    if (!items.length) return;
    this.markSignifiersIn(items);
    const info = ctx.getSectionInfo(el);
    if (info) {
      for (const li of items) {
        const rel = li.getAttribute("data-line");
        const box = li.querySelector(":scope > input.task-list-item-checkbox, :scope > p > input.task-list-item-checkbox");
        if (box && rel !== null) {
          box.setAttribute("data-bujo-line", String(info.lineStart + Number(rel)));
          box.setAttribute("data-bujo-path", ctx.sourcePath);
        }
      }
    }
    if (!this.settings.checkboxMenu) return;
    for (const li of items) {
      if (!li.hasClass("task-list-item")) continue;
      const box = li.querySelector<HTMLInputElement>(":scope > input.task-list-item-checkbox, :scope > p > input.task-list-item-checkbox");
      if (!box) continue;
      box.addEventListener("contextmenu", (e: MouseEvent) => {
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
  }

  private signifierRegex(): { re: RegExp; names: Map<string, string> } | null {
    const sigs = this.signifiers().slice().sort((a, b) => b.symbol.length - a.symbol.length);
    if (!sigs.length) return null;
    const names = new Map(sigs.map((g) => [g.symbol, g.name]));
    return { re: new RegExp(sigs.map((g) => escapeRe(g.symbol)).join("|"), "gu"), names };
  }

  private markSignifiersIn(items: HTMLElement[]) {
    const rx = this.signifierRegex();
    if (!rx) return;
    for (const li of items) {
      const texts: Text[] = [];
      const walker = document.createTreeWalker(li, NodeFilter.SHOW_TEXT, {
        acceptNode: (n) => {
          const p = n.parentElement;
          if (!p || p.closest("li") !== li || p.closest("code, pre, .bujo-signifier, .math")) return NodeFilter.FILTER_REJECT;
          return NodeFilter.FILTER_ACCEPT;
        },
      });
      for (let n = walker.nextNode(); n; n = walker.nextNode()) texts.push(n as Text);
      for (const node of texts) {
        const s = node.data;
        rx.re.lastIndex = 0;
        if (!rx.re.test(s)) continue;
        rx.re.lastIndex = 0;
        const frag = document.createDocumentFragment();
        let last = 0;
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
  }

  /* ---------------- live preview signifiers ---------------- */

  private rebuildEditorExtension() {
    this.editorExt.length = 0;
    this.editorExt.push(
      EditorView.updateListener.of((u) => {
        if (u.selectionSet || u.docChanged || u.focusChanged) this.queueButtonState();
      })
    );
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
    const build = (view: EditorView): DecorationSet => {
      const b = new RangeSetBuilder<Decoration>();
      for (const { from, to } of view.visibleRanges) {
        let pos = from;
        while (pos <= to) {
          const line = view.state.doc.lineAt(pos);
          if (LIST_LINE.test(line.text)) {
            rx.re.lastIndex = 0;
            for (const m of line.text.matchAll(rx.re)) {
              const start = line.from + (m.index ?? 0);
              b.add(start, start + m[0].length, markFor(m[0]));
            }
          }
          pos = line.to + 1;
        }
      }
      return b.finish();
    };
    this.editorExt.push(
      ViewPlugin.fromClass(
        class {
          decorations: DecorationSet;
          constructor(view: EditorView) {
            this.decorations = build(view);
          }
          update(u: ViewUpdate) {
            if (u.docChanged || u.viewportChanged) this.decorations = build(u.view);
          }
        },
        { decorations: (v) => v.decorations }
      )
    );
  }
}
