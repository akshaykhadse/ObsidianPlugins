import { App, Plugin, PluginSettingTab, Setting } from "obsidian";
import { LEGACY_ID, LEGACY_NAME, readLegacySettings, retirePlugins } from "../../../shared/takeover";
import { EmptyFolderCleaner, EmptyFoldersModal } from "./empty-folders";

interface Settings {
  removeEmptiedFolders: boolean; // remove a folder once deletes or moves (such as a sync) empty it
  retiredPlugins: string[]; // ids of replaced plugins already turned off
}

const DEFAULTS: Settings = { removeEmptiedFolders: true, retiredPlugins: [] };
const OLD_PLUGINS: [string, string][] = [[LEGACY_ID, LEGACY_NAME]];

/** Fixes for syncing a vault with Power Connect, which syncs files only. */
export default class PowerConnectEnhancements extends Plugin {
  settings: Settings = { ...DEFAULTS, retiredPlugins: [] };
  private folderCleaner = new EmptyFolderCleaner(this.app, () => this.settings.removeEmptiedFolders);

  async onload() {
    await this.loadSettings();
    this.addSettingTab(new PowerConnectSettingTab(this.app, this));

    // remove folders that deletes or moves (such as a sync) left empty
    this.registerEvent(this.app.vault.on("delete", (f) => this.folderCleaner.onDelete(f)));
    this.registerEvent(this.app.vault.on("rename", (f, old) => this.folderCleaner.onRename(f, old)));
    this.register(() => this.folderCleaner.cancel());
    this.addCommand({
      id: "remove-empty-folders",
      name: "Remove empty folders…",
      callback: () => new EmptyFoldersModal(this.app).open(),
    });

    this.app.workspace.onLayoutReady(async () => {
      const rest = "Power Editor Enhancements and Obsidian Enhancements have the rest of Power Editor Fixes.";
      if (await retirePlugins(this, OLD_PLUGINS, this.settings.retiredPlugins, rest)) await this.saveSettings();
    });
  }

  async loadSettings() {
    const own = await this.loadData();
    // a fresh install starts from the setting Power Editor Fixes saved
    const saved = own ?? (await readLegacySettings(this)) ?? {};
    this.settings = {
      removeEmptiedFolders: typeof saved.removeEmptiedFolders === "boolean" ? saved.removeEmptiedFolders : DEFAULTS.removeEmptiedFolders,
      retiredPlugins: own && Array.isArray(own.retiredPlugins) ? own.retiredPlugins : [],
    };
  }

  async saveSettings() {
    await this.saveData(this.settings);
  }
}

class PowerConnectSettingTab extends PluginSettingTab {
  constructor(app: App, private plugin: PowerConnectEnhancements) {
    super(app, plugin);
  }

  display() {
    const { containerEl } = this;
    const s = this.plugin.settings;
    containerEl.empty();
    new Setting(containerEl)
      .setName("Remove folders that deletes or moves leave empty")
      .setDesc("Sync plugins such as Power Connect sync only files, so a folder deleted or moved on another device stays behind here, empty. This removes a folder a couple of seconds after the last file or folder in it is deleted or moved out, here or by a sync, and then its parent if that is now empty too. Empty folders you create are left alone until something inside them is deleted or moved. For folders already left behind, use the command \"Remove empty folders…\".")
      .addToggle((t) =>
        t.setValue(s.removeEmptiedFolders).onChange((v) => {
          s.removeEmptiedFolders = v;
          void this.plugin.saveSettings();
        })
      );
  }
}
