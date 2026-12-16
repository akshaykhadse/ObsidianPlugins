/* Pure text rules for bullets and signifiers on one Markdown line. Every
   function returns the smallest edit (from, to, insert) within the line so
   the editor keeps the cursor where it was. */

export interface LineEdit {
  from: number;
  to: number;
  insert: string;
}

/** indent, list marker, spaces, optional "[c] " */
const LIST_RE = /^(\s*)([-*+]|\d+[.)])([ \t]+)(?:\[(.)\](?:[ \t]+|$))?/;
const BLOCKQUOTE_RE = /^(\s*(?:>\s?)+)/;

export interface ParsedLine {
  quote: string; // leading "> " of a quote or callout, kept as is
  isList: boolean;
  isTask: boolean;
  char: string | null; // the task character, null when not a task
  prefixEnd: number; // where the line's own text starts
  indentEnd: number; // end of quote + indentation
}

export function parseLine(line: string): ParsedLine {
  const q = BLOCKQUOTE_RE.exec(line);
  const quote = q ? q[1] : "";
  const body = line.slice(quote.length);
  const m = LIST_RE.exec(body);
  if (!m) {
    const indent = /^\s*/.exec(body)![0];
    return { quote, isList: false, isTask: false, char: null, prefixEnd: quote.length + indent.length, indentEnd: quote.length + indent.length };
  }
  return {
    quote,
    isList: true,
    isTask: m[4] !== undefined,
    char: m[4] ?? null,
    prefixEnd: quote.length + m[0].length,
    indentEnd: quote.length + m[1].length,
  };
}

/** Make the line a bullet of `char`, or a plain note ("- text") when char is null. */
export function setBulletEdit(line: string, char: string | null): LineEdit | null {
  const p = parseLine(line);
  const body = line.slice(p.quote.length);
  if (p.isList) {
    const m = LIST_RE.exec(body)!;
    const marker = m[2];
    const prefix = char === null ? `${marker} ` : `${marker} [${char}] `;
    const from = p.indentEnd;
    const to = p.prefixEnd;
    const insert = prefix;
    if (line.slice(from, to) === insert) return null;
    return { from, to, insert };
  }
  const prefix = char === null ? "- " : `- [${char}] `;
  return { from: p.indentEnd, to: p.indentEnd, insert: prefix };
}

export function hasSignifier(line: string, symbol: string): boolean {
  return symbol.length > 0 && line.slice(parseLine(line).prefixEnd).includes(symbol);
}

/** Add or remove one signifier. `add` forces the direction (for multi-line toggles). */
export function signifierEdit(line: string, symbol: string, add: boolean, position: "start" | "end"): LineEdit | null {
  const p = parseLine(line);
  const idx = line.indexOf(symbol, p.prefixEnd);
  if (!add) {
    if (idx < 0) return null;
    let from = idx;
    let to = idx + symbol.length;
    // take one neighbouring space with it, so no double spaces are left
    if (line[to] === " ") to++;
    else if (from > p.prefixEnd && line[from - 1] === " ") from--;
    // a variation selector glued to an emoji goes too
    if (line[to] === "️") to++;
    return { from, to, insert: "" };
  }
  if (idx >= 0) return null;
  if (position === "end") {
    const trimmed = line.replace(/\s+$/, "");
    const rest = trimmed.slice(p.prefixEnd);
    return { from: trimmed.length, to: line.length, insert: rest.length ? ` ${symbol}` : symbol };
  }
  if (!p.isList) {
    // not a list line: make it a note so the signifier has a bullet to sit on
    return { from: p.indentEnd, to: p.indentEnd, insert: `- ${symbol} ` };
  }
  return { from: p.prefixEnd, to: p.prefixEnd, insert: `${symbol} ` };
}

export function applyEdit(line: string, e: LineEdit | null): string {
  return e ? line.slice(0, e.from) + e.insert + line.slice(e.to) : line;
}
