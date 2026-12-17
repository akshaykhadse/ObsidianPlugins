export type TextLook = "normal" | "faint" | "strike" | "faint-strike";

export interface Bullet {
  char: string; // the character between the brackets, " " for an open task
  name: string;
  icon: string;
  color: string; // "" = theme default
  text: TextLook;
}

export interface Signifier {
  symbol: string;
  name: string;
  color: string; // "" = leave as is (emoji keep their own colours)
}

export interface Settings {
  style: "classic" | "box";
  bullets: Bullet[];
  signifiers: Signifier[];
  signifierPosition: "start" | "end";
  signifierTooltips: boolean;
  toolbarButton: boolean;
  checkboxMenu: boolean;
  retiredPlugins: string[]; // ids of replaced plugins already turned off
  outlineFix: boolean; // make Outline clicks scroll while Power Editor hides heading marks
  mobileIcons: boolean; // fit Power Editor toolbar icons on phones and tablets
  headingColors: boolean; // a colour per heading level
  headingLight: string[]; // H1..H6 in light mode
  headingDark: string[]; // H1..H6 in dark mode
  titleLight: string; // the note title at the top of the page
  titleDark: string;
  markScale: number; // size of the drawn marks, 1 = default
  notePosition: number; // where Note sits among the bullets in the menu (0 = first)
  version: number;
}

/** "checkbox" is not a drawn mark: the bullet keeps Obsidian's own checkbox and look. */
export const NATIVE = "checkbox";

export const DEFAULT_BULLETS: Bullet[] = [
  { char: " ", name: "Task", icon: "checkbox", color: "", text: "normal" },
  { char: "o", name: "Event", icon: "circle", color: "", text: "normal" },
  // the menu puts Note third, here
  { char: ">", name: "Migrated", icon: "chevron-right", color: "", text: "faint" },
  { char: "<", name: "Scheduled", icon: "chevron-left", color: "", text: "faint" },
  { char: "/", name: "Partly done", icon: "dot-slash", color: "", text: "normal" },
  { char: "x", name: "Done", icon: "checkbox", color: "", text: "faint" },
  { char: "-", name: "Dropped", icon: "dash", color: "", text: "faint-strike" },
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
  style: "classic",
  bullets: DEFAULT_BULLETS,
  signifiers: DEFAULT_SIGNIFIERS,
  signifierPosition: "start",
  signifierTooltips: true,
  toolbarButton: true,
  checkboxMenu: true,
  retiredPlugins: [],
  outlineFix: true,
  mobileIcons: true,
  // Flexoki (stephango.com/flexoki): 600 shades in light mode, 400 in dark
  headingColors: true,
  headingLight: ["#205ea6", "#bc5215", "#24837b", "#5e409d", "#a02f6f", "#6f6e69"],
  headingDark: ["#4385be", "#da702c", "#3aa99f", "#8b7ec8", "#ce5d97", "#878580"],
  titleLight: "#af3029", // Flexoki red
  titleDark: "#d14d41",
  markScale: 1,
  notePosition: 2,
  version: 10,
};

export function cloneDefaults(): Settings {
  return JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
}
