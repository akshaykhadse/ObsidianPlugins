export type TextLook = "normal" | "faint" | "strike" | "faint-strike";

export interface Bullet {
  char: string; // the character between the brackets, " " for an open task
  name: string;
  icon: string;
  color: string; // Flexoki hue name, "" = theme colour
  text: TextLook;
}

export interface Signifier {
  symbol: string;
  name: string;
  color: string; // Flexoki hue name, "" = leave as is (emoji keep their own colours)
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
  activeCheckbox: boolean; // keep the checkbox drawn on the task line being edited
  parentBullets: boolean; // keep the bullet on list items that have children
  linkFix: boolean; // make links work: Link dialog, [[ typing, block links, Remove link
  compactCode: boolean; // thin top and bottom edges on code blocks
  hiddenMarkup: boolean; // cursor, Enter and deleting treat hidden formatting as one unit
  nativeHighlights: boolean; // Power Editor highlights as ==🔴text==, not <mark>
  mermaidLang: boolean; // offer Mermaid in Power Editor's code block languages
  codeSchemeLight: string; // code block colour scheme in light mode, "" = Power Editor's own
  codeSchemeDark: string; // the same for dark mode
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
  activeCheckbox: true,
  parentBullets: true,
  mermaidLang: true,
  nativeHighlights: true,
  linkFix: true,
  hiddenMarkup: true,
  compactCode: true,
  codeSchemeLight: "",
  codeSchemeDark: "",
  markScale: 1,
  notePosition: 2,
  version: 12,
};

export function cloneDefaults(): Settings {
  return JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
}
