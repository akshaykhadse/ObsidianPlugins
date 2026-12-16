/* Bullet icons, drawn on a 24x24 grid. Each is used twice: as a CSS mask on
   the task checkbox (so it takes the bullet's colour) and, through addIcon,
   as the icon of the menu item. */

export interface IconDef {
  label: string;
  body: string; // SVG elements, "C" stands for the paint colour
}

const S = (d: string, w = 2.6) =>
  `<path d="${d}" fill="none" stroke="C" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;

export const ICONS: Record<string, IconDef> = {
  dot: { label: "Dot •", body: `<circle cx="12" cy="12" r="4.2" fill="C"/>` },
  "small-dot": { label: "Small dot ·", body: `<circle cx="12" cy="12" r="2.1" fill="C"/>` },
  x: { label: "Cross ×", body: S("M7 7l10 10M17 7L7 17", 2.8) },
  check: { label: "Check ✓", body: S("M5.5 12.5l4.2 4.2L18.5 7.5", 2.8) },
  "chevron-right": { label: "Migrated >", body: S("M9 5.5l6.5 6.5L9 18.5", 2.8) },
  "chevron-left": { label: "Scheduled <", body: S("M15 5.5L8.5 12l6.5 6.5", 2.8) },
  circle: { label: "Circle ○", body: `<circle cx="12" cy="12" r="5.6" fill="none" stroke="C" stroke-width="2.4"/>` },
  "dot-slash": {
    label: "Half done ⊘",
    body: `<circle cx="12" cy="12" r="3.4" fill="C"/>` + S("M17.5 5L6.5 19", 2.2),
  },
  dash: { label: "Dash –", body: S("M6.5 12h11", 2.8) },
  star: {
    label: "Star ★",
    body: `<path d="M12 4.2l2.35 4.95 5.4.7-3.95 3.75 1 5.37L12 16.35 7.2 18.97l1-5.37L4.25 9.85l5.4-.7z" fill="C"/>`,
  },
  flame: {
    label: "Flame",
    body: `<path d="M12 3.5c.6 3-2.2 4.6-3.3 7-1.4 3 .2 7.3 3.6 7.3 3.3 0 5.2-2.7 4.6-5.9-.3-1.6-1.2-2.7-1.9-3.4.1 1.6-.6 2.7-1.6 3 .6-2.9-.2-6-1.4-8z" fill="C"/>`,
  },
  question: {
    label: "Question ?",
    body: S("M9.2 9.2a2.9 2.9 0 1 1 4.2 2.6c-.9.5-1.4 1.1-1.4 2.1v.6", 2.5) + `<circle cx="12" cy="18" r="1.5" fill="C"/>`,
  },
  exclamation: { label: "Exclamation !", body: S("M12 5.5v8.5", 2.8) + `<circle cx="12" cy="18.2" r="1.6" fill="C"/>` },
  "arrow-right": { label: "Arrow →", body: S("M5.5 12h12M13 7l5 5-5 5", 2.5) },
  heart: {
    label: "Heart ♥",
    body: `<path d="M12 19s-7-4.3-7-9.2A3.8 3.8 0 0 1 12 7.6a3.8 3.8 0 0 1 7 2.2C19 14.7 12 19 12 19z" fill="C"/>`,
  },
  square: { label: "Square ■", body: `<rect x="7.5" y="7.5" width="9" height="9" rx="1" fill="C"/>` },
};

export function iconSvg(name: string, paint: string): string {
  const def = ICONS[name] ?? ICONS.dot;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">${def.body.replace(/"C"/g, `"${paint}"`)}</svg>`;
}

export function iconMaskUrl(name: string): string {
  return `url("data:image/svg+xml,${encodeURIComponent(iconSvg(name, "black"))}")`;
}

/** Body for Obsidian's addIcon, which draws into a 0 0 100 100 viewBox. */
export function iconForAddIcon(name: string): string {
  const def = ICONS[name] ?? ICONS.dot;
  return `<g transform="scale(4.1667)">${def.body.replace(/"C"/g, `"currentColor"`)}</g>`;
}
