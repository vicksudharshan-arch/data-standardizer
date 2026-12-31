# Excel & SQL Data Standardizer

Turns messy spreadsheets, CSV, JSON and SQL files into one consistent, SQL-friendly table. Everything runs in your browser. Nothing is uploaded or stored.

## The problem

Data exported from different tools and people rarely lines up. The same field appears as `PRODUCT_ID`, `item_code` and `Variant SKU`. The same value appears as `KITCHEN`, `kitchen` and `Kitchen`. Dates are written as `26/03/2026`, `May 29 2026` and `2026-03-26`, and prices as `$14.00`, `USD 14` and `14`. Databases need one consistent structure, so this clean-up is usually done by hand before every import, and it's easy to get wrong.

## What it does

Takes one or more sources and produces a single standardized table, with:

- **One column per field.** Synonyms are merged, so `PRODUCT_ID`, `item_code` and `id` all become `sku`.
- **Consistent values.** Matching capitals, ISO dates (`YYYY-MM-DD`), plain numbers without symbols, one ID format (`hg1017` becomes `HG-1017`), and `NULL` for blanks rather than `0`.
- **Nothing silently changed or dropped.** Values it can't read are kept and flagged.
- **SQL-ready exports.** A readiness checklist, a clean CSV, and a `.sql` file with `CREATE TABLE` and escaped `INSERT` statements.
- **An optional Clean data step.** Removes exact duplicates and merges repeated records, with a preview and Undo.

## How it works

1. **Import.** Upload Excel (`.xlsx`, `.xls`), CSV, TSV, JSON (including `.jsonl`), or paste cells from a spreadsheet. Several sheets and files can be loaded together. Presets for Shopify, HubSpot, Salesforce, QuickBooks and Stripe exports suggest column matches.
2. **Map.** Columns are matched automatically using known synonyms. You can change any match, merge several columns into one, or rename outputs.
3. **Standardize.** Text, date, number and ID rules are applied, with a change report and counts per rule.
4. **Review.** Ambiguous dates (day or month first), mixed currencies and unreadable values are shown for you to decide.
5. **Export.** Download CSV or `.sql`, after checking the readiness checklist.

**Privacy.** All processing happens in your browser. Nothing is saved in local storage or sent to a server. **Purge session** clears everything. In AI-assisted mode, only column names and keywords are sent to the AI, never row values.

## Limitations

- **SQL dialects.** Only SQLite output has been tested. PostgreSQL and MySQL output is not yet verified.
- **Dates.** When day and month order is ambiguous, the tool asks rather than guessing.
- **Currency.** Values are never converted. Mixed currencies are flagged.
- **Values are standardized, not corrected.** A wrong price stays wrong unless it's flagged.
- **Column matching** relies on known synonyms. Unusual headers may need manual mapping.
- **Not a live connector.** It reads files and pasted text. It does not connect to databases.
- **Presets** use typical export column names. They have not been checked against real exports from each tool.
- **Very large files.** Performance on very large files has not been independently verified.

## Current status

- **Working:** multi-sheet Excel, CSV, TSV and JSON import; SQL file import; presets; templates and sample data; CSV and `.sql` export; duplicate handling; Purge session.
- **Known open issue:** in one real export, a second sheet with `PRODUCT_ID` and `Product Description` did not merge into `sku` and `product_name`, and the output kept separate `id` and `product_description` columns. A fix and a regression test have been requested. Until that's confirmed, check `sku` and `product_name` after standardizing.
- **Testing:** built-in test runs on made-up files passed in the latest round. The tests haven't been run on real company exports.
- **Name:** renamed from Schema Forge. The rename may still be rolling out.
