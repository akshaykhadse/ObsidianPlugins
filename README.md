# Obsidian plugins

Akshay's Obsidian plugins in one repository, as four plugins that install and
turn on separately:

| Folder | Plugin (id) | What it covers |
| --- | --- | --- |
| `plugins/pdf-ink` | PDF Ink (`pdf-ink`) | Writing on PDFs with a stylus, built on EmbedPDF. Includes its changes to Obsidian (opening PDFs, pane header, full screen), which only apply to PDF Ink's own views. |
| `plugins/power-editor-enhancements` | Power Editor Enhancements (`power-editor-enhancements`) | Fixes and additions for the Power Editor plugin: Outline clicks, checkboxes and bullets while editing, links and embeds, native highlights, Mermaid, mobile toolbar icons, and the bullet journal (BuJo bullets, signifiers, BuJo toolbar button). |
| `plugins/power-connect-enhancements` | Power Connect Enhancements (`power-connect-enhancements`) | Fixes for syncing with Power Connect: folders a sync leaves empty are removed, plus a "Remove empty folders…" command. |
| `plugins/obsidian-enhancements` | Obsidian Enhancements (`obsidian-enhancements`) | Additions to Obsidian itself: a colour for the note title and each heading level. |

`shared/` holds code more than one plugin uses: the Flexoki palette and the
takeover from the old combined plugin.

## History

- PDF Ink came from github.com/akshaykhadse/pdf-ink (history kept under `plugins/pdf-ink`).
- The other three came from "Power Editor Fixes", github.com/akshaykhadse/power-editor-fixes (history kept under `plugins/power-editor-enhancements`). On first load each of them reads Power Editor Fixes' saved settings when it has none of its own, and turns Power Editor Fixes off.

## Build

```
npm run setup   # npm install here and in plugins/pdf-ink
npm run build   # writes dist/<plugin id>/ for all four
```

Copy each `dist/<plugin id>/` folder to `<vault>/.obsidian/plugins/<plugin id>/`.
`npm run build:small` builds only the three small plugins.

## Tests

- `npm test`: BuJo line-editing rules.
- `npm run test:pdf-ink`: PDF Ink's unit and browser tests (needs Playwright's Chromium).
