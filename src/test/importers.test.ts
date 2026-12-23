import { describe, expect, it } from "vitest";
import { parseDelimited, parseJsonText } from "../lib/importers";
import { presetKeywords } from "../lib/presets";
import { trySampleDatasets } from "../lib/samples";
import { matchHeader } from "../lib/standardizer";

describe("JSON import", () => {
  it("reads an array of objects, flattening nested objects and joining plain arrays", () => {
    const [ds] = parseJsonText(
      JSON.stringify([{ name: "Ada", address: { city: "Lisbon" }, tags: ["a", "b"] }]),
      "people.json",
    );
    expect(ds?.headers).toEqual(["name", "address.city", "tags"]);
    expect(ds?.rows[0]).toEqual({ name: "Ada", "address.city": "Lisbon", tags: "a; b" });
  });

  it("turns each array inside an object into its own dataset labelled with its key", () => {
    const out = parseJsonText(
      JSON.stringify({ customers: [{ id: 1 }], orders: [{ id: 2 }, { id: 3 }], version: 2 }),
      "export.json",
    );
    expect(out.map((d) => d.label)).toEqual(["export.json · customers", "export.json · orders"]);
    expect(out[1]?.rows).toHaveLength(2);
  });

  it("reads newline-delimited JSON", () => {
    const [ds] = parseJsonText('{"a":1}\n{"a":2,"b":"x"}\n', "rows.ndjson");
    expect(ds?.headers).toEqual(["a", "b"]);
    expect(ds?.rows).toEqual([
      { a: "1", b: "" },
      { a: "2", b: "x" },
    ]);
  });

  it("rejects anything else with a readable message", () => {
    expect(() => parseJsonText("42", "n.json")).toThrow(/Expected a list of records/);
    expect(() => parseJsonText("[1,2]", "n.json")).toThrow(/Expected a list of records/);
    expect(() => parseJsonText("{not json", "n.json")).toThrow(/isn't valid JSON/);
    expect(() => parseJsonText('{"a":{"b":1}}', "n.json")).toThrow(/No lists of records/);
  });
});

describe("Paste table", () => {
  it("detects tabs from a spreadsheet copy and uses the first row as headers", () => {
    const t = parseDelimited("Name\tCity\nSmith, John\tLeeds\nAda\tLisbon\n");
    expect(t?.delimiter).toBe("\t");
    expect(t?.headers).toEqual(["Name", "City"]);
    expect(t?.rows[0]).toEqual({ Name: "Smith, John", City: "Leeds" });
  });

  it("detects commas and semicolons in CSV text, honouring quotes", () => {
    const csv = parseDelimited('name,note\n"Smith, John","said ""hi"""\n');
    expect(csv?.delimiter).toBe(",");
    expect(csv?.rows[0]).toEqual({ name: "Smith, John", note: 'said "hi"' });
    expect(parseDelimited("a;b\n1;2")?.delimiter).toBe(";");
  });
});

describe("Import presets", () => {
  const maps = (preset: string, header: string) =>
    matchHeader(header, presetKeywords(preset)).standard;

  it("pre-suggests the mappings for each tool's typical export columns", () => {
    expect(maps("shopify-products", "Variant SKU")).toBe("sku");
    expect(maps("hubspot-contacts", "Email")).toBe("email");
    expect(maps("salesforce-accounts", "Account Name")).toBe("company");
    expect(maps("quickbooks-customers", "Display Name")).toBe("full_name");
    expect(maps("stripe-payments", "Customer Email")).toBe("email");
  });

  it("falls back to the default keywords for generic and other", () => {
    expect(presetKeywords("generic").map((k) => k.standard)).toContain("postal_code");
    expect(presetKeywords("other")).toBe(presetKeywords("generic"));
  });
});

describe("Sample data", () => {
  it("loads one spreadsheet-style and one SQL-style dataset", () => {
    const sets = trySampleDatasets();
    expect(sets.map((d) => d.origin)).toEqual(["spreadsheet", "sql"]);
    expect(sets[0]?.rows).toHaveLength(10);
    expect(sets[1]?.rows).toHaveLength(8);
    expect(sets[1]?.headers).toContain("email_address");
  });
});
