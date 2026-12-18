// Model tests for editing around hidden formatting. Tokens in
// wysiwyg-tokens.json were captured from Obsidian 1.15.1's syntax tree.
import { modelLine, canonical, runAt, prepareEnter, repairDelete } from "../../../dist-test/wysiwyg-model.js";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const lines = JSON.parse(readFileSync(new URL("./wysiwyg-tokens.json", import.meta.url), "utf8"));
const M = (i) => modelLine(lines[i].toks, 0, lines[i].text.length);
const T = (i) => lines[i].text;
const at = (i, s, off = 0) => T(i).indexOf(s) + off;
const enter = (i, p) => {
  const r = prepareEnter(M(i), p, (a, b) => T(i).slice(a, b));
  if (!r) return null;
  const t = r.change ? T(i).slice(0, r.change.from) + r.change.insert + T(i).slice(r.change.from) : T(i);
  return t.slice(0, r.cursor) + "|" + t.slice(r.cursor);
};
const del = (i, from, to, inserting = false) => {
  const pcs = repairDelete([M(i)], from, to, inserting);
  if (!pcs) return null;
  let t = T(i);
  for (const p of [...pcs].reverse()) t = t.slice(0, p.from) + t.slice(p.to);
  return t;
};

// 0: "- [x] Review: [Message](https://e.com/m) [!22764](https://e.com/2)"
const m0 = M(0);
assert.equal(m0.els.filter((e) => e.kind === "link").length, 2);
const end = T(0).length;
const before = at(0, "](https://e.com/2)");
// the screenshot's case: a click after "!22764" lands before the hidden "](url)"
assert.equal(canonical(m0, runAt(m0, before), -1), end);
assert.equal(enter(0, before), T(0) + "|");
assert.equal(enter(0, end), null);
// Enter in the middle of a link makes two links
assert.equal(enter(0, at(0, "Message", 3)), "- [x] Review: [Mes](https://e.com/m)|[sage](https://e.com/m) [!22764](https://e.com/2)");
// deleting "sage](https://e.com/m) [!2" keeps both links working
assert.equal(del(0, at(0, "sage"), at(0, "!22764", 2)), "- [x] Review: [Mes](https://e.com/m)[2764](https://e.com/2)");
// deleting all of a link's text removes the link
assert.equal(del(0, at(0, "Message"), at(0, "Message", 7)), "- [x] Review:  [!22764](https://e.com/2)");
// 1: "x **bold** and [[Target|Alias]] [[Plain]] ***bi*** y"
const m1 = M(1);
assert.deepEqual(m1.els.map((e) => e.kind).sort(), ["em", "strong", "strong", "wikilink", "wikilink"]);
assert.equal(enter(1, at(1, "bold", 2)), "x **bo**|**ld** and [[Target|Alias]] [[Plain]] ***bi*** y");
assert.equal(enter(1, at(1, "bold", 4)), "x **bold**| and [[Target|Alias]] [[Plain]] ***bi*** y");
assert.equal(enter(1, at(1, "Alias", 2)), "x **bold** and [[Target|Al]]|[[Target|ias]] [[Plain]] ***bi*** y");
assert.equal(enter(1, at(1, "Plain", 2)), "x **bold** and [[Target|Alias]] [[Plain]]| ***bi*** y");
assert.equal(enter(1, at(1, "bi", 1)), "x **bold** and [[Target|Alias]] [[Plain]] ***b***|***i*** y");
// a cursor after bold's closing ** moving right stays inside the bold
const r1 = runAt(m1, at(1, "bold", 4));
assert.equal(canonical(m1, r1, -1), at(1, "bold", 4));
assert.equal(canonical(m1, r1, 1), at(1, "bold", 6));

// 2: "# Head ==hl==": the heading mark is the line's prefix, not text
const m2 = M(2);
assert.deepEqual(m2.prefix.heading, { from: 0, to: 2 });
assert.equal(m2.start, 2);
assert.equal(m2.runs.length, 2);

// 3: "a **[L](http://x.y)** z": out of both at once
assert.equal(enter(3, at(3, "L", 1)), "a **[L](http://x.y)**| z");

// 4: a task line: "- [ ] " is the prefix
const m4 = M(4);
assert.equal(T(4).slice(m4.prefix.list.from, m4.prefix.to), "- [ ] ");
// 5: HTML tags and inline code are formatting like bold
const m5 = M(5);
assert.deepEqual(m5.els.map((e) => e.kind + (e.tag ? ":" + e.tag : "")).sort(), ["code", "html:mark", "html:span", "html:u"]);
assert.equal(enter(5, at(5, "under", 2)), T(5).replace("under", "un</u>|<u>der"));
assert.equal(del(5, at(5, ">red<", 1), at(5, ">red<", 4)), T(5).replace('<span style="color:red">red</span>', ""));
// 6: an embed, an image, a formula and a rule are single objects
assert.deepEqual(M(6).atoms.map((a) => a.kind + ":" + T(6).slice(a.from, a.to)), ["embed:![[pic.png|50]]", "image:![alt](pic.png)", "math:$x^2$"]);
assert.deepEqual(modelLine([{ from: 0, to: 3, cls: ["hr"], text: "---" }], 0, 3).atoms, [{ kind: "hr", from: 0, to: 3 }]);
console.log("wysiwyg model tests passed");
