// Reads spreadsheet files into plain tables, in memory only. Nothing here
// stores data or talks to the network.
import * as XLSX from "xlsx";
import { detectDelimiter, splitRows } from "./importers";
import type { Dataset, Row } from "./standardizer";

export type Merge = { r1: number; c1: number; r2: number; c2: number };
export type GridTable = { headers: string[]; rows: Row[]; notes: string[] };

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/**
 * Turns a raw grid of cells into a table: skips title rows above the headers,
 * fills merged cells, drops empty rows and columns, and makes repeated headers unique.
 * Returns null when the grid holds no header row.
 */
export function gridToTable(input: string[][], merges: Merge[] = []): GridTable | null {
  const grid = input.map((r) => r.map((c) => (c ?? "").replace(/\s+/g, " ").trim()));
  const filled = grid.map((r) => r.filter(Boolean).length);
  const widest = Math.max(0, ...filled.slice(0, 200));
  if (!widest) return null;
  const need = widest === 1 ? 1 : Math.max(2, Math.ceil(widest / 2));
  const headerAt = filled.findIndex((n) => n >= need);
  if (headerAt < 0) return null;
  const notes: string[] = [];
  const skipped = filled.slice(0, headerAt).filter((n) => n > 0).length;
  if (skipped) notes.push(`skipped ${plural(skipped, "title row")} above the headers`);

  let filledCells = 0;
  for (const m of merges) {
    if (m.r1 < headerAt) continue;
    const value = grid[m.r1]?.[m.c1] ?? "";
    if (!value) continue;
    for (let r = m.r1; r <= m.r2; r++) {
      const row = grid[r];
      if (!row) continue;
      for (let c = m.c1; c <= m.c2; c++) {
        if ((r !== m.r1 || c !== m.c1) && !row[c]) {
          row[c] = value;
          filledCells++;
        }
      }
    }
  }
  if (filledCells) notes.push(`filled ${plural(filledCells, "merged cell")}`);

  const head = grid[headerAt] ?? [];
  const body = grid.slice(headerAt + 1);
  const width = Math.max(head.length, ...body.map((r) => r.length));
  const columns: { index: number; name: string }[] = [];
  const used = new Set<string>();
  let emptyColumns = 0;
  let unnamed = 0;
  const repeated: string[] = [];
  for (let c = 0; c < width; c++) {
    const title = head[c] ?? "";
    if (!title && !body.some((r) => r[c])) {
      emptyColumns++;
      continue;
    }
    if (!title) unnamed++;
    const base = title || `column_${c + 1}`;
    let name = base;
    for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base}_${n}`;
    if (name !== base) repeated.push(base);
    used.add(name.toLowerCase());
    columns.push({ index: c, name });
  }
  if (emptyColumns) notes.push(`dropped ${plural(emptyColumns, "empty column")}`);
  if (unnamed) notes.push(`named ${plural(unnamed, "column")} that had no header`);
  if (repeated.length) notes.push(`repeated header${repeated.length === 1 ? "" : "s"} numbered: ${[...new Set(repeated)].join(", ")}`);

  const rows: Row[] = [];
  let emptyRows = 0;
  for (const cells of body) {
    if (!cells.some(Boolean)) {
      emptyRows++;
      continue;
    }
    const row: Row = {};
    for (const col of columns) row[col.name] = cells[col.index] ?? "";
    rows.push(row);
  }
  // Rows after the last used one are not worth a note.
  if (emptyRows && rows.length) notes.push(`removed ${plural(emptyRows, "empty row")}`);
  return { headers: columns.map((c) => c.name), rows, notes };
}

const pad = (n: number) => String(n).padStart(2, "0");

type Counters = { formulas: number; blankFormulas: number; dates: number };

/** One cell as text: real values rather than how Excel happened to display them. */
function cellText(cell: XLSX.CellObject | undefined, seen: Counters): string {
  if (!cell) return "";
  if (cell.f) {
    seen.formulas++;
    if (cell.v === undefined || cell.v === null) {
      seen.blankFormulas++;
      return "";
    }
  }
  if (cell.v === undefined || cell.v === null) return "";
  if (cell.t === "n" && typeof cell.v === "number") {
    const format = typeof cell.z === "string" ? cell.z : "";
    if (format && XLSX.SSF.is_date(format)) {
      const d = XLSX.SSF.parse_date_code(cell.v) as
        | { y: number; m: number; d: number; H: number; M: number; S: number }
        | null;
      if (d && cell.v >= 1) {
        seen.dates++;
        const day = `${d.y}-${pad(d.m)}-${pad(d.d)}`;
        return d.H || d.M || d.S ? `${day} ${pad(d.H)}:${pad(d.M)}:${pad(d.S)}` : day;
      }
      return cell.w ?? String(cell.v);
    }
    // "00000"-style formats are how ZIP codes and padded IDs keep their leading zeros.
    if (/^0{2,}$/.test(format) && cell.w) return cell.w;
    return Number.isInteger(cell.v) ? String(cell.v) : String(Number(cell.v.toPrecision(15)));
  }
  if (cell.t === "b") return cell.v ? "TRUE" : "FALSE";
  if (cell.t === "e") return cell.w ?? "#ERROR";
  if (cell.v instanceof Date) return cell.v.toISOString().slice(0, 10);
  return String(cell.v);
}

const id = (prefix: string) => `${prefix}-${Math.random().toString(36).slice(2, 10)}`;

function dataset(label: string, table: GridTable, extra: string[] = []): Dataset {
  const notes = [...table.notes, ...extra];
  return {
    id: id("xl"),
    origin: "spreadsheet",
    label,
    headers: table.headers,
    rows: table.rows,
    ...(notes.length ? { notes } : {}),
  };
}

/** Reads every sheet of an .xlsx / .xls workbook. */
export function readWorkbook(data: ArrayBuffer | Uint8Array, fileName: string): Dataset[] {
  const book = XLSX.read(data, { type: "array", cellNF: true, cellDates: false });
  const out: Dataset[] = [];
  for (const name of book.SheetNames) {
    const sheet = book.Sheets[name];
    const ref = sheet?.["!ref"];
    if (!sheet || !ref) continue;
    const range = XLSX.utils.decode_range(ref);
    const seen: Counters = { formulas: 0, blankFormulas: 0, dates: 0 };
    const grid: string[][] = [];
    for (let r = range.s.r; r <= range.e.r; r++) {
      const row: string[] = [];
      for (let c = range.s.c; c <= range.e.c; c++) {
        row.push(cellText(sheet[XLSX.utils.encode_cell({ r, c })] as XLSX.CellObject | undefined, seen));
      }
      grid.push(row);
    }
    const merges: Merge[] = (sheet["!merges"] ?? []).map((m) => ({
      r1: m.s.r - range.s.r,
      c1: m.s.c - range.s.c,
      r2: m.e.r - range.s.r,
      c2: m.e.c - range.s.c,
    }));
    const table = gridToTable(grid, merges);
    if (!table || !table.rows.length) continue;
    const extra: string[] = [];
    if (seen.dates) extra.push(`read ${plural(seen.dates, "Excel date")} as YYYY-MM-DD`);
    if (seen.formulas) extra.push(`used the saved result of ${plural(seen.formulas - seen.blankFormulas, "formula")}`);
    if (seen.blankFormulas) extra.push(`${plural(seen.blankFormulas, "formula")} had no saved result and were left blank`);
    out.push(dataset(book.SheetNames.length > 1 ? `${fileName} · ${name}` : fileName, table, extra));
  }
  return out;
}

/** Reads .csv / .tsv / .txt text exactly as written: no date or number re-formatting. */
export function readTextTable(text: string, fileName: string): Dataset[] {
  const body = text.replace(/^\uFEFF/, "");
  if (!body.trim()) return [];
  const delimiter = /\.tsv$/i.test(fileName) ? "\t" : detectDelimiter(body);
  const table = gridToTable(splitRows(body, delimiter));
  return table && table.rows.length ? [dataset(fileName, table)] : [];
}

/** Decodes a text file as UTF-8, falling back to Windows-1252 for older exports. */
export function decodeText(data: ArrayBuffer | Uint8Array): string {
  const utf8 = new TextDecoder("utf-8").decode(data);
  if (!utf8.includes("\uFFFD")) return utf8;
  try {
    return new TextDecoder("windows-1252").decode(data);
  } catch {
    return utf8;
  }
}

/** Any spreadsheet-like file to datasets, by file name. */
export function readSpreadsheetFile(data: ArrayBuffer, fileName: string): Dataset[] {
  return /\.(csv|tsv|txt)$/i.test(fileName)
    ? readTextTable(decodeText(data), fileName)
    : readWorkbook(data, fileName);
}
