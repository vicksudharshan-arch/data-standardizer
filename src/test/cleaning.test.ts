import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_RULES,
  blankUnfit,
  cleanTable,
  detectType,
  findMergeConflicts,
  mergeColumns,
  suggestKeyColumn,
  suggestMerges,
  type CleanConfig,
  type ColumnType,
  type Table,
} from "../lib/cleaning";
import { parseDelimited } from "../lib/importers";
import { checkReadiness, fixColumnNames, generateSql, toCsv } from "../lib/sql-export";
import {
  DEFAULT_KEYWORDS,
  applyContext,
  buildMappings,
  matchHeader,
  parseSqlDump,
  standardizeAndMerge,
  type Dataset,
} from "../lib/standardizer";
import { SHOP_CSV, STOCK_SQL, WAREHOUSE_CSV } from "./fixtures/products";

const typesOf = (t: Table): Record<string, ColumnType> =>
  Object.fromEntries(t.headers.map((h) => [h, detectType(h, t.rows.map((r) => r[h] ?? ""))]));

const KEEP_ROWS = { ...DEFAULT_RULES, exactDuplicates: false };

const config = (t: Table, extra: Partial<CleanConfig> = {}): CleanConfig => ({
  rules: DEFAULT_RULES,
  types: typesOf(t),
  dateOrders: {},
  keyColumn: null,
  keyStrategy: "report",
  ...extra,
});

const one = (header: string, values: string[]): Table => ({
  headers: [header],
  rows: values.map((v) => ({ [header]: v })),
});

const column = (t: Table, h: string) => t.rows.map((r) => r[h]);

function buildProducts() {
  const csv = (text: string, label: string): Dataset => {
    const parsed = parseDelimited(text);
    if (!parsed) throw new Error(`${label} did not parse`);
    const { headers, rows } = parsed;
    return { id: label, origin: "spreadsheet", label, headers, rows };
  };
  const datasets = [csv(WAREHOUSE_CSV, "warehouse"), csv(SHOP_CSV, "shop"), ...parseSqlDump(STOCK_SQL)];
  const headers = [...new Set(datasets.flatMap((d) => d.headers))];
  const mappings = Object.fromEntries(
    applyContext(buildMappings(headers, DEFAULT_KEYWORDS), datasets, DEFAULT_KEYWORDS).map((m) => [m.source, m]),
  );
  return standardizeAndMerge(datasets, mappings, { dropUnmapped: false, dedupe: false });
}

describe("built-in synonyms", () => {
  it.each([
    ["Item Code", "sku"],
    ["SKU", "sku"],
    ["Product Description", "product_name"],
    ["Product Name", "product_name"],
    ["Department", "category"],
    ["product_type", "category"],
    ["RRP", "price"],
    ["Price", "price"],
    ["PRODUCT_ID", "sku"],
    ["Variant SKU", "sku"],
    ["Item Name", "product_name"],
    ["Title", "product_name"],
    ["Dept", "category"],
    ["Category Name", "category"],
    ["Product Type", "category"],
    ["Unit Cost", "price"],
    ["Unit Price", "price"],
    ["Variant Price", "price"],
  ])("%s maps to %s", (header, standard) => {
    expect(matchHeader(header, DEFAULT_KEYWORDS).standard).toBe(standard);
  });
});

describe("merging columns", () => {
  const t: Table = {
    headers: ["id", "name", "sku"],
    rows: [
      { id: "A1", name: "x", sku: "" },
      { id: "", name: "y", sku: "B2" },
      { id: "C3", name: "z", sku: "C9" },
    ],
  };

  it("folds columns into one name and keeps the left-most value on conflict", () => {
    const merged = mergeColumns(t, ["id", "sku"], "sku");
    expect(merged.headers).toEqual(["sku", "name"]);
    expect(column(merged, "sku")).toEqual(["A1", "B2", "C3"]);
  });

  it("shows the rows whose values disagree", () => {
    expect(findMergeConflicts(t, ["id", "sku"])).toEqual({
      total: 1,
      rows: [{ row: 3, values: { id: "C3", sku: "C9" } }],
    });
  });

  it("renames a single column", () => {
    expect(mergeColumns(t, ["name"], "product_name").headers).toEqual(["id", "product_name", "sku"]);
  });
});

describe("numbers", () => {
  it("strips currency symbols, codes and thousands separators", () => {
    const t = one("price", ["$14.00", "USD 32.5", "$1,200.00", "7"]);
    expect(column(cleanTable(t, config(t)).table, "price")).toEqual(["14.00", "32.50", "1200.00", "7.00"]);
  });

  it("warns and converts nothing when more than one currency appears", () => {
    const t = one("price", ["$14.00", "€9.50", "12"]);
    const out = cleanTable(t, config(t));
    expect(column(out.table, "price")).toEqual(["$14.00", "€9.50", "12"]);
    expect(out.warnings.join(" ")).toMatch(/more than one currency/);
    expect(out.counts.numbers).toBe(0);
  });

  it("keeps blanks blank, never 0, and flags what it cannot read", () => {
    const t = one("price", ["$5.00", "", "twelve", "N/A"]);
    const out = cleanTable(t, config(t, { types: { price: "decimal" }, rules: KEEP_ROWS }));
    expect(column(out.table, "price")).toEqual(["5.00", "", "twelve", ""]);
    expect(out.unparsed).toEqual([{ column: "price", value: "twelve", reason: "not a number", count: 1 }]);
  });
});

describe("dates", () => {
  it("detects day-first order from the column and writes ISO dates", () => {
    const t = one("added", ["26/03/2026", "03/04/2026", "May 29 2026", "2026-06-01", "June 3, 2026"]);
    const out = cleanTable(t, config(t));
    expect(out.dateFindings["added"]).toBe("dmy");
    expect(column(out.table, "added")).toEqual(["2026-03-26", "2026-04-03", "2026-05-29", "2026-06-01", "2026-06-03"]);
  });

  it("detects month-first order", () => {
    const t = one("added", ["03/26/2026", "04/03/2026"]);
    expect(column(cleanTable(t, config(t)).table, "added")).toEqual(["2026-03-26", "2026-04-03"]);
  });

  it("never guesses an ambiguous order: it asks and leaves the values alone", () => {
    const t = one("added", ["03/04/2026", "05/06/2026", "2026-01-09"]);
    const asked = cleanTable(t, config(t));
    expect(asked.needsDateOrder).toEqual(["added"]);
    expect(column(asked.table, "added")).toEqual(["03/04/2026", "05/06/2026", "2026-01-09"]);
    expect(asked.unparsedCells).toBe(2);

    const answered = cleanTable(t, config(t, { dateOrders: { added: "mdy" } }));
    expect(answered.needsDateOrder).toEqual([]);
    expect(column(answered.table, "added")).toEqual(["2026-03-04", "2026-05-06", "2026-01-09"]);
  });

  it("flags impossible dates instead of dropping them", () => {
    const t = one("added", ["31/02/2026", "26/03/2026", "25/03/2026", "sometime"]);
    const out = cleanTable(t, config(t, { types: { added: "date" } }));
    expect(column(out.table, "added")).toEqual(["31/02/2026", "2026-03-26", "2026-03-25", "sometime"]);
    expect(out.table.rows).toHaveLength(4);
    expect(out.unparsedCells).toBe(2);
  });
});

describe("IDs and text casing", () => {
  it("formats IDs to the dominant pattern", () => {
    const t = one("sku", ["HG-1017", "HG-1018", "hg1019", "HG-1020", "hg 1021"]);
    expect(column(cleanTable(t, config(t)).table, "sku")).toEqual(["HG-1017", "HG-1018", "HG-1019", "HG-1020", "HG-1021"]);
  });

  it("unifies capital-letter variants of the same value", () => {
    const t: Table = {
      headers: ["category", "supplier"],
      rows: [
        { category: "KITCHEN", supplier: "MAPLE & CO" },
        { category: "kitchen", supplier: "Maple & Co" },
        { category: "Garden", supplier: "maple & co" },
      ],
    };
    const out = cleanTable(t, config(t, { rules: KEEP_ROWS })).table;
    expect(column(out, "category")).toEqual(["Kitchen", "Kitchen", "Garden"]);
    expect(column(out, "supplier")).toEqual(["Maple & Co", "Maple & Co", "Maple & Co"]);
  });

  it("collapses whitespace and running the rules twice changes nothing more", () => {
    const t = one("name", ["  Oak   Tray ", "Oak Tray"]);
    const once = cleanTable(t, config(t, { rules: KEEP_ROWS }));
    expect(column(once.table, "name")).toEqual(["Oak Tray", "Oak Tray"]);
    expect(cleanTable(once.table, config(once.table)).changedCells).toBe(0);
  });
});

describe("duplicates", () => {
  const t: Table = {
    headers: ["sku", "name", "price"],
    rows: [
      { sku: "A-1", name: "Mug", price: "9.50" },
      { sku: "A-1", name: "Mug", price: "9.50" },
      { sku: "A-2", name: "Apron", price: "" },
      { sku: "A-2", name: "Apron XL", price: "12.00" },
      { sku: "", name: "No key", price: "1.00" },
    ],
  };
  const run = (keyStrategy: CleanConfig["keyStrategy"]) =>
    cleanTable(t, config(t, { keyColumn: "sku", keyStrategy }));

  it("removes exact duplicates and reports repeated keys with their conflicts", () => {
    const out = run("report");
    expect(out.counts.exactDuplicates).toBe(1);
    expect(out.table.rows).toHaveLength(4);
    expect(out.duplicates.groups).toEqual([
      { key: "A-2", rows: 2, conflicts: [{ column: "name", values: ["Apron", "Apron XL"] }] },
    ]);
  });

  it("keeps the first, the last, or merges non-blank values", () => {
    expect(run("first").table.rows.find((r) => r["sku"] === "A-2")).toEqual({ sku: "A-2", name: "Apron", price: "" });
    expect(run("last").table.rows.find((r) => r["sku"] === "A-2")).toEqual({ sku: "A-2", name: "Apron XL", price: "12.00" });
    expect(run("merge").table.rows.find((r) => r["sku"] === "A-2")).toEqual({ sku: "A-2", name: "Apron", price: "12.00" });
    expect(run("merge").table.rows).toHaveLength(3);
  });
});

describe("SQL readiness and export", () => {
  it("renames to unique snake_case and avoids reserved words", () => {
    expect(fixColumnNames(["Date Added", "order", "Order", "unitPrice", "2nd"])).toEqual([
      "date_added", "order_value", "order_value_2", "unit_price", "c_2nd",
    ]);
  });

  it("escapes quotes and writes blanks as NULL", () => {
    const t: Table = { headers: ["sku", "name", "price"], rows: [{ sku: "A-1", name: "O'Reilly \\ Co", price: "" }] };
    const types: Record<string, ColumnType> = { sku: "id", name: "text", price: "decimal" };
    expect(generateSql(t, types, { dialect: "postgresql", tableName: "Items", keyColumn: "sku" })).toContain(
      `('A-1', 'O''Reilly \\ Co', NULL)`,
    );
    expect(generateSql(t, types, { dialect: "mysql", tableName: "items", keyColumn: "sku" })).toContain(
      "('A-1', 'O''Reilly \\\\ Co', NULL)",
    );
    expect(toCsv(t)).toBe('sku,name,price\r\nA-1,O\'Reilly \\ Co,\r\n');
  });
});

describe("three-source messy product set", () => {
  const built = buildProducts();

  it("builds one snake_case column per meaning without any manual merging", () => {
    expect(built.rows).toHaveLength(16);
    expect(built.headers).toEqual(["sku", "product_name", "category", "price", "created_at", "supplier", "brand"]);
    expect(built.conflictTotal).toBe(0);
    expect(suggestMerges(built)).toEqual([]);
  });

  const t = mergeColumns(mergeColumns(built, ["supplier", "brand"], "supplier"), ["created_at"], "date_added");
  const types = typesOf(t);
  const key = suggestKeyColumn(t.headers, types);
  const cleaned = cleanTable(t, config(t, { keyColumn: key, keyStrategy: "merge" }));

  it("ends with one column per meaning and the right types", () => {
    expect(t.headers).toEqual(["sku", "product_name", "category", "price", "date_added", "supplier"]);
    expect(types).toEqual({
      sku: "id", product_name: "text", category: "text", price: "decimal", date_added: "date", supplier: "text",
    });
    expect(key).toBe("sku");
  });

  it("cleans prices, dates, SKUs and capitals, and keeps what it cannot parse", () => {
    const rows = cleaned.table.rows;
    expect(rows).toHaveLength(12);
    expect(column(cleaned.table, "sku")).toEqual([
      "HG-1017", "HG-1018", "HG-1019", "HG-1020", "HG-1021", "HG-1022",
      "HG-1023", "HG-1024", "HG-1025", "HG-1026", "HG-1027", "XX-BAD-1",
    ]);
    expect(rows[0]).toEqual({
      sku: "HG-1017", product_name: "Maple Chopping Board", category: "Kitchen",
      price: "14.00", date_added: "2026-03-26", supplier: "Maple & Co",
    });
    expect(rows[2]?.["price"]).toBe("1200.00");
    expect(rows[3]?.["price"]).toBe("");
    expect(rows[5]).toMatchObject({ price: "32.50", date_added: "2026-05-29", category: "Home", supplier: "Brightside" });
    expect(rows[7]).toMatchObject({ price: "", date_added: "2026-06-03", category: "Office" });
    expect(rows[9]).toMatchObject({ date_added: "2026-06-10", supplier: "Fieldnote Goods" });
    expect(rows[11]).toMatchObject({ sku: "XX-BAD-1", price: "twelve", date_added: "sometime" });
    expect(cleaned.unparsed.map((u) => `${u.column}:${u.value}`).sort()).toEqual([
      "date_added:sometime", "price:twelve", "sku:XX-BAD-1",
    ]);
    expect(cleaned.duplicates.groups.find((g) => g.key === "HG-1019")?.conflicts).toEqual([
      { column: "product_name", values: ["Linen Apron", "Linen Apron XL"] },
      { column: "price", values: ["1200.00", "1250.00"] },
    ]);
  });

  it("is only SQL ready once every check passes, and the file runs in SQLite", () => {
    const before = checkReadiness(cleaned.table, types, key);
    expect(before.filter((c) => !c.pass).map((c) => c.id)).toEqual(["types", "unparsed"]);

    const fixed = blankUnfit(cleaned.table, types);
    expect(fixed.count).toBe(2);
    expect(checkReadiness(fixed.table, types, key).every((c) => c.pass)).toBe(true);

    const sql = generateSql(fixed.table, types, { dialect: "sqlite", tableName: "products", keyColumn: key });
    const dir = mkdtempSync(join(tmpdir(), "forge-"));
    writeFileSync(join(dir, "products.sql"), sql);
    const out = execFileSync(
      "sqlite3",
      [
        join(dir, "t.db"),
        `.read ${join(dir, "products.sql")}`,
        "select count(*), count(price), round(sum(price), 2), min(date_added), max(date_added) from products;",
        "select typeof(price), supplier from products where sku = 'XX-BAD-1';",
      ],
      { encoding: "utf8" },
    );
    expect(out.trim().split("\n")).toEqual(["12|9|1371.25|2026-03-26|2026-06-12", "null|O'Reilly & Sons"]);
  });
});
