/* Every colour these plugins apply comes from Flexoki (stephango.com/flexoki),
   which is built to read well on light and dark backgrounds: light mode uses
   its 600 shades and dark mode the matching 400 shades, so a hue keeps its
   identity in both. "" means the theme's own colour. */

export const FLEXOKI: Record<string, { label: string; light: string; dark: string }> = {
  red: { label: "Red", light: "#af3029", dark: "#d14d41" },
  orange: { label: "Orange", light: "#bc5215", dark: "#da702c" },
  yellow: { label: "Yellow", light: "#ad8301", dark: "#d0a215" },
  green: { label: "Green", light: "#66800b", dark: "#879a39" },
  cyan: { label: "Cyan", light: "#24837b", dark: "#3aa99f" },
  blue: { label: "Blue", light: "#205ea6", dark: "#4385be" },
  purple: { label: "Purple", light: "#5e409d", dark: "#8b7ec8" },
  magenta: { label: "Magenta", light: "#a02f6f", dark: "#ce5d97" },
  grey: { label: "Grey", light: "#6f6e69", dark: "#878580" },
};

export const HUE_OPTIONS: Record<string, string> = {
  "": "Theme colour",
  ...Object.fromEntries(Object.entries(FLEXOKI).map(([k, v]) => [k, v.label])),
};

/** A hue name from an older saved value (a hex code), or "" when it is not one of the palette's. */
export function toHue(v: unknown): string {
  if (typeof v !== "string" || !v) return "";
  if (FLEXOKI[v]) return v;
  const hex = v.toLowerCase();
  for (const [k, c] of Object.entries(FLEXOKI)) if (c.light === hex || c.dark === hex) return k;
  return "";
}

/** CSS colour for a hue that follows light and dark mode. Each plugin
 *  defines the variables under its own prefix (see paletteCss). */
export const hueVar = (hue: string, prefix: string) => (FLEXOKI[hue] ? `var(--${prefix}-${hue})` : "");

/** The palette as CSS variables --<prefix>-<hue>, set while <body> has bodyClass. */
export function paletteCss(prefix: string, bodyClass: string): string {
  const set = (mode: "light" | "dark") =>
    Object.entries(FLEXOKI)
      .map(([k, c]) => `--${prefix}-${k}: ${c[mode]};`)
      .join(" ");
  return `body.${bodyClass}.theme-light { ${set("light")} }\nbody.${bodyClass}.theme-dark { ${set("dark")} }`;
}
