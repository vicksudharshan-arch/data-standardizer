// End-to-end spreadsheet scenarios: file bytes in, standardized table and SQL out.
// Every file here is made up in memory.
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as XLSX from "xlsx";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_RULES,
  applyRowSources,
  blankUnfit,
  cleanTable,
  detectType,
  smartTitle,
  suggestKeyColumn,
  type CleanConfig,
  type ColumnType,
  type Table,
} from "../lib/cleaning";
import { parseJsonText } from "../lib/importers";
import { threeSheetWorkbook } from "./fixtures/workbook";
import { readSpreadsheetFile } from "../lib/spreadsheet";
import { checkReadiness, generateSql } from "../lib/sql-export";
import {
  DEFAULT_KEYWORDS,
  applyContext,
  buildMappings,
  standardizeAndMerge,
  type Dataset,
} from "../lib/standardizer";

const bytes = (text: string) => new TextEncoder().encode(text).buffer as ArrayBuffer;
const column = (t: Table, h: string) => t.rows.map((r) => r[h]);

/** The same steps the page runs: match headers, build, then apply the strict standard. */
function run(datasets: Dataset[], extra: Partial<CleanConfig> = {}) {
  const headers = [...new Set(datasets.flatMap((d) => d.headers))];
  const mappings = applyContext(buildMappings(headers, DEFAULT_KEYWORDS), datasets, DEFAULT_KEYWORDS);
  const built = standardizeAndMerge(datasets, Object.fromEntries(mappings.map((m) => [m.source, m])), {
    dropUnmapped: false,
    dedupe: false,
  });
  const types = Object.fromEntries(
    built.headers.map((h) => [h, detectType(h, built.rows.map((r) => r[h] ?? ""))]),
  ) as Record<string, ColumnType>;
  const standard = cleanTable(built, {
    rules: { ...DEFAULT_RULES, exactDuplicates: false },
    types,
    dateOrders: {},
    keyColumn: null,
    keyStrategy: "report",
    ...extra,
  });
  return { built, types, standard, table: standard.table };
}

function sqlite(table: Table, types: Record<string, ColumnType>, key: string | null, queries: string[]) {
  const sql = generateSql(table, types, { dialect: "sqlite", tableName: "t", keyColumn: key });
  const dir = mkdtempSync(join(tmpdir(), "forge-"));
  writeFileSync(join(dir, "t.sql"), sql);
  return execFileSync("sqlite3", [join(dir, "t.db"), `.read ${join(dir, "t.sql")}`, ...queries], {
    encoding: "utf8",
  })
    .trim()
    .split("\n");
}

/** A workbook with two sheets that use different headers, plus the awkward things real files hold. */
function workbook(): ArrayBuffer {
  const stock = XLSX.utils.aoa_to_sheet([
    ["Spring stock list", null, null, null, null, null, null, null],
    ["Exported by the warehouse team"],
    [],
    ["PRODUCT_ID", "Product Description", "Dept", "RRP", "Date Added", null, "ZIP", "In Stock"],
    ["hg1017", "Maple Chopping Board", "KITCHEN", 14, 46107, null, 2134, true],
    ["HG-1018", "Ceramic  Mug ", null, 9.5, 46115, null, 90210, "No"],
    [],
    ["HG-1019", "Crème brûlée dish", "kitchen", 1200, 46127, null, 501, "yes"],
    ["HG-1020", "O'Reilly's tray, large", "Garden", null, 46144, null, 10001, "Y"],
  ]);
  for (const ref of ["E5", "E6", "E8", "E9"]) (stock[ref] as XLSX.CellObject).z = "m/d/yy";
  for (const ref of ["G5", "G6", "G8", "G9"]) (stock[ref] as XLSX.CellObject).z = "00000";
  // Row 9's price is a formula with a saved result; row 6's department is merged with row 5's.
  stock["D9"] = { t: "n", v: 32.5, f: "D5+18.5" };
  stock["!merges"] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 7 } },
    { s: { r: 4, c: 2 }, e: { r: 5, c: 2 } },
  ];
  const shop = XLSX.utils.aoa_to_sheet([
    ["Variant SKU", "Item Name", "Category Name", "Variant Price", "Created", "Price"],
    ["hg1021", "soy candle", "Home", "$32.50", "May 29 2026", "$32.50"],
    ["hg1022", "Brass Hook", "HOME", "USD 7.25", "2026-06-01", "7.25"],
  ]);
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, stock, "Stock");
  XLSX.utils.book_append_sheet(book, shop, "Shop");
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([]), "Empty");
  return XLSX.write(book, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
}

describe("xlsx with two sheets", () => {
  const datasets = readSpreadsheetFile(workbook(), "stock.xlsx");
  const { built, types, table, standard } = run(datasets);

  it("reads each sheet, skipping title rows, empty rows, empty columns and empty sheets", () => {
    expect(datasets.map((d) => d.label)).toEqual(["stock.xlsx · Stock", "stock.xlsx · Shop"]);
    expect(datasets[0]?.headers).toEqual(["PRODUCT_ID", "Product Description", "Dept", "RRP", "Date Added", "ZIP", "In Stock"]);
    expect(datasets[0]?.rows).toHaveLength(4);
    expect(datasets[0]?.notes?.join(" · ")).toMatch(/skipped 2 title rows.*filled 1 merged cell.*dropped 1 empty column.*removed 1 empty row/);
  });

  it("different headers across sheets end up in one snake_case column each", () => {
    expect(built.headers).toEqual(["sku", "product_name", "category", "price", "created_at", "postal_code", "in_stock"]);
    expect(built.conflictTotal).toBe(0);
    expect(table.rows).toHaveLength(6);
  });

  it("merged cells are filled and mixed capitals match", () => {
    expect(column(table, "category")).toEqual(["Kitchen", "Kitchen", "Kitchen", "Garden", "Home", "Home"]);
  });

  it("Excel date serials become ISO dates", () => {
    expect(column(table, "created_at")).toEqual([
      "2026-03-26", "2026-04-03", "2026-04-15", "2026-05-02", "2026-05-29", "2026-06-01",
    ]);
  });

  it("formulas use their saved result, currency symbols go, blanks stay blank", () => {
    expect(types["price"]).toBe("decimal");
    expect(column(table, "price")).toEqual(["14.00", "9.50", "1200.00", "32.50", "32.50", "7.25"]);
    expect(datasets[0]?.notes?.join(" ")).toMatch(/saved result of 1 formula/);
  });

  it("leading zeros survive: ZIP stays text and SKUs get one format", () => {
    expect(types["postal_code"]).toBe("text");
    expect(column(table, "postal_code").slice(0, 4)).toEqual(["02134", "90210", "00501", "10001"]);
    expect(column(table, "sku")).toEqual(["HG-1017", "HG-1018", "HG-1019", "HG-1020", "HG-1021", "HG-1022"]);
  });

  it("yes/no values become consistent and non-English characters, apostrophes and commas are intact", () => {
    expect(types["in_stock"]).toBe("boolean");
    expect(column(table, "in_stock")).toEqual(["true", "false", "true", "true", "", ""]);
    expect(column(table, "product_name").slice(1, 4)).toEqual(["Ceramic Mug", "Crème brûlée dish", "O'Reilly's tray, large"]);
    expect(standard.unparsedCells).toBe(0);
  });

  it("is SQL ready and the file runs in SQLite", () => {
    const key = suggestKeyColumn(table.headers, types);
    expect(checkReadiness(table, types, key).filter((c) => !c.pass)).toEqual([]);
    expect(
      sqlite(table, types, key, [
        "select count(*), round(sum(price), 2), sum(in_stock), min(created_at) from t;",
        "select postal_code, product_name from t where sku = 'HG-1020';",
        "select typeof(price), typeof(postal_code), typeof(in_stock) from t where sku = 'HG-1017';",
      ]),
    ).toEqual(["6|1295.75|3|2026-03-26", "10001|O'Reilly's tray, large", "real|text|integer"]);
  });
});

describe("three-sheet product workbook", () => {
  const datasets = readSpreadsheetFile(threeSheetWorkbook(), "products.xlsx");
  const { built, types, table, standard } = run(datasets);
  const sources = (name: string) => built.renames.filter((r) => r.column === name).map((r) => r.source);

  it("reads all three sheets", () => {
    expect(datasets.map((d) => `${d.label}: ${d.rows.length}`)).toEqual([
      "products.xlsx · Warehouse: 5", "products.xlsx · Shop: 4", "products.xlsx · Legacy: 3",
    ]);
  });

  it("PRODUCT_ID and Product Description merge into sku and product_name with the other sheets' wording", () => {
    expect(sources("sku")).toEqual(["PRODUCT_ID", "Variant SKU", "id"]);
    expect(sources("product_name")).toEqual(["Product Description", "Item Name", "Title"]);
    expect(sources("category")).toEqual(["Dept", "Category Name", "Product Type"]);
    expect(sources("price")).toEqual(["RRP", "Variant Price", "Unit Cost"]);
    expect(sources("created_at")).toEqual(["Date Added", "Created", "added_on"]);
    expect(built.headers).toEqual(["sku", "product_name", "category", "price", "created_at", "supplier", "brand"]);
    expect(built.headers).not.toContain("product_id");
    expect(built.headers).not.toContain("product_description");
    expect(built.conflictTotal).toBe(0);
    expect(table.rows).toHaveLength(12);
  });

  it("applies the strict standard to every sheet's values", () => {
    expect(types).toMatchObject({ sku: "id", product_name: "text", category: "text", price: "decimal", created_at: "date" });
    expect(column(table, "sku")).toEqual([
      "HG-1017", "HG-1018", "HG-1019", "HG-1020", "HG-1017", "HG-1021", "HG-1022", "HG-1019", "HG-1023",
      "HG-1024", "HG-1025", "HG-1026",
    ]);
    expect(column(table, "category")).toEqual([
      "Kitchen", "Kitchen", "Kitchen", "Office", "Kitchen", "Home", "Home", "Kitchen", "Office", "Outdoor", "Home", "",
    ]);
    expect(column(table, "price")).toEqual([
      "14.00", "9.50", "1200.00", "", "14.00", "32.50", "7.25", "1250.00", "", "18.00", "45.00", "12.50",
    ]);
    expect(column(table, "created_at")).toEqual([
      "2026-03-26", "2026-04-03", "2026-04-15", "2026-05-02", "2026-03-26", "2026-05-29", "2026-06-01",
      "2026-04-15", "2026-06-03", "2026-06-10", "2026-06-10", "2026-06-12",
    ]);
    expect(column(table, "supplier").slice(0, 6)).toEqual([
      "Maple & Co", "Maple & Co", "Fieldnote Goods", "Brightside", "Maple & Co", "Brightside",
    ]);
    expect(table.rows[1]?.["product_name"]).toBe("Ceramic Mug");
    expect(standard.needsDateOrder).toEqual([]);
    expect(standard.unparsedCells).toBe(0);
  });

  it("Clean data finds the repeated products, and the SQL runs in SQLite", () => {
    const key = suggestKeyColumn(table.headers, types);
    expect(key).toBe("sku");
    expect(checkReadiness(table, types, key).find((c) => c.id === "key")?.pass).toBe(false);
    const clean = cleanTable(table, {
      rules: { ...DEFAULT_RULES, exactDuplicates: true },
      types, dateOrders: {}, keyColumn: key, keyStrategy: "merge",
    });
    expect(clean.counts).toMatchObject({ exactDuplicates: 1, keyDuplicates: 1 });
    expect(clean.duplicates.groups[0]?.conflicts).toEqual([
      { column: "product_name", values: ["Linen Apron", "Linen Apron XL"] },
      { column: "price", values: ["1200.00", "1250.00"] },
    ]);
    expect(checkReadiness(clean.table, types, key).filter((c) => !c.pass)).toEqual([]);
    // The page keeps these rows and works the standard out again: nothing may change,
    // even though the only row that showed the day/month order (15/04/2026) is gone.
    const again = run([{ id: "kept", origin: "spreadsheet", label: "kept", ...clean.table }]);
    expect(again.table).toEqual(clean.table);
    expect(again.types).toEqual(types);
    expect(again.standard.needsDateOrder).toEqual([]);
    expect(
      sqlite(clean.table, types, key, [
        "select count(*), count(distinct sku), count(price), round(sum(price), 2), min(created_at), max(created_at) from t;",
        "select product_name, price, category is null, brand from t where sku = 'HG-1026';",
        "select product_name, price from t where sku = 'HG-1019';",
      ]),
    ).toEqual(["10|10|8|1338.75|2026-03-26|2026-06-12", "O'Reilly's tote, large|12.5|1|O'Reilly & Sons", "Linen Apron|1200.0"]);
  });
});

describe("csv", () => {
  const CSV = `\uFEFFCustomer list,,,,,
,,,,,
Customer ID,Name,E-Mail,Zip Code,Joined,Balance,Name,Country,Active
007,"Müller, Jürgen",j@example.com,02134,03/04/2026,"€1.200,50",Jürgen Müller,usa,yes
008,"D'Angelo, Zoë",z@example.com,00501,05/06/2026,N/A,Zoe D'Angelo,USA,NO
,,,,,,,,
009,José Peña,jp@example.com,90210,07/08/2026,-,José Peña,Usa,maybe
`;
  const datasets = readSpreadsheetFile(bytes(CSV), "customers.csv");

  it("skips the title row and numbers the repeated header", () => {
    expect(datasets[0]?.headers).toEqual(["Customer ID", "Name", "E-Mail", "Zip Code", "Joined", "Balance", "Name_2", "Country", "Active"]);
    expect(datasets[0]?.rows).toHaveLength(3);
    expect(datasets[0]?.notes?.join(" ")).toMatch(/skipped 1 title row.*repeated header numbered: Name/);
  });

  const first = run(datasets);

  it("keeps both values when duplicate headers disagree instead of overwriting", () => {
    expect(first.built.headers).toContain("full_name_other");
    expect(first.built.conflictTotal).toBe(2);
    expect(first.built.conflicts[0]).toMatchObject({
      column: "full_name", row: 1, kept: { source: "Name", value: "Müller, Jürgen" },
      others: [{ source: "Name_2", value: "Jürgen Müller" }],
    });
    expect(column(first.table, "full_name")).toEqual(["Müller, Jürgen", "D'Angelo, Zoë", "José Peña"]);
  });

  it("asks about ambiguous dates and leaves them untouched", () => {
    expect(first.standard.needsDateOrder).toEqual(["created_at"]);
    expect(column(first.table, "created_at")).toEqual(["03/04/2026", "05/06/2026", "07/08/2026"]);
    const answered = run(datasets, { dateOrders: { created_at: "dmy" } });
    expect(column(answered.table, "created_at")).toEqual(["2026-04-03", "2026-06-05", "2026-08-07"]);
  });

  it("keeps leading zeros, turns N/A and - into blanks, keeps acronyms and flags what it cannot read", () => {
    const { table, types, standard } = first;
    expect(types).toMatchObject({ customer_id: "id", postal_code: "text", balance: "decimal", active: "boolean" });
    expect(column(table, "customer_id")).toEqual(["007", "008", "009"]);
    expect(column(table, "postal_code")).toEqual(["02134", "00501", "90210"]);
    expect(column(table, "balance")).toEqual(["1200.50", "", ""]);
    expect(column(table, "country")).toEqual(["USA", "USA", "USA"]);
    expect(column(table, "active")).toEqual(["true", "false", "maybe"]);
    expect(standard.unparsed.filter((u) => u.column === "active")).toEqual([
      { column: "active", value: "maybe", reason: "not a yes/no value", count: 1 },
    ]);
  });

  it("her own replacement resolves a flagged value, and the result runs in SQLite", () => {
    const fixed = run(datasets, {
      dateOrders: { created_at: "dmy" },
      valueMaps: { active: { maybe: "no" }, country: { usa: "United States" } },
    });
    expect(column(fixed.table, "active")).toEqual(["true", "false", "false"]);
    expect(column(fixed.table, "country")).toEqual(["United States", "United States", "United States"]);
    expect(fixed.standard.unparsedCells).toBe(0);
    const key = suggestKeyColumn(fixed.table.headers, fixed.types);
    expect(key).toBe("customer_id");
    expect(checkReadiness(fixed.table, fixed.types, key).every((c) => c.pass)).toBe(true);
    expect(
      sqlite(fixed.table, fixed.types, key, [
        "select customer_id, full_name, postal_code, created_at, balance, active from t order by customer_id;",
      ]),
    ).toEqual([
      "007|Müller, Jürgen|02134|2026-04-03|1200.5|1",
      "008|D'Angelo, Zoë|00501|2026-06-05||0",
      "009|José Peña|90210|2026-08-07||0",
    ]);
  });
});

describe("tsv", () => {
  const TSV = [
    "Price list\t\t\t",
    "Item Code\tTitle\tUnit Cost\tOrder",
    "ab-12\tLED lamp\t$5.00\t1",
    "AB-12\tled lamp\t€4.00\t2",
    "AB-13\tUSB hub, 4 port\t£3\t3",
  ].join("\r\n");
  const { built, table, standard, types } = run(readSpreadsheetFile(bytes(TSV), "prices.tsv"));

  it("renames reserved words and keeps code capitals", () => {
    expect(built.headers).toEqual(["sku", "product_name", "price", "order_value"]);
    expect(column(table, "sku")).toEqual(["AB-12", "AB-12", "AB-13"]);
    expect(column(table, "product_name")).toEqual(["LED lamp", "LED lamp", "USB hub, 4 port"]);
  });

  it("warns about mixed currencies and converts nothing", () => {
    expect(column(table, "price")).toEqual(["$5.00", "€4.00", "£3"]);
    expect(standard.warnings.join(" ")).toMatch(/more than one currency found \(USD, EUR, GBP\)/);
    expect(checkReadiness(table, types, "sku").find((c) => c.id === "types")?.pass).toBe(false);
  });

  it("still exports mixed values as text that SQLite accepts", () => {
    expect(sqlite(table, types, null, ["select count(*), typeof(price) from t;"])).toEqual(["3|text"]);
  });
});

describe("json", () => {
  const JSON_TEXT = JSON.stringify({
    products: [
      { id: "0042", name: "Añejo Tequila", type: "DRINKS", price: 39, tags: ["gift", "new"], stock: { warehouse: 12 }, taxable: true },
      { id: "0043", name: "Jalapeño Jam", type: "drinks", price: "39.5", tags: [], stock: { warehouse: null }, taxable: false },
    ],
    meta: { exported: "2026-06-01" },
  });
  const { built, table, types } = run(parseJsonText(JSON_TEXT, "catalog.json"));

  it("flattens records and keeps leading-zero IDs as text", () => {
    expect(built.headers).toEqual(["id", "full_name", "category", "price", "tags", "stock_warehouse", "taxable"]);
    expect(types).toMatchObject({ id: "id", price: "decimal", stock_warehouse: "integer", taxable: "boolean" });
    expect(table.rows[0]).toEqual({
      id: "0042", full_name: "Añejo Tequila", category: "Drinks", price: "39.0", tags: "gift; new",
      stock_warehouse: "12", taxable: "true",
    });
    expect(table.rows[1]).toMatchObject({ price: "39.5", stock_warehouse: "", tags: "" });
  });

  it("runs in SQLite with NULL for blanks", () => {
    expect(sqlite(table, types, "id", ["select id, stock_warehouse is null, taxable from t;"])).toEqual(["0042|0|1", "0043|1|0"]);
  });
});

describe("10,000 rows", () => {
  const cats = ["KITCHEN", "kitchen", "Kitchen", "garden", "GARDEN", "N/A"];
  const lines = ["SKU,Product Name,Department,RRP,Date Added,Postcode"];
  for (let i = 0; i < 10_000; i++) {
    const sku = i % 3 === 0 ? `hg${10_000 + i}` : `HG-${10_000 + i}`;
    const day = String((i % 28) + 1).padStart(2, "0");
    lines.push(`${sku},"Item ${i}, boxed",${cats[i % cats.length]},"$${(1000 + i).toLocaleString("en-US")}.50",${day}/03/2026,${String(i).padStart(5, "0")}`);
  }
  // One exact duplicate and one repeated key with a different name.
  lines.push(lines[1] ?? "", 'HG-10001,"Item 1, renamed",kitchen,"$1,001.50",02/03/2026,00001');
  const csv = bytes(lines.join("\n"));

  it("standardizes, de-duplicates and loads into SQLite", () => {
    const started = performance.now();
    const { table, types, standard } = run(readSpreadsheetFile(csv, "big.csv"));
    expect(table.rows).toHaveLength(10_002);
    expect(types).toEqual({ sku: "id", product_name: "text", category: "text", price: "decimal", created_at: "date", postal_code: "text" });
    expect(new Set(column(table, "category"))).toEqual(new Set(["Kitchen", "Garden", ""]));
    expect(table.rows[3]).toEqual({
      sku: "HG-10003", product_name: "Item 3, boxed", category: "Garden", price: "1003.50",
      created_at: "2026-03-04", postal_code: "00003",
    });
    expect(standard.unparsedCells).toBe(0);

    const clean = cleanTable(table, {
      rules: { ...DEFAULT_RULES, exactDuplicates: true },
      types, dateOrders: {}, keyColumn: "sku", keyStrategy: "merge",
    });
    expect(clean.counts).toMatchObject({ exactDuplicates: 1, keyDuplicates: 1 });
    expect(clean.duplicates.groups[0]?.conflicts).toEqual([{ column: "product_name", values: ["Item 1, boxed", "Item 1, renamed"] }]);
    // The same row plan applied to the table gives the same rows.
    expect(applyRowSources(table, clean.rowSources)).toEqual(clean.table);
    expect(checkReadiness(clean.table, types, "sku").every((c) => c.pass)).toBe(true);
    expect(performance.now() - started).toBeLessThan(5000);

    expect(
      sqlite(clean.table, types, "sku", [
        "select count(*), count(distinct sku), count(category), min(price), max(price), min(postal_code) from t;",
      ]),
    ).toEqual(["10000|10000|8334|1000.5|10999.5|00000"]);
  });
});

describe("small rules", () => {
  it("title-cases words but leaves acronyms and codes in capitals", () => {
    expect(smartTitle("MAPLE & CO")).toBe("Maple & Co");
    expect(smartTitle("usa")).toBe("USA");
    expect(smartTitle("size xl")).toBe("Size XL");
    expect(smartTitle("BANK OF IRELAND")).toBe("Bank of Ireland");
    expect(smartTitle("o'reilly & sons ltd")).toBe("O'Reilly & Sons Ltd");
    expect(smartTitle("ÉCOLE A4")).toBe("École A4");
  });

  it("blanks only what does not fit, and only when asked", () => {
    const t: Table = { headers: ["qty"], rows: [{ qty: "3" }, { qty: "lots" }] };
    expect(blankUnfit(t, { qty: "integer" })).toEqual({ table: { headers: ["qty"], rows: [{ qty: "3" }, { qty: "" }] }, count: 1 });
  });
});
