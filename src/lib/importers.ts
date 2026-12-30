// Pure in-memory parsers for JSON and pasted tables. Uses only the browser's
// built-in JSON.parse and a small hand-written delimited-text reader.
// Nothing here stores data or talks to the network.
import type { Dataset, Row } from "./standardizer";

const isPlain = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const cell = (v: unknown): string => {
  if (v === null || v === undefined) return "";
  if (typeof v === "string") return v.trim();
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  return JSON.stringify(v);
};

function flatten(obj: Record<string, unknown>, prefix: string, out: Row) {
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (isPlain(v)) flatten(v, key, out);
    else if (Array.isArray(v)) {
      const plain = v.every((x) => !isPlain(x) && !Array.isArray(x));
      out[key] = plain ? v.map(cell).join("; ") : JSON.stringify(v);
    } else out[key] = cell(v);
  }
}

const JSON_SHAPES =
  "Expected a list of records, an object holding lists of records, or one record per line.";

function toDataset(records: unknown[], label: string): Dataset {
  if (!records.length) throw new Error(`"${label}" has no records in it.`);
  const rows: Row[] = [];
  const headers: string[] = [];
  const seen = new Set<string>();
  for (const record of records) {
    if (!isPlain(record)) {
      throw new Error(`"${label}" mixes records with plain values. ${JSON_SHAPES}`);
    }
    const row: Row = {};
    flatten(record, "", row);
    for (const h of Object.keys(row)) {
      if (h.trim() !== "" && !seen.has(h)) {
        seen.add(h);
        headers.push(h);
      }
    }
    rows.push(row);
  }
  if (!headers.length) throw new Error(`"${label}" has records but no named fields.`);
  for (const row of rows) for (const h of headers) if (row[h] === undefined) row[h] = "";
  return {
    id: `json-${Math.random().toString(36).slice(2, 10)}`,
    origin: "spreadsheet",
    label,
    headers,
    rows,
  };
}

/** Reads .json, .jsonl and .ndjson text. Throws an Error with a user-friendly message. */
export function parseJsonText(text: string, fileName: string): Dataset[] {
  const trimmed = text.replace(/^\uFEFF/, "").trim();
  if (!trimmed) throw new Error("That file is empty.");
  const lineDelimited = /\.(jsonl|ndjson)$/i.test(fileName);

  let whole: unknown;
  let parsed = false;
  try {
    whole = JSON.parse(trimmed);
    parsed = true;
  } catch {
    parsed = false;
  }

  if (!parsed) {
    const lines = trimmed
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const records: unknown[] = [];
    for (const [i, line] of lines.entries()) {
      try {
        records.push(JSON.parse(line));
      } catch {
        throw new Error(
          lineDelimited
            ? `Line ${i + 1} isn't valid JSON. Each line should hold one record.`
            : `That file isn't valid JSON. ${JSON_SHAPES}`,
        );
      }
    }
    return [toDataset(records, fileName)];
  }

  if (Array.isArray(whole)) return [toDataset(whole, fileName)];
  if (isPlain(whole)) {
    const out: Dataset[] = [];
    for (const [key, value] of Object.entries(whole)) {
      if (Array.isArray(value) && value.length > 0 && value.every(isPlain)) {
        out.push(toDataset(value, `${fileName} · ${key}`));
      }
    }
    if (out.length) return out;
    if (lineDelimited) return [toDataset([whole], fileName)];
    throw new Error(`No lists of records found in that file. ${JSON_SHAPES}`);
  }
  throw new Error(`That file holds a single value, not records. ${JSON_SHAPES}`);
}

export type DelimitedTable = {
  delimiter: string;
  delimiterName: string;
  headers: string[];
  rows: Row[];
};

const DELIMITERS: [string, string][] = [
  ["\t", "tab-separated"],
  [",", "comma-separated"],
  [";", "semicolon-separated"],
  ["|", "pipe-separated"],
];

/**
 * Tabs win when present (Excel / Sheets copy); otherwise the most frequent of , ; |
 * in the first lines (more than one line, because a title row may sit above the headers).
 */
export function detectDelimiter(text: string): string {
  const counts = new Map<string, number>();
  let quoted = false;
  let lines = 0;
  for (const ch of text) {
    if (ch === '"') quoted = !quoted;
    else if (!quoted && ch === "\n") {
      if (++lines >= 10) break;
    } else if (!quoted) counts.set(ch, (counts.get(ch) ?? 0) + 1);
  }
  if (counts.get("\t")) return "\t";
  let best = ",";
  let bestCount = 0;
  for (const [d] of DELIMITERS) {
    const n = counts.get(d) ?? 0;
    if (n > bestCount) {
      best = d;
      bestCount = n;
    }
  }
  return best;
}

export function splitRows(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let current = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i] ?? "";
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          current += '"';
          i++;
        } else quoted = false;
      } else current += ch;
      continue;
    }
    if (ch === '"' && current === "") {
      quoted = true;
      continue;
    }
    if (ch === delimiter) {
      row.push(current);
      current = "";
      continue;
    }
    if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(current);
      current = "";
      rows.push(row);
      row = [];
      continue;
    }
    current += ch;
  }
  if (current !== "" || row.length) {
    row.push(current);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

/** Parses pasted cells or CSV text. First row is the header row. Returns null when there is nothing to read. */
export function parseDelimited(text: string): DelimitedTable | null {
  const body = text.replace(/^\uFEFF/, "");
  if (!body.trim()) return null;
  const delimiter = detectDelimiter(body);
  const [head, ...rest] = splitRows(body, delimiter);
  if (!head) return null;

  const headers: string[] = [];
  head.forEach((raw, i) => {
    const base = raw.trim() || `column_${i + 1}`;
    let name = base;
    for (let n = 2; headers.includes(name); n++) name = `${base}_${n}`;
    headers.push(name);
  });

  const rows = rest.map((cells) => {
    const row: Row = {};
    headers.forEach((h, i) => (row[h] = (cells[i] ?? "").trim()));
    return row;
  });
  const delimiterName = DELIMITERS.find(([d]) => d === delimiter)?.[1] ?? "comma-separated";
  return { delimiter, delimiterName, headers, rows };
}
