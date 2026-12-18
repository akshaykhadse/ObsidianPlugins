import { App, ButtonComponent, PluginSettingTab, Setting } from "obsidian";
import type PowerEditorFixes from "./main";
import { ICONS } from "./icons";
import { HUE_OPTIONS } from "./palette";
import { cloneDefaults, NATIVE, TextLook } from "./settings";

const TEXT_LOOKS: Record<TextLook, string> = {
  normal: "Normal text",
  faint: "Faded",
  strike: "Struck through",
  "faint-strike": "Faded and struck through",
};

export class BujoSettingTab extends PluginSettingTab {
  constructor(app: App, private plugin: PowerEditorFixes) {
    super(app, plugin);
  }

  display() {
    const { containerEl } = this;
    const p = this.plugin;
    const s = p.settings;
    const save = () => void p.saveSettings();
    containerEl.empty();
    containerEl.addClass("bujo-settings");
    containerEl.createEl("p", {
      cls: "setting-item-description",
      text: "All colours come from the Flexoki colour scheme, which has a matching shade of each colour for light and dark mode.",
    });

    new Setting(containerEl).setName("Power Editor").setHeading();
    new Setting(containerEl)
      .setName("Make Outline clicks scroll to the heading")
      .setDesc("Power Editor hides the # of the heading you are on, and then a click in the Outline moves the cursor but never scrolls. This keeps the # hidden but lets Obsidian find the heading again.")
      .addToggle((t) =>
        t.setValue(s.outlineFix).onChange((v) => {
          s.outlineFix = v;
          save();
        })
      );

    new Setting(containerEl)
      .setName("Keep the checkbox on the line you are editing")
      .setDesc("Power Editor hides a task's \"- [ ]\" while you edit that line, and its own replacement checkbox often goes missing. This always draws the checkbox there.")
      .addToggle((t) =>
        t.setValue(s.activeCheckbox).onChange((v) => {
          s.activeCheckbox = v;
          save();
        })
      );

    new Setting(containerEl)
      .setName("Keep the bullet on items that have sub-items")
      .setDesc("While editing, Power Editor hides the bullet of a list item that has nested items, meaning to show a fold arrow instead, but the arrow only appears on hover. This keeps the bullet; the fold arrow still appears on hover.")
      .addToggle((t) =>
        t.setValue(s.parentBullets).onChange((v) => {
          s.parentBullets = v;
          save();
        })
      );

    new Setting(containerEl)
      .setName("Fix links")
      .setDesc("Lets Power Editor's Link dialog open on current Obsidian, accepts a [[link]] such as one from \"Copy link to block\" as its address, and adds Remove link to the dialog and to a link's right-click menu. Also makes typing [[ suggest notes again, while links stay collapsed with no brackets showing.")
      .addToggle((t) =>
        t.setValue(s.linkFix).onChange((v) => {
          s.linkFix = v;
          save();
          this.plugin.syncLinkFix();
        })
      );

    new Setting(containerEl)
      .setName("Replace Power Editor's highlight palette with native colours")
      .setDesc("On: the Highlight color button offers only Obsidian's six coloured highlights (==🔴text==) and Clear, and Power Editor's block menu writes those too, without Gray and Brown; the colour dot Obsidian shows inside a highlight while you edit it stays hidden. Off: Power Editor's full palette, which writes <mark> tags, comes back unchanged.")
      .addToggle((t) =>
        t.setValue(s.nativeHighlights).onChange((v) => {
          s.nativeHighlights = v;
          save();
        })
      );

    new Setting(containerEl)
      .setName("Offer Mermaid as a code block language")
      .setDesc("Adds Mermaid to Power Editor's Code block menu and its language picker. Obsidian draws a mermaid block as a diagram while the cursor is outside it, and shows its code while you edit it.")
      .addToggle((t) =>
        t.setValue(s.mermaidLang).onChange((v) => {
          s.mermaidLang = v;
          save();
          this.plugin.syncCodeLangs();
        })
      );

    new Setting(containerEl)
      .setName("Fit toolbar icons on phones and tablets")
      .setDesc("Obsidian gives mobile buttons wide side padding, which leaves no room for the icons in Power Editor's narrow toolbar buttons. This removes the padding and keeps the icons at a fixed size.")
      .addToggle((t) =>
        t.setValue(s.mobileIcons).onChange((v) => {
          s.mobileIcons = v;
          save();
        })
      );

    new Setting(containerEl)
      .setName("Colour the title and headings")
      .setDesc("Gives the note's title and H1 to H6 each their own colour.")
      .addToggle((t) =>
        t.setValue(s.headingColors).onChange((v) => {
          s.headingColors = v;
          save();
          this.display();
        })
      );
    if (s.headingColors) {
      const hueRow = (name: string, value: string, set: (v: string) => void) =>
        new Setting(containerEl)
          .setName(name)
          .setClass("bujo-row-heading")
          .addDropdown((d) => d.addOptions(HUE_OPTIONS).setValue(value).onChange(set));
      hueRow("Title", s.titleHue, (v) => {
        s.titleHue = v;
        save();
      });
      s.headingHues.forEach((h, i) =>
        hueRow(`H${i + 1}`, h, (v) => {
          s.headingHues[i] = v;
          save();
        })
      );
    }

    new Setting(containerEl).setName("Vault").setHeading();
    new Setting(containerEl)
      .setName("Remove folders that deletes or moves leave empty")
      .setDesc("Sync plugins such as Power Connect sync only files, so a folder deleted or moved on another device stays behind here, empty. This removes a folder a couple of seconds after the last file or folder in it is deleted or moved out, here or by a sync, and then its parent if that is now empty too. Empty folders you create are left alone until something inside them is deleted or moved. For folders already left behind, use the command \"Remove empty folders…\".")
      .addToggle((t) =>
        t.setValue(s.removeEmptiedFolders).onChange((v) => {
          s.removeEmptiedFolders = v;
          save();
        })
      );

    new Setting(containerEl).setName("BuJo bullets").setHeading();

    new Setting(containerEl)
      .setName("Bullet look")
      .setDesc("Classic draws the BuJo mark on its own (> < ○ ★). Boxed keeps the checkbox and draws the mark inside it.")
      .addDropdown((d) =>
        d
          .addOptions({ classic: "Classic BuJo marks", box: "Marks inside checkboxes" })
          .setValue(s.style)
          .onChange((v) => {
            s.style = v as "classic" | "box";
            save();
          })
      );

    new Setting(containerEl)
      .setName("Size of the marks")
      .setDesc("Scales every drawn BuJo mark. Plain checkboxes and list bullets are not affected.")
      .addSlider((sl) =>
        sl
          .setLimits(0.5, 1.5, 0.05)
          .setValue(s.markScale)
          .setDynamicTooltip()
          .onChange((v) => {
            s.markScale = v;
            save();
          })
      );

    new Setting(containerEl)
      .setName("Where Note sits in the menu")
      .setDesc("Note makes a plain list item ( - text ).")
      .addDropdown((d) => {
        const names = s.bullets.map((b) => b.name || `[${b.char}]`);
        for (let i = 0; i <= names.length; i++) {
          d.addOption(String(i), i === 0 ? "First" : `After ${names[i - 1]}`);
        }
        d.setValue(String(Math.min(s.notePosition, names.length))).onChange((v) => {
          s.notePosition = Number(v);
          save();
        });
      });

    new Setting(containerEl)
      .setName("Button in Power Editor's toolbar")
      .setDesc("Adds a BuJo button next to Power Editor's checklist button. It opens the bullets and signifiers menu.")
      .addToggle((t) =>
        t.setValue(s.toolbarButton).onChange((v) => {
          s.toolbarButton = v;
          save();
        })
      );

    new Setting(containerEl)
      .setName("Right-click a checkbox to change its bullet")
      .setDesc("Works in reading view and while editing.")
      .addToggle((t) =>
        t.setValue(s.checkboxMenu).onChange((v) => {
          s.checkboxMenu = v;
          save();
        })
      );

    /* ---------- bullets ---------- */
    new Setting(containerEl).setName("Bullets").setHeading();
    containerEl.createEl("p", {
      cls: "setting-item-description",
      text: "Each bullet is a task character, as in - [>] text. The row with an empty character is the open task, [ ]. Bullets with the \"Normal checkbox\" icon keep Obsidian's own checkbox. ",
    });
    const iconOptions: Record<string, string> = { [NATIVE]: "Normal checkbox", ...Object.fromEntries(Object.entries(ICONS).map(([k, v]) => [k, v.label])) };
    s.bullets.forEach((b, i) => {
      const row = new Setting(containerEl).setClass("bujo-row");
      row.infoEl.remove();
      row.addText((t) => {
        t.setPlaceholder("char").setValue(b.char === " " ? "" : b.char);
        t.inputEl.addClass("bujo-char");
        t.inputEl.maxLength = 1;
        t.inputEl.setAttr("aria-label", "Character between the brackets (empty = open task)");
        t.onChange((v) => {
          b.char = v === "" ? " " : v;
          save();
        });
      });
      row.addText((t) =>
        t
          .setPlaceholder("Name")
          .setValue(b.name)
          .onChange((v) => {
            b.name = v;
            save();
          })
      );
      row.addDropdown((d) =>
        d
          .addOptions(iconOptions)
          .setValue(b.icon === NATIVE || ICONS[b.icon] ? b.icon : "dot")
          .onChange((v) => {
            b.icon = v;
            save();
          })
      );
      row.addDropdown((d) =>
        d
          .addOptions(TEXT_LOOKS)
          .setValue(b.text)
          .onChange((v) => {
            b.text = v as TextLook;
            save();
          })
      );
      this.colorControl(row, b.color, (v) => {
        b.color = v;
        save();
      });
      this.rowButtons(row, s.bullets, i);
    });
    new Setting(containerEl).addButton((btn) =>
      btn.setButtonText("Add bullet").onClick(() => {
        s.bullets.push({ char: "", name: "", icon: "dot", color: "", text: "normal" });
        save();
        this.display();
      })
    );

    /* ---------- signifiers ---------- */
    new Setting(containerEl).setName("Signifiers").setHeading();
    containerEl.createEl("p", {
      cls: "setting-item-description",
      text: "Signifiers are symbols that add context to a bullet, such as ⭐ for priority. Any text or emoji works. Hover one in a note to see its name.",
    });
    new Setting(containerEl)
      .setName("Where the menu puts a signifier")
      .addDropdown((d) =>
        d
          .addOptions({ start: "Before the text", end: "After the text" })
          .setValue(s.signifierPosition)
          .onChange((v) => {
            s.signifierPosition = v as "start" | "end";
            save();
          })
      );
    new Setting(containerEl)
      .setName("Show a signifier's name on hover")
      .addToggle((t) =>
        t.setValue(s.signifierTooltips).onChange((v) => {
          s.signifierTooltips = v;
          save();
        })
      );
    s.signifiers.forEach((g, i) => {
      const row = new Setting(containerEl).setClass("bujo-row");
      row.infoEl.remove();
      row.addText((t) => {
        t.setPlaceholder("⭐").setValue(g.symbol);
        t.inputEl.addClass("bujo-char");
        t.onChange((v) => {
          g.symbol = v.trim();
          save();
        });
      });
      row.addText((t) =>
        t
          .setPlaceholder("Name")
          .setValue(g.name)
          .onChange((v) => {
            g.name = v;
            save();
          })
      );
      this.colorControl(row, g.color, (v) => {
        g.color = v;
        save();
      });
      this.rowButtons(row, s.signifiers, i);
    });
    new Setting(containerEl).addButton((btn) =>
      btn.setButtonText("Add signifier").onClick(() => {
        s.signifiers.push({ symbol: "", name: "", color: "" });
        save();
        this.display();
      })
    );

    /* ---------- reset ---------- */
    new Setting(containerEl).setName("Reset").setHeading();
    let armed = false;
    new Setting(containerEl)
      .setName("Reset to defaults")
      .setDesc("Puts back the default bullets, signifiers and options.")
      .addButton((btn: ButtonComponent) =>
        btn.setButtonText("Reset").onClick(() => {
          if (!armed) {
            armed = true;
            btn.setButtonText("Click again to reset").setWarning();
            window.setTimeout(() => {
              armed = false;
              btn.setButtonText("Reset");
              btn.buttonEl.removeClass("mod-warning");
            }, 4000);
            return;
          }
          const keep = p.settings.retiredPlugins;
          p.settings = cloneDefaults();
          p.settings.retiredPlugins = keep;
          save();
          this.display();
        })
      );
  }

  /** A colour from the palette (see palette.ts), shaded for light and dark mode. */
  private colorControl(row: Setting, value: string, set: (v: string) => void) {
    row.addDropdown((d) => d.addOptions(HUE_OPTIONS).setValue(value).onChange(set));
  }

  private rowButtons<T>(row: Setting, list: T[], i: number) {
    row.addExtraButton((b) =>
      b
        .setIcon("arrow-up")
        .setTooltip("Move up")
        .setDisabled(i === 0)
        .onClick(() => {
          if (i === 0) return;
          [list[i - 1], list[i]] = [list[i], list[i - 1]];
          void this.plugin.saveSettings();
          this.display();
        })
    );
    row.addExtraButton((b) =>
      b
        .setIcon("x")
        .setTooltip("Remove")
        .onClick(() => {
          list.splice(i, 1);
          void this.plugin.saveSettings();
          this.display();
        })
    );
  }
}
