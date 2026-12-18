import { App, Modal, Notice, Setting, TAbstractFile, TFolder } from "obsidian";

/** Files the operating system leaves in folders; they never count as content. */
const JUNK = new Set([".DS_Store", "Thumbs.db", "desktop.ini"]);
const WAIT_MS = 2000; // a sync deletes files one by one: wait for the batch to finish

const parentOf = (path: string) => {
  const i = path.lastIndexOf("/");
  return i < 0 ? "" : path.slice(0, i);
};
const nameOf = (path: string) => path.slice(path.lastIndexOf("/") + 1);

/**
 * Removes a folder once a delete or a move has taken out the last thing in it,
 * then does the same for its parent. Sync plugins such as Power Connect sync
 * files only, so a folder deleted on one device arrives on another as deletes
 * of the files inside it and the folder stays behind, empty. A folder that was
 * created empty and never had anything taken out of it is never touched.
 */
export class EmptyFolderCleaner {
  private pending = new Set<string>();
  private timer: number | null = null;

  constructor(private app: App, private enabled: () => boolean) {}

  /** Vault "delete" event. */
  onDelete(file: TAbstractFile) {
    this.queue(parentOf(file.path));
  }

  /** Vault "rename" event: a move empties the folder it came from. */
  onRename(file: TAbstractFile, oldPath: string) {
    const from = parentOf(oldPath);
    if (from !== parentOf(file.path)) this.queue(from);
  }

  cancel() {
    if (this.timer !== null) window.clearTimeout(this.timer);
    this.timer = null;
    this.pending.clear();
  }

  private queue(folder: string) {
    if (!folder || !this.enabled()) return; // "" is the vault itself
    this.pending.add(folder);
    if (this.timer !== null) window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => {
      this.timer = null;
      void this.sweep();
    }, WAIT_MS);
  }

  private async sweep() {
    while (this.pending.size) {
      // deepest first, so a parent is looked at after its children went
      const path = [...this.pending].sort((a, b) => b.split("/").length - a.split("/").length)[0];
      this.pending.delete(path);
      if (await removeIfEmpty(this.app, path)) {
        const up = parentOf(path);
        if (up) this.pending.add(up);
      }
    }
  }
}

/** Is the folder empty on disk too? Obsidian does not list hidden files, which
 *  a folder may still hold. Returns the junk files to remove first, or null. */
async function emptyOnDisk(app: App, folder: TFolder): Promise<string[] | null> {
  if (folder.children.length) return null;
  try {
    const { files, folders } = await app.vault.adapter.list(folder.path);
    if (folders.length) return null;
    if (files.some((f) => !JUNK.has(nameOf(f)))) return null;
    return files;
  } catch {
    return null;
  }
}

interface DesktopAdapter {
  fsPromises?: { rmdir(path: string): Promise<void> };
  getFullPath?(path: string): string;
  reconcileInternalFile?(path: string): Promise<void>;
}

/** Removes a folder only if it is empty, so a file a sync writes into it at
 *  that moment is never lost. On desktop, Obsidian's non-recursive rmdir calls
 *  Node's fs.rm without recursive, which refuses every folder (EISDIR), so
 *  there we use fs.rmdir, which refuses only a folder that is not empty. */
async function removeEmptyDir(app: App, folder: TFolder) {
  const a = app.vault.adapter as unknown as DesktopAdapter;
  if (a.fsPromises && a.getFullPath) {
    await a.fsPromises.rmdir(a.getFullPath(folder.path));
    await a.reconcileInternalFile?.(folder.path);
  } else {
    await app.vault.delete(folder, false);
  }
}

async function removeIfEmpty(app: App, path: string): Promise<boolean> {
  const folder = app.vault.getAbstractFileByPath(path);
  if (!(folder instanceof TFolder) || folder.isRoot()) return false;
  const junk = await emptyOnDisk(app, folder);
  if (!junk) return false;
  try {
    for (const f of junk) await app.vault.adapter.remove(f);
    await removeEmptyDir(app, folder);
    return true;
  } catch (e) {
    console.warn("Power Connect Enhancements: could not remove empty folder", path, e);
    return false;
  }
}

/** Every empty folder in the vault, deepest first. */
async function findEmptyFolders(app: App): Promise<TFolder[]> {
  const out: TFolder[] = [];
  const walk = async (f: TFolder) => {
    for (const c of f.children) if (c instanceof TFolder) await walk(c);
    if (!f.isRoot() && (await emptyOnDisk(app, f))) out.push(f);
  };
  await walk(app.vault.getRoot());
  return out;
}

/** Lists the vault's empty folders for the user to pick which to remove. */
export class EmptyFoldersModal extends Modal {
  async onOpen() {
    const { contentEl } = this;
    this.titleEl.setText("Remove empty folders");
    contentEl.createEl("p", { text: "Looking for empty folders…" });
    const folders = await findEmptyFolders(this.app);
    contentEl.empty();
    if (!folders.length) {
      contentEl.createEl("p", { text: "There are no empty folders in this vault." });
      new Setting(contentEl).addButton((b) => b.setButtonText("Close").onClick(() => this.close()));
      return;
    }
    contentEl.createEl("p", {
      cls: "setting-item-description",
      text: "Tick the folders to remove. None are ticked to start with, so folders you made on purpose stay unless you pick them.",
    });
    const picked = new Set<TFolder>();
    const boxes: HTMLInputElement[] = [];
    const list = contentEl.createDiv({ cls: "pce-empty-folders" });
    for (const f of [...folders].sort((a, b) => a.path.localeCompare(b.path))) {
      const row = list.createEl("label", { cls: "pce-empty-folder" });
      const box = row.createEl("input", { attr: { type: "checkbox" } });
      row.createSpan({ text: f.path });
      box.addEventListener("change", () => (box.checked ? picked.add(f) : picked.delete(f)));
      boxes.push(box);
    }
    new Setting(contentEl)
      .addButton((b) =>
        b.setButtonText("Tick all").onClick(() => {
          boxes.forEach((x) => (x.checked = true));
          folders.forEach((f) => picked.add(f));
        })
      )
      .addButton((b) =>
        b
          .setButtonText("Remove ticked")
          .setWarning()
          .onClick(async () => {
            let n = 0;
            for (const f of folders) if (picked.has(f) && (await removeIfEmpty(this.app, f.path))) n++;
            new Notice(`Removed ${n} empty folder${n === 1 ? "" : "s"}.`);
            this.close();
          })
      );
  }

  onClose() {
    this.contentEl.empty();
  }
}
