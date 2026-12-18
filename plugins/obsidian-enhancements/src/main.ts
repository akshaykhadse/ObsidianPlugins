import { App, Plugin, PluginSettingTab, Setting } from "obsidian";
import { HUE_OPTIONS, hueVar, paletteCss, toHue } from "../../../shared/flexoki";
import { LEGACY_ID, LEGACY_NAME, readLegacySettings, retirePlugins } from "../../../shared/takeover";

interface Settings {
  headingColors: boolean; // a colour per heading level
  headingHues: string[]; // H1..H6, Flexoki hue names ("" = theme colour)
  titleHue: string; // the note title at the top of the page
  retiredPlugins: string[]; // ids of replaced plugins already turned off
}

const DEFAULTS: Settings = {
  headingColors: true,
  headingHues: ["blue", "orange", "cyan", "purple", "magenta", "grey"],
  titleHue: "red",
  retiredPlugins: [],
};
const OLD_PLUGINS: [string, string][] = [[LEGACY_ID, LEGACY_NAME]];
const BODY = "oe-heading-colors";
const hue = (h: string) => hueVar(h, "oe");

/** Additions to Obsidian itself that do not depend on another plugin. */
export default class ObsidianEnhancements extends Plugin {
  settings: Settings = JSON.parse(JSON.stringify(DEFAULTS));
  private styleEl: HTMLStyleElement | null = null;

  async onload() {
    await this.loadSettings();
    this.applyStyles();
    this.addSettingTab(new ObsidianEnhancementsSettingTab(this.app, this));
    this.app.workspace.onLayoutReady(async () => {
      const rest = "Power Editor Enhancements and Power Connect Enhancements have the rest of Power Editor Fixes.";
      if (await retirePlugins(this, OLD_PLUGINS, this.settings.retiredPlugins, rest)) await this.saveData(this.settings);
    });
  }

  onunload() {
    this.styleEl?.remove();
    document.body.removeClass(BODY);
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
      retiredPlugins: own && Array.isArray(own.retiredPlugins) ? own.retiredPlugins : [],
    };
  }

  async saveSettings() {
    await this.saveData(this.settings);
    this.applyStyles();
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
    if (!s.headingColors) return;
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
