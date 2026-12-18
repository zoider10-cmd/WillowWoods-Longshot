// Python's text classes, which JavaScript's differ from: str.strip(), str.split() and re's \s take str.isspace()'s
// characters (U+001C-U+001F and U+0085 too, and not U+FEFF, which JS's \s has), and int() takes any Unicode decimal
// digit and any size. A BOM inside an options file, or at the start of a check rules' file Python opens as plain utf-8,
// is kept so (pipeline/test/text.test.ts: Python's own answers).

/** the characters of str.isspace(), as a regex character class's body (re's \s on str) */
export const PY_WS = "\\t\\n\\u000b\\u000c\\r\\u001c-\\u001f \\u0085\\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000";
const EDGES = new RegExp(`^[${PY_WS}]+|[${PY_WS}]+$`, "g");

/** str.strip() */
export const pyStrip = (s: string): string => s.replace(EDGES, "");

/** a regex with Python's \s: each "\s" of the source (as written in a JS regex) made [PY_WS] */
export const pyRe = (source: string, flags = ""): RegExp => new RegExp(source.replace(/\\s/g, `[${PY_WS}]`), flags);

const ND = /\p{Nd}/u;
/** a Unicode decimal digit's value (its place in its run of ten: every Nd run starts at a zero) */
function digitValue(ch: string): number {
  const c = ch.codePointAt(0)!;
  let k = 0;
  while (k < 9 && ND.test(String.fromCodePoint(c - k - 1))) k++;
  // (runs longer than ten, such as the mathematical digits: count back to the run's start, ten at a time)
  let start = c - k;
  while (ND.test(String.fromCodePoint(start - 1))) start--;
  return (c - start) % 10;
}

/** int(text) of Python, or null where it raises ValueError: whitespace around, a sign, Unicode decimal digits, one
 *  underscore between digits. A bigint past 2^53 (either way), else a number */
export function pyInt(text: string): number | bigint | null {
  const t = pyStrip(text);
  const m = /^([+-]?)(\p{Nd}+(?:_\p{Nd}+)*)$/u.exec(t);
  if (!m) return null;
  let digits = "";
  for (const ch of m[2]) if (ch !== "_") digits += ch >= "0" && ch <= "9" ? ch : String(digitValue(ch));
  const big = BigInt((m[1] === "-" ? "-" : "") + digits);
  return big >= BigInt(Number.MIN_SAFE_INTEGER) && big <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(big) : big;
}
