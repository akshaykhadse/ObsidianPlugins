import { Plugin, setIcon, WorkspaceSidedock } from "obsidian";

/** Settings of "Hide top bars", kept in the plugin's data.json. */
export interface FocusSettings {
  active: boolean; // the bars are hidden now (kept across restarts)
  collapseSidebars: boolean; // hiding the bars also closes both sidebars
  reopen: ("left" | "right")[]; // sidebars this mode closed, to reopen on exit
  formatBarHidden: boolean; // Awesome Format Bar's top toolbar is hidden now
  reveal: "off" | "tabs" | "both"; // what comes back while the pointer is at the top edge
  speed: number; // ms the bars take to slide in or out
}

export const FOCUS_DEFAULTS: FocusSettings = { active: false, collapseSidebars: false, reopen: [], formatBarHidden: false, reveal: "both", speed: 350 };

export function loadFocusSettings(saved: unknown): FocusSettings {
  const s = saved && typeof saved === "object" ? (saved as Partial<FocusSettings>) : {};
  return {
    active: typeof s.active === "boolean" ? s.active : FOCUS_DEFAULTS.active,
    collapseSidebars: typeof s.collapseSidebars === "boolean" ? s.collapseSidebars : FOCUS_DEFAULTS.collapseSidebars,
    reopen: Array.isArray(s.reopen) ? s.reopen.filter((x) => x === "left" || x === "right") : [],
    formatBarHidden: typeof s.formatBarHidden === "boolean" ? s.formatBarHidden : false,
    speed: typeof s.speed === "number" && s.speed >= 0 ? s.speed : FOCUS_DEFAULTS.speed,
    reveal: s.reveal === "off" || s.reveal === "tabs" || s.reveal === "both" ? s.reveal : FOCUS_DEFAULTS.reveal,
  };
}

const BODY = "oe-hide-top-bars";
const ICON_SHOWN = "panel-top-close";
const ICON_HIDDEN = "panel-top-open";
const FORMAT_BODY = "oe-hide-format-bar";
const PEEK_TABS = "oe-peek-tabs";
const PEEK_BOTH = "oe-peek-both";
const EDGE = 6; // px from the top of the main area that reveals the bars

/** Hides the tab bar and the path bar (view header) of the main editing
 *  area, with a button in the left ribbon and a command to toggle it.
 *  Optionally closes both sidebars too and reopens them afterwards.
 *  Also shows and hides Awesome Format Bar's toolbar the same way. */
export class FocusFeature {
  private ribbonEl: HTMLElement | null = null;
  private formatEl: HTMLElement | null = null;
  private peeking = false;
  private frame = 0;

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
    p.registerDomEvent(document, "mousemove", (e) => this.onMove(e));
    p.registerDomEvent(document, "mouseleave", () => this.setPeek(false));
    this.apply();
  }

  unload() {
    cancelAnimationFrame(this.frame);
    this.setPeek(false);
    document.body.removeClass(BODY);
    document.body.removeClass(FORMAT_BODY);
    document.body.style.removeProperty("--oe-bars-speed");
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

  /** While the bars are hidden, pointing at the top edge of the main area
   *  brings back the tab bar (or both bars) until the pointer moves below them. */
  private onMove(e: MouseEvent) {
    if (this.frame) return;
    const x = e.clientX;
    const y = e.clientY;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      const s = this.settings;
      if (!s.active || s.reveal === "off") return this.setPeek(false);
      const root = document.querySelector<HTMLElement>(".workspace-split.mod-root");
      if (!root) return;
      const r = root.getBoundingClientRect();
      const inside = x >= r.left && x <= r.right;
      if (!this.peeking) {
        if (inside && y >= r.top - 2 && y <= r.top + EDGE) this.setPeek(true);
        return;
      }
      // keep the bars while the pointer is over them (or a menu opened from them)
      let bottom = r.top + EDGE;
      const sel = s.reveal === "both" ? ".workspace-tab-header-container, .view-header" : ".workspace-tab-header-container";
      root.querySelectorAll<HTMLElement>(sel).forEach((el) => {
        const b = el.getBoundingClientRect();
        if (b.height > 0) bottom = Math.max(bottom, b.bottom);
      });
      if (document.querySelector(".menu")) return;
      if (!inside || y > bottom + 4) this.setPeek(false);
    });
  }

  private setPeek(on: boolean) {
    this.peeking = on;
    const how = this.settings.reveal;
    document.body.toggleClass(PEEK_TABS, on && how === "tabs");
    document.body.toggleClass(PEEK_BOTH, on && how === "both");
  }

  /** Puts the body class and the ribbon button in line with the setting. */
  apply() {
    const on = this.settings.active;
    if (!on) this.setPeek(false);
    document.body.style.setProperty("--oe-bars-speed", `${this.settings.speed}ms`);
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
