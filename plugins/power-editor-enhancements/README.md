# Power Editor Enhancements

An Obsidian plugin with additions and fixes for Power Editor. It replaces "Power Editor Fixes" (whose empty-folder cleanup is now in Power Connect Enhancements and heading colours in Obsidian Enhancements), "BuJo Bullets", "BuJo for Power Editor" and "Outline Jump for Power Editor".

- **Outline fix**: Power Editor hides the `#` of the heading under the cursor with `display: none`, so clicks in the Outline moved the cursor but never scrolled. The plugin keeps the `#` hidden at zero size instead, so Obsidian can find the heading. On by default, can be turned off.
- **Checkbox while editing**: Power Editor hides a task's `- [ ]` on the line being edited and its replacement checkbox goes missing from the second line clicked on. The plugin draws a checkbox there at the highest precedence. On by default.
- **Bullets on parent items**: while editing, Power Editor hides the bullet of list items that have children (it means a fold arrow to replace it, but that only shows on hover). The plugin keeps the bullet. On by default.
- **Links** (Power Editor issues #2 and #5): Obsidian 1.10 made a modal's `doc` read-only and Power Editor's Link dialog assigns its own `doc`, so it threw and never opened; the plugin lets that assignment land on the dialog. Power Editor also hides link brackets and URLs even at the cursor, so typing `[[` put text outside the brackets; they stay hidden but now at zero size instead of display: none, so the caret can stand between them, which brings back note suggestions for `[[` and `![[`. The Link dialog accepts a `[[wikilink]]` address (such as one from "Copy link to block") and gets a Remove link button, and a link's right-click menu gets Remove link. An Embed switch in the Link dialog writes `![[…]]` instead (note, block, Excalidraw drawing, image or PDF; the search then lists every file). Opened on an embed (cursor in it, or "Edit embed…" from its right-click menu), the dialog edits that embed and offers Remove embed; the right-click menu also has Remove embed and Open. Clicking an embed leaves it collapsed: Obsidian would select its source, showing the note's name beside it. Power Editor's "Edited ..." line is hidden inside embeds. On by default.
- **True WYSIWYG editing**: Power Editor hides markdown's formatting characters, but keys still acted on the characters underneath, so Enter after a link left `](url)` on the next line and Backspace at the start of a heading or task broke it. One rule now covers every edit, whether from a key, a phone keyboard, cut or paste: only text you can see is edited, and formatting is a property of that text.
  - The cursor is never inside hidden markup or a line's prefix (`## `, `- [ ] `, `> `), whatever put it there, and each arrow press passes one visible character. A click after a link lands after it, so typing there does not grow the link; typing at the end of bold text stays bold.
  - A deletion removes visible characters only. Markup goes when the text it formats is gone and stays whole while any of it is left, so deleting part of a link leaves a working link.
  - Backspace at the start of a list item, task or quote removes its bullet, checkbox or bar (a nested item moves out a level). At the start of a heading it pulls the heading up: an empty line above is removed, text above is joined.
  - Enter at the edge of a link or formatted text breaks outside it; in the middle it splits it in two (`[ab](u)` becomes `[a](u)` and `[b](u)`).
  - HTML tags around text (`<mark>`, `<u>`, `<span style>`, `<sub>`, `<sup>`, `<font>` and the like) and inline code's backticks stay hidden at the cursor, and the text is edited in place. A click on such text puts the cursor at the letter clicked.
  - Embeds, images, inline formulas and horizontal rules are single objects: they stay drawn with the cursor beside them, the cursor passes them in one step, and Backspace removes the whole object. Click a formula to edit its source.
  - Left as Obsidian has them: tables, code blocks, comments (`%%`), footnotes, block formulas and tags. Only in Live Preview with Power Editor's WYSIWYG marks on. On by default.
- **Native highlight colours**: Obsidian 1.14 colours a highlight by an emoji after its opening `==` (`==🔴text==`; red, orange, yellow, green, blue, purple). A setting replaces Power Editor's highlight palette with those six plus Clear, writing that syntax instead of `<mark style="background:…">`; its block menu and highlight cleanup lose Gray and Brown, and any `<mark>` they still write in the editor is rewritten to the nearest native colour in the same edit. On by default.
- **Mermaid code blocks**: adds Mermaid to Power Editor's Code block menu and language picker (Power Editor issue #8). On by default.
- **Code block colour schemes**: pick one of 34 well-known editor schemes (GitHub, One, VS Code, Xcode, Solarized, Gruvbox, Tokyo Night, Catppuccin, Ayu, Rosé Pine, Dracula, Monokai, Nord, Night Owl, Palenight, Kanagawa, Cobalt2, Tomorrow, Flexoki) separately for light and dark mode, with a preview in settings. Replaces the colours of Power Editor's Code block theme in editing and reading view. Off ("Power Editor's choice") by default.
- **Compact code blocks**: Power Editor gives a code block an empty row above the code (for the language and Copy buttons) and another below. Both shrink to a thin edge and the buttons sit over the top right corner of the code; a block with a name keeps its bar. On by default.
- **Mobile toolbar icons**: removes Obsidian's wide mobile button padding so Power Editor's toolbar icons fit on phones and tablets. On by default.

- **Bullets** are task characters: `- [ ]` task and `- [x]` done stay normal Obsidian checkboxes; `- [o]` event, `- [>]` migrated, `- [<]` scheduled, `- [/]` partly done and `- [-]` dropped are drawn as BuJo marks in reading view and Live Preview, bare or inside the checkbox. Each bullet's character, name, icon, colour and text look, the size of the marks, and where Note sits in the menu can be changed in settings.
- **Signifiers** are any symbols or emoji, such as ⭐ or 💡. They are marked up in list items and show their name on hover.
- **Power Editor**: a BuJo button after the Checklist button opens a menu that sets the bullet of the current or selected lines and turns signifiers on or off. Power Editor has no plugin API, so the button is added to its toolbar from outside.
- Right-clicking a checkbox changes its bullet. Every action is also a command.
- On first load the plugin turns off the plugins it replaces.

## Colours

Every colour comes from [Flexoki](https://stephango.com/flexoki): light mode uses its 600 shades, dark mode the matching 400 shades (`shared/flexoki.ts`). Settings choose a hue, not a hex code, or "Theme colour".

## Build

From the repository root: `npm run build:small` writes `dist/power-editor-enhancements/`. Tests for the line rules: `npm test`.
