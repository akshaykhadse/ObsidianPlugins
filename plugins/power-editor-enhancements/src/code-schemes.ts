/* Colour schemes for fenced code blocks.

   Power Editor offers five code block themes. These are the well-known editor
   schemes, each written as the same twelve colours so one set of rules can
   paint any of them. A scheme is picked separately for light and dark mode.

   The rules cover both views: Live Preview tokens are Obsidian's cm-* classes,
   reading view tokens are Prism's .token.* classes. The --pedc-* variables are
   Power Editor's own, so its block header, filename chip and line numbers
   follow the scheme too, and Obsidian's --code-* variables are set inside the
   block for anything else that reads them. */

export interface CodeScheme {
  label: string;
  dark: boolean;
  bg: string;
  fg: string;
  comment: string;
  keyword: string;
  string: string;
  number: string; // numbers, booleans, constants
  func: string; // function names
  variable: string;
  type: string; // types, classes, built-ins
  property: string; // properties, attributes
  tag: string; // HTML/XML tags, selectors
  operator: string;
}

type Colours = Omit<CodeScheme, "label" | "dark">;
const light = (label: string, c: Colours): CodeScheme => ({ label, dark: false, ...c });
const dark = (label: string, c: Colours): CodeScheme => ({ label, dark: true, ...c });

export const CODE_SCHEMES: Record<string, CodeScheme> = {
  // ---- light ----
  "flexoki-light": light("Flexoki Light", { bg: "#f2f0e5", fg: "#100f0f", comment: "#878580", keyword: "#66800b", string: "#24837b", number: "#5e409d", func: "#bc5215", variable: "#205ea6", type: "#ad8301", property: "#205ea6", tag: "#af3029", operator: "#6f6e69" }),
  "github-light": light("GitHub Light", { bg: "#f6f8fa", fg: "#1f2328", comment: "#59636e", keyword: "#cf222e", string: "#0a3069", number: "#0550ae", func: "#8250df", variable: "#953800", type: "#953800", property: "#0550ae", tag: "#116329", operator: "#cf222e" }),
  "one-light": light("One Light", { bg: "#fafafa", fg: "#383a42", comment: "#a0a1a7", keyword: "#a626a4", string: "#50a14f", number: "#986801", func: "#4078f2", variable: "#e45649", type: "#c18401", property: "#e45649", tag: "#e45649", operator: "#0184bc" }),
  "vscode-light": light("VS Code Light+", { bg: "#ffffff", fg: "#1f1f1f", comment: "#008000", keyword: "#0000ff", string: "#a31515", number: "#098658", func: "#795e26", variable: "#001080", type: "#267f99", property: "#001080", tag: "#800000", operator: "#1f1f1f" }),
  "xcode-light": light("Xcode Light", { bg: "#ffffff", fg: "#000000", comment: "#5d6c79", keyword: "#9b2393", string: "#c41a16", number: "#1c00cf", func: "#326d74", variable: "#0f68a0", type: "#0b4f79", property: "#326d74", tag: "#9b2393", operator: "#000000" }),
  "solarized-light": light("Solarized Light", { bg: "#fdf6e3", fg: "#657b83", comment: "#93a1a1", keyword: "#859900", string: "#2aa198", number: "#d33682", func: "#268bd2", variable: "#b58900", type: "#b58900", property: "#268bd2", tag: "#268bd2", operator: "#859900" }),
  "gruvbox-light": light("Gruvbox Light", { bg: "#fbf1c7", fg: "#3c3836", comment: "#928374", keyword: "#9d0006", string: "#79740e", number: "#8f3f71", func: "#427b58", variable: "#076678", type: "#b57614", property: "#076678", tag: "#427b58", operator: "#af3a03" }),
  "tomorrow": light("Tomorrow", { bg: "#ffffff", fg: "#4d4d4c", comment: "#8e908c", keyword: "#8959a8", string: "#718c00", number: "#f5871f", func: "#4271ae", variable: "#c82829", type: "#eab700", property: "#c82829", tag: "#c82829", operator: "#3e999f" }),
  "tokyo-night-day": light("Tokyo Night Day", { bg: "#e1e2e7", fg: "#3760bf", comment: "#848cb5", keyword: "#9854f1", string: "#587539", number: "#b15c00", func: "#2e7de9", variable: "#3760bf", type: "#188092", property: "#387068", tag: "#f52a65", operator: "#006a83" }),
  "catppuccin-latte": light("Catppuccin Latte", { bg: "#eff1f5", fg: "#4c4f69", comment: "#7c7f93", keyword: "#8839ef", string: "#40a02b", number: "#fe640b", func: "#1e66f5", variable: "#4c4f69", type: "#df8e1d", property: "#7287fd", tag: "#1e66f5", operator: "#04a5e5" }),
  "ayu-light": light("Ayu Light", { bg: "#fcfcfc", fg: "#5c6166", comment: "#a0a6ac", keyword: "#fa8d3e", string: "#86b300", number: "#a37acc", func: "#f2ae49", variable: "#5c6166", type: "#399ee6", property: "#399ee6", tag: "#55b4d4", operator: "#ed9366" }),
  "rose-pine-dawn": light("Rosé Pine Dawn", { bg: "#faf4ed", fg: "#575279", comment: "#9893a5", keyword: "#286983", string: "#ea9d34", number: "#d7827e", func: "#d7827e", variable: "#575279", type: "#56949f", property: "#907aa9", tag: "#56949f", operator: "#797593" }),

  // ---- dark ----
  "flexoki-dark": dark("Flexoki Dark", { bg: "#1c1b1a", fg: "#cecdc3", comment: "#878580", keyword: "#879a39", string: "#3aa99f", number: "#8b7ec8", func: "#da702c", variable: "#4385be", type: "#d0a215", property: "#4385be", tag: "#d14d41", operator: "#b7b5ac" }),
  "github-dark": dark("GitHub Dark", { bg: "#0d1117", fg: "#e6edf3", comment: "#8b949e", keyword: "#ff7b72", string: "#a5d6ff", number: "#79c0ff", func: "#d2a8ff", variable: "#ffa657", type: "#ffa657", property: "#79c0ff", tag: "#7ee787", operator: "#ff7b72" }),
  "one-dark": dark("One Dark", { bg: "#282c34", fg: "#abb2bf", comment: "#7f848e", keyword: "#c678dd", string: "#98c379", number: "#d19a66", func: "#61afef", variable: "#e06c75", type: "#e5c07b", property: "#e06c75", tag: "#e06c75", operator: "#56b6c2" }),
  "vscode-dark": dark("VS Code Dark+", { bg: "#1e1e1e", fg: "#d4d4d4", comment: "#6a9955", keyword: "#569cd6", string: "#ce9178", number: "#b5cea8", func: "#dcdcaa", variable: "#9cdcfe", type: "#4ec9b0", property: "#9cdcfe", tag: "#569cd6", operator: "#d4d4d4" }),
  "xcode-dark": dark("Xcode Dark", { bg: "#1f1f24", fg: "#ffffff", comment: "#6c7986", keyword: "#fc5fa3", string: "#fc6a5d", number: "#d0bf69", func: "#67b7a4", variable: "#41a1c0", type: "#5dd8ff", property: "#67b7a4", tag: "#fc5fa3", operator: "#ffffff" }),
  "dracula": dark("Dracula", { bg: "#282a36", fg: "#f8f8f2", comment: "#6272a4", keyword: "#ff79c6", string: "#f1fa8c", number: "#bd93f9", func: "#50fa7b", variable: "#f8f8f2", type: "#8be9fd", property: "#66d9ef", tag: "#ff79c6", operator: "#ff79c6" }),
  "monokai": dark("Monokai", { bg: "#272822", fg: "#f8f8f2", comment: "#75715e", keyword: "#f92672", string: "#e6db74", number: "#ae81ff", func: "#a6e22e", variable: "#f8f8f2", type: "#66d9ef", property: "#a6e22e", tag: "#f92672", operator: "#f92672" }),
  "solarized-dark": dark("Solarized Dark", { bg: "#002b36", fg: "#839496", comment: "#586e75", keyword: "#859900", string: "#2aa198", number: "#d33682", func: "#268bd2", variable: "#b58900", type: "#b58900", property: "#268bd2", tag: "#268bd2", operator: "#859900" }),
  "nord": dark("Nord", { bg: "#2e3440", fg: "#d8dee9", comment: "#616e88", keyword: "#81a1c1", string: "#a3be8c", number: "#b48ead", func: "#88c0d0", variable: "#d8dee9", type: "#8fbcbb", property: "#8fbcbb", tag: "#81a1c1", operator: "#81a1c1" }),
  "gruvbox-dark": dark("Gruvbox Dark", { bg: "#282828", fg: "#ebdbb2", comment: "#928374", keyword: "#fb4934", string: "#b8bb26", number: "#d3869b", func: "#8ec07c", variable: "#83a598", type: "#fabd2f", property: "#83a598", tag: "#8ec07c", operator: "#fe8019" }),
  "tomorrow-night": dark("Tomorrow Night", { bg: "#1d1f21", fg: "#c5c8c6", comment: "#969896", keyword: "#b294bb", string: "#b5bd68", number: "#de935f", func: "#81a2be", variable: "#cc6666", type: "#f0c674", property: "#cc6666", tag: "#cc6666", operator: "#8abeb7" }),
  "tokyo-night": dark("Tokyo Night", { bg: "#1a1b26", fg: "#a9b1d6", comment: "#565f89", keyword: "#bb9af7", string: "#9ece6a", number: "#ff9e64", func: "#7aa2f7", variable: "#c0caf5", type: "#2ac3de", property: "#73daca", tag: "#f7768e", operator: "#89ddff" }),
  "catppuccin-frappe": dark("Catppuccin Frappé", { bg: "#303446", fg: "#c6d0f5", comment: "#949cbb", keyword: "#ca9ee6", string: "#a6d189", number: "#ef9f76", func: "#8caaee", variable: "#c6d0f5", type: "#e5c890", property: "#babbf1", tag: "#8caaee", operator: "#99d1db" }),
  "catppuccin-macchiato": dark("Catppuccin Macchiato", { bg: "#24273a", fg: "#cad3f5", comment: "#939ab7", keyword: "#c6a0f6", string: "#a6da95", number: "#f5a97f", func: "#8aadf4", variable: "#cad3f5", type: "#eed49f", property: "#b7bdf8", tag: "#8aadf4", operator: "#91d7e3" }),
  "catppuccin-mocha": dark("Catppuccin Mocha", { bg: "#1e1e2e", fg: "#cdd6f4", comment: "#9399b2", keyword: "#cba6f7", string: "#a6e3a1", number: "#fab387", func: "#89b4fa", variable: "#cdd6f4", type: "#f9e2af", property: "#b4befe", tag: "#89b4fa", operator: "#89dceb" }),
  "ayu-mirage": dark("Ayu Mirage", { bg: "#1f2430", fg: "#cccac2", comment: "#707a8c", keyword: "#ffad66", string: "#d5ff80", number: "#dfbfff", func: "#ffd173", variable: "#cccac2", type: "#73d0ff", property: "#73d0ff", tag: "#5ccfe6", operator: "#f29e74" }),
  "ayu-dark": dark("Ayu Dark", { bg: "#0b0e14", fg: "#bfbdb6", comment: "#626a73", keyword: "#ff8f40", string: "#aad94c", number: "#d2a6ff", func: "#ffb454", variable: "#bfbdb6", type: "#59c2ff", property: "#59c2ff", tag: "#39bae6", operator: "#f29668" }),
  "night-owl": dark("Night Owl", { bg: "#011627", fg: "#d6deeb", comment: "#637777", keyword: "#c792ea", string: "#ecc48d", number: "#f78c6c", func: "#82aaff", variable: "#d6deeb", type: "#ffcb8b", property: "#7fdbca", tag: "#7fdbca", operator: "#7fdbca" }),
  "palenight": dark("Material Palenight", { bg: "#292d3e", fg: "#a6accd", comment: "#676e95", keyword: "#c792ea", string: "#c3e88d", number: "#f78c6c", func: "#82aaff", variable: "#a6accd", type: "#ffcb6b", property: "#f07178", tag: "#f07178", operator: "#89ddff" }),
  "rose-pine": dark("Rosé Pine", { bg: "#191724", fg: "#e0def4", comment: "#6e6a86", keyword: "#31748f", string: "#f6c177", number: "#ebbcba", func: "#ebbcba", variable: "#e0def4", type: "#9ccfd8", property: "#c4a7e7", tag: "#9ccfd8", operator: "#908caa" }),
  "kanagawa": dark("Kanagawa", { bg: "#1f1f28", fg: "#dcd7ba", comment: "#727169", keyword: "#957fb8", string: "#98bb6c", number: "#d27e99", func: "#7e9cd8", variable: "#dcd7ba", type: "#7aa89f", property: "#e6c384", tag: "#e6c384", operator: "#c0a36e" }),
  "cobalt2": dark("Cobalt2", { bg: "#193549", fg: "#ffffff", comment: "#0088ff", keyword: "#ff9d00", string: "#3ad900", number: "#ff628c", func: "#ffc600", variable: "#ffffff", type: "#80ffbb", property: "#9effff", tag: "#9effff", operator: "#ff9d00" }),
};

/** Dropdown options: "" keeps Power Editor's own Code block theme. */
export function schemeOptions(): Record<string, string> {
  const opts: Record<string, string> = { "": "Power Editor's choice (no change)" };
  for (const [id, s] of Object.entries(CODE_SCHEMES)) if (!s.dark) opts[id] = s.label;
  for (const [id, s] of Object.entries(CODE_SCHEMES)) if (s.dark) opts[id] = s.label;
  return opts;
}

/** The scheme's colours as --pee-cs-* variables, plus Power Editor's --pedc-* ones. */
export function schemeVars(s: CodeScheme): string {
  const mix = (pct: number) => `color-mix(in srgb, ${s.fg} ${pct}%, ${s.bg})`;
  const v: Record<string, string> = {
    bg: s.bg, fg: s.fg, comment: s.comment, keyword: s.keyword, string: s.string, number: s.number,
    func: s.func, variable: s.variable, type: s.type, property: s.property, tag: s.tag, operator: s.operator,
    punct: mix(75), border: mix(16), head: mix(5), active: mix(7), gutter: mix(45),
  };
  const ped: Record<string, string> = {
    bg: s.bg, fg: s.fg, comment: s.comment, string: s.string, keyword: s.keyword, number: s.number,
    builtin: s.func, variable: s.variable, attr: s.property, type: s.type, operator: s.operator,
    border: mix(16), chip: mix(10), ok: s.string, gutter: mix(45),
  };
  return [
    ...Object.entries(v).map(([k, c]) => `--pee-cs-${k}: ${c};`),
    ...Object.entries(ped).map(([k, c]) => `--pedc-${k}: ${c};`),
  ].join(" ");
}

/* Token classes per role: [Live Preview (cm-*), reading view (Prism)]. */
const ROLES: [string, string[], string[]][] = [
  ["comment", ["cm-comment"], ["comment", "prolog", "doctype", "cdata"]],
  ["keyword", ["cm-keyword"], ["keyword", "atrule", "important"]],
  ["string", ["cm-string", "cm-string-2"], ["string", "char", "attr-value", "regex", "inserted"]],
  ["number", ["cm-number", "cm-atom", "cm-bool"], ["number", "boolean", "constant", "symbol"]],
  ["func", ["cm-def"], ["function"]],
  ["variable", ["cm-variable-2"], ["variable", "parameter"]],
  ["type", ["cm-type", "cm-variable-3", "cm-builtin"], ["class-name", "builtin", "namespace"]],
  ["property", ["cm-property", "cm-attribute", "cm-qualifier"], ["property", "attr-name", "property-access"]],
  ["tag", ["cm-tag", "cm-header"], ["tag", "selector", "deleted"]],
  ["operator", ["cm-operator", "cm-meta"], ["operator", "entity", "url"]],
  ["punct", ["cm-punctuation", "cm-bracket"], ["punctuation"]],
];

/** CSS for the two picks; "" for a mode leaves that mode to Power Editor. */
export function codeSchemeCss(lightId: string, darkId: string): string {
  const picks = ([["light", lightId], ["dark", darkId]] as const).filter(([, id]) => CODE_SCHEMES[id]);
  if (!picks.length) return "";
  const out: string[] = [];
  for (const [mode, id] of picks) out.push(`body.pee-cs-${mode}.theme-${mode} { ${schemeVars(CODE_SCHEMES[id])} }`);
  const on = `:is(${picks.map(([mode]) => `body.pee-cs-${mode}.theme-${mode}`).join(", ")})`;
  const lp = `${on} .markdown-source-view.mod-cm6 .cm-line.HyperMD-codeblock`;
  const rv = `${on} .markdown-rendered pre`;
  out.push(`${lp}, ${rv} {
  background-color: var(--pee-cs-bg); color: var(--pee-cs-fg); border-color: var(--pee-cs-border);
  --code-background: var(--pee-cs-bg); --code-normal: var(--pee-cs-fg); --code-comment: var(--pee-cs-comment);
  --code-function: var(--pee-cs-func); --code-important: var(--pee-cs-keyword); --code-keyword: var(--pee-cs-keyword);
  --code-operator: var(--pee-cs-operator); --code-property: var(--pee-cs-property); --code-punctuation: var(--pee-cs-punct);
  --code-string: var(--pee-cs-string); --code-tag: var(--pee-cs-tag); --code-value: var(--pee-cs-number);
  --code-border-color: var(--pee-cs-border);
}`);
  out.push(`${rv} code { color: var(--pee-cs-fg); background-color: transparent; }`);
  out.push(`${lp}.cm-active { background-color: var(--pee-cs-active); }`);
  out.push(`${lp}.ped-cb-head { background-color: var(--pee-cs-head); border-bottom-color: var(--pee-cs-border); }`);
  out.push(`${lp} .cm-formatting-code-block, ${lp} .code-block-flair { color: var(--pee-cs-comment); }`);
  out.push(`${lp}.ped-cb-body::before { color: var(--pee-cs-gutter); }`);
  out.push(`${on} .markdown-source-view.mod-cm6 .HyperMD-codeblock .cm-variable, ${on} .markdown-source-view.mod-cm6 .HyperMD-codeblock .cm-link { color: var(--pee-cs-fg); }`);
  for (const [role, cm, prism] of ROLES) {
    const sel = [
      ...cm.map((c) => `${on} .markdown-source-view.mod-cm6 .HyperMD-codeblock .${c}`),
      ...prism.map((t) => `${rv} .token.${t}`),
    ];
    out.push(`${sel.join(",\n")} { color: var(--pee-cs-${role}); }`);
  }
  out.push(`${on} .markdown-source-view.mod-cm6 .HyperMD-codeblock .cm-comment, ${rv} .token.comment { font-style: italic; }`);
  return out.join("\n");
}
