// ---------------------------------------------------------------------------
// Editor helpers for the CodeWave playground: VS Code style typing behaviour and auto-complete.
//
// Everything in the first half is PURE (text in -> text out) so it can be unit-tested without a
// browser. State is always { value, start, end } (start/end = selection, equal when it is a caret).
// Each helper returns the new { value, start, end }, or null when the browser should do its normal thing.
// ---------------------------------------------------------------------------

export const INDENT = { python: "    ", java: "    ", cpp: "    ", javascript: "  ", html: "  ", css: "  " };
const indentOf = (lang) => INDENT[lang] || "  ";

const OPEN = { "(": ")", "[": "]", "{": "}" };
const CLOSERS = new Set([")", "]", "}"]);
const QUOTES_FOR = {
  python: ["'", '"'],
  javascript: ["'", '"', "`"],
  java: ["'", '"'],
  cpp: ["'", '"'],
  html: ["'", '"'],
  css: ["'", '"'],
};
const VOID_TAGS = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr", "!doctype"]);

const lineStartOf = (v, i) => v.lastIndexOf("\n", i - 1) + 1;
const lineEndOf = (v, i) => {
  const j = v.indexOf("\n", i);
  return j === -1 ? v.length : j;
};
// first/last line covered by the selection (a selection that ends at column 0 does not include that line)
const lineRange = (v, start, end) => {
  const effEnd = end > start && v[end - 1] === "\n" ? end - 1 : end;
  return { first: lineStartOf(v, start), last: lineEndOf(v, effEnd) };
};
const edit = (value, start, end = start) => ({ value, start, end });

// ------------------------------ line commands -------------------------------

// Ctrl+Shift+Down / Ctrl+Shift+Up  (also Shift+Alt+Down / Up like VS Code): copy the line(s)
export function duplicateLines({ value: v, start, end }, direction) {
  const { first, last } = lineRange(v, start, end);
  const block = v.slice(first, last);
  if (direction === "down") {
    const shift = block.length + 1;
    return edit(v.slice(0, last) + "\n" + block + v.slice(last), start + shift, end + shift);
  }
  return edit(v.slice(0, first) + block + "\n" + v.slice(first), start, end);
}

// Alt+Down / Alt+Up: move the line(s)
export function moveLines({ value: v, start, end }, direction) {
  const { first, last } = lineRange(v, start, end);
  const block = v.slice(first, last);
  if (direction === "down") {
    if (last >= v.length) return null;
    const nextEnd = lineEndOf(v, last + 1);
    const next = v.slice(last + 1, nextEnd);
    const shift = next.length + 1;
    return edit(v.slice(0, first) + next + "\n" + block + v.slice(nextEnd), start + shift, end + shift);
  }
  if (first === 0) return null;
  const prevStart = lineStartOf(v, first - 1);
  const prev = v.slice(prevStart, first - 1);
  const shift = prev.length + 1;
  return edit(v.slice(0, prevStart) + block + "\n" + prev + v.slice(last), start - shift, end - shift);
}

// Ctrl+Shift+K
export function deleteLines({ value: v, start, end }) {
  const { first, last } = lineRange(v, start, end);
  let from = first;
  let to = last;
  if (last < v.length) to = last + 1;
  else if (first > 0) from = first - 1;
  const value = v.slice(0, from) + v.slice(to);
  const caret = Math.min(first, value.length);
  return edit(value, caret);
}

// Ctrl+Enter / Ctrl+Shift+Enter: new line below / above, same indentation
export function insertLine({ value: v, start }, below, lang) {
  const ls = lineStartOf(v, start);
  const le = lineEndOf(v, start);
  const ind = v.slice(ls, le).match(/^[ \t]*/)[0];
  if (below) {
    const extra = lineNeedsIndent(v.slice(ls, le), lang) ? indentOf(lang) : "";
    const value = v.slice(0, le) + "\n" + ind + extra + v.slice(le);
    const c = le + 1 + ind.length + extra.length;
    return edit(value, c);
  }
  const value = v.slice(0, ls) + ind + "\n" + v.slice(ls);
  return edit(value, ls + ind.length);
}

const COMMENT = { python: "#", javascript: "//", java: "//", cpp: "//" };
// Ctrl+/
export function toggleComment({ value: v, start, end }, lang) {
  const { first, last } = lineRange(v, start, end);
  const lines = v.slice(first, last).split("\n");
  const wrap = lang === "css" ? ["/* ", " */"] : lang === "html" ? ["<!-- ", " -->"] : null;
  const token = COMMENT[lang] || "//";
  const nonEmpty = lines.filter((l) => l.trim());
  if (nonEmpty.length === 0) return null;
  const isCommented = (l) => (wrap ? l.trim().startsWith(wrap[0].trim()) && l.trim().endsWith(wrap[1].trim()) : l.trim().startsWith(token));
  const uncomment = nonEmpty.every(isCommented);
  const minIndent = Math.min(...nonEmpty.map((l) => l.match(/^[ \t]*/)[0].length));
  let firstDelta = 0;
  let total = 0;
  const out = lines.map((l, i) => {
    if (!l.trim()) return l;
    let next;
    if (uncomment) {
      if (wrap) {
        next = l.replace(/^(\s*)(<!--|\/\*) ?/, "$1").replace(/ ?(-->|\*\/)\s*$/, "");
      } else {
        next = l.replace(new RegExp("^(\\s*)" + token.replace(/[/#]/g, "\\$&") + " ?"), "$1");
      }
    } else {
      const ind = l.slice(0, minIndent);
      const rest = l.slice(minIndent);
      next = wrap ? ind + wrap[0] + rest + wrap[1] : ind + token + " " + rest;
    }
    if (i === 0) firstDelta = next.length - l.length;
    total += next.length - l.length;
    return next;
  });
  const value = v.slice(0, first) + out.join("\n") + v.slice(last);
  const s = Math.max(first, start + firstDelta);
  return edit(value, s, Math.max(s, end + total));
}

// ---------------------------- Tab / Shift+Tab -------------------------------
export function indentSelection({ value: v, start, end }, lang, outdent) {
  const unit = indentOf(lang);
  const multi = v.slice(start, end).includes("\n");
  if (!outdent && !multi) {
    // plain Tab: jump to the next tab stop (replaces a selection inside one line)
    const col = start - lineStartOf(v, start);
    const spaces = unit.length - (col % unit.length);
    const ins = " ".repeat(spaces);
    return edit(v.slice(0, start) + ins + v.slice(end), start + spaces);
  }
  const { first, last } = lineRange(v, start, end);
  const lines = v.slice(first, last).split("\n");
  let firstDelta = 0;
  let total = 0;
  const out = lines.map((l, i) => {
    let next = l;
    if (!outdent) {
      next = l.length ? unit + l : l;
    } else {
      const m = l.match(/^(\t| {1,4})/);
      const lead = l.match(/^ */)[0].length;
      const remove = l.startsWith("\t") ? 1 : Math.min(lead, unit.length);
      next = m || remove ? l.slice(remove) : l;
    }
    if (i === 0) firstDelta = next.length - l.length;
    total += next.length - l.length;
    return next;
  });
  const value = v.slice(0, first) + out.join("\n") + v.slice(last);
  const s = Math.max(first, start + firstDelta);
  return edit(value, s, Math.max(s, end + total));
}

// -------------------------------- Enter -------------------------------------
function lineNeedsIndent(lineText, lang) {
  const t = lineText.replace(/\s+$/, "");
  if (lang === "python") {
    const code = t.replace(/\s+#.*$/, "");
    return code.endsWith(":");
  }
  if (lang === "css" || lang === "javascript" || lang === "java" || lang === "cpp") return /[{(\[]$/.test(t);
  if (lang === "html") {
    const m = t.match(/<([a-zA-Z][\w:-]*)(?:\s[^<>]*)?>$/);
    return Boolean(m) && !VOID_TAGS.has(m[1].toLowerCase()) && !/\/>$/.test(t);
  }
  return false;
}

export function smartEnter({ value: v, start, end }, lang) {
  const unit = indentOf(lang);
  const ls = lineStartOf(v, start);
  const before = v.slice(ls, start);
  const ind = before.match(/^[ \t]*/)[0];
  const prev = v[start - 1];
  const next = v[end];
  let extra = lineNeedsIndent(before, lang) ? unit : "";
  let baseIndent = ind;

  // Python: dedent after return / pass / break / continue / raise
  if (lang === "python" && !extra && /^\s*(return|pass|break|continue|raise)\b/.test(before) && baseIndent.length >= unit.length) {
    baseIndent = baseIndent.slice(0, baseIndent.length - unit.length);
  }

  // cursor between a pair:  {|}  (|)  [|]  <div>|</div>   ->  open the block on its own line
  const betweenBrackets = Boolean(prev) && Boolean(OPEN[prev]) && OPEN[prev] === next;
  const betweenTags = lang === "html" && /<[a-zA-Z][^<>]*>$/.test(before) && v.slice(end).startsWith("</");
  if (betweenBrackets || betweenTags) {
    const inner = baseIndent + unit;
    const insert = "\n" + inner + "\n" + baseIndent;
    return edit(v.slice(0, start) + insert + v.slice(end), start + 1 + inner.length);
  }
  const insert = "\n" + baseIndent + extra;
  return edit(v.slice(0, start) + insert + v.slice(end), start + insert.length);
}

// ----------------------- typing: auto-close / skip / wrap -------------------
export function typeChar({ value: v, start, end }, ch, lang) {
  const quotes = QUOTES_FOR[lang] || ["'", '"'];
  const hasSel = end > start;
  const sel = v.slice(start, end);
  const prev = v[start - 1];
  const next = v[end];

  // wrap the selection:  "abc"  (abc)  [abc]  {abc}
  if (hasSel && (OPEN[ch] || quotes.includes(ch))) {
    const close = OPEN[ch] || ch;
    return edit(v.slice(0, start) + ch + sel + close + v.slice(end), start + 1, end + 1);
  }
  if (hasSel) return null;

  // typing the closing character that is already there -> just step over it
  if ((CLOSERS.has(ch) || quotes.includes(ch)) && next === ch) {
    return edit(v, start + 1);
  }

  if (OPEN[ch]) {
    if (next && !/[\s)\]}>,;:.]/.test(next)) return null; // do not auto-close in front of text
    return edit(v.slice(0, start) + ch + OPEN[ch] + v.slice(end), start + 1);
  }

  if (quotes.includes(ch)) {
    // python triple quotes:  ""|  + "  ->  """|"""
    if (lang === "python" && ch !== "'" && prev === ch && v[start - 2] === ch) {
      return edit(v.slice(0, start) + ch + ch.repeat(3) + v.slice(end), start + 1);
    }
    if (lang === "python" && ch === "'" && prev === ch && v[start - 2] === ch) {
      return edit(v.slice(0, start) + ch + ch.repeat(3) + v.slice(end), start + 1);
    }
    if (prev && /[\w]/.test(prev)) return null; // don't  /  closing quote / f"..."
    if (prev === ch) return null;
    if (next && /[\w]/.test(next)) return null;
    return edit(v.slice(0, start) + ch + ch + v.slice(end), start + 1);
  }

  // HTML: typing ">" after <div ...  adds </div>
  if (lang === "html" && ch === ">") {
    const before = v.slice(lineStartOf(v, start), start);
    const m = before.match(/<([a-zA-Z][\w:-]*)(?:\s[^<>]*)?$/);
    if (m && !before.endsWith("/") && !VOID_TAGS.has(m[1].toLowerCase())) {
      const close = `</${m[1]}>`;
      if (v.slice(end).startsWith(close)) return null;
      return edit(v.slice(0, start) + ">" + close + v.slice(end), start + 1);
    }
  }
  return null;
}

// ------------------------------- Backspace ----------------------------------
export function smartBackspace({ value: v, start, end }, lang) {
  if (end > start || start === 0) return null;
  const prev = v[start - 1];
  const next = v[start];
  const quotes = QUOTES_FOR[lang] || ["'", '"'];
  // delete both halves of an empty pair
  if ((OPEN[prev] && OPEN[prev] === next) || (quotes.includes(prev) && prev === next && !/\w/.test(v[start - 2] || ""))) {
    return edit(v.slice(0, start - 1) + v.slice(start + 1), start - 1);
  }
  // inside leading indentation: delete back to the previous tab stop
  const ls = lineStartOf(v, start);
  const before = v.slice(ls, start);
  const unit = indentOf(lang);
  if (before.length > 0 && /^ +$/.test(before)) {
    const n = before.length % unit.length || unit.length;
    return edit(v.slice(0, start - n) + v.slice(start), start - n);
  }
  return null;
}

// Decides what a keydown does. Returns { edit } or null (let the browser handle it).
export function handleEditorKey(key, mods, state, lang) {
  const { ctrl, shift, alt, meta } = mods;
  const mod = ctrl || meta;
  if (mod && shift && !alt && (key === "ArrowDown" || key === "ArrowUp")) return duplicateLines(state, key === "ArrowDown" ? "down" : "up");
  if (!mod && shift && alt && (key === "ArrowDown" || key === "ArrowUp")) return duplicateLines(state, key === "ArrowDown" ? "down" : "up");
  if (alt && !shift && !mod && (key === "ArrowDown" || key === "ArrowUp")) return moveLines(state, key === "ArrowDown" ? "down" : "up");
  if (mod && !shift && !alt && key === "/") return toggleComment(state, lang);
  if (mod && shift && !alt && (key === "K" || key === "k")) return deleteLines(state);
  if (mod && !alt && key === "Enter") return insertLine(state, !shift, lang);
  if (key === "Tab" && !mod && !alt) return indentSelection(state, lang, shift);
  if (key === "Enter" && !mod && !alt && !shift) return smartEnter(state, lang);
  if (key === "Backspace" && !mod && !alt) return smartBackspace(state, lang);
  if (key.length === 1 && !mod && !alt) return typeChar(state, key, lang);
  return null;
}

// ---------------------------------------------------------------------------
// Auto-complete
// ---------------------------------------------------------------------------
const w = (s) => s.split(/\s+/).filter(Boolean);

const PY_KEYWORDS = w("False None True and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield match case self");
const PY_BUILTINS = w("print input len range int str float bool list dict set tuple enumerate zip map filter sorted reversed sum min max abs round pow divmod isinstance issubclass type open id chr ord hex bin oct any all iter next slice format repr hash dir vars help callable getattr setattr hasattr delattr eval exec bytes bytearray complex frozenset object property staticmethod classmethod super globals locals compile memoryview ascii Exception BaseException ValueError TypeError KeyError IndexError ZeroDivisionError AttributeError NameError ImportError RuntimeError StopIteration OSError FileNotFoundError NotImplementedError AssertionError KeyboardInterrupt ModuleNotFoundError math random datetime os sys json re time string collections itertools functools");
const PY_MEMBERS = {
  str: w("capitalize casefold center count encode endswith expandtabs find format format_map index isalnum isalpha isascii isdecimal isdigit isidentifier islower isnumeric isprintable isspace istitle isupper join ljust lower lstrip partition removeprefix removesuffix replace rfind rindex rjust rpartition rsplit rstrip split splitlines startswith strip swapcase title translate upper zfill"),
  list: w("append clear copy count extend index insert pop remove reverse sort"),
  dict: w("clear copy fromkeys get items keys pop popitem setdefault update values"),
  set: w("add clear copy difference difference_update discard intersection intersection_update isdisjoint issubset issuperset pop remove symmetric_difference symmetric_difference_update union update"),
  math: w("pi e tau inf nan sqrt pow floor ceil fabs factorial gcd lcm log log2 log10 exp sin cos tan asin acos atan atan2 degrees radians hypot isqrt comb perm trunc fsum prod isnan isinf isclose copysign"),
  random: w("random randint randrange choice choices sample shuffle uniform seed gauss"),
  os: w("getcwd listdir path name environ getenv mkdir makedirs remove rename rmdir system sep"),
  sys: w("argv exit path version platform stdin stdout stderr maxsize"),
  json: w("dumps loads dump load"),
  time: w("time sleep perf_counter monotonic strftime localtime gmtime ctime"),
  datetime: w("datetime date time timedelta timezone now today strftime strptime"),
  re: w("match search findall finditer sub subn split compile fullmatch escape IGNORECASE MULTILINE DOTALL"),
  collections: w("Counter defaultdict deque OrderedDict namedtuple ChainMap"),
  itertools: w("count cycle repeat chain combinations permutations product accumulate groupby islice zip_longest"),
  string: w("ascii_letters ascii_lowercase ascii_uppercase digits punctuation whitespace capwords"),
};

const JS_KEYWORDS = w("function const let var if else for while do switch case default return break continue try catch finally throw class extends new this super import export from async await typeof instanceof in of delete void yield null undefined true false NaN Infinity static get set constructor");
const JS_GLOBALS = w("console Math JSON Object Array String Number Boolean Date Promise Map Set WeakMap RegExp Error parseInt parseFloat isNaN setTimeout setInterval clearTimeout clearInterval fetch prompt alert document window localStorage Symbol BigInt");
const JS_MEMBERS = {
  console: w("log error warn info debug table dir trace time timeEnd group groupEnd clear assert count"),
  Math: w("PI E abs ceil floor round trunc sqrt cbrt pow min max random sign sin cos tan asin acos atan atan2 log log2 log10 exp hypot"),
  JSON: w("stringify parse"),
  Object: w("keys values entries assign freeze fromEntries create defineProperty getPrototypeOf hasOwn"),
  Array: w("isArray from of"),
  Number: w("isInteger isFinite isNaN parseFloat parseInt MAX_SAFE_INTEGER MIN_SAFE_INTEGER EPSILON"),
  Promise: w("all allSettled race any resolve reject"),
  document: w("getElementById querySelector querySelectorAll createElement body title addEventListener getElementsByClassName getElementsByTagName"),
  any: w("length push pop shift unshift slice splice concat join reverse sort map filter reduce forEach find findIndex includes indexOf lastIndexOf some every flat flatMap fill at keys values entries split trim trimStart trimEnd toUpperCase toLowerCase replace replaceAll startsWith endsWith substring substr charAt charCodeAt padStart padEnd repeat match matchAll toString toFixed then catch finally addEventListener appendChild innerHTML textContent style classList setAttribute getAttribute"),
};

const JAVA_KEYWORDS = w("public private protected static final abstract class interface extends implements import package void int long short byte double float boolean char String if else for while do switch case default break continue return try catch finally throw throws new this super null true false instanceof enum var synchronized volatile transient");
const JAVA_GLOBALS = w("System Math Scanner ArrayList LinkedList HashMap TreeMap HashSet TreeSet List Map Set Arrays Collections Integer Double Long Boolean Character StringBuilder Random Optional Objects Exception RuntimeException IOException NumberFormatException");
const JAVA_MEMBERS = {
  System: w("out in err currentTimeMillis nanoTime exit arraycopy lineSeparator"),
  "System.out": w("println print printf format flush"),
  Math: w("PI E abs ceil floor round sqrt cbrt pow min max random signum sin cos tan log log10 exp hypot"),
  Arrays: w("toString sort fill asList copyOf copyOfRange equals stream binarySearch deepToString"),
  Integer: w("parseInt valueOf MAX_VALUE MIN_VALUE toString compare toBinaryString"),
  any: w("length charAt substring indexOf equals equalsIgnoreCase contains startsWith endsWith toUpperCase toLowerCase trim split replace isEmpty add get set remove size clear put containsKey keySet values entrySet getOrDefault nextInt nextLine next nextDouble hasNext append toString sort stream"),
};

const CPP_KEYWORDS = w("include using namespace std int long short char float double bool void auto const static if else for while do switch case default break continue return class struct public private protected virtual template typename new delete try catch throw nullptr true false sizeof enum typedef unsigned signed inline constexpr override");
const CPP_GLOBALS = w("cout cin cerr endl string vector map unordered_map set unordered_set pair queue stack deque priority_queue array list sort min max swap abs pow sqrt getline iostream vector algorithm string cmath");
const CPP_MEMBERS = {
  "std": w("cout cin cerr endl string vector map unordered_map set unordered_set pair make_pair queue stack deque priority_queue array list sort min max swap abs getline to_string stoi stod reverse find accumulate"),
  any: w("push_back pop_back size empty clear begin end front back insert erase find count at substr length append c_str push pop top first second emplace_back resize reserve"),
};

const HTML_TAGS = w("html head title body div span p a img ul ol li h1 h2 h3 h4 h5 h6 form input button textarea select option label table thead tbody tr td th nav header footer main section article aside meta link script style br hr strong em b i u code pre blockquote iframe video audio canvas svg small sup sub");
const CSS_PROPS = w("color background background-color background-image background-size background-position margin margin-top margin-right margin-bottom margin-left padding padding-top padding-right padding-bottom padding-left border border-radius border-color border-width border-style width height min-width max-width min-height max-height font-size font-family font-weight line-height text-align text-decoration text-transform letter-spacing display position top left right bottom float clear overflow z-index opacity transform transition animation cursor flex flex-direction flex-wrap flex-grow justify-content align-items align-self gap grid grid-template-columns grid-template-rows box-shadow box-sizing content list-style visibility white-space");
const CSS_VALUES = w("none block inline inline-block flex grid absolute relative fixed sticky center left right top bottom auto hidden visible bold normal italic underline pointer solid dashed dotted transparent inherit initial 100% 0 white black red green blue yellow orange purple gray row column wrap nowrap space-between space-around space-evenly flex-start flex-end stretch cover contain no-repeat uppercase lowercase");

// each snippet: label, text with $0 for the caret
const SNIPPETS = {
  python: [
    ["if", "if $0:\n    "], ["elif", "elif $0:\n    "], ["else", "else:\n    $0"], ["for", "for i in range($0):\n    "],
    ["while", "while $0:\n    "], ["def", "def $0():\n    "], ["class", "class $0:\n    def __init__(self):\n        "],
    ["try", "try:\n    $0\nexcept Exception as e:\n    print(e)"], ["with", "with open($0) as f:\n    "],
    ["main", 'if __name__ == "__main__":\n    $0'],
  ],
  javascript: [
    ["if", "if ($0) {\n  \n}"], ["for", "for (let i = 0; i < $0; i++) {\n  \n}"], ["while", "while ($0) {\n  \n}"],
    ["function", "function $0() {\n  \n}"], ["class", "class $0 {\n  constructor() {\n    \n  }\n}"], ["try", "try {\n  $0\n} catch (err) {\n  console.error(err);\n}"],
    ["log", "console.log($0);"],
  ],
  java: [
    ["main", "public static void main(String[] args) {\n    $0\n}"], ["sout", "System.out.println($0);"],
    ["for", "for (int i = 0; i < $0; i++) {\n    \n}"], ["if", "if ($0) {\n    \n}"], ["while", "while ($0) {\n    \n}"],
    ["class", "public class $0 {\n    \n}"],
  ],
  cpp: [
    ["main", "int main() {\n    $0\n    return 0;\n}"], ["for", "for (int i = 0; i < $0; i++) {\n    \n}"], ["if", "if ($0) {\n    \n}"],
    ["while", "while ($0) {\n    \n}"], ["cout", "cout << $0 << endl;"], ["inc", "#include <$0>"],
  ],
  html: [["html5", '<!DOCTYPE html>\n<html lang="en">\n<head>\n  <meta charset="UTF-8">\n  <title>$0</title>\n</head>\n<body>\n  \n</body>\n</html>']],
  css: [],
};

const LANG_DATA = {
  python: { keywords: PY_KEYWORDS, globals: PY_BUILTINS },
  javascript: { keywords: JS_KEYWORDS, globals: JS_GLOBALS },
  java: { keywords: JAVA_KEYWORDS, globals: JAVA_GLOBALS },
  cpp: { keywords: CPP_KEYWORDS, globals: CPP_GLOBALS },
  html: { keywords: [], globals: [] },
  css: { keywords: [], globals: [] },
};

const WORD_RE = /[A-Za-z_$][\w$]*$/;
const MEMBERS = { python: PY_MEMBERS, javascript: JS_MEMBERS, java: JAVA_MEMBERS, cpp: CPP_MEMBERS };

// Is the caret inside a string or a comment? (single-line heuristic - good enough for suggestions)
export function inStringOrComment(value, caret, lang) {
  const line = value.slice(lineStartOf(value, caret), caret);
  const lineComment = lang === "python" ? "#" : lang === "html" || lang === "css" ? null : "//";
  let quote = null;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quote) {
      if (c === "\\") i++;
      else if (c === quote) quote = null;
    } else if (c === '"' || c === "'" || (c === "`" && lang === "javascript")) {
      quote = c;
    } else if (lineComment && line.startsWith(lineComment, i)) {
      return true;
    }
  }
  return Boolean(quote);
}

// how well does `label` match what was typed? lower = better, null = no match
function score(label, typed) {
  if (!typed) return 5;
  if (label === typed) return null; // already fully typed
  if (label.startsWith(typed)) return 0;
  const l = label.toLowerCase();
  const t = typed.toLowerCase();
  if (l.startsWith(t)) return 1;
  if (l.includes(t) && t.length >= 2) return 3;
  // subsequence (e.g. "gEBI" -> getElementById, "lstrp" -> lstrip)
  let i = 0;
  for (const ch of l) if (ch === t[i]) i++;
  return i === t.length && t.length >= 2 && l[0] === t[0] ? 4 : null;
}

const KIND_ORDER = { snippet: 0, keyword: 1, function: 1, member: 1, builtin: 2, tag: 1, property: 1, value: 2, word: 3 };

/**
 * Suggestions at the caret.  -> { items: [{ label, insert, kind, detail? }], from, to } or null
 *   from/to = the range of text the chosen item replaces.
 */
export function getCompletions({ value, caret, lang, force = false, max = 8 }) {
  if (inStringOrComment(value, caret, lang)) return null;
  const before = value.slice(0, caret);
  const m = before.match(WORD_RE);
  const typed = m ? m[0] : "";
  const from = caret - typed.length;
  const prevCh = before[from - 1];
  const items = [];
  const seen = new Set();
  const add = (label, kind, extra = {}) => {
    if (seen.has(label)) return;
    const s = score(label, typed);
    if (s === null) return;
    seen.add(label);
    items.push({ label, insert: label, kind, s, ...extra });
  };

  if (lang === "html") {
    if (prevCh === "<" || (!typed && force && prevCh === "<")) HTML_TAGS.forEach((t) => add(t, "tag"));
    else if (typed.length >= 1 && /^[a-zA-Z]/.test(typed) && /(^|\n)\s*$/.test(before.slice(0, from))) SNIPPETS.html.forEach(([l, t]) => add(l, "snippet", { insert: t }));
    if (!items.length) return null;
  } else if (lang === "css") {
    const lineBefore = before.slice(lineStartOf(before, caret));
    const afterColon = /:\s*[\w-]*$/.test(lineBefore);
    (afterColon ? CSS_VALUES : CSS_PROPS).forEach((t) => add(t, afterColon ? "value" : "property"));
  } else {
    const data = LANG_DATA[lang];
    const members = MEMBERS[lang] || {};
    // "obj." / "obj::"  -> members
    const memberCtx = before.slice(0, from).match(/([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*)(\.|::|->)$/);
    if (memberCtx) {
      const owner = memberCtx[1];
      let list = members[owner];
      if (!list && lang === "java") list = members[owner.split(".").slice(-2).join(".")];
      if (!list && owner === "self" && lang === "python") {
        list = [...new Set([...value.matchAll(/self\.([A-Za-z_]\w*)/g)].map((x) => x[1]))];
      }
      if (!list && lang === "python") list = [...members.str, ...members.list, ...members.dict, ...members.set];
      if (!list) list = members.any || [];
      [...new Set(list)].forEach((t) => add(t, "member"));
      if (!items.length) return null;
    } else {
      if (!typed && !force) return null;
      (SNIPPETS[lang] || []).forEach(([label, text]) => add(label, "snippet", { insert: text, detail: "snippet" }));
      data.keywords.forEach((t) => add(t, "keyword"));
      data.globals.forEach((t) => add(t, "builtin"));
      // words already used in this file (variables, functions...)
      const own = new Set();
      for (const x of value.matchAll(/[A-Za-z_$][\w$]*/g)) {
        if (x.index + x[0].length === caret) continue; // the word being typed
        if (x[0].length >= 2) own.add(x[0]);
      }
      own.forEach((t) => add(t, "word"));
    }
  }

  if (items.length === 0) return null;
  items.sort((a, b) => a.s - b.s || KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || a.label.length - b.label.length || a.label.localeCompare(b.label));
  return { items: items.slice(0, max), from, to: caret };
}

// Turns the accepted item into a text edit: handles "$0" caret marker and keeps the line's indentation.
export function applyCompletion({ value, caret }, completion, item) {
  const { from, to } = completion;
  const ls = lineStartOf(value, from);
  const ind = value.slice(ls, from).match(/^[ \t]*/)[0];
  let text = item.insert;
  let caretAt = text.length;
  const marker = text.indexOf("$0");
  if (marker !== -1) {
    text = text.replace("$0", "");
    caretAt = marker;
  }
  const indented = text.replace(/\n/g, "\n" + ind);
  // caret offset must account for indentation added on lines before the marker
  const lineBreaksBefore = (item.insert.slice(0, marker === -1 ? item.insert.length : marker).match(/\n/g) || []).length;
  const finalCaret = from + caretAt + lineBreaksBefore * ind.length;
  return edit(value.slice(0, from) + indented + value.slice(to), finalCaret);
}

// ---------------------------------------------------------------------------
// Browser-only helpers (not unit-tested): caret pixel position inside a <textarea>
// ---------------------------------------------------------------------------
const MIRROR_PROPS = ["direction", "boxSizing", "width", "borderTopWidth", "borderRightWidth", "borderBottomWidth", "borderLeftWidth", "borderStyle", "paddingTop", "paddingRight", "paddingBottom", "paddingLeft", "fontStyle", "fontVariant", "fontWeight", "fontStretch", "fontSize", "lineHeight", "fontFamily", "textAlign", "textTransform", "textIndent", "letterSpacing", "wordSpacing", "tabSize"];

export function getCaretCoordinates(el, position) {
  const cs = window.getComputedStyle(el);
  const div = document.createElement("div");
  MIRROR_PROPS.forEach((p) => { div.style[p] = cs[p]; });
  div.style.position = "absolute";
  div.style.visibility = "hidden";
  div.style.whiteSpace = "pre-wrap";
  div.style.wordWrap = "break-word";
  div.style.overflow = "hidden";
  div.style.top = "0";
  div.style.left = "-9999px";
  div.textContent = el.value.substring(0, position);
  const span = document.createElement("span");
  span.textContent = el.value.substring(position) || ".";
  div.appendChild(span);
  document.body.appendChild(div);
  const lh = parseFloat(cs.lineHeight);
  const coords = {
    top: span.offsetTop,
    left: span.offsetLeft,
    height: Number.isFinite(lh) ? lh : parseFloat(cs.fontSize) * 1.4,
  };
  document.body.removeChild(div);
  return coords;
}
