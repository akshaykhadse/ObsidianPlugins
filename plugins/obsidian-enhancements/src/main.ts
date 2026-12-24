import { EditorView } from "@codemirror/view";
import { App, Plugin, PluginSettingTab, Setting } from "obsidian";
import { FLEXOKI, HUE_OPTIONS, hueVar, paletteCss, toHue } from "../../../shared/flexoki";
import { LEGACY_ID, LEGACY_NAME, readLegacySettings, retirePlugins } from "../../../shared/takeover";
import { BujoFeature, loadBujoSettings, PEE_ID, PEE_NAME } from "./bujo/feature";
import type { Settings as BujoSettings } from "./bujo/settings";
import { cloneDefaults as bujoDefaults } from "./bujo/settings";
import { renderBujoSettings } from "./bujo/settings-ui";
import { Bars, effectiveReveal, FOCUS_DEFAULTS, FocusFeature, FocusSettings, loadFocusSettings, revealChoices } from "./focus";

interface Settings {
  headingColors: boolean; // a colour per heading level
  headingHues: string[]; // H1..H6, Flexoki hue names, "#rrggbb" for an own colour, "" = theme colour
  titleHue: string; // the note title at the top of the page
  headingTheme: string; // a key of HEADING_THEMES, or "custom" once a colour is changed by hand
  bujo: BujoSettings; // bullet journal bullets and signifiers
  bars: FocusSettings; // hiding the tab bar, path bar and format bar
  tightTables: boolean; // less space between a table and the text above it
  tightCellLists: boolean; // bullets in table cells without Obsidian's extra list indent
  tightInk: boolean; // no empty line above and below the Ink plugin's blocks in Live Preview
  inkWidth: number; // width in px of the Ink plugin's handwriting blocks on computers, 0 = the note's full width
  inkWidthMobile: number; // the same on tablets and phones
  retiredPlugins: string[]; // ids of replaced plugins already turned off
}

/** Ready-made sets of Flexoki hues for the title and H1 to H6. */
const HEADING_THEMES: Record<string, { label: string; title: string; headings: string[] }> = {
  default: { label: "Default", title: "red", headings: ["blue", "orange", "cyan", "purple", "magenta", "grey"] },
  rainbow: { label: "Rainbow", title: "magenta", headings: ["red", "orange", "yellow", "green", "cyan", "blue"] },
  ocean: { label: "Ocean", title: "blue", headings: ["cyan", "blue", "purple", "cyan", "blue", "grey"] },
  sunset: { label: "Sunset", title: "red", headings: ["orange", "magenta", "yellow", "red", "orange", "grey"] },
  forest: { label: "Forest", title: "green", headings: ["green", "cyan", "yellow", "green", "cyan", "grey"] },
  berry: { label: "Berry", title: "magenta", headings: ["purple", "magenta", "red", "purple", "magenta", "grey"] },
  accent: { label: "Title and H1 only", title: "blue", headings: ["blue", "", "", "", "", ""] },
};
const CUSTOM = "custom";

const DEFAULTS: Settings = {
  headingColors: true,
  headingHues: [...HEADING_THEMES.default.headings],
  titleHue: HEADING_THEMES.default.title,
  headingTheme: "default",
  bujo: bujoDefaults(),
  bars: { ...FOCUS_DEFAULTS },
  tightTables: false,
  tightCellLists: false,
  tightInk: true,
  inkWidth: 0,
  inkWidthMobile: 0,
  retiredPlugins: [],
};
// Power Editor Enhancements held the bullet journal before it moved here
const OLD_PLUGINS: [string, string][] = [
  [LEGACY_ID, LEGACY_NAME],
  [PEE_ID, PEE_NAME],
];
const BODY = "oe-heading-colors";
const TIGHT_TABLES = "oe-tight-tables";
const TIGHT_CELL_LISTS = "oe-tight-cell-lists";
const TIGHT_INK = "oe-tight-ink";
const HEX = /^#[0-9a-f]{6}$/i;
const OWN = "own";
/** CSS colour for a saved value: a Flexoki hue (follows light and dark mode) or an own hex colour. */
const hue = (h: string) => (HEX.test(h) ? h : hueVar(h, "oe"));
/** A saved colour: a Flexoki hue, an own hex colour that is not one, or "". */
const toColour = (v: string) => toHue(v) || (HEX.test(v) ? v.toLowerCase() : "");

/** Additions to Obsidian itself that do not depend on another plugin. */
export default class ObsidianEnhancements extends Plugin {
  settings: Settings = JSON.parse(JSON.stringify(DEFAULTS));
  private styleEl: HTMLStyleElement | null = null;
  bujo!: BujoFeature;
  focus!: FocusFeature;

  async onload() {
    await this.loadSettings();
    this.applyStyles();
    this.bujo = new BujoFeature(this, this.settings.bujo);
    this.bujo.load();
    this.focus = new FocusFeature(this, this.settings.bars, () => this.saveData(this.settings));
    this.focus.load();
    this.addSettingTab(new ObsidianEnhancementsSettingTab(this.app, this));
    this.registerDomEvent(document, "transitionend", (e) => this.inkSettled(e), true);
    this.app.workspace.onLayoutReady(async () => {
      const rest = "Its bullet journal is now part of Obsidian Enhancements.";
      if (await retirePlugins(this, OLD_PLUGINS, this.settings.retiredPlugins, rest)) await this.saveData(this.settings);
    });
  }

  onunload() {
    this.styleEl?.remove();
    document.body.removeClass(BODY);
    document.body.removeClass(TIGHT_TABLES);
    document.body.removeClass(TIGHT_CELL_LISTS);
    document.body.removeClass(TIGHT_INK);
    this.bujo?.unload();
    this.focus?.unload();
  }

  /**
   * Ink keeps a block's line at least as tall as the block (min-height on its
   * widget root) so the note does not jump while the block is redrawn. It
   * takes that height while the block is still sliding between sizes, e.g.
   * when an edit is finished, so the line can stay taller than the block
   * until the note is reopened. Take it again once the slide has ended.
   */
  private inkSettled(e: TransitionEvent) {
    const t = e.target;
    if (!this.settings.tightInk || e.propertyName !== "height" || !(t instanceof HTMLElement)) return;
    if (!t.matches(".ddc_ink_resize-container")) return;
    const root = t.closest<HTMLElement>(".ddc_ink_widget-root");
    const block = root?.querySelector<HTMLElement>(".ddc_ink_writing-embed, .ddc_ink_drawing-embed");
    if (!root || !block || !root.style.minHeight) return;
    const h = block.offsetHeight;
    if (h <= 0 || `${h}px` === root.style.minHeight) return;
    root.style.minHeight = `${h}px`;
    EditorView.findFromDOM(root)?.requestMeasure();
  }

  async loadSettings() {
    const own = await this.loadData();
    // a fresh install starts from the settings Power Editor Fixes saved
    const saved = own ?? (await readLegacySettings(this)) ?? {};
    const d: Settings = JSON.parse(JSON.stringify(DEFAULTS));
    // colours are Flexoki hue names; older saves held hex codes
    const hues: unknown[] = Array.isArray(saved.headingHues) ? saved.headingHues : Array.isArray(saved.headingLight) ? saved.headingLight : [];
    const title = saved.titleHue ?? saved.titleLight;
    this.settings = {
      headingColors: typeof saved.headingColors === "boolean" ? saved.headingColors : d.headingColors,
      headingHues: d.headingHues.map((h, i) => (typeof hues[i] === "string" ? toColour(hues[i] as string) : h)),
      titleHue: typeof title === "string" ? toColour(title) : d.titleHue,
      headingTheme: d.headingTheme,
      bujo: await loadBujoSettings(this, own?.bujo),
      bars: loadFocusSettings(own?.bars),
      tightTables: typeof own?.tightTables === "boolean" ? own.tightTables : d.tightTables,
      tightCellLists: typeof own?.tightCellLists === "boolean" ? own.tightCellLists : d.tightCellLists,
      tightInk: typeof own?.tightInk === "boolean" ? own.tightInk : d.tightInk,
      inkWidth: inkWidth(own?.inkWidth),
      inkWidthMobile: inkWidth(own?.inkWidthMobile),
      retiredPlugins: own && Array.isArray(own.retiredPlugins) ? own.retiredPlugins : [],
    };
    // older saves have no theme: name the one their colours match, if any
    const t = saved.headingTheme;
    this.settings.headingTheme = typeof t === "string" && (t === CUSTOM || HEADING_THEMES[t]) ? t : matchTheme(this.settings);
  }

  async saveSettings() {
    await this.saveData(this.settings);
    this.applyStyles();
  }

  /** Save after a bullet journal change and redraw what depends on it. */
  async saveBujo() {
    await this.saveData(this.settings);
    this.bujo.refreshSoon();
  }

  /** Obsidian's themes read --h1-color … --h6-color and --inline-title-color. */
  applyStyles() {
    const s = this.settings;
    document.body.toggleClass(BODY, s.headingColors);
    document.body.toggleClass(TIGHT_TABLES, s.tightTables);
    document.body.toggleClass(TIGHT_CELL_LISTS, s.tightCellLists);
    document.body.toggleClass(TIGHT_INK, s.tightInk);
    if (!this.styleEl) this.styleEl = document.head.createEl("style", { attr: { id: "oe-dynamic" } });
    const vars = s.headingHues.map((h, i) => (hue(h) ? `--h${i + 1}-color: ${hue(h)};` : "")).join(" ");
    const title = hue(s.titleHue) ? `--inline-title-color: ${hue(s.titleHue)};` : "";
    // Ink sizes a handwriting block to the width it is given and keeps its shape
    // settings sync between devices, so computers and tablets/phones (body.is-mobile) each have their own width
    const width = (body: string, w: number) => (w ? `\n${body} .ddc_ink_writing-embed { width: min(100%, ${w}px); }` : "");
    const ink = width("body:not(.is-mobile)", s.inkWidth) + width("body.is-mobile", s.inkWidthMobile);
    this.styleEl.textContent = `${paletteCss("oe", BODY)}\nbody.${BODY}.theme-light, body.${BODY}.theme-dark { ${vars} ${title} }${ink}`;
  }
}

/** A saved Ink block width: whole pixels from 100 to 4000, or 0 for the full width. */
function inkWidth(v: unknown): number {
  const n = typeof v === "number" ? v : typeof v === "string" ? parseInt(v, 10) : NaN;
  return Number.isFinite(n) && n >= 100 ? Math.min(Math.round(n), 4000) : 0;
}

/** The theme whose colours these are, or "custom". */
function matchTheme(s: Settings): string {
  for (const [k, t] of Object.entries(HEADING_THEMES))
    if (t.title === s.titleHue && t.headings.every((h, i) => h === s.headingHues[i])) return k;
  return CUSTOM;
}

class ObsidianEnhancementsSettingTab extends PluginSettingTab {
  constructor(app: App, private plugin: ObsidianEnhancements) {
    super(app, plugin);
  }

  display() {
    const { containerEl } = this;
    const s = this.plugin.settings;
    const save = () => void this.plugin.saveSettings();
    containerEl.empty();
    new Setting(containerEl).setName("Title and heading colours").setHeading();
    containerEl.createEl("p", {
      cls: "setting-item-description",
      text: "The named colours come from the Flexoki colour scheme, which has a matching shade of each colour for light and dark mode. An own colour stays the same in both.",
    });
    new Setting(containerEl)
      .setName("Colour the title and headings")
      .setDesc("Gives the note's title and H1 to H6 each their own colour.")
      .addToggle((t) =>
        t.setValue(s.headingColors).onChange((v) => {
          s.headingColors = v;
          save();
          this.display();
        })
      );
    if (s.headingColors) this.headingRows();
    new Setting(containerEl).setName("Tables").setHeading();
    new Setting(containerEl)
      .setName("Less space above tables")
      .setDesc(
        "Obsidian needs a blank line before a table. With this on, that blank line is hidden in Live Preview (it shows again while the cursor is on it), and the gap above tables in reading view is made smaller. Your notes are not changed."
      )
      .addToggle((t) =>
        t.setValue(s.tightTables).onChange((v) => {
          s.tightTables = v;
          save();
        })
      );
    new Setting(containerEl)
      .setName("Tighter bullets in table cells")
      .setDesc(
        "Bullet and numbered lists inside table cells, as drawn by the Table Cell Markdown plugin, normally get Obsidian's list indent on top of their own. With this on they sit close to the left edge of the cell."
      )
      .addToggle((t) =>
        t.setValue(s.tightCellLists).onChange((v) => {
          s.tightCellLists = v;
          save();
        })
      );
    new Setting(containerEl).setName("Hide top bars").setHeading();
    new Setting(containerEl)
      .setName("Bars to hide")
      .setDesc("What the \"Hide top bars\" button in the left ribbon hides.")
      .addDropdown((d) =>
        d
          .addOptions({ both: "Tab bar and path bar", tabs: "Tab bar", path: "Path bar" })
          .setValue(s.bars.hide)
          .onChange((v) => {
            s.bars.hide = v as Bars;
            // the pointer can only bring back bars that are hidden
            s.bars.reveal = effectiveReveal(s.bars);
            this.plugin.focus.apply();
            void this.plugin.saveData(s);
            this.display();
          })
      );
    new Setting(containerEl)
      .setName("Also close the sidebars")
      .setDesc(
        "With this on, hiding the bars also closes both sidebars, and reopens the ones that were open when the bars come back. With it off the sidebars stay as they are."
      )
      .addToggle((t) =>
        t.setValue(s.bars.collapseSidebars).onChange((v) => {
          s.bars.collapseSidebars = v;
          s.bars.reopen = [];
          void this.plugin.saveData(s);
        })
      );
    new Setting(containerEl)
      .setName("Show when pointing at the top")
      .setDesc("While the bars are hidden, moving the pointer to the top edge of the note brings these back until it moves away.")
      .addDropdown((d) =>
        d
          .addOptions(revealChoices(s.bars.hide))
          .setValue(effectiveReveal(s.bars))
          .onChange((v) => {
            s.bars.reveal = v as typeof s.bars.reveal;
            void this.plugin.saveData(s);
          })
      );
    new Setting(containerEl)
      .setName("Slide speed")
      .setDesc("How long, in milliseconds, the bars take to slide in and out. 0 shows them at once.")
      .addSlider((sl) =>
        sl
          .setLimits(0, 1000, 50)
          .setDynamicTooltip()
          .setValue(s.bars.speed)
          .onChange((v) => {
            s.bars.speed = v;
            this.plugin.focus.apply();
            void this.plugin.saveData(s);
          })
      );
    new Setting(containerEl).setName("Ink blocks").setHeading();
    new Setting(containerEl)
      .setName("Remove the gap around Ink blocks")
      .setDesc(
        "In Live Preview, a handwriting or drawing block from the Ink plugin gets an empty line above and below it, which also takes the active line's background while the cursor is on it, and can leave a gap below it after you finish an edit. This removes all of these. Ink's own small margin stays."
      )
      .addToggle((t) =>
        t.setValue(s.tightInk).onChange((v) => {
          s.tightInk = v;
          save();
        })
      );
    const widthRow = (name: string, desc: string, get: () => number, set: (w: number) => void) =>
      new Setting(containerEl)
        .setName(name)
        .setDesc(desc)
        .addText((t) => {
          t.inputEl.type = "number";
          t.inputEl.min = "100";
          t.inputEl.addClass("oe-ink-width");
          t.setPlaceholder("Full width")
            .setValue(get() ? String(get()) : "")
            .onChange((v) => {
              set(inkWidth(v));
              save();
            });
        });
    widthRow(
      "Width of handwriting blocks on computers",
      "Ink makes a handwriting block as wide as the note, so it grows and shrinks with the window and its writing with it. Give a width in pixels to keep it that wide (it still narrows in a window too small for it). Leave empty for the note's full width. Drawing blocks keep the width you drag them to.",
      () => s.inkWidth,
      (w) => (s.inkWidth = w)
    );
    widthRow(
      "Width of handwriting blocks on tablets and phones",
      "The same, on tablets and phones. Settings sync between devices, so this is kept apart from the computer width. Leave empty for the note's full width.",
      () => s.inkWidthMobile,
      (w) => (s.inkWidthMobile = w)
    );
    renderBujoSettings(
      containerEl,
      s.bujo,
      () => void this.plugin.saveBujo(),
      () => this.display(),
      (fresh) => {
        s.bujo = fresh;
        this.plugin.bujo.settings = fresh;
        void this.plugin.saveBujo();
      }
    );
  }

  private headingRows() {
    const { containerEl } = this;
    const s = this.plugin.settings;
    const save = () => void this.plugin.saveSettings();
    const themes: Record<string, string> = Object.fromEntries(Object.entries(HEADING_THEMES).map(([k, t]) => [k, t.label]));
    themes[CUSTOM] = "Custom";
    const preview = (el: HTMLElement, title: string, headings: string[]) => {
      el.empty();
      [title, ...headings].forEach((h, i) =>
        el.createSpan({ cls: "oe-theme-swatch", text: i ? `H${i}` : "T", attr: { style: hue(h) ? `color: ${hue(h)}` : "" } })
      );
    };
    const theme = new Setting(containerEl)
      .setName("Theme")
      .setDesc("A ready-made set of colours. Below, each colour can also be picked by hand, from Flexoki or as your own colour; changing one makes the theme Custom.")
      .addDropdown((d) =>
        d
          .addOptions(themes)
          .setValue(s.headingTheme)
          .onChange((v) => {
            const t = HEADING_THEMES[v];
            s.headingTheme = v;
            if (t) {
              s.titleHue = t.title;
              s.headingHues = [...t.headings];
            }
            save();
            this.display();
          })
      );
    const previewEl = theme.controlEl.createDiv({ cls: "oe-theme-preview" });
    theme.controlEl.prepend(previewEl);
    preview(previewEl, s.titleHue, s.headingHues);
    // redraw only when the theme name changes or a row switches to or from a picker,
    // so an open colour picker is not closed while dragging
    const changed = (redraw: boolean) => {
      const t = matchTheme(s);
      redraw ||= t !== s.headingTheme;
      s.headingTheme = t;
      save();
      if (redraw) this.display();
      else preview(previewEl, s.titleHue, s.headingHues);
    };
    // each row: a Flexoki colour, the theme's colour, or an own colour from a picker
    const hueRow = (name: string, value: string, set: (v: string, redraw: boolean) => void) => {
      const own = HEX.test(value);
      const row = new Setting(containerEl).setName(name);
      if (own) row.addColorPicker((c) => c.setValue(value).onChange((v) => set(v.toLowerCase(), false)));
      row.addDropdown((d) =>
        d
          .addOptions({ ...HUE_OPTIONS, [OWN]: "Own colour…" })
          .setValue(own ? OWN : value)
          .onChange((v) => set(v === OWN ? (FLEXOKI[value]?.light ?? "#6f6e69") : v, own || v === OWN))
      );
    };
    hueRow("Title", s.titleHue, (v, redraw) => {
      s.titleHue = v;
      changed(redraw);
    });
    s.headingHues.forEach((h, i) =>
      hueRow(`H${i + 1}`, h, (v, redraw) => {
        s.headingHues[i] = v;
        changed(redraw);
      })
    );
  }
}
