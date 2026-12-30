// Data cleaning for the standardized table. Pure functions, in memory only:
// nothing here touches storage, cookies or the network.
import type { Row } from "./standardizer";

export type Table = { headers: string[]; rows: Row[] };
export type ColumnType = "text" | "integer" | "decimal" | "date" | "id" | "boolean";
export type DateOrder = "dmy" | "mdy";
export type DateOrderFinding = DateOrder | "ambiguous" | "mixed" | "none";
export type KeyStrategy = "report" | "first" | "last" | "merge";
export type RuleId =
  | "whitespace"
  | "blanks"
  | "numbers"
  | "dates"
  | "ids"
  | "booleans"
  | "casing"
  | "mapped"
  | "exactDuplicates"
  | "keyDuplicates";

export type CleanRules = Record<Exclude<RuleId, "keyDuplicates" | "mapped">, boolean>;

export const DEFAULT_RULES: CleanRules = {
  whitespace: true,
  blanks: true,
  numbers: true,
  dates: true,
  ids: true,
  booleans: true,
  casing: true,
  exactDuplicates: true,
};

export const RULE_LABELS: Record<RuleId, string> = {
  whitespace: "Trim and collapse whitespace",
  blanks: "Blank markers (N/A, null, -) become empty (NULL)",
  numbers: "Numbers: strip currency and thousands separators",
  dates: "Dates to YYYY-MM-DD",
  ids: "IDs and SKUs: one consistent format",
  booleans: "Yes/no values become true or false",
  casing: "Text casing: unify variants of the same value",
  mapped: "Your own value replacements",
  exactDuplicates: "Remove exact duplicate rows",
  keyDuplicates: "Repeated key values",
};

export type CleanConfig = {
  rules: CleanRules;
  types: Record<string, ColumnType>;
  dateOrders: Record<string, DateOrder>;
  keyColumn: string | null;
  keyStrategy: KeyStrategy;
  /** Her own replacements, per column, keyed by the lower-case value. */
  valueMaps?: Record<string, Record<string, string>>;
};

/** Spellings of one text value that differ only in capitals, and what they all become. */
export type VariantGroup = { column: string; key: string; variants: string[]; auto: string; target: string };
/** Where a result row came from: one source row, or one source row per column (-1 = blank). */
export type RowSource = number | number[];

export type Change = { column: string; before: string; after: string; count: number };
export type Unparsed = { column: string; value: string; reason: string; count: number };
export type KeyGroup = {
  key: string;
  rows: number;
  conflicts: { column: string; values: string[] }[];
};

export type CleanResult = {
  table: Table;
  counts: Record<RuleId, number>;
  changedCells: number;
  changes: Change[];
  unparsed: Unparsed[];
  unparsedCells: number;
  warnings: string[];
  needsDateOrder: string[];
  dateFindings: Record<string, DateOrderFinding>;
  variants: VariantGroup[];
  rowSources: RowSource[];
  duplicates: {
    exactRemoved: number;
    keyColumn: string | null;
    groupCount: number;
    conflictGroups: number;
    repeatedRows: number;
    rowsRemoved: number;
    groups: KeyGroup[];
  };
};

const LIST_CAP = 500;
const BLANK_MARKERS = new Set([
  "n/a", "#n/a", "n.a.", "null", "(null)", "nil", "nan", "-", "--", "---", "\u2013", "\u2014", "#null!",
]);
const own = (map: Record<string, string> | undefined, key: string) =>
  map && Object.prototype.hasOwnProperty.call(map, key) ? map[key] : undefined;

/* ---------------------------------- numbers ---------------------------------- */

const SYMBOLS: Record<string, string> = {
  US$: "USD",
  CA$: "CAD",
  C$: "CAD",
  AU$: "AUD",
  A$: "AUD",
  $: "USD",
  "€": "EUR",
  "£": "GBP",
  "¥": "JPY",
  "₹": "INR",
};
const CODES = new Set(
  "USD EUR GBP JPY INR CAD AUD NZD CHF CNY SEK NOK DKK MXN BRL ZAR SGD HKD PLN AED".split(" "),
);
const PREFIX = /^(US\$|CA\$|C\$|AU\$|A\$|[$€£¥₹]|[A-Za-z]{3}(?=[\s\d.-]))\s*/;
const SUFFIX = /\s*(US\$|CA\$|[$€£¥₹]|[A-Za-z]{3})$/;

const currencyCode = (token: string) => {
  const upper = token.toUpperCase();
  return SYMBOLS[upper] ?? (CODES.has(upper) ? upper : null);
};

export type ParsedNumber = { negative: boolean; int: string; frac: string; currency: string | null };

/** Reads "$1,200.50", "USD 32.5", "12,50 €", "(14.00)". Returns null when it is not a number. */
export function parseNumber(raw: string): ParsedNumber | null {
  let s = raw.trim();
  if (!s) return null;
  let negative = false;
  const paren = /^\((.+)\)$/.exec(s);
  if (paren?.[1]) {
    negative = true;
    s = paren[1].trim();
  }
  if (s.startsWith("-")) {
    negative = true;
    s = s.slice(1).trim();
  } else if (s.startsWith("+")) s = s.slice(1).trim();

  let currency: string | null = null;
  const pre = PREFIX.exec(s);
  if (pre?.[1]) {
    currency = currencyCode(pre[1]);
    if (!currency) return null;
    s = s.slice(pre[0].length);
  } else {
    const suf = SUFFIX.exec(s);
    if (suf?.[1]) {
      currency = currencyCode(suf[1]);
      if (!currency) return null;
      s = s.slice(0, suf.index);
    }
  }
  if (s.startsWith("-")) {
    negative = true;
    s = s.slice(1).trim();
  }

  let int: string;
  let frac = "";
  let m: RegExpExecArray | null;
  if ((m = /^(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d*))?$/.exec(s))) {
    int = (m[1] ?? "").replace(/,/g, "");
    frac = m[2] ?? "";
  } else if ((m = /^\.(\d+)$/.exec(s))) {
    int = "0";
    frac = m[1] ?? "";
  } else if ((m = /^(\d{1,3}(?:\.\d{3})+),(\d+)$/.exec(s))) {
    int = (m[1] ?? "").replace(/\./g, "");
    frac = m[2] ?? "";
  } else if ((m = /^(\d+),(\d{1,2})$/.exec(s))) {
    int = m[1] ?? "";
    frac = m[2] ?? "";
  } else if ((m = /^(\d{1,3}(?: \d{3})+)(?:[.,](\d+))?$/.exec(s))) {
    int = (m[1] ?? "").replace(/ /g, "");
    frac = m[2] ?? "";
  } else return null;

  int = int.replace(/^0+(?=\d)/, "");
  if (negative && /^0*$/.test(int) && /^0*$/.test(frac)) negative = false;
  return { negative, int, frac, currency };
}

const formatNumber = (n: ParsedNumber, scale: number) =>
  `${n.negative ? "-" : ""}${n.int}${scale > 0 ? `.${n.frac.padEnd(scale, "0")}` : ""}`;

/* ----------------------------------- dates ----------------------------------- */

const MONTHS: Record<string, number> = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4, may: 5,
  jun: 6, june: 6, jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9, september: 9,
  oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12,
};

const pad2 = (n: number) => String(n).padStart(2, "0");

function iso(y: number, m: number, d: number): string | null {
  if (m < 1 || m > 12 || d < 1) return null;
  const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1] ?? 0;
  if (d > days) return null;
  return `${y}-${pad2(m)}-${pad2(d)}`;
}

export type DateRead =
  | { kind: "iso"; iso: string }
  | { kind: "numeric"; a: number; b: number; y: number }
  | { kind: "time" }
  | null;

const TIME =
  /^(.+?)[T\s]+(\d{1,2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:\s*[AaPp][Mm])?(?:\s*(?:Z|UTC|[+-]\d{2}:?\d{2}))?)$/;
const MIDNIGHT = /^0?0:00(?::00(?:\.0+)?)?(?:\s*(?:Z|UTC|[+-]00:?00))?$/i;

/** Recognises a date without deciding day/month order for "03/04/2026"-style values. */
export function readDate(raw: string): DateRead {
  let s = raw.trim();
  if (!s) return null;
  let hasTime = false;
  const t = TIME.exec(s);
  if (t?.[1] && t[2]) {
    s = t[1].trim();
    hasTime = !MIDNIGHT.test(t[2]);
  }
  const done = (value: DateRead): DateRead => (value && hasTime ? { kind: "time" } : value);
  const wrap = (v: string | null): DateRead => done(v ? { kind: "iso", iso: v } : null);

  let m: RegExpExecArray | null;
  if ((m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(s))) {
    return wrap(iso(Number(m[1]), Number(m[2]), Number(m[3])));
  }
  if ((m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(s))) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    const y = Number(m[3]);
    if (!iso(y, b, a) && !iso(y, a, b)) return null;
    return done({ kind: "numeric", a, b, y });
  }
  if ((m = /^(?:[A-Za-z]{3,9},?\s+)?([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})$/.exec(s))) {
    const month = MONTHS[(m[1] ?? "").toLowerCase()];
    return month ? wrap(iso(Number(m[3]), month, Number(m[2]))) : null;
  }
  if ((m = /^(\d{1,2})(?:st|nd|rd|th)?[\s-]+([A-Za-z]{3,9})\.?,?[\s-]+(\d{4})$/.exec(s))) {
    const month = MONTHS[(m[2] ?? "").toLowerCase()];
    return month ? wrap(iso(Number(m[3]), month, Number(m[1]))) : null;
  }
  return null;
}

/** A whole number Excel uses for a date between 1954 and 2119, e.g. 46107 = 2026-03-26. */
export function serialDate(raw: string): string | null {
  if (!/^\d{5}$/.test(raw)) return null;
  const n = Number(raw);
  if (n < 20000 || n > 80000) return null;
  return new Date(Date.UTC(1899, 11, 30) + n * 86_400_000).toISOString().slice(0, 10);
}

/** Looks for proof of day-first or month-first order in a whole column. */
export function findDateOrder(values: string[]): DateOrderFinding {
  let numeric = 0;
  let dayFirst = 0;
  let monthFirst = 0;
  let undecided = 0;
  for (const v of values) {
    const d = readDate(v);
    if (d?.kind !== "numeric") continue;
    numeric++;
    if (d.a > 12) dayFirst++;
    else if (d.b > 12) monthFirst++;
    else if (d.a !== d.b) undecided++;
  }
  if (!numeric) return "none";
  if (dayFirst && monthFirst) return "mixed";
  if (dayFirst) return "dmy";
  if (monthFirst) return "mdy";
  return undecided ? "ambiguous" : "none";
}

/* ------------------------------------ IDs ------------------------------------ */

const ID_RE = /^([A-Za-z]+)([-_\s./]?)(\d+)$/;

export type IdPattern = { sep: string; letterCase: "upper" | "lower" | "asis"; example: string };

const mode = (counts: Map<string, number>) => {
  let best = "";
  let bestCount = -1;
  for (const [k, c] of counts) {
    if (c > bestCount) {
      best = k;
      bestCount = c;
    }
  }
  return best;
};

/** The format most values in the column already use, e.g. upper-case letters, hyphen, digits. */
export function idPattern(values: string[]): IdPattern | null {
  const seps = new Map<string, number>();
  const cases = new Map<string, number>();
  let matched = 0;
  let total = 0;
  let sample: RegExpExecArray | null = null;
  for (const raw of values) {
    const v = raw.trim();
    if (!v) continue;
    total++;
    const m = ID_RE.exec(v);
    if (!m) continue;
    matched++;
    sample ??= m;
    const sep = /\s/.test(m[2] ?? "") ? " " : (m[2] ?? "");
    seps.set(sep, (seps.get(sep) ?? 0) + 1);
    const letters = m[1] ?? "";
    const c = letters === letters.toUpperCase() ? "upper" : letters === letters.toLowerCase() ? "lower" : "asis";
    cases.set(c, (cases.get(c) ?? 0) + 1);
  }
  if (!sample || matched < 2 || matched / total < 0.6) return null;
  // On a tie, capitals and a separator win: "HG-1017" rather than "hg1017".
  const top = (counts: Map<string, number>, prefer: string[]) => {
    const best = Math.max(...counts.values());
    const tied = [...counts].filter(([, c]) => c === best).map(([k]) => k);
    return prefer.find((p) => tied.includes(p)) ?? tied[0] ?? "";
  };
  const pattern = {
    sep: top(seps, ["-", "_", "/", ".", " ", ""]),
    letterCase: top(cases, ["upper", "asis", "lower"]) as IdPattern["letterCase"],
  };
  return { ...pattern, example: applyId(sample, pattern) };
}

const applyId = (m: RegExpExecArray, p: Pick<IdPattern, "sep" | "letterCase">) => {
  const letters = m[1] ?? "";
  const cased =
    p.letterCase === "upper" ? letters.toUpperCase() : p.letterCase === "lower" ? letters.toLowerCase() : letters;
  return `${cased}${p.sep}${m[3] ?? ""}`;
};

export function formatId(value: string, pattern: IdPattern): string | null {
  const m = ID_RE.exec(value.trim());
  return m ? applyId(m, pattern) : null;
}

/* ---------------------------------- casing ---------------------------------- */

const ACRONYMS = new Set(
  "usa uk eu uae us un nyc usb led dvd hd uhd tv pc xl xxl xs pvc bbq diy ceo cfo cto vat gst llc plc gmbh id sku pdf api sql ac dc uv ai b2b b2c nhs nasa fbi ok".split(" "),
);
const TITLES = new Set(["ltd", "mr", "mrs", "ms", "dr", "st", "rd", "jr", "sr", "nr"]);
const SMALL = new Set(["of", "and", "the", "in", "for", "on", "at", "to", "a", "an", "or"]);

/** Title case that leaves acronyms ("USA", "XL") and codes ("A4") in capitals. */
export function smartTitle(value: string): string {
  let index = 0;
  return value.toLowerCase().replace(/[\p{L}\p{N}.'\u2019]+/gu, (word) => {
    const first = index++ === 0;
    const bare = word.replace(/\.$/, "");
    if (/\d/.test(word) || ACRONYMS.has(bare) || /^(\p{L}\.)+\p{L}?$/u.test(word)) return word.toUpperCase();
    if (TITLES.has(bare)) return word.charAt(0).toUpperCase() + word.slice(1);
    if (bare.length <= 4 && !/[aeiouy]/.test(bare) && /^[a-z]+$/.test(bare)) return word.toUpperCase();
    if (!first && SMALL.has(word)) return word;
    return word.replace(/^\p{L}|(?<=^\p{L}['\u2019])\p{L}/gu, (ch) => ch.toUpperCase());
  });
}

function variantsOf(values: string[]): Map<string, Map<string, number>> {
  const groups = new Map<string, Map<string, number>>();
  for (const v of values) {
    if (!v) continue;
    const key = v.toLowerCase();
    const variants = groups.get(key) ?? new Map<string, number>();
    variants.set(v, (variants.get(v) ?? 0) + 1);
    groups.set(key, variants);
  }
  return groups;
}

function pickCasing(key: string, variants: Map<string, number>): string {
  const upper = [...variants.keys()].find((v) => v === v.toUpperCase());
  // Codes such as "ab-12" keep their capitals rather than becoming "Ab-12".
  if (upper && /\d/.test(key) && !/\s/.test(key)) return upper;
  const titled = smartTitle(key);
  // An acronym such as "USA" stays in capitals even when "Usa" also appears.
  if (titled === key.toUpperCase()) return titled;
  const mixed = new Map([...variants].filter(([v]) => v !== v.toUpperCase() && v !== v.toLowerCase()));
  return mixed.size ? mode(mixed) : titled;
}

/** For values that differ only by capitals, the one spelling they should all share. */
export function casingMap(values: string[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const [key, variants] of variantsOf(values)) {
    if (variants.size >= 2) out.set(key, pickCasing(key, variants));
  }
  return out;
}

/* --------------------------------- booleans --------------------------------- */

const TRUE_WORDS = new Set(["true", "yes", "y", "1", "on"]);
const FALSE_WORDS = new Set(["false", "no", "n", "0", "off"]);
const BOOL_NAME = /(^|_)(is|has|can|should)(_|[A-Z])|active|enabled|taxable|published|verified|subscribed|in.?stock|flag/i;

export function readBoolean(raw: string): "true" | "false" | null {
  const v = raw.trim().toLowerCase();
  return TRUE_WORDS.has(v) ? "true" : FALSE_WORDS.has(v) ? "false" : null;
}

/* ------------------------------ type detection ------------------------------ */

const TEXT_NAME = /(phone|tel|mobile|fax|zip|postal|postcode)/i;
const ID_NAME = /(^|[^a-z])(sku|id|code|ref|reference|barcode|upc|ean)$/i;
const MONEY_NAME = /(price|amount|cost|total|rrp|msrp|fee|tax|balance|revenue|spent)/i;
const DATE_NAME = /(date|(^|[^a-z])(dob|day)$|birth|created|updated|added|_(at|on)$)/i;
const CODE_VALUE = /^[A-Za-z]{1,6}[-_ ./]?\d{2,}$/;

export function detectType(name: string, rawValues: string[]): ColumnType {
  const values: string[] = [];
  for (const raw of rawValues) {
    const v = raw.trim();
    if (v && !BLANK_MARKERS.has(v.toLowerCase())) values.push(v);
    if (values.length >= 2000) break;
  }
  const n = values.length;
  if (!n || TEXT_NAME.test(name)) return "text";

  const numbers = values.map(parseNumber);
  const numeric = numbers.filter(Boolean).length;
  const plainWhole = numbers.every((p) => p && !p.frac && !p.currency);
  const leadingZero = values.some((v) => /^0\d/.test(v));

  if (ID_NAME.test(name.trim())) return plainWhole && !leadingZero ? "integer" : "id";
  const named = BOOL_NAME.test(name);
  const yesNo = values.filter((v) => readBoolean(v)).length / n;
  if (yesNo >= (named ? 0.6 : 0.9) && (named || values.some((v) => !/^[01]$/.test(v)))) return "boolean";
  const datish = DATE_NAME.test(name);
  if (values.filter((v) => readDate(v) || (datish && serialDate(v))).length / n >= 0.7) return "date";
  if (numeric / n >= 0.7) {
    if (leadingZero) return "text";
    const fractional = numbers.some((p) => p && (p.frac || p.currency));
    return fractional || MONEY_NAME.test(name) ? "decimal" : "integer";
  }
  if (values.filter((v) => CODE_VALUE.test(v)).length / n >= 0.7) return "id";
  return "text";
}

export function suggestKeyColumn(headers: string[], types: Record<string, ColumnType>): string | null {
  return (
    headers.find((h) => types[h] === "id") ??
    headers.find((h) => ID_NAME.test(h) && types[h] === "integer") ??
    null
  );
}

/** True when a stored value already has the canonical shape of its column type. */
export function fitsType(type: ColumnType, value: string): boolean {
  if (value === "") return true;
  if (type === "integer") return /^-?\d{1,18}$/.test(value);
  if (type === "decimal") return /^-?\d{1,30}(\.\d{1,20})?$/.test(value);
  if (type === "date") {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    return !!m && iso(Number(m[1]), Number(m[2]), Number(m[3])) !== null;
  }
  if (type === "boolean") return value === "true" || value === "false";
  return true;
}

/* --------------------------------- cleaning --------------------------------- */

export function cleanTable(table: Table, cfg: CleanConfig): CleanResult {
  const { headers } = table;
  const { rules } = cfg;
  const counts: Record<RuleId, number> = {
    whitespace: 0, blanks: 0, numbers: 0, dates: 0, ids: 0, booleans: 0, casing: 0, mapped: 0,
    exactDuplicates: 0, keyDuplicates: 0,
  };
  const changes = new Map<string, Change>();
  const unparsed = new Map<string, Unparsed>();
  const warnings: string[] = [];
  const needsDateOrder: string[] = [];
  const dateFindings: Record<string, DateOrderFinding> = {};
  const variants: VariantGroup[] = [];
  let changedCells = 0;
  let unparsedCells = 0;

  const flag = (column: string, value: string, reason: string) => {
    unparsedCells++;
    const key = `${column}\u0001${value}\u0001${reason}`;
    const hit = unparsed.get(key);
    if (hit) hit.count++;
    else if (unparsed.size < LIST_CAP) unparsed.set(key, { column, value, reason, count: 1 });
  };

  const cleaned: string[][] = headers.map((h) => {
    const type = cfg.types[h] ?? "text";
    let col = table.rows.map((r) => r[h] ?? "");
    const step = (rule: RuleId, fn: (v: string) => string) => {
      col = col.map((v) => {
        const next = fn(v);
        if (next !== v) counts[rule]++;
        return next;
      });
    };

    if (rules.whitespace) step("whitespace", (v) => v.replace(/\s+/g, " ").trim());
    if (rules.blanks) step("blanks", (v) => (BLANK_MARKERS.has(v.trim().toLowerCase()) ? "" : v));

    const replacements = cfg.valueMaps?.[h];
    if (type === "text") {
      for (const [key, group] of variantsOf(col)) {
        const chosen = own(replacements, key);
        const unify = rules.casing && group.size >= 2;
        if ((!unify && chosen === undefined) || variants.length >= 300) continue;
        const auto = unify ? pickCasing(key, group) : ([...group.keys()][0] ?? key);
        variants.push({ column: h, key, variants: [...group.keys()], auto, target: chosen ?? auto });
      }
    }
    if (replacements) step("mapped", (v) => own(replacements, v.toLowerCase()) ?? v);

    if ((type === "integer" || type === "decimal") && rules.numbers) {
      const parsed = col.map((v) => (v.trim() ? parseNumber(v) : null));
      const currencies = new Set<string>();
      let scale = 0;
      for (const p of parsed) {
        if (!p) continue;
        if (p.currency) currencies.add(p.currency);
        scale = Math.max(scale, p.frac.length);
      }
      if (currencies.size > 1) {
        warnings.push(
          `${h}: more than one currency found (${[...currencies].join(", ")}). Nothing in this column was converted.`,
        );
        col.forEach((v) => {
          if (v.trim() && !fitsType(type, v)) flag(h, v, "mixed currencies, not converted");
        });
      } else {
        if (type === "integer") scale = 0;
        else if (currencies.size) scale = Math.max(scale, 2);
        let i = 0;
        step("numbers", (v) => {
          const p = parsed[i++];
          if (!v.trim()) return v;
          if (!p) {
            flag(h, v, "not a number");
            return v;
          }
          if (type === "integer" && /[1-9]/.test(p.frac)) {
            flag(h, v, "not a whole number");
            return v;
          }
          return formatNumber(p, scale);
        });
      }
    }

    if (type === "date") {
      const finding = findDateOrder(col);
      dateFindings[h] = finding;
      if (rules.dates) {
        const order = cfg.dateOrders[h] ?? (finding === "dmy" || finding === "mdy" ? finding : null);
        if (!order && (finding === "ambiguous" || finding === "mixed")) {
          needsDateOrder.push(h);
          warnings.push(
            finding === "mixed"
              ? `${h}: some dates are day-first and some month-first. Choose the order; dates like 03/04/2026 are left unchanged until you do.`
              : `${h}: dates like 03/04/2026 could be day-first or month-first. Choose the order; they are left unchanged until you do.`,
          );
        }
        step("dates", (v) => {
          if (!v.trim()) return v;
          const serial = serialDate(v);
          if (serial) return serial;
          const d = readDate(v);
          if (!d) {
            flag(h, v, "not a recognised date");
            return v;
          }
          if (d.kind === "time") {
            flag(h, v, "includes a time of day");
            return v;
          }
          if (d.kind === "iso") return d.iso;
          if (!order && d.a !== d.b) {
            flag(h, v, "day/month order not chosen");
            return v;
          }
          const out = order === "mdy" ? iso(d.y, d.a, d.b) : iso(d.y, d.b, d.a);
          if (!out) {
            flag(h, v, `does not fit ${order === "mdy" ? "month/day" : "day/month"} order`);
            return v;
          }
          return out;
        });
      }
    }

    if (type === "id" && rules.ids) {
      const pattern = idPattern(col);
      if (pattern) {
        step("ids", (v) => {
          if (!v.trim()) return v;
          const out = formatId(v, pattern);
          if (out === null) {
            flag(h, v, `does not match the ${pattern.example} pattern`);
            return v;
          }
          return out;
        });
      }
    }

    if (type === "boolean" && rules.booleans) {
      step("booleans", (v) => {
        if (!v.trim()) return v;
        const b = readBoolean(v);
        if (!b) flag(h, v, "not a yes/no value");
        return b ?? v;
      });
    }

    if (type === "text" && rules.casing) {
      const map = casingMap(col);
      if (map.size) step("casing", (v) => map.get(v.toLowerCase()) ?? v);
    }

    col.forEach((after, i) => {
      const before = table.rows[i]?.[h] ?? "";
      if (after === before) return;
      changedCells++;
      const key = `${h}\u0001${before}\u0001${after}`;
      const hit = changes.get(key);
      if (hit) hit.count++;
      else if (changes.size < LIST_CAP) changes.set(key, { column: h, before, after, count: 1 });
    });
    return col;
  });

  let rows: Row[] = table.rows.map((_, i) => {
    const row: Row = {};
    headers.forEach((h, c) => (row[h] = cleaned[c]?.[i] ?? ""));
    return row;
  });

  let rowSources: RowSource[] = rows.map((_, i) => i);
  if (rules.exactDuplicates) {
    const seen = new Set<string>();
    const kept: Row[] = [];
    const keptSources: RowSource[] = [];
    rows.forEach((row, i) => {
      const print = headers.map((h) => row[h] ?? "").join("\u0001");
      if (seen.has(print)) counts.exactDuplicates++;
      else {
        seen.add(print);
        kept.push(row);
        keptSources.push(rowSources[i] ?? i);
      }
    });
    rows = kept;
    rowSources = keptSources;
  }

  const key = cfg.keyColumn && headers.includes(cfg.keyColumn) ? cfg.keyColumn : null;
  const duplicates: CleanResult["duplicates"] = {
    exactRemoved: counts.exactDuplicates,
    keyColumn: key,
    groupCount: 0,
    conflictGroups: 0,
    repeatedRows: 0,
    rowsRemoved: 0,
    groups: [],
  };

  if (key) {
    const byKey = new Map<string, Row[]>();
    for (const row of rows) {
      const k = row[key] ?? "";
      if (!k) continue;
      const list = byKey.get(k);
      if (list) list.push(row);
      else byKey.set(k, [row]);
    }
    const replace = new Map<Row, Row | null>();
    const at = new Map<Row, RowSource>(rows.map((r, i) => [r, rowSources[i] ?? i]));
    const picks = new Map<Row, number[]>();
    for (const [k, list] of byKey) {
      if (list.length < 2) continue;
      duplicates.groupCount++;
      duplicates.repeatedRows += list.length;
      const conflicts: KeyGroup["conflicts"] = [];
      for (const h of headers) {
        if (h === key) continue;
        const distinct = [...new Set(list.map((r) => r[h] ?? "").filter(Boolean))];
        if (distinct.length > 1) conflicts.push({ column: h, values: distinct });
      }
      if (conflicts.length) duplicates.conflictGroups++;
      if (duplicates.groups.length < 200) duplicates.groups.push({ key: k, rows: list.length, conflicts });

      if (cfg.keyStrategy === "report") continue;
      const first = list[0];
      const last = list[list.length - 1];
      if (!first || !last) continue;
      if (cfg.keyStrategy === "merge") {
        const merged: Row = {};
        const from: number[] = [];
        for (const h of headers) {
          const donor = list.find((r) => r[h]);
          merged[h] = donor?.[h] ?? "";
          const origin = donor ? at.get(donor) : undefined;
          from.push(typeof origin === "number" ? origin : -1);
        }
        replace.set(first, merged);
        picks.set(merged, from);
        list.slice(1).forEach((r) => replace.set(r, null));
      } else {
        const keep = cfg.keyStrategy === "first" ? first : last;
        list.forEach((r) => r !== keep && replace.set(r, null));
      }
    }
    if (replace.size) {
      const kept: Row[] = [];
      const keptSources: RowSource[] = [];
      rows.forEach((row, i) => {
        if (!replace.has(row)) {
          kept.push(row);
          keptSources.push(rowSources[i] ?? i);
          return;
        }
        const next = replace.get(row);
        if (next) {
          kept.push(next);
          keptSources.push(picks.get(next) ?? rowSources[i] ?? i);
        } else counts.keyDuplicates++;
      });
      rows = kept;
      rowSources = keptSources;
    }
    duplicates.rowsRemoved = counts.keyDuplicates;
  }

  return {
    table: { headers, rows },
    counts,
    changedCells,
    changes: [...changes.values()].sort((a, b) => b.count - a.count),
    unparsed: [...unparsed.values()].sort((a, b) => b.count - a.count),
    unparsedCells,
    warnings,
    needsDateOrder,
    dateFindings,
    variants,
    rowSources,
    duplicates,
  };
}

/** Rebuilds a table from the row plan of a clean pass, taking the values from another table with the same rows. */
export function applyRowSources(table: Table, sources: RowSource[]): Table {
  const rows = sources.map((source) => {
    if (typeof source === "number") return table.rows[source] ?? {};
    const row: Row = {};
    table.headers.forEach((h, c) => {
      const from = source[c] ?? -1;
      row[h] = from >= 0 ? (table.rows[from]?.[h] ?? "") : "";
    });
    return row;
  });
  return { headers: table.headers, rows };
}

/** Empties every value that does not fit its number or date column. Only ever run on request. */
export function blankUnfit(
  table: Table,
  types: Record<string, ColumnType>,
  target: Table = table,
): { table: Table; count: number } {
  let count = 0;
  const rows = table.rows.map((row, i) => {
    const out: Row = { ...(target.rows[i] ?? row) };
    for (const h of table.headers) {
      const type = types[h] ?? "text";
      if (type !== "text" && type !== "id" && !fitsType(type, row[h] ?? "")) {
        out[h] = "";
        count++;
      }
    }
    return out;
  });
  return { table: { headers: target.headers, rows }, count };
}

/* ------------------------------ column merging ------------------------------ */

export type MergeConflict = { row: number; values: Record<string, string> };

/** Rows where two or more of the chosen columns hold different non-blank values. */
export function findMergeConflicts(table: Table, sources: string[]): { total: number; rows: MergeConflict[] } {
  const out: MergeConflict[] = [];
  let total = 0;
  table.rows.forEach((row, i) => {
    const values: Record<string, string> = {};
    const distinct = new Set<string>();
    for (const s of sources) {
      const v = (row[s] ?? "").trim();
      values[s] = v;
      if (v) distinct.add(v);
    }
    if (distinct.size > 1) {
      total++;
      if (out.length < 50) out.push({ row: i + 1, values });
    }
  });
  return { total, rows: out };
}

/**
 * Folds several columns into one (or renames one). The left-most chosen column
 * wins when a row has different values; blanks never overwrite a value.
 */
export function mergeColumns(table: Table, chosen: string[], target: string): Table {
  const name = target.trim();
  const picked = new Set(chosen);
  if (table.headers.includes(name)) picked.add(name);
  const sources = table.headers.filter((h) => picked.has(h));
  if (!name || !sources.length) return table;
  const first = sources[0];
  const headers = table.headers
    .filter((h) => h === first || !picked.has(h))
    .map((h) => (h === first ? name : h));
  const rows = table.rows.map((row) => {
    const out: Row = {};
    for (const h of headers) {
      out[h] = h === name ? (sources.map((s) => (row[s] ?? "").trim()).find(Boolean) ?? "") : (row[h] ?? "");
    }
    return out;
  });
  return { headers, rows };
}

const FAMILIES: { target: string; members: string[] }[] = [
  {
    target: "sku",
    members: ["sku", "item_code", "product_code", "id", "item_id", "product_id", "item_number", "item_no", "part_number", "stock_code", "code"],
  },
  {
    target: "product_name",
    members: ["product_name", "product_description", "item_name", "item_description", "product_title", "title", "name", "product", "item", "description"],
  },
  {
    target: "category",
    members: ["category", "department", "dept", "product_type", "product_category", "type", "product_group"],
  },
  {
    target: "price",
    members: ["price", "amount", "rrp", "msrp", "unit_price", "retail_price", "list_price", "sale_price"],
  },
];

const snake = (h: string) => h.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");

export type MergeSuggestion = { columns: string[]; target: string; conflicts: number };

/**
 * Columns that usually mean the same thing and (almost) never hold values in the
 * same row, which is what columns from different sources look like after a merge.
 */
export function suggestMerges(table: Table): MergeSuggestion[] {
  const out: MergeSuggestion[] = [];
  for (const family of FAMILIES) {
    const columns = table.headers.filter((h) => family.members.includes(snake(h)));
    if (columns.length < 2) continue;
    let overlap = 0;
    for (const row of table.rows) {
      if (columns.filter((c) => (row[c] ?? "").trim()).length > 1) overlap++;
    }
    if (overlap > table.rows.length * 0.1) continue;
    const target =
      family.members.map((m) => columns.find((c) => snake(c) === m)).find(Boolean) ?? family.target;
    out.push({ columns, target, conflicts: findMergeConflicts(table, columns).total });
  }
  return out;
}
