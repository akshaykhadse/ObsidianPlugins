export type TextLook = "normal" | "faint" | "strike" | "faint-strike";

export interface Bullet {
  char: string; // the character between the brackets, " " for an open task
  name: string;
  icon: string; // a drawn icon (icons.ts), NATIVE, or GLYPH
  glyph: string; // the symbol drawn when icon is GLYPH: any letter, symbol or emoji
  color: string; // Flexoki hue name, "" = theme colour
  text: TextLook;
}

export interface Signifier {
  symbol: string;
  name: string;
  color: string; // Flexoki hue name, "" = leave as is (emoji keep their own colours)
}

export interface Settings {
  enabled: boolean; // draw bullets and signifiers, offer the menus and commands
  style: "classic" | "box";
  bullets: Bullet[];
  signifiers: Signifier[];
  signifierPosition: "start" | "end";
  signifierTooltips: boolean;
  trigger: string; // typing this in a list item pops up the signifiers; "" = off
  checkboxMenu: boolean; // right-click a checkbox to change its bullet
  editorMenu: boolean; // a BuJo item in the editor's right-click menu
  markScale: number; // size of the drawn marks, 1 = default
  notePosition: number; // where Note sits among the bullets in the menu (0 = first)
}

/** "checkbox" is not a drawn mark: the bullet keeps Obsidian's own checkbox and look. */
export const NATIVE = "checkbox";
/** The bullet is drawn as its own typed symbol (Bullet.glyph). */
export const GLYPH = "glyph";

export const DEFAULT_BULLETS: Bullet[] = [
  { char: " ", name: "Task", icon: NATIVE, glyph: "", color: "", text: "normal" },
  { char: "o", name: "Event", icon: "circle", glyph: "", color: "", text: "normal" },
  // the menu puts Note third, here
  { char: ">", name: "Migrated", icon: "chevron-right", glyph: "", color: "", text: "faint" },
  { char: "<", name: "Scheduled", icon: "chevron-left", glyph: "", color: "", text: "faint" },
  { char: "/", name: "Partly done", icon: "dot-slash", glyph: "", color: "", text: "normal" },
  { char: "x", name: "Done", icon: NATIVE, glyph: "", color: "", text: "faint" },
  { char: "-", name: "Dropped", icon: "dash", glyph: "", color: "", text: "faint-strike" },
];

export const DEFAULT_SIGNIFIERS: Signifier[] = [
  { symbol: "⭐", name: "Priority", color: "" },
  { symbol: "🔥", name: "Urgent", color: "" },
  { symbol: "💡", name: "Inspiration", color: "" },
  { symbol: "👁", name: "Explore", color: "" },
  { symbol: "💼", name: "Work", color: "" },
  { symbol: "🙋🏻‍♂️", name: "Personal", color: "" },
  { symbol: "🏠", name: "Family", color: "" },
];

export const DEFAULT_SETTINGS: Settings = {
  enabled: true,
  style: "classic",
  bullets: DEFAULT_BULLETS,
  signifiers: DEFAULT_SIGNIFIERS,
  signifierPosition: "start",
  signifierTooltips: true,
  trigger: ";",
  checkboxMenu: true,
  editorMenu: true,
  markScale: 1,
  notePosition: 2,
};

/** Settings this plugin takes over from Power Editor Enhancements' data.json. */
export const CARRIED_KEYS: (keyof Settings)[] = ["style", "bullets", "signifiers", "signifierPosition", "signifierTooltips", "checkboxMenu", "markScale", "notePosition"];

export function cloneDefaults(): Settings {
  return JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
}
