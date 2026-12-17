import { iconMaskUrl } from "./icons";
import { hueVar, paletteCss } from "./palette";
import { NATIVE } from "./settings";
import type { Bullet, Settings, TextLook } from "./settings";

/* The stylesheet that depends on settings (which characters, icons and
   colours) is generated here; styles.css holds only the fixed parts. */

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
  const out: string[] = [paletteCss()];
  const boxes: string[] = [];
  const seen = new Set<string>();

  for (const b of s.bullets) {
    const ch = b.char === "" ? " " : b.char;
    if (seen.has(ch)) continue; // first definition wins, like the menu
    seen.add(ch);
    const open = ch === " ";
    const native = b.icon === NATIVE; // Obsidian's own checkbox; only the text look applies
    // checkbox (reading view, live preview, Power Editor's live checkboxes)
    const box = open
      ? `body.bujo-pe input.task-list-item-checkbox:not(:checked)`
      : `body.bujo-pe input.task-list-item-checkbox[data-task=${q(ch)}]`;
    if (!native) {
      boxes.push(box);
      out.push(`${box} { --bujo-c: ${hueVar(b.color) || defaultColor(b)}; --bujo-icon: ${iconMaskUrl(b.icon)}; }`);
    }

    // the text of the line
    const lpLine = open
      ? `body.bujo-pe .markdown-source-view.mod-cm6 .HyperMD-task-line[data-task=" "]`
      : `body.bujo-pe .markdown-source-view.mod-cm6 .HyperMD-task-line[data-task=${q(ch)}]`;
    const rvLine = open
      ? `body.bujo-pe .markdown-rendered li.task-list-item:not(.is-checked)`
      : `body.bujo-pe .markdown-rendered li.task-list-item[data-task=${q(ch)}]`;
    if (!open || b.text !== "normal") out.push(`${lpLine}, ${rvLine} { ${textRule(b.text)} }`);
    // children of a struck or faded item read normally again
    out.push(`${rvLine} > ul, ${rvLine} > ol { color: var(--text-normal); }`);
  }

  if (boxes.length) {
    const all = boxes.join(",\n");
    const after = boxes.map((b) => `${b}::after`).join(",\n");
    out.push(`${all} {
  position: relative;
  --checkbox-marker-color: transparent;
  background-image: none !important;
  background-color: transparent !important;
  box-shadow: none !important;
}`);
    out.push(`${after} {
  content: "" !important;
  display: block !important;
  position: absolute !important;
  top: -1px !important; left: -1px !important; inset-inline-start: -1px !important;
  width: calc(100% + 2px) !important; height: calc(100% + 2px) !important;
  transform: none !important;
  background-color: var(--bujo-c) !important;
  -webkit-mask-image: var(--bujo-icon) !important; mask-image: var(--bujo-icon) !important;
  -webkit-mask-repeat: no-repeat !important; mask-repeat: no-repeat !important;
  -webkit-mask-position: center !important; mask-position: center !important;
  -webkit-mask-size: var(--bujo-mask-size, 100%) !important; mask-size: var(--bujo-mask-size, 100%) !important;
}`);
    const classic = boxes.map((b) => b.replace("body.bujo-pe", "body.bujo-pe.bujo-style-classic")).join(",\n");
    const boxed = boxes.map((b) => b.replace("body.bujo-pe", "body.bujo-pe.bujo-style-box")).join(",\n");
    out.push(`${classic} { border-color: transparent !important; --bujo-mask-size: calc(115% * var(--bujo-scale, 1)); }`);
    out.push(`${boxed} { border-color: var(--checkbox-border-color) !important; --bujo-mask-size: calc(80% * var(--bujo-scale, 1)); }`);
    // an open task in box style is just the empty box
    if (boxes.some((b) => b.includes(":not(:checked)"))) out.push(`body.bujo-pe.bujo-style-box input.task-list-item-checkbox:not(:checked)::after { display: none !important; }`);
  }

  if (s.headingColors) {
    const vars = s.headingHues.map((h, i) => (hueVar(h) ? `--h${i + 1}-color: ${hueVar(h)};` : "")).join(" ");
    const title = hueVar(s.titleHue) ? `--inline-title-color: ${hueVar(s.titleHue)};` : "";
    out.push(`body.bujo-pe.theme-light, body.bujo-pe.theme-dark { ${vars} ${title} }`);
  }

  for (const g of s.signifiers) {
    if (!g.symbol || !hueVar(g.color)) continue;
    out.push(`body.bujo-pe .bujo-signifier[data-bujo-signifier=${q(g.symbol)}] { color: ${hueVar(g.color)}; }`);
  }
  return out.join("\n");
}
