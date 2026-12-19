import { iconMaskUrl } from "./icons";
import { hueVar as flexokiVar, paletteCss } from "../../../../shared/flexoki";
import { GLYPH, NATIVE } from "./settings";
import type { Bullet, Settings, TextLook } from "./settings";

/* The stylesheet that depends on settings (which characters, icons and
   colours) is generated here; styles.css holds only the fixed parts. Every
   rule sits under body.bujo-d, which the plugin sets while it is on. */

const hueVar = (h: string) => flexokiVar(h, "bujo");
const q = (s: string) => `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;

function textRule(look: TextLook): string {
  const faint = look === "faint" || look === "faint-strike";
  const strike = look === "strike" || look === "faint-strike";
  return (
    `color: ${faint ? "var(--text-faint)" : "var(--text-normal)"} !important;` +
    `text-decoration: ${strike ? "line-through" : "none"} !important;` +
    (strike ? `text-decoration-color: var(--text-faint) !important;` : "")
  );
}

function defaultColor(b: Bullet): string {
  return b.text === "faint" || b.text === "faint-strike" ? "var(--text-faint)" : "var(--text-normal)";
}

export function buildCss(s: Settings): string {
  const out: string[] = [paletteCss("bujo", "bujo-d")];
  const boxes: string[] = []; // every drawn bullet (icon or glyph)
  const iconBoxes: string[] = [];
  const glyphBoxes: string[] = [];
  const seen = new Set<string>();

  for (const b of s.bullets) {
    const ch = b.char === "" ? " " : b.char;
    if (ch.length !== 1 || seen.has(ch)) continue; // first definition wins, like the menu
    seen.add(ch);
    const open = ch === " ";
    // the checkbox (reading view and Live Preview)
    // Live Preview puts data-task on the checkbox, reading view only on its <li>
    const sel = open
      ? [`body.bujo-d input.task-list-item-checkbox:not(:checked)`]
      : [
          `body.bujo-d input.task-list-item-checkbox[data-task=${q(ch)}]`,
          `body.bujo-d li.task-list-item[data-task=${q(ch)}] > input.task-list-item-checkbox`,
        ];
    const box = sel.join(", ");
    const glyph = b.icon === GLYPH && b.glyph.trim() !== "";
    if (glyph) {
      boxes.push(...sel);
      glyphBoxes.push(...sel);
      out.push(`${box} { --bujo-c: ${hueVar(b.color) || defaultColor(b)}; --bujo-glyph: ${q(b.glyph.trim())}; }`);
    } else if (b.icon !== NATIVE && b.icon !== GLYPH) {
      boxes.push(...sel);
      iconBoxes.push(...sel);
      out.push(`${box} { --bujo-c: ${hueVar(b.color) || defaultColor(b)}; --bujo-icon: ${iconMaskUrl(b.icon)}; }`);
    }

    // the text of the line
    const lpLine = `body.bujo-d .markdown-source-view.mod-cm6 .HyperMD-task-line[data-task=${q(ch)}]`;
    const rvLine = open
      ? `body.bujo-d .markdown-rendered li.task-list-item:not(.is-checked)`
      : `body.bujo-d .markdown-rendered li.task-list-item[data-task=${q(ch)}]`;
    if (!open || b.text !== "normal") out.push(`${lpLine}, ${rvLine} { ${textRule(b.text)} }`);
    // children of a struck or faded item read normally again
    out.push(`${rvLine} > ul, ${rvLine} > ol { color: var(--text-normal); }`);
  }

  if (boxes.length) {
    out.push(`${boxes.join(",\n")} {
  position: relative;
  --checkbox-marker-color: transparent;
  background-image: none !important;
  background-color: transparent !important;
  box-shadow: none !important;
}`);
    out.push(`${boxes.map((b) => `${b}::after`).join(",\n")} {
  display: block !important;
  position: absolute !important;
  top: -1px !important; left: -1px !important; inset-inline-start: -1px !important;
  width: calc(100% + 2px) !important; height: calc(100% + 2px) !important;
  transform: none !important;
}`);
    const classic = boxes.map((b) => b.replace("body.bujo-d", "body.bujo-d.bujo-style-classic")).join(",\n");
    const boxed = boxes.map((b) => b.replace("body.bujo-d", "body.bujo-d.bujo-style-box")).join(",\n");
    out.push(`${classic} { border-color: transparent !important; --bujo-mask-size: calc(115% * var(--bujo-scale, 1)); --bujo-glyph-size: calc(1.05em * var(--bujo-scale, 1)); }`);
    out.push(`${boxed} { border-color: var(--checkbox-border-color) !important; --bujo-mask-size: calc(80% * var(--bujo-scale, 1)); --bujo-glyph-size: calc(0.8em * var(--bujo-scale, 1)); }`);
    // an open task in box style is just the empty box
    if (boxes.some((b) => b.includes(":not(:checked)"))) out.push(`body.bujo-d.bujo-style-box input.task-list-item-checkbox:not(:checked)::after { display: none !important; }`);
  }
  if (iconBoxes.length) {
    out.push(`${iconBoxes.map((b) => `${b}::after`).join(",\n")} {
  content: "" !important;
  background-color: var(--bujo-c) !important;
  -webkit-mask-image: var(--bujo-icon) !important; mask-image: var(--bujo-icon) !important;
  -webkit-mask-repeat: no-repeat !important; mask-repeat: no-repeat !important;
  -webkit-mask-position: center !important; mask-position: center !important;
  -webkit-mask-size: var(--bujo-mask-size, 100%) !important; mask-size: var(--bujo-mask-size, 100%) !important;
}`);
  }
  if (glyphBoxes.length) {
    out.push(`${glyphBoxes.map((b) => `${b}::after`).join(",\n")} {
  content: var(--bujo-glyph) !important;
  -webkit-mask-image: none !important; mask-image: none !important;
  background: none !important;
  color: var(--bujo-c) !important;
  font-family: var(--font-text);
  font-size: var(--bujo-glyph-size, 1em) !important;
  font-weight: var(--font-semibold);
  line-height: 1 !important;
  display: flex !important;
  align-items: center; justify-content: center;
  overflow: visible;
  white-space: nowrap;
}`);
  }

  for (const g of s.signifiers) {
    if (!g.symbol || !hueVar(g.color)) continue;
    out.push(`body.bujo-d .bujo-signifier[data-bujo-signifier=${q(g.symbol)}] { color: ${hueVar(g.color)}; }`);
  }
  return out.join("\n");
}
