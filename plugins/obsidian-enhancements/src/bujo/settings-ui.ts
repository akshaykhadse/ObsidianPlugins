import { ButtonComponent, Setting } from "obsidian";
import { ICONS } from "./icons";
import { HUE_OPTIONS } from "../../../../shared/flexoki";
import { cloneDefaults, GLYPH, NATIVE, Settings, TextLook } from "./settings";

const TEXT_LOOKS: Record<TextLook, string> = {
  normal: "Normal text",
  faint: "Faded",
  strike: "Struck through",
  "faint-strike": "Faded and struck through",
};

/** The bullet journal part of Obsidian Enhancements' settings tab. `reset`
 *  hands back fresh defaults for the caller to store. */
export function renderBujoSettings(el: HTMLElement, s: Settings, save: () => void, redisplay: () => void, reset: (fresh: Settings) => void) {
  el.addClass("bujo-settings");
  const colorControl = (row: Setting, value: string, set: (v: string) => void) =>
    row.addDropdown((d) => d.addOptions(HUE_OPTIONS).setValue(value).onChange(set));
  const rowButtons = <T,>(row: Setting, list: T[], i: number) => {
    row.addExtraButton((b) =>
      b
        .setIcon("arrow-up")
        .setTooltip("Move up")
        .setDisabled(i === 0)
        .onClick(() => {
          if (i === 0) return;
          [list[i - 1], list[i]] = [list[i], list[i - 1]];
          save();
          redisplay();
        })
    );
    row.addExtraButton((b) =>
      b
        .setIcon("x")
        .setTooltip("Remove")
        .onClick(() => {
          list.splice(i, 1);
          save();
          redisplay();
        })
    );
  };

  new Setting(el).setName("Bullet journal").setHeading();
  new Setting(el)
    .setName("Draw bullet journal bullets and signifiers")
    .setDesc("Shows - [o] - [>] - [<] - [/] - [-] and any bullets you add below as BuJo marks in reading view and Live Preview, and marks signifiers. Set a bullet from the editor's right-click menu, by right-clicking a checkbox, or with the commands.")
    .addToggle((t) =>
      t.setValue(s.enabled).onChange((v) => {
        s.enabled = v;
        save();
        redisplay();
      })
    );
  if (!s.enabled) return;

  new Setting(el)
    .setName("Bullet look")
    .setDesc("Classic draws the BuJo mark on its own (> < ○). Boxed keeps the checkbox and draws the mark inside it.")
    .addDropdown((d) =>
      d
        .addOptions({ classic: "Classic BuJo marks", box: "Marks inside checkboxes" })
        .setValue(s.style)
        .onChange((v) => {
          s.style = v as "classic" | "box";
          save();
        })
    );

  new Setting(el)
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

  new Setting(el)
    .setName("Where Note sits in the menu")
    .setDesc("Note makes a plain list item ( - text ).")
    .addDropdown((d) => {
      const names = s.bullets.map((b) => b.name || `[${b.char}]`);
      for (let i = 0; i <= names.length; i++) d.addOption(String(i), i === 0 ? "First" : `After ${names[i - 1]}`);
      d.setValue(String(Math.min(s.notePosition, names.length))).onChange((v) => {
        s.notePosition = Number(v);
        save();
      });
    });

  new Setting(el)
    .setName("Bullets & signifiers in the editor's right-click menu")
    .setDesc("Adds an item that opens the BuJo menu for the current or selected lines.")
    .addToggle((t) =>
      t.setValue(s.editorMenu).onChange((v) => {
        s.editorMenu = v;
        save();
      })
    );

  new Setting(el)
    .setName("Right-click a checkbox to change its bullet")
    .setDesc("Works in reading view and while editing.")
    .addToggle((t) =>
      t.setValue(s.checkboxMenu).onChange((v) => {
        s.checkboxMenu = v;
        save();
      })
    );

  /* ---------- bullets ---------- */
  new Setting(el).setName("Bullets").setHeading();
  el.createEl("p", {
    cls: "setting-item-description",
    text:
      "Each bullet is the character between a task's brackets, as in - [>] text: that character is what you type. " +
      "Any single character works, so you can add your own, such as [!] or [?]. The row with an empty character is the open task, [ ]. " +
      "Draw a bullet with one of the icons, with a symbol of your own (pick \"Own symbol…\" and type any letter, symbol or emoji), or keep Obsidian's normal checkbox.",
  });
  const iconOptions: Record<string, string> = {
    [NATIVE]: "Normal checkbox",
    ...Object.fromEntries(Object.entries(ICONS).map(([k, v]) => [k, v.label])),
    [GLYPH]: "Own symbol…",
  };
  s.bullets.forEach((b, i) => {
    const row = new Setting(el).setClass("bujo-row");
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
        .setValue(b.icon === NATIVE || b.icon === GLYPH || ICONS[b.icon] ? b.icon : "dot")
        .onChange((v) => {
          b.icon = v;
          save();
          redisplay();
        })
    );
    if (b.icon === GLYPH)
      row.addText((t) => {
        t.setPlaceholder("✱").setValue(b.glyph);
        t.inputEl.addClass("bujo-char");
        t.inputEl.setAttr("aria-label", "Symbol drawn for this bullet");
        t.onChange((v) => {
          b.glyph = v.trim();
          save();
        });
      });
    row.addDropdown((d) =>
      d
        .addOptions(TEXT_LOOKS)
        .setValue(b.text)
        .onChange((v) => {
          b.text = v as TextLook;
          save();
        })
    );
    colorControl(row, b.color, (v) => {
      b.color = v;
      save();
    });
    rowButtons(row, s.bullets, i);
  });
  new Setting(el).addButton((btn) =>
    btn.setButtonText("Add bullet").onClick(() => {
      s.bullets.push({ char: "", name: "", icon: GLYPH, glyph: "", color: "", text: "normal" });
      save();
      redisplay();
    })
  );

  /* ---------- signifiers ---------- */
  new Setting(el).setName("Signifiers").setHeading();
  el.createEl("p", {
    cls: "setting-item-description",
    text: "Signifiers are symbols that add context to a bullet, such as ⭐ for priority. Any text or emoji works. Hover one in a note to see its name.",
  });
  new Setting(el)
    .setName("Type to add a signifier")
    .setDesc("Typing this at the start of a list item's text, or after a space in it, lists your signifiers: keep typing a name to narrow the list, then press Enter. Picking one that is already on the line removes it. Leave empty to turn this off.")
    .addText((t) => {
      t.setPlaceholder("off").setValue(s.trigger);
      t.inputEl.addClass("bujo-char");
      t.onChange((v) => {
        s.trigger = v.trim();
        save();
      });
    });
  new Setting(el).setName("Where a new signifier goes").addDropdown((d) =>
    d
      .addOptions({ start: "Before the text", end: "After the text" })
      .setValue(s.signifierPosition)
      .onChange((v) => {
        s.signifierPosition = v as "start" | "end";
        save();
      })
  );
  new Setting(el).setName("Show a signifier's name on hover").addToggle((t) =>
    t.setValue(s.signifierTooltips).onChange((v) => {
      s.signifierTooltips = v;
      save();
    })
  );
  s.signifiers.forEach((g, i) => {
    const row = new Setting(el).setClass("bujo-row");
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
    colorControl(row, g.color, (v) => {
      g.color = v;
      save();
    });
    rowButtons(row, s.signifiers, i);
  });
  new Setting(el).addButton((btn) =>
    btn.setButtonText("Add signifier").onClick(() => {
      s.signifiers.push({ symbol: "", name: "", color: "" });
      save();
      redisplay();
    })
  );

  let armed = false;
  new Setting(el)
    .setName("Reset bullet journal to defaults")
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
        reset(cloneDefaults());
        redisplay();
      })
    );
}
