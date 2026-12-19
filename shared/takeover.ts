import { Notice, Plugin } from "obsidian";

/* The plugins in this repo replace "Power Editor Fixes" (power-editor-fixes),
   which held what is now Power Editor Enhancements, Power Connect
   Enhancements and Obsidian Enhancements in one plugin. */

export const LEGACY_ID = "power-editor-fixes";
export const LEGACY_NAME = "Power Editor Fixes";

/** The settings Power Editor Fixes saved, or null when it has none. Read
 *  only while the new plugin has no settings of its own, so a fresh install
 *  carries on with the choices already made there. */
export async function readLegacySettings(plugin: Plugin, id = LEGACY_ID): Promise<Record<string, unknown> | null> {
  const path = `${plugin.app.vault.configDir}/plugins/${id}/data.json`;
  try {
    if (!(await plugin.app.vault.adapter.exists(path))) return null;
    const data = JSON.parse(await plugin.app.vault.adapter.read(path));
    return data && typeof data === "object" ? data : null;
  } catch (e) {
    console.error(`${plugin.manifest.id}: could not read ${path}`, e);
    return null;
  }
}

/**
 * Turn off the plugins this one replaces, once each: `retired` holds the ids
 * already handled and is updated in place. Returns true when it changed, so
 * the caller saves its settings. `rest` names what else the user may want to
 * install, shown in the notice.
 */
export async function retirePlugins(plugin: Plugin, old: [string, string][], retired: string[], rest = ""): Promise<boolean> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const plugins = (plugin.app as any).plugins;
  const done = new Set(retired);
  const off: string[] = [];
  for (const [id, name] of old) {
    if (done.has(id)) continue;
    try {
      if (plugins?.enabledPlugins?.has(id)) {
        await plugins.disablePluginAndSave(id);
        off.push(name);
      }
    } catch (e) {
      console.error(`${plugin.manifest.id}: could not turn off ${id}`, e);
    }
    done.add(id);
  }
  if (off.length) {
    new Notice(`${plugin.manifest.name} turned off ${off.map((n) => `"${n}"`).join(" and ")}, which it replaces.${rest ? " " + rest : ""}`, 10000);
  }
  if (done.size === retired.length) return false;
  retired.splice(0, retired.length, ...done);
  return true;
}
