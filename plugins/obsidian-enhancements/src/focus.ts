import { Plugin, setIcon, WorkspaceSidedock } from "obsidian";

/** Which of the two top bars: the tab bar, the path bar (view header) or both. */
export type Bars = "tabs" | "path" | "both";
const isBars = (v: unknown): v is Bars => v === "tabs" || v === "path" || v === "both";
const hasTabs = (b: Bars | "off") => b === "tabs" || b === "both";
const hasPath = (b: Bars | "off") => b === "path" || b === "both";

/** What the pointer at the top can bring back: only bars that are hidden. */
export function revealChoices(hide: Bars): Record<string, string> {
  if (hide === "tabs") return { off: "Nothing", tabs: "Tab bar" };
  if (hide === "path") return { off: "Nothing", path: "Path bar" };
  return { off: "Nothing", tabs: "Tab bar only", path: "Path bar only", both: "Tab bar and path bar" };
}

/** The reveal setting narrowed to the bars that are hidden. */
export function effectiveReveal(s: FocusSettings): Bars | "off" {
  if (s.reveal === "off") return "off";
  const tabs = hasTabs(s.reveal) && hasTabs(s.hide);
  const path = hasPath(s.reveal) && hasPath(s.hide);
  return tabs && path ? "both" : tabs ? "tabs" : path ? "path" : "off";
}

const LABEL: Record<Bars, string> = { tabs: "tab bar", path: "path bar", both: "tab bar and path bar" };

/** Settings of "Hide top bars", kept in the plugin's data.json. */
export interface FocusSettings {
  active: boolean; // the bars are hidden now (kept across restarts)
  hide: Bars; // which bars the button hides
  collapseSidebars: boolean; // hiding the bars also closes both sidebars
  reopen: ("left" | "right")[]; // sidebars this mode closed, to reopen on exit
  formatBarHidden: boolean; // Awesome Format Bar's top toolbar is hidden now
  reveal: Bars | "off"; // what comes back while the pointer is at the top edge
  speed: number; // ms the bars take to slide in or out
}

export const FOCUS_DEFAULTS: FocusSettings = { active: false, hide: "both", collapseSidebars: false, reopen: [], formatBarHidden: false, reveal: "both", speed: 350 };

export function loadFocusSettings(saved: unknown): FocusSettings {
  const s = saved && typeof saved === "object" ? (saved as Partial<FocusSettings>) : {};
  return {
    active: typeof s.active === "boolean" ? s.active : FOCUS_DEFAULTS.active,
    hide: isBars(s.hide) ? s.hide : FOCUS_DEFAULTS.hide,
    collapseSidebars: typeof s.collapseSidebars === "boolean" ? s.collapseSidebars : FOCUS_DEFAULTS.collapseSidebars,
    reopen: Array.isArray(s.reopen) ? s.reopen.filter((x) => x === "left" || x === "right") : [],
    formatBarHidden: typeof s.formatBarHidden === "boolean" ? s.formatBarHidden : false,
    speed: typeof s.speed === "number" && s.speed >= 0 ? s.speed : FOCUS_DEFAULTS.speed,
    reveal: s.reveal === "off" || isBars(s.reveal) ? s.reveal : FOCUS_DEFAULTS.reveal,
  };
}

const BODY = "oe-hide-top-bars";
const HIDE_TABS = "oe-hide-tabs";
const HIDE_PATH = "oe-hide-path";
const ICON_SHOWN = "panel-top-close";
const ICON_HIDDEN = "panel-top-open";
const FORMAT_BODY = "oe-hide-format-bar";
const PEEK_TABS = "oe-peek-tabs";
const PEEK_PATH = "oe-peek-path";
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
    this.ribbonEl = p.addRibbonIcon(ICON_SHOWN, "Hide top bars", () => void this.toggle());
    this.ribbonEl.addClass("oe-hide-top-bars-button");
    p.addCommand({
      id: "toggle-top-bars",
      name: "Hide or show the top bars (tab bar, path bar)",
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
    document.body.removeClass(BODY, HIDE_TABS, HIDE_PATH);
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

  /** While bars are hidden, pointing at the top edge of a note pane (just
   *  below its tab bar when that stays) brings back the chosen hidden bars
   *  until the pointer moves below them. */
  private onMove(e: MouseEvent) {
    if (this.frame) return;
    const x = e.clientX;
    const y = e.clientY;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      if (!this.settings.active || effectiveReveal(this.settings) === "off") return this.setPeek(false);
      const pane = [...document.querySelectorAll<HTMLElement>(".workspace-split.mod-root .workspace-tabs")].find((el) => {
        const r = el.getBoundingClientRect();
        return x >= r.left && x <= r.right && y >= r.top - 2 && y <= r.bottom;
      });
      if (!pane) return this.setPeek(false);
      const header = pane.querySelector<HTMLElement>(":scope > .workspace-tab-header-container");
      if (!this.peeking) {
        // a folded tab bar has no height, so its bottom is the pane's top
        const edge = header ? header.getBoundingClientRect().bottom : pane.getBoundingClientRect().top;
        if (y >= edge - 2 && y <= edge + EDGE) this.setPeek(true);
        return;
      }
      // keep the bars while the pointer is over them (or a menu opened from them)
      if (document.querySelector(".menu")) return;
      let bottom = pane.getBoundingClientRect().top + EDGE;
      pane.querySelectorAll<HTMLElement>(".workspace-tab-header-container, .view-header").forEach((el) => {
        const r = el.getBoundingClientRect();
        if (r.height > 0 && r.width > 0) bottom = Math.max(bottom, r.bottom);
      });
      if (y > bottom + 4) this.setPeek(false);
    });
  }

  private setPeek(on: boolean) {
    this.peeking = on;
    const how = effectiveReveal(this.settings);
    document.body.toggleClass(PEEK_TABS, on && hasTabs(how));
    document.body.toggleClass(PEEK_PATH, on && hasPath(how));
  }

  /** Puts the body class and the ribbon button in line with the setting. */
  apply() {
    const on = this.settings.active;
    if (!on) this.setPeek(false);
    document.body.style.setProperty("--oe-bars-speed", `${this.settings.speed}ms`);
    const hide = this.settings.hide;
    document.body.toggleClass(BODY, on);
    document.body.toggleClass(HIDE_TABS, on && hasTabs(hide));
    document.body.toggleClass(HIDE_PATH, on && hasPath(hide));
    if (this.ribbonEl) {
      setIcon(this.ribbonEl, on ? ICON_HIDDEN : ICON_SHOWN);
      this.ribbonEl.setAttr("aria-label", `${on ? "Show" : "Hide"} ${LABEL[hide]}`);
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
