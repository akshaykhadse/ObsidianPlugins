// What Power Editor hides on a line, worked out from Obsidian's markdown
// tokens. Kept free of CodeMirror and Obsidian so it can be tested in Node.
//
// Power Editor's WYSIWYG mode hides formatting characters even at the cursor
// (link brackets and URLs, **, *, ~~, ==, the heading #). The characters are
// still in the note, so a cursor that looks like it is after a link can be
// before its hidden "](url)". These helpers say where the hidden pieces are
// and which ones belong together, so the editor can treat each as one unit.

/** One token of Obsidian's markdown syntax tree. cls is the node name split
 *  on "_", the same words that become the token's cm-* CSS classes. */
export interface Tok {
  from: number;
  to: number;
  cls: string[];
  text: string;
}

export interface Part {
  from: number;
  to: number;
}

export type Kind = "strong" | "em" | "strikethrough" | "highlight" | "code" | "html" | "link" | "wikilink";

/** A formatted piece of text: open markup, visible content, close markup.
 *  For [text](url) open is "[" and close is "](url)"; for [[target|alias]]
 *  open is "[[target|" and close is "]]". */
export interface El {
  kind: Kind;
  open: Part;
  close: Part;
  /** Enter inside it may close and reopen it ("[ab](u)" -> "[a](u)" "[b](u)"). */
  split: boolean;
  /** For kind "html": the tag name, lower case. */
  tag?: string;
}

/** What stands before a line's text and makes it a heading, list item or
 *  quote: "## ", "\t- [ ] ", "> ". Shown as a bullet or checkbox, or not at
 *  all (a heading); never as characters, so the cursor never goes in it. */
export interface Prefix {
  from: number;
  to: number;
  indent: Part | null;
  quotes: Part[];
  list: Part | null; // the marker and, on a task, its "[ ] "
  heading: Part | null;
}

/** Something drawn as one object: an embed, an image, a formula, a rule.
 *  The cursor passes over it in one step and Backspace removes all of it. */
export interface Atom extends Part {
  kind: "embed" | "image" | "math" | "hr";
}

export interface LineModel {
  from: number;
  to: number;
  els: El[];
  /** Hidden characters, adjacent ones merged. */
  runs: Part[];
  atoms: Atom[];
  /** Null on a plain line. */
  prefix: Prefix | null;
  /** Where the line's text starts: after the prefix. */
  start: number;
}

/** HTML tags written around text for a look, which Obsidian draws but opens
 *  up into source at the cursor. */
export const HTML_TAGS = new Set(["mark", "u", "span", "sub", "sup", "font", "b", "i", "em", "strong", "s", "del", "ins", "kbd", "small", "big", "abbr", "cite", "q", "var", "samp"]);

const EMPH = ["strong", "em", "strikethrough", "highlight"] as const;

/** Mirrors Power Editor's WYSIWYG CSS (styles.css, "keep formatting
 *  characters hidden even at the cursor"). Embeds are left alone: Obsidian
 *  draws them as a widget. */
export function hiddenToken(c: Set<string>): boolean {
  if (c.has("formatting-embed") || c.has("hmd-embed")) return false;
  return (
    c.has("formatting-strong") ||
    c.has("formatting-em") ||
    c.has("formatting-strikethrough") ||
    c.has("formatting-highlight") ||
    (c.has("formatting-code") && c.has("inline-code")) ||
    c.has("formatting-link") ||
    c.has("formatting-link-string") ||
    (c.has("string") && c.has("url")) ||
    (c.has("hmd-internal-link") && (c.has("link-has-alias") || c.has("link-alias-pipe")))
  );
}

/** The line's prefix, read off its first tokens. */
function readPrefix(toks: Tok[], from: number): { prefix: Prefix | null; rest: Tok[] } {
  const p: Prefix = { from, to: from, indent: null, quotes: [], list: null, heading: null };
  let i = 0;
  for (; i < toks.length; i++) {
    const t = toks[i];
    if (t.from !== p.to) break;
    const c = t.cls;
    if (c.includes("hmd-list-indent") && !p.list && !p.heading) p.indent = p.indent ? { from: p.indent.from, to: t.to } : { from: t.from, to: t.to };
    else if (c.includes("formatting-quote") && !p.list && !p.heading) p.quotes.push({ from: t.from, to: t.to });
    else if (c.includes("formatting-list") && !p.list && !p.heading) p.list = { from: t.from, to: t.to };
    else if (c.includes("formatting-task") && p.list && p.list.to === t.from) {
      p.list.to = t.to;
      // the space after "[ ]" opens the text token
      if (toks[i + 1]?.from === t.to && toks[i + 1].text.startsWith(" ")) p.list.to++;
      p.to = p.list.to;
      i++;
      break;
    } else if (c.includes("formatting-header") && !p.list && !p.heading) {
      p.heading = { from: t.from, to: t.to };
      p.to = t.to;
      i++;
      break;
    } else break;
    p.to = t.to;
  }
  if (!p.list && !p.heading && !p.quotes.length) return { prefix: null, rest: toks };
  return { prefix: p, rest: toks.filter((t) => t.to > p.to) };
}

function readAtoms(toks: Tok[]): Atom[] {
  const atoms: Atom[] = [];
  let cur: Atom | null = null;
  for (const t of toks) {
    const c = t.cls;
    if (cur) {
      const glued = t.from === cur.to;
      if (cur.kind === "embed" && glued) {
        cur.to = t.to;
        if (c.includes("formatting-link-end")) cur = null;
        continue;
      }
      if (cur.kind === "math" && !c.includes("math-block")) {
        cur.to = t.to;
        if (c.includes("formatting-math-end")) cur = null;
        continue;
      }
      if (cur.kind === "image" && glued && (c.includes("image") || c.includes("formatting-link-string") || (c.includes("string") && c.includes("url")))) {
        cur.to = t.to;
        if (t.text === ")") cur = null;
        continue;
      }
      if (cur.kind !== "image") atoms.pop(); // never closed: not an object
      cur = null;
    }
    if (c.includes("formatting-embed")) atoms.push((cur = { kind: "embed", from: t.from, to: t.to }));
    else if (c.includes("image-marker")) atoms.push((cur = { kind: "image", from: t.from, to: t.to }));
    else if (c.includes("formatting-math-begin") && !c.includes("math-block")) atoms.push((cur = { kind: "math", from: t.from, to: t.to }));
    else if (c.includes("hr")) atoms.push({ kind: "hr", from: t.from, to: t.to });
  }
  if (cur && cur.kind !== "image") atoms.pop();
  return atoms;
}

/** The atom p is strictly inside. */
export function atomAround(m: LineModel, p: number): Atom | null {
  return m.atoms.find((a) => a.from < p && p < a.to) ?? null;
}

export function modelLine(all: Tok[], from: number, to: number): LineModel {
  const { prefix, rest } = readPrefix(all, from);
  const start = prefix ? prefix.to : from;
  const atoms = readAtoms(rest);
  const toks = atoms.length ? rest.filter((t) => !atoms.some((a) => a.from <= t.from && t.to <= a.to)) : rest;
  const els: El[] = [];
  const hidden: Part[] = [];
  const open: Partial<Record<(typeof EMPH)[number], Part>> = {};
  let mdOpen: Part | null = null;
  let mdClose: Part | null = null;
  let wlOpen: Part | null = null;
  let wlAlias = false;
  let codeOpen: Part | null = null;
  // HTML: the tag being read, and the open tags waiting for their close
  let tag: { from: number; closing: boolean; name: string } | null = null;
  const tags: { name: string; part: Part }[] = [];

  const finishMd = () => {
    if (mdOpen && mdClose) els.push({ kind: "link", open: mdOpen, close: mdClose, split: true });
    mdOpen = mdClose = null;
  };

  for (const t of toks) {
    const c = new Set(t.cls);
    if (hiddenToken(c)) hidden.push({ from: Math.max(t.from, start), to: t.to });

    // <tag attr="..."> ... </tag>
    if (tag) {
      if (c.has("tag") && !c.has("bracket") && !tag.name) tag.name = t.text.toLowerCase();
      if (c.has("bracket") && t.text.endsWith(">")) {
        const part = { from: tag.from, to: t.to };
        if (t.text === ">" && HTML_TAGS.has(tag.name)) {
          if (!tag.closing) tags.push({ name: tag.name, part });
          else {
            let k = tags.length - 1;
            while (k >= 0 && tags[k].name !== tag.name) k--;
            if (k >= 0) {
              els.push({ kind: "html", open: tags[k].part, close: part, split: true, tag: tag.name });
              hidden.push(tags[k].part, part);
              tags.length = k;
            }
          }
        }
        tag = null;
      }
      continue;
    }
    if (c.has("bracket") && c.has("tag") && (t.text === "<" || t.text === "</")) {
      tag = { from: t.from, closing: t.text === "</", name: "" };
      continue;
    }

    // `code`
    if (c.has("formatting-code") && c.has("inline-code")) {
      if (codeOpen) {
        els.push({ kind: "code", open: codeOpen, close: { from: t.from, to: t.to }, split: true });
        codeOpen = null;
      } else codeOpen = { from: t.from, to: t.to };
      continue;
    }

    // "](url)": the "(", url and ")" right after "]" belong to the close
    if (mdClose) {
      if (mdClose.to === t.from && (c.has("formatting-link-string") || (c.has("string") && c.has("url")))) {
        mdClose.to = t.to;
        continue;
      }
      finishMd();
    }

    // [[target]] and [[target|alias]]
    if (c.has("formatting-link-start")) {
      wlOpen = { from: t.from, to: t.to };
      wlAlias = false;
      continue;
    }
    if (c.has("hmd-internal-link") && (c.has("link-has-alias") || c.has("link-alias-pipe"))) {
      if (wlOpen && wlOpen.to === t.from) {
        wlOpen.to = t.to;
        wlAlias = true;
      }
      continue;
    }
    if (c.has("formatting-link-end")) {
      if (wlOpen) els.push({ kind: "wikilink", open: wlOpen, close: { from: t.from, to: t.to }, split: wlAlias });
      wlOpen = null;
      continue;
    }

    // [text](url)
    if (c.has("formatting-link") && !c.has("formatting-link-string")) {
      if (t.text === "[") {
        mdOpen = { from: t.from, to: t.to };
        mdClose = null;
      } else if (t.text === "]" && mdOpen) {
        mdClose = { from: t.from, to: t.to };
      }
      continue;
    }

    // **, *, ~~, == (and *** = em + strong in one token)
    const kinds = EMPH.filter((k) => c.has(`formatting-${k}`));
    if (kinds.length === 1) {
      const k = kinds[0];
      const o = open[k];
      if (o) {
        els.push({ kind: k, open: o, close: { from: t.from, to: t.to }, split: true });
        delete open[k];
      } else open[k] = { from: t.from, to: t.to };
    } else if (kinds.length === 2 && kinds.includes("em") && kinds.includes("strong") && t.to - t.from === 3) {
      if (!open.em && !open.strong) {
        // ***x*** reads as <em><strong>: em has the outer star
        open.em = { from: t.from, to: t.from + 1 };
        open.strong = { from: t.from + 1, to: t.to };
      } else if (open.em && open.strong) {
        els.push({ kind: "strong", open: open.strong, close: { from: t.from, to: t.to - 1 }, split: true });
        els.push({ kind: "em", open: open.em, close: { from: t.to - 1, to: t.to }, split: true });
        delete open.em;
        delete open.strong;
      }
    }
  }
  finishMd();

  hidden.sort((a, b) => a.from - b.from);
  const runs: Part[] = [];
  for (const h of hidden) {
    const last = runs[runs.length - 1];
    if (last && last.to >= h.from) last.to = Math.max(last.to, h.to);
    else runs.push({ ...h });
  }
  return { from, to, els, runs, atoms, prefix, start };
}

export const isLink = (e: El) => e.kind === "link" || e.kind === "wikilink";

/** The hidden run that p touches (p may be at either end). */
export function runAt(m: LineModel, p: number): Part | null {
  for (const r of m.runs) if (r.from <= p && p <= r.to) return r;
  return null;
}

/** Where a cursor in this run should stand. All positions in a run look the
 *  same; the one chosen decides what typing there continues.
 *  bias -1: the cursor belongs to the text before the run (it got here
 *  moving right, or by a click): stay inside bold/italic so
 *  typing continues it, but step out of a link's "](url)" so typing does not
 *  grow the link. bias 1: it belongs to the text after: stand after bold's
 *  opening "**" but before a link's "[". */
export function canonical(m: LineModel, run: Part, bias: -1 | 1): number {
  if (run.from <= m.start) bias = 1; // no text before it on the line
  else if (run.to === m.to) bias = -1; // none after it
  if (bias < 0) {
    let cur = run.from;
    for (;;) {
      const e = m.els.find((e) => isLink(e) && e.close.from === cur && e.close.to <= run.to);
      if (!e) return cur;
      cur = e.close.to;
    }
  }
  let cur = run.to;
  for (;;) {
    const e = m.els.find((e) => isLink(e) && e.open.to === cur && e.open.from >= run.from);
    if (!e) return cur;
    cur = e.open.from;
  }
}

/** Elements that p is inside of (typing at p would go into them). */
export function enclosing(m: LineModel, p: number): El[] {
  return m.els.filter((e) => e.open.from < p && p < e.close.to);
}

export interface Change {
  from: number;
  to?: number;
  insert?: string;
}

/** What Enter should do first so the line break does not cut through hidden
 *  markup: move the cursor out of it, or close every element it is inside
 *  and reopen it after the cursor. null = nothing to do. */
export function prepareEnter(m: LineModel, p: number, text: (from: number, to: number) => string): { cursor: number; change?: Change } | null {
  let q = p;
  const run = runAt(m, p);
  if (run) {
    // the spot in the run inside the fewest elements, nearest the cursor
    const stops = new Set<number>([run.from, run.to]);
    for (const e of m.els)
      for (const x of [e.open.from, e.open.to, e.close.from, e.close.to]) if (x >= run.from && x <= run.to) stops.add(x);
    let best = p;
    let bestDepth = enclosing(m, p).length;
    for (const x of [...stops].sort((a, b) => Math.abs(a - p) - Math.abs(b - p))) {
      const d = enclosing(m, x).length;
      if (d < bestDepth) {
        best = x;
        bestDepth = d;
      }
    }
    q = best;
  }
  // a [[target]] cannot be cut in two: break after it
  for (;;) {
    const solid = enclosing(m, q).filter((e) => !e.split);
    if (!solid.length) break;
    q = Math.max(...solid.map((e) => e.close.to));
  }
  const around = enclosing(m, q).filter((e) => e.open.to <= q && q <= e.close.from);
  if (!around.length) return q === p ? null : { cursor: q };
  const inner = [...around].sort((a, b) => b.open.from - a.open.from);
  const closes = inner.map((e) => text(e.close.from, e.close.to)).join("");
  const opens = [...inner].reverse().map((e) => text(e.open.from, e.open.to)).join("");
  return { cursor: q + closes.length, change: { from: q, insert: closes + opens } };
}

/** A deletion of [from, to) (a selection being deleted or typed over) that
 *  leaves the markup of elements it only partly covers, so "[ab](u)" with
 *  "b](u" selected becomes "[a](u)", not "[a)". Elements it covers
 *  entirely, or whose whole visible text it deletes, go completely.
 *  Returns the pieces to delete, or null when the plain deletion is fine. */
export function repairDelete(models: LineModel[], from: number, to: number, inserting: boolean): Part[] | null {
  const keep: Part[] = [];
  const drop: Part[] = [];
  for (const m of models) {
    for (const e of m.els) {
      if (e.close.to <= from || e.open.from >= to) continue; // untouched
      if (from <= e.open.from && e.close.to <= to) continue; // deleted whole
      const parts = [e.open, e.close].filter((pt) => pt.from < to && pt.to > from);
      if (!parts.length) {
        // only its visible text is touched: the whole text goes?
        if (!inserting && from <= e.open.to && e.close.from <= to) drop.push(e.open, e.close);
        continue;
      }
      const contentGone = from <= e.open.to && e.close.from <= to;
      if (contentGone && !inserting) drop.push(e.open, e.close);
      else keep.push(...parts);
    }
  }
  if (!keep.length && !drop.length) return null;
  const isKept = (x: Part) => keep.some((k) => k.from === x.from && k.to === x.to);
  const del: Part[] = [{ from, to }, ...drop.filter((d) => !isKept(d))];
  // subtract kept parts
  let pieces: Part[] = [];
  for (const d of del) {
    let segs: Part[] = [{ ...d }];
    for (const k of keep) {
      const next: Part[] = [];
      for (const s of segs) {
        if (k.to <= s.from || k.from >= s.to) next.push(s);
        else {
          if (s.from < k.from) next.push({ from: s.from, to: k.from });
          if (k.to < s.to) next.push({ from: k.to, to: s.to });
        }
      }
      segs = next;
    }
    pieces.push(...segs);
  }
  pieces.sort((a, b) => a.from - b.from);
  const merged: Part[] = [];
  for (const pc of pieces) {
    if (pc.to <= pc.from) continue;
    const last = merged[merged.length - 1];
    if (last && last.to >= pc.from) last.to = Math.max(last.to, pc.to);
    else merged.push({ ...pc });
  }
  pieces = merged;
  if (pieces.length === 1 && pieces[0].from === from && pieces[0].to === to) return null;
  return pieces;
}
