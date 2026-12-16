export type TextLook = "normal" | "faint" | "strike" | "faint-strike";

export interface Bullet {
  char: string; // the character between the brackets, " " for an open task
  name: string;
  icon: string;
  color: string; // "" = theme default
  text: TextLook;
  clickTo?: string; // clicking the mark switches the bullet to this character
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
  notesAsDashes: boolean;
  toolbarButton: boolean;
  checkboxMenu: boolean;
  oldPluginHandled: boolean;
  version: number;
}

/** "checkbox" is not a drawn mark: the bullet keeps Obsidian's own checkbox and look. */
export const NATIVE = "checkbox";

export const DEFAULT_BULLETS: Bullet[] = [
  { char: ".", name: "Task", icon: "small-dot", color: "", text: "normal", clickTo: "X" },
  { char: "X", name: "Done", icon: "x", color: "", text: "faint", clickTo: "." },
  { char: " ", name: "Checkbox", icon: "checkbox", color: "", text: "normal" },
  { char: "x", name: "Checkbox ticked", icon: "checkbox", color: "", text: "faint" },
  { char: "/", name: "Partly done", icon: "dot-slash", color: "", text: "normal" },
  { char: ">", name: "Migrated (postponed)", icon: "chevron-right", color: "", text: "faint" },
  { char: "<", name: "Scheduled", icon: "chevron-left", color: "", text: "faint" },
  { char: "o", name: "Event", icon: "circle", color: "", text: "normal" },
  { char: "-", name: "Dropped", icon: "dot", color: "", text: "faint-strike" },
  { char: "?", name: "Question", icon: "question", color: "", text: "normal" },
  { char: "*", name: "Important", icon: "star", color: "#e0a100", text: "normal" },
  { char: "f", name: "Urgent", icon: "flame", color: "#e5484d", text: "normal" },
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
  notesAsDashes: false,
  toolbarButton: true,
  checkboxMenu: true,
  oldPluginHandled: false,
  version: 6,
};

export function cloneDefaults(): Settings {
  return JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
}
