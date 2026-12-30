// SQL readiness checks and .sql / CSV text generation. Pure functions, in memory only.
import { fitsType, type ColumnType, type Table } from "./cleaning";

export type Dialect = "postgresql" | "mysql" | "sqlite";
export const DIALECT_LABELS: Record<Dialect, string> = {
  postgresql: "PostgreSQL",
  mysql: "MySQL",
  sqlite: "SQLite",
};

const RESERVED = new Set(
  `abort action add all alter analyse analyze and any array as asc authorization before begin between binary both by
call cascade case cast change character check collate column commit condition constraint continue convert create cross
cube current_date current_time current_timestamp current_user cursor database databases decimal default deferrable
delete desc describe distinct div do double drop dual each else end except exists exit explain false fetch float for
foreign freeze from full function grant group having if ilike in index inner insert int integer intersect interval into
is isnull iterate join key keys kill lag lateral lead leading leave left like limit lock long match natural not notnull
null numeric of offset on only option or order outer over overlaps placing primary procedure range rank read real
references release rename replace require returning right row rows schema select session_user set show signal similar
some sql symmetric table then to trailing transaction trigger true union unique update usage use user using values
varchar variadic verbose view when where window with write`.split(/\s+/),
);

export const isReserved = (name: string) => RESERVED.has(name.toLowerCase());

export function toSnakeCase(name: string): string {
  const s = name
    .trim()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  if (!s) return "";
  return /^\d/.test(s) ? `c_${s}` : s;
}

/** snake_case, no reserved words, no repeats. Returned in the same order as the input. */
export function fixColumnNames(headers: string[]): string[] {
  const used = new Set<string>();
  return headers.map((h, i) => {
    let base = toSnakeCase(h) || `column_${i + 1}`;
    if (isReserved(base)) base = `${base}_value`;
    let name = base;
    for (let n = 2; used.has(name); n++) name = `${base}_${n}`;
    used.add(name);
    return name;
  });
}

export type Check = { id: "names" | "types" | "key" | "unparsed"; label: string; pass: boolean; detail: string };

const list = (items: string[], max = 4) =>
  items.slice(0, max).join(", ") + (items.length > max ? ` and ${items.length - max} more` : "");

/** Per column, how many values do not fit the column's type. */
export function columnProblems(table: Table, types: Record<string, ColumnType>) {
  const badType: Record<string, number> = {};
  for (const h of table.headers) {
    const type = types[h] ?? "text";
    if (type === "text" || type === "id") continue;
    let bad = 0;
    for (const r of table.rows) if (!fitsType(type, r[h] ?? "")) bad++;
    if (bad) badType[h] = bad;
  }
  return { badType };
}

export function keyProblems(table: Table, keyColumn: string | null) {
  if (!keyColumn || !table.headers.includes(keyColumn)) return null;
  const seen = new Set<string>();
  let blank = 0;
  let repeated = 0;
  for (const r of table.rows) {
    const v = r[keyColumn] ?? "";
    if (!v) blank++;
    else if (seen.has(v)) repeated++;
    else seen.add(v);
  }
  return { blank, repeated };
}

export function checkReadiness(
  table: Table,
  types: Record<string, ColumnType>,
  keyColumn: string | null,
): Check[] {
  const { headers } = table;
  const lower = headers.map((h) => h.toLowerCase());
  const notSnake = headers.filter((h) => !/^[a-z][a-z0-9_]*$/.test(h));
  const reserved = headers.filter(isReserved);
  const repeated = headers.filter((h, i) => lower.indexOf(h.toLowerCase()) !== i);
  const nameIssues = [
    notSnake.length ? `not snake_case: ${list(notSnake)}` : "",
    reserved.length ? `reserved words: ${list(reserved)}` : "",
    repeated.length ? `repeated: ${list(repeated)}` : "",
  ].filter(Boolean);

  const { badType } = columnProblems(table, types);
  const badColumns = Object.keys(badType);
  const badCells = Object.values(badType).reduce((a, b) => a + b, 0);
  const key = keyProblems(table, keyColumn);

  return [
    {
      id: "names",
      label: "Column names are unique snake_case, with no reserved words",
      pass: nameIssues.length === 0,
      detail: nameIssues.length ? nameIssues.join(" · ") : `${headers.length} columns`,
    },
    {
      id: "types",
      label: "One type per column",
      pass: badColumns.length === 0,
      detail: badColumns.length
        ? `mixed values in: ${list(badColumns.map((c) => `${c} (${types[c] ?? "text"})`))}`
        : "every value fits its column type",
    },
    {
      id: "key",
      label: "Key column is unique and never blank",
      pass: !!key && key.blank === 0 && key.repeated === 0,
      detail: !key
        ? "no key column chosen"
        : key.blank || key.repeated
          ? `${keyColumn}: ${key.repeated} repeated, ${key.blank} blank`
          : `${keyColumn} can be the primary key`,
    },
    {
      id: "unparsed",
      label: "No unparsed values",
      pass: badCells === 0,
      detail:
        badCells === 0
          ? "nothing flagged"
          : `${badCells} value${badCells === 1 ? "" : "s"} could not be read as a number, date or yes/no (kept unchanged)`,
    },
  ];
}

const quoteIdent = (name: string, dialect: Dialect) =>
  dialect === "mysql" ? `\`${name.replace(/`/g, "``")}\`` : `"${name.replace(/"/g, '""')}"`;

const quoteText = (value: string, dialect: Dialect) => {
  let v = value.replace(/\u0000/g, "").replace(/'/g, "''");
  if (dialect === "mysql") v = v.replace(/\\/g, "\\\\");
  return `'${v}'`;
};

export type SqlOptions = { dialect: Dialect; tableName: string; keyColumn: string | null };

export function generateSql(table: Table, types: Record<string, ColumnType>, options: SqlOptions): string {
  const { dialect } = options;
  const tableName = toSnakeCase(options.tableName) || "standardized_data";
  const { badType } = columnProblems(table, types);
  const key = keyProblems(table, options.keyColumn);
  const primary = key && key.blank === 0 && key.repeated === 0 ? options.keyColumn : null;
  const notes: string[] = [];

  const columns = table.headers.map((h) => {
    const wanted = types[h] ?? "text";
    const type: ColumnType = badType[h] ? "text" : wanted;
    if (badType[h]) notes.push(`${h}: ${badType[h]} value(s) do not fit ${wanted}, so the column is stored as text.`);
    let sql: string;
    if (type === "integer") sql = dialect === "sqlite" ? "INTEGER" : "BIGINT";
    else if (type === "decimal") {
      let whole = 1;
      let scale = 0;
      for (const r of table.rows) {
        const [a = "", b = ""] = (r[h] ?? "").replace("-", "").split(".");
        whole = Math.max(whole, a.length);
        scale = Math.max(scale, b.length);
      }
      sql = dialect === "sqlite" ? "REAL" : dialect === "mysql" ? `DECIMAL(${Math.min(65, whole + scale)},${Math.min(30, scale)})` : `NUMERIC(${whole + scale},${scale})`;
    } else if (type === "date") sql = dialect === "sqlite" ? "TEXT" : "DATE";
    else if (type === "boolean") sql = dialect === "sqlite" ? "INTEGER" : "BOOLEAN";
    else sql = dialect === "mysql" && h === primary ? "VARCHAR(255)" : "TEXT";
    return { name: h, numeric: type === "integer" || type === "decimal", boolean: type === "boolean", sql };
  });

  if (options.keyColumn && !primary) {
    notes.push(`${options.keyColumn} has repeated or blank values, so no PRIMARY KEY was added.`);
  }

  const defs = columns.map(
    (c) => `  ${quoteIdent(c.name, dialect)} ${c.sql}${c.name === primary ? " PRIMARY KEY" : ""}`,
  );
  if (primary && dialect === "sqlite") {
    // SQLite allows NULL in a non-integer primary key unless told otherwise.
    const i = columns.findIndex((c) => c.name === primary);
    const c = columns[i];
    if (c) defs[i] = `  ${quoteIdent(c.name, dialect)} ${c.sql} NOT NULL PRIMARY KEY`;
  }

  const out: string[] = [
    `-- Generated in the browser by Excel & SQL Data Standardizer for ${DIALECT_LABELS[dialect]}.`,
    `-- ${table.rows.length} rows, ${columns.length} columns. Blank cells are NULL.`,
    ...notes.map((n) => `-- Note: ${n}`),
    "",
    `CREATE TABLE ${quoteIdent(tableName, dialect)} (`,
    defs.join(",\n"),
    ");",
    "",
  ];

  const head = `INSERT INTO ${quoteIdent(tableName, dialect)} (${columns.map((c) => quoteIdent(c.name, dialect)).join(", ")}) VALUES`;
  const tuple = (row: Record<string, string>) =>
    `(${columns
      .map((c) => {
        const v = row[c.name] ?? "";
        if (v === "") return "NULL";
        if (c.boolean) return dialect === "sqlite" ? (v === "true" ? "1" : "0") : v.toUpperCase();
        return c.numeric ? v : quoteText(v, dialect);
      })
      .join(", ")})`;

  if (table.rows.length) out.push("BEGIN;");
  for (let i = 0; i < table.rows.length; i += 250) {
    out.push(head, table.rows.slice(i, i + 250).map((r) => `  ${tuple(r)}`).join(",\n") + ";");
  }
  if (table.rows.length) out.push("COMMIT;");
  return out.join("\n") + "\n";
}

export function toCsv(table: Table): string {
  const cell = (v: string) => (/[",\r\n]/.test(v) || v !== v.trim() ? `"${v.replace(/"/g, '""')}"` : v);
  const lines = [table.headers.map(cell).join(",")];
  for (const r of table.rows) lines.push(table.headers.map((h) => cell(r[h] ?? "")).join(","));
  return lines.join("\r\n") + "\r\n";
}
