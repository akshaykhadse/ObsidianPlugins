# Power Editor Fixes

An Obsidian plugin with additions and fixes for Power Editor. It replaces "BuJo Bullets", "BuJo for Power Editor" and "Outline Jump for Power Editor".

- **Outline fix**: Power Editor hides the `#` of the heading under the cursor with `display: none`, so clicks in the Outline moved the cursor but never scrolled. The plugin keeps the `#` hidden at zero size instead, so Obsidian can find the heading. On by default, can be turned off.
- **Checkbox while editing**: Power Editor hides a task's `- [ ]` on the line being edited and its replacement checkbox goes missing from the second line clicked on. The plugin draws a checkbox there at the highest precedence. On by default.
- **Bullets on parent items**: while editing, Power Editor hides the bullet of list items that have children (it means a fold arrow to replace it, but that only shows on hover). The plugin keeps the bullet. On by default.
- **Links** (Power Editor issues #2 and #5): Obsidian 1.10 made a modal's `doc` read-only and Power Editor's Link dialog assigns its own `doc`, so it threw and never opened; the plugin lets that assignment land on the dialog. Power Editor also hides link brackets and URLs even at the cursor, so typing `[[` put text outside the brackets; they stay hidden but now at zero size instead of display: none, so the caret can stand between them, which brings back note suggestions for `[[` and `![[`. The Link dialog accepts a `[[wikilink]]` address (such as one from "Copy link to block") and gets a Remove link button, and a link's right-click menu gets Remove link. An Embed switch in the Link dialog writes `![[…]]` instead (note, block, Excalidraw drawing, image or PDF; the search then lists every file). Opened on an embed (cursor in it, or "Edit embed…" from its right-click menu), the dialog edits that embed and offers Remove embed; the right-click menu also has Remove embed and Open. Power Editor's "Edited ..." line is hidden inside embeds. On by default.
- **Native highlight colours**: Obsidian 1.14 colours a highlight by an emoji after its opening `==` (`==🔴text==`; red, orange, yellow, green, blue, purple). A setting replaces Power Editor's highlight palette with those six plus Clear, writing that syntax instead of `<mark style="background:…">`; its block menu and highlight cleanup lose Gray and Brown, and any `<mark>` they still write in the editor is rewritten to the nearest native colour in the same edit. On by default.
- **Mermaid code blocks**: adds Mermaid to Power Editor's Code block menu and language picker (Power Editor issue #8). On by default.
- **Mobile toolbar icons**: removes Obsidian's wide mobile button padding so Power Editor's toolbar icons fit on phones and tablets. On by default.
- **Empty folders after sync**: sync plugins such as Power Connect sync only files, so a folder deleted or moved on one device leaves an empty folder on the others. The plugin removes a folder about two seconds after a delete or move takes out the last thing in it (here or by a sync), then its parent if that is now empty too. Hidden files keep a folder (`.DS_Store`, `Thumbs.db` and `desktop.ini` don't). Folders created empty are left alone. The command "Remove empty folders…" lists every empty folder to pick from, for ones already left behind. On by default.
- **Heading colours**: a colour for the note title and per heading level (H1 to H6), picked per level in settings. On by default.

- **Bullets** are task characters: `- [ ]` task and `- [x]` done stay normal Obsidian checkboxes; `- [o]` event, `- [>]` migrated, `- [<]` scheduled, `- [/]` partly done and `- [-]` dropped are drawn as BuJo marks in reading view and Live Preview, bare or inside the checkbox. Each bullet's character, name, icon, colour and text look, the size of the marks, and where Note sits in the menu can be changed in settings.
- **Signifiers** are any symbols or emoji, such as ⭐ or 💡. They are marked up in list items and show their name on hover.
- **Power Editor**: a BuJo button after the Checklist button opens a menu that sets the bullet of the current or selected lines and turns signifiers on or off. Power Editor has no plugin API, so the button is added to its toolbar from outside.
- Right-clicking a checkbox changes its bullet. Every action is also a command.
- On first load the plugin turns off the plugins it replaces.

## Colours

Every colour comes from [Flexoki](https://stephango.com/flexoki): light mode uses its 600 shades, dark mode the matching 400 shades (`src/palette.ts`). Settings choose a hue, not a hex code, or "Theme colour".

## Build

```
npm install
node build.mjs   # writes dist/main.js
```

To install, copy `dist/main.js`, `manifest.json` and `styles.css` to `.obsidian/plugins/power-editor-fixes/`.

Tests for the line rules: `npx esbuild src/lines.ts --format=esm --outdir=dist-test && node test/lines.test.mjs`
