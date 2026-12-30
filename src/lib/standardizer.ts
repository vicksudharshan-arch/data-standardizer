// Pure client-side, in-memory only. Nothing here writes to disk, storage,
// cookies, IndexedDB or any network endpoint.
import { isReserved, toSnakeCase } from "./sql-export";

export type Row = Record<string, string>;

export type Dataset = {
  id: string;
  origin: "spreadsheet" | "sql";
  label: string;
  headers: string[];
  rows: Row[];
  /** What the importer tidied up on the way in (title rows skipped, merged cells filled…). */
  notes?: string[];
};

export type KeywordRule = {
  standard: string;
  synonyms: string[];
};

export type HeaderMapping = {
  source: string;
  standard: string | null;
  confidence: number;
  method: "exact" | "synonym" | "fuzzy" | "manual" | "unmatched";
};

export const DEFAULT_KEYWORDS: KeywordRule[] = [
  { standard: "id", synonyms: ["identifier", "record id", "row id", "uid", "key", "pk"] },
  { standard: "first_name", synonyms: ["firstname", "given name", "fname", "forename"] },
  { standard: "last_name", synonyms: ["lastname", "surname", "family name", "lname"] },
  { standard: "full_name", synonyms: ["name", "customer name", "contact", "client name"] },
  { standard: "email", synonyms: ["e-mail", "email address", "mail", "contact email"] },
  { standard: "phone", synonyms: ["telephone", "phone number", "mobile", "cell", "tel"] },
  { standard: "company", synonyms: ["organisation", "organization", "employer", "account", "business"] },
  { standard: "address", synonyms: ["street", "street address", "addr", "address line 1"] },
  { standard: "city", synonyms: ["town", "locality"] },
  { standard: "state", synonyms: ["province", "region", "county"] },
  { standard: "postal_code", synonyms: ["zip", "zipcode", "zip code", "postcode", "post code"] },
  { standard: "country", synonyms: ["nation", "country code"] },
  { standard: "created_at", synonyms: ["created", "date created", "creation date", "signup date", "date added", "added on", "added date", "created on", "created date", "joined", "date joined", "join date"] },
  { standard: "updated_at", synonyms: ["updated", "last modified", "modified date"] },
  { standard: "status", synonyms: ["state flag", "record status", "stage"] },
  { standard: "amount", synonyms: ["value", "total", "revenue", "sum", "order total", "grand total", "total amount"] },
  {
    standard: "price",
    synonyms: ["cost", "rrp", "msrp", "unit price", "unit cost", "unit cost price", "cost price", "retail price", "list price", "sale price", "selling price", "variant price", "item price", "product price", "price each"],
  },
  { standard: "quantity", synonyms: ["qty", "count", "units", "number of items"] },
  { standard: "notes", synonyms: ["comment", "comments", "remarks", "description", "memo"] },
  {
    standard: "sku",
    synonyms: ["item code", "item number", "item no", "product code", "part number", "part no", "stock code", "article number", "product id", "item id", "variant sku", "stock keeping unit", "sku code", "sku number", "product sku", "item sku", "product number", "product no"],
  },
  {
    standard: "product_name",
    synonyms: ["product", "item", "item name", "product title", "title", "product description", "item description", "product desc", "item title", "product label"],
  },
  { standard: "supplier", synonyms: ["vendor", "supplier name", "vendor name", "manufacturer", "supplied by"] },
  {
    standard: "category",
    synonyms: ["department", "dept", "product type", "product category", "item type", "type", "product group", "category name", "item category", "department name"],
  },
];

export const normalize = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const compact = (value: string) => normalize(value).replace(/\s+/g, "");

function levenshtein(a: string, b: string) {
  if (a === b) return 0;
  const prev: number[] = new Array<number>(b.length + 1).fill(0);
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    let last = prev[0] ?? 0;
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j] ?? 0;
      prev[j] = Math.min(
        (prev[j] ?? 0) + 1,
        (prev[j - 1] ?? 0) + 1,
        last + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      last = tmp;
    }
  }
  return prev[b.length] ?? 0;
}

const similarity = (a: string, b: string) => {
  const max = Math.max(a.length, b.length);
  if (!max) return 0;
  return 1 - levenshtein(a, b) / max;
};

export function matchHeader(
  header: string,
  keywords: KeywordRule[],
  threshold = 0.72,
): HeaderMapping {
  const target = compact(header);
  if (!target) return { source: header, standard: null, confidence: 0, method: "unmatched" };

  for (const rule of keywords) {
    if (compact(rule.standard) === target) {
      return { source: header, standard: rule.standard, confidence: 1, method: "exact" };
    }
  }
  for (const rule of keywords) {
    if (rule.synonyms.some((s) => compact(s) === target)) {
      return { source: header, standard: rule.standard, confidence: 0.95, method: "synonym" };
    }
  }

  let best: { standard: string; score: number } | null = null;
  for (const rule of keywords) {
    for (const candidate of [rule.standard, ...rule.synonyms]) {
      const score = similarity(target, compact(candidate));
      if (!best || score > best.score) best = { standard: rule.standard, score };
    }
  }
  if (best && best.score >= threshold) {
    return {
      source: header,
      standard: best.standard,
      confidence: Number(best.score.toFixed(2)),
      method: "fuzzy",
    };
  }
  return {
    source: header,
    standard: null,
    confidence: best ? Number(best.score.toFixed(2)) : 0,
    method: "unmatched",
  };
}

export function buildMappings(headers: string[], keywords: KeywordRule[]): HeaderMapping[] {
  return headers.map((h) => matchHeader(h, keywords));
}

type ContextRule = { from: string; to: string; header?: RegExp; unless?: string[] };

// A loose word that means something more specific next to other sources:
// "id" beside a "SKU" file is the SKU, "amount" beside a "Price" file is the price.
const CONTEXT_RULES: ContextRule[] = [
  { from: "full_name", to: "product_name", header: /^name$/, unless: ["email", "first_name", "last_name", "phone"] },
  { from: "id", to: "sku", header: /^(id|code)$/, unless: ["email", "first_name", "last_name", "full_name"] },
  { from: "amount", to: "price", header: /^amount$/ },
];

/** Re-points loose headers using what the other imported tables hold. Shown in the mapping list like any other match. */
export function applyContext(
  mappings: HeaderMapping[],
  datasets: Pick<Dataset, "headers">[],
  keywords: KeywordRule[],
): HeaderMapping[] {
  const standards = new Set(keywords.map((k) => k.standard));
  let out = mappings;
  for (const rule of CONTEXT_RULES) {
    if (!standards.has(rule.to) || !out.some((m) => m.standard === rule.to)) continue;
    const byHeader = new Map(out.map((m) => [m.source, m.standard]));
    out = out.map((m) => {
      if (m.standard !== rule.from || (rule.header && !rule.header.test(compact(m.source)))) return m;
      const holders = datasets.filter((d) => d.headers.includes(m.source));
      const blocked = holders.some((d) =>
        d.headers.some((h) => {
          const standard = byHeader.get(h);
          return h !== m.source && (standard === rule.to || (!!standard && !!rule.unless?.includes(standard)));
        }),
      );
      return blocked ? m : { ...m, standard: rule.to, confidence: 0.8, method: "synonym" as const };
    });
  }
  return out;
}

export type BuildConflict = {
  column: string;
  table: string;
  row: number;
  kept: { source: string; value: string };
  others: { source: string; value: string }[];
};

export type BuildResult = {
  headers: string[];
  rows: Row[];
  /** Every source header and the column it ended up in. */
  renames: { source: string; column: string }[];
  /** Rows where two source columns for the same field disagreed. */
  conflicts: BuildConflict[];
  conflictTotal: number;
  /** Columns holding the values that lost a conflict, so nothing is overwritten. */
  otherColumns: Record<string, string>;
};

const loose = (v: string) => {
  const t = v.trim().toLowerCase().replace(/\s+/g, " ");
  const n = t.replace(/^[^\d-]+|[^\d]+$/g, "").replace(/,/g, "");
  return /^-?\d+(\.\d+)?$/.test(n) ? String(Number(n)) : t;
};

/**
 * Applies mappings and merges every dataset into one table. Column names come
 * out as unique snake_case that is not a reserved SQL word, and every source
 * column for the same field lands in ONE column. When one row holds two
 * different values for it, the first is kept and the others go to `<name>_other`.
 */
export function standardizeAndMerge(
  datasets: Dataset[],
  mappings: Record<string, HeaderMapping>,
  options: { dropUnmapped: boolean; dedupe: boolean },
): BuildResult {
  const names = new Map<string, string>();
  const columnFor = (source: string): string | null => {
    const target = mappings[source]?.standard ?? (options.dropUnmapped ? null : source);
    if (!target) return null;
    const hit = names.get(target);
    if (hit) return hit;
    let name = toSnakeCase(target) || `column_${names.size + 1}`;
    if (isReserved(name)) name = `${name}_value`;
    names.set(target, name);
    return name;
  };

  const headers: string[] = [];
  const renames: BuildResult["renames"] = [];
  const seenSources = new Set<string>();
  for (const ds of datasets) {
    for (const h of ds.headers) {
      const column = columnFor(h);
      if (!column) continue;
      if (!headers.includes(column)) headers.push(column);
      if (!seenSources.has(h)) {
        seenSources.add(h);
        renames.push({ source: h, column });
      }
    }
  }

  const conflicts: BuildConflict[] = [];
  const otherColumns: Record<string, string> = {};
  let conflictTotal = 0;
  const rows: Row[] = [];
  for (const ds of datasets) {
    const plan = ds.headers.map((h) => [h, columnFor(h)] as const);
    ds.rows.forEach((row, i) => {
      const out: Row = {};
      const from: Record<string, string> = {};
      for (const [h, column] of plan) {
        if (!column) continue;
        const value = (row[h] ?? "").toString().trim();
        const held = out[column];
        if (!held) {
          out[column] = value;
          if (value) from[column] = h;
          continue;
        }
        if (!value || loose(value) === loose(held)) continue;
        let other = otherColumns[column];
        if (!other) {
          other = `${column}_other`;
          for (let n = 2; headers.includes(other); n++) other = `${column}_other_${n}`;
          otherColumns[column] = other;
          headers.splice(headers.indexOf(column) + 1, 0, other);
        }
        out[other] = out[other] ? `${out[other]} | ${value}` : value;
        conflictTotal++;
        const last = conflicts[conflicts.length - 1];
        if (last && last.column === column && last.table === ds.label && last.row === i + 1) {
          last.others.push({ source: h, value });
        } else if (conflicts.length < 200) {
          conflicts.push({
            column,
            table: ds.label,
            row: i + 1,
            kept: { source: from[column] ?? column, value: held },
            others: [{ source: h, value }],
          });
        }
      }
      rows.push(out);
    });
  }
  for (const row of rows) for (const h of headers) if (row[h] === undefined) row[h] = "";

  if (!options.dedupe) return { headers, rows, renames, conflicts, conflictTotal, otherColumns };
  const seen = new Set<string>();
  const unique = rows.filter((row) => {
    const print = headers.map((h) => row[h]).join("\u0001");
    if (seen.has(print)) return false;
    seen.add(print);
    return true;
  });
  return { headers, rows: unique, renames, conflicts, conflictTotal, otherColumns };
}


/** Parses a .sql dump / statement text into tables. Text is never sent anywhere. */
export function parseSqlDump(sql: string): Dataset[] {
  const clean = sql
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/^\s*--.*$/gm, " ");

  const createColumns = new Map<string, string[]>();
  const createRe = /create\s+table\s+(?:if\s+not\s+exists\s+)?([`"[\]\w.]+)\s*\(([\s\S]*?)\)\s*(?:engine|default|;)/gi;
  let cm: RegExpExecArray | null;
  while ((cm = createRe.exec(clean))) {
    const table = stripIdent(cm[1] ?? "");
    const cols: string[] = [];
    for (const line of splitTopLevel(cm[2] ?? "")) {
      const t = line.trim();
      if (!t || /^(primary|unique|key|constraint|foreign|index)\b/i.test(t)) continue;
      const name = t.match(/^([`"[]?[\w ]+[`"\]]?)/);
      if (name?.[1]) cols.push(stripIdent(name[1]));
    }
    if (cols.length) createColumns.set(table.toLowerCase(), cols);
  }

  const datasets = new Map<string, Dataset>();
  const insertRe =
    /insert\s+(?:ignore\s+|or\s+\w+\s+)?into\s+([`"[\]\w.]+)\s*(\(([^)]*)\))?\s*values\s*([\s\S]*?);/gi;
  let im: RegExpExecArray | null;
  while ((im = insertRe.exec(clean))) {
    const table = stripIdent(im[1] ?? "");
    const declared = im[3]
      ? im[3].split(",").map((c) => stripIdent(c.trim())).filter(Boolean)
      : createColumns.get(table.toLowerCase()) ?? [];
    const tuples = parseTuples(im[4] ?? "");
    if (!tuples.length) continue;
    const first = tuples[0] ?? [];
    const headers =
      declared.length >= first.length
        ? declared
        : first.map((_, i) => declared[i] ?? `column_${i + 1}`);

    const existing = datasets.get(table) ?? {
      id: `sql-${table}-${Math.random().toString(36).slice(2, 8)}`,
      origin: "sql" as const,
      label: table,
      headers,
      rows: [] as Row[],
    };
    for (const tuple of tuples) {
      const row: Row = {};
      headers.forEach((h, i) => (row[h] = tuple[i] ?? ""));
      existing.rows.push(row);
    }
    datasets.set(table, existing);
  }

  return [...datasets.values()];
}

const stripIdent = (raw: string) =>
  raw.trim().replace(/^[`"[]/, "").replace(/[`"\]]$/, "").split(".").pop()!.trim();

function splitTopLevel(input: string) {
  const parts: string[] = [];
  let depth = 0;
  let current = "";
  for (const ch of input) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) {
      parts.push(current);
      current = "";
      continue;
    }
    current += ch;
  }
  if (current.trim()) parts.push(current);
  return parts;
}

function parseTuples(input: string): string[][] {
  const tuples: string[][] = [];
  let i = 0;
  while (i < input.length) {
    if (input[i] !== "(") {
      i++;
      continue;
    }
    i++;
    const values: string[] = [];
    let current = "";
    let quote: string | null = null;
    while (i < input.length) {
      const ch = input[i];
      if (quote) {
        if (ch === "\\" && quote === "'") {
          current += input[i + 1] ?? "";
          i += 2;
          continue;
        }
        if (ch === quote) {
          if (input[i + 1] === quote) {
            current += quote;
            i += 2;
            continue;
          }
          quote = null;
          i++;
          continue;
        }
        current += ch;
        i++;
        continue;
      }
      if (ch === "'" || ch === '"') {
        quote = ch;
        i++;
        continue;
      }
      if (ch === ",") {
        values.push(finishValue(current));
        current = "";
        i++;
        continue;
      }
      if (ch === ")") {
        values.push(finishValue(current));
        i++;
        break;
      }
      current += ch;
      i++;
    }
    if (values.length) tuples.push(values);
  }
  return tuples;
}

const finishValue = (raw: string) => {
  const t = raw.trim();
  if (/^null$/i.test(t)) return "";
  return t;
};
