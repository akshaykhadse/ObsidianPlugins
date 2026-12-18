// Builds the plugins into dist/<plugin id>/, each folder ready to copy into
// <vault>/.obsidian/plugins/. PDF Ink has its own build (plugins/pdf-ink);
// with --collect-pdf-ink this only copies its output into dist/pdf-ink/.
import esbuild from "esbuild";
import { copyFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";

const SMALL = ["power-editor-enhancements", "power-connect-enhancements", "obsidian-enhancements"];

function collect(dir, files) {
  const id = JSON.parse(readFileSync(`${dir}/manifest.json`, "utf8")).id;
  const out = `dist/${id}`;
  mkdirSync(out, { recursive: true });
  for (const [from, to] of files) if (existsSync(from)) copyFileSync(from, `${out}/${to}`);
  return out;
}

if (process.argv.includes("--collect-pdf-ink")) {
  const dir = "plugins/pdf-ink";
  const out = collect(dir, ["main.js", "manifest.json", "styles.css", "pdfium.wasm"].map((f) => [`${dir}/${f}`, f]));
  console.log(`built ${out}`);
} else {
  for (const name of SMALL) {
    const dir = `plugins/${name}`;
    const id = JSON.parse(readFileSync(`${dir}/manifest.json`, "utf8")).id;
    await esbuild.build({
      entryPoints: [`${dir}/src/main.ts`],
      bundle: true,
      format: "cjs",
      target: "es2020",
      outfile: `dist/${id}/main.js`,
      external: ["obsidian", "electron", "@codemirror/*", "@lezer/*"],
      logLevel: "warning",
    });
    const out = collect(dir, [[`${dir}/manifest.json`, "manifest.json"], [`${dir}/styles.css`, "styles.css"]]);
    console.log(`built ${out}`);
  }
}
