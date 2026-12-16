# BuJo for Power Editor

An Obsidian plugin for bullet journalling. It replaces the "BuJo Bullets" plugin and adds a BuJo menu to the Power Editor toolbar.

- **Bullets** are task characters: `- [ ]` task, `- [x]` done, `- [/]` partly done, `- [>]` postponed, `- [<]` scheduled, `- [o]` event, `- [-]` dropped, plus `?`, `*` and `f`. The plugin draws each one as its BuJo mark in reading view and Live Preview, either as a bare mark or inside the checkbox. Each bullet's character, icon, colour and text look can be changed in settings.
- **Signifiers** are any symbols or emoji, such as ⭐ or 💡. They are marked up in list items and show their name on hover.
- **Power Editor**: a BuJo button after the Checklist button opens a menu that sets the bullet of the current or selected lines and turns signifiers on or off. Power Editor has no plugin API, so the button is added to its toolbar from outside.
- Right-clicking a checkbox changes its bullet. Every action is also a command.
- On first load the plugin turns off `bujo-bullets`.

## Build

```
npm install
node build.mjs   # writes dist/main.js
```

To install, copy `dist/main.js`, `manifest.json` and `styles.css` to `.obsidian/plugins/bujo-power-editor/`.

Tests for the line rules: `npx esbuild src/lines.ts --format=esm --outdir=dist-test && node test/lines.test.mjs`
