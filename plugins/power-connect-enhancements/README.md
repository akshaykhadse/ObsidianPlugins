# Power Connect Enhancements

Fixes for syncing a vault with Power Connect.

- **Empty folders after sync**: Power Connect syncs only files, so a folder deleted or moved on one device leaves an empty folder on the others. The plugin removes a folder about two seconds after a delete or move takes out the last thing in it (here or by a sync), then its parent if that is now empty too. Hidden files keep a folder (`.DS_Store`, `Thumbs.db` and `desktop.ini` don't). Folders created empty are left alone. The command "Remove empty folders…" lists every empty folder to pick from, for ones already left behind. On by default.

Moved here from Power Editor Fixes. On desktop `vault.delete(folder, false)` fails with EISDIR, so empty folders are removed with `adapter.fsPromises.rmdir`.
