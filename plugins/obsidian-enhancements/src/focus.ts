import { Plugin, setIcon, WorkspaceSidedock } from "obsidian";

/** Settings of "Hide top bars", kept in the plugin's data.json. */
export interface FocusSettings {
  active: boolean; // the bars are hidden now (kept across restarts)
  collapseSidebars: boolean; // hiding the bars also closes both sidebars
  reopen: ("left" | "right")[]; // sidebars this mode closed, to reopen on exit
  formatBarHidden: boolean; // Awesome Format Bar's top toolbar is hidden now
}

export const FOCUS_DEFAULTS: FocusSettings = { active: false, collapseSidebars: false, reopen: [], formatBarHidden: false };

export function loadFocusSettings(saved: unknown): FocusSettings {
  const s = saved && typeof saved === "object" ? (saved as Partial<FocusSettings>) : {};
  return {
    active: typeof s.active === "boolean" ? s.active : FOCUS_DEFAULTS.active,
    collapseSidebars: typeof s.collapseSidebars === "boolean" ? s.collapseSidebars : FOCUS_DEFAULTS.collapseSidebars,
    reopen: Array.isArray(s.reopen) ? s.reopen.filter((x) => x === "left" || x === "right") : [],
    formatBarHidden: typeof s.formatBarHidden === "boolean" ? s.formatBarHidden : false,
  };
}

const BODY = "oe-hide-top-bars";
const ICON_SHOWN = "panel-top-close";
const ICON_HIDDEN = "panel-top-open";
const FORMAT_BODY = "oe-hide-format-bar";

/** Hides the tab bar and the path bar (view header) of the main editing
 *  area, with a button in the left ribbon and a command to toggle it.
 *  Optionally closes both sidebars too and reopens them afterwards.
 *  Also shows and hides Awesome Format Bar's toolbar the same way. */
export class FocusFeature {
  private ribbonEl: HTMLElement | null = null;
  private formatEl: HTMLElement | null = null;

  constructor(private plugin: Plugin, public settings: FocusSettings, private save: () => Promise<void>) {}

  load() {
    const p = this.plugin;
    this.ribbonEl = p.addRibbonIcon(ICON_SHOWN, "Hide tab bar and path bar", () => void this.toggle());
    this.ribbonEl.addClass("oe-hide-top-bars-button");
    p.addCommand({
      id: "toggle-top-bars",
      name: "Hide or show the tab bar and path bar",
      icon: ICON_SHOWN,
      callback: () => void this.toggle(),
    });
    this.formatEl = p.addRibbonIcon("remove-formatting", "Hide format bar", () => void this.toggleFormatBar());
    this.formatEl.addClass("oe-format-bar-button");
    p.addCommand({
      id: "toggle-format-bar",
      name: "Hide or show the format bar (Awesome Format Bar)",
      icon: "remove-formatting",
      callback: () => void this.toggleFormatBar(),
    });
    this.apply();
  }

  unload() {
    document.body.removeClass(BODY);
    document.body.removeClass(FORMAT_BODY);
  }

  async toggleFormatBar() {
    this.settings.formatBarHidden = !this.settings.formatBarHidden;
    this.apply();
    await this.save();
  }

  async toggle() {
    const s = this.settings;
    s.active = !s.active;
    if (s.collapseSidebars) {
      const ws = this.plugin.app.workspace;
      const docks: ["left" | "right", WorkspaceSidedock][] = [];
      if (ws.leftSplit instanceof WorkspaceSidedock) docks.push(["left", ws.leftSplit]);
      if (ws.rightSplit instanceof WorkspaceSidedock) docks.push(["right", ws.rightSplit]);
      if (s.active) {
        s.reopen = docks.filter(([, d]) => !d.collapsed).map(([side]) => side);
        for (const [, d] of docks) d.collapse();
      } else {
        for (const [side, d] of docks) if (s.reopen.includes(side)) d.expand();
        s.reopen = [];
      }
    } else if (!s.active) {
      s.reopen = [];
    }
    this.apply();
    await this.save();
  }

  /** Puts the body class and the ribbon button in line with the setting. */
  apply() {
    const on = this.settings.active;
    document.body.toggleClass(BODY, on);
    if (this.ribbonEl) {
      setIcon(this.ribbonEl, on ? ICON_HIDDEN : ICON_SHOWN);
      this.ribbonEl.setAttr("aria-label", on ? "Show tab bar and path bar" : "Hide tab bar and path bar");
      this.ribbonEl.toggleClass("is-active", on);
    }
    const fmt = this.settings.formatBarHidden;
    document.body.toggleClass(FORMAT_BODY, fmt);
    if (this.formatEl) {
      setIcon(this.formatEl, fmt ? "type" : "remove-formatting");
      this.formatEl.setAttr("aria-label", fmt ? "Show format bar" : "Hide format bar");
      this.formatEl.toggleClass("is-active", fmt);
    }
  }
}
