import { App, Plugin, PluginSettingTab, Setting } from "obsidian";
import { HUE_OPTIONS, hueVar, paletteCss, toHue } from "../../../shared/flexoki";
import { LEGACY_ID, LEGACY_NAME, readLegacySettings, retirePlugins } from "../../../shared/takeover";
import { BujoFeature, loadBujoSettings, PEE_ID, PEE_NAME } from "./bujo/feature";
import type { Settings as BujoSettings } from "./bujo/settings";
import { cloneDefaults as bujoDefaults } from "./bujo/settings";
import { renderBujoSettings } from "./bujo/settings-ui";
import { Bars, effectiveReveal, FOCUS_DEFAULTS, FocusFeature, FocusSettings, loadFocusSettings, revealChoices } from "./focus";

interface Settings {
  headingColors: boolean; // a colour per heading level
  headingHues: string[]; // H1..H6, Flexoki hue names ("" = theme colour)
  titleHue: string; // the note title at the top of the page
  bujo: BujoSettings; // bullet journal bullets and signifiers
  bars: FocusSettings; // hiding the tab bar, path bar and format bar
  retiredPlugins: string[]; // ids of replaced plugins already turned off
}

const DEFAULTS: Settings = {
  headingColors: true,
  headingHues: ["blue", "orange", "cyan", "purple", "magenta", "grey"],
  titleHue: "red",
  bujo: bujoDefaults(),
  bars: { ...FOCUS_DEFAULTS },
  retiredPlugins: [],
};
// Power Editor Enhancements held the bullet journal before it moved here
const OLD_PLUGINS: [string, string][] = [
  [LEGACY_ID, LEGACY_NAME],
  [PEE_ID, PEE_NAME],
];
const BODY = "oe-heading-colors";
const hue = (h: string) => hueVar(h, "oe");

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
    this.app.workspace.onLayoutReady(async () => {
      const rest = "Its bullet journal is now part of Obsidian Enhancements.";
      if (await retirePlugins(this, OLD_PLUGINS, this.settings.retiredPlugins, rest)) await this.saveData(this.settings);
    });
  }

  onunload() {
    this.styleEl?.remove();
    document.body.removeClass(BODY);
    this.bujo?.unload();
    this.focus?.unload();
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
      headingHues: d.headingHues.map((h, i) => (typeof hues[i] === "string" ? toHue(hues[i]) : h)),
      titleHue: typeof title === "string" ? toHue(title) : d.titleHue,
      bujo: await loadBujoSettings(this, own?.bujo),
      bars: loadFocusSettings(own?.bars),
      retiredPlugins: own && Array.isArray(own.retiredPlugins) ? own.retiredPlugins : [],
    };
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
    if (!this.styleEl) this.styleEl = document.head.createEl("style", { attr: { id: "oe-dynamic" } });
    const vars = s.headingHues.map((h, i) => (hue(h) ? `--h${i + 1}-color: ${hue(h)};` : "")).join(" ");
    const title = hue(s.titleHue) ? `--inline-title-color: ${hue(s.titleHue)};` : "";
    this.styleEl.textContent = `${paletteCss("oe", BODY)}\nbody.${BODY}.theme-light, body.${BODY}.theme-dark { ${vars} ${title} }`;
  }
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
    containerEl.createEl("p", {
      cls: "setting-item-description",
      text: "All colours come from the Flexoki colour scheme, which has a matching shade of each colour for light and dark mode.",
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
    const hueRow = (name: string, value: string, set: (v: string) => void) =>
      new Setting(containerEl).setName(name).addDropdown((d) => d.addOptions(HUE_OPTIONS).setValue(value).onChange(set));
    hueRow("Title", s.titleHue, (v) => {
      s.titleHue = v;
      save();
    });
    s.headingHues.forEach((h, i) =>
      hueRow(`H${i + 1}`, h, (v) => {
        s.headingHues[i] = v;
        save();
      })
    );
  }
}
