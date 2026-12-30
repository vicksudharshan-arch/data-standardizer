import { useMemo, useState } from "react";
import { Download, Undo2 } from "lucide-react";
import * as XLSX from "xlsx";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DEFAULT_RULES,
  applyRowSources,
  blankUnfit,
  cleanTable,
  detectType,
  mergeColumns,
  suggestKeyColumn,
  type CleanResult,
  type CleanRules,
  type ColumnType,
  type DateOrder,
  type KeyStrategy,
  type Table,
} from "@/lib/cleaning";
import { fixColumnNames, generateSql, toCsv, toSnakeCase, type Dialect } from "@/lib/sql-export";
import type { BuildResult } from "@/lib/standardizer";
import { CleanPanel } from "./CleanPanel";
import { ColumnsPanel } from "./ColumnsPanel";
import { ResultTable } from "./ResultTable";
import { SqlPanel } from "./SqlPanel";
import { StandardPanel } from "./StandardPanel";

const NO_ROW_RULES: CleanRules = {
  whitespace: false, blanks: false, numbers: false, dates: false, ids: false, booleans: false, casing: false,
  exactDuplicates: false,
};

type Step = { table: Table; label: string };

function downloadText(text: string, filename: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // The link only lives long enough for the browser to save the file.
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/**
 * Everything that happens after "Build standardized table". All of it is React
 * state: it is gone when this component unmounts (export, purge or rebuild).
 */
export function Workbench({ initial, onExported }: { initial: BuildResult; onExported: () => void }) {
  // `table` holds the values as imported. The strict standard is worked out from it
  // on every render, so it can be undone, re-applied or adjusted at any time.
  const [table, setTable] = useState<Table>({ headers: initial.headers, rows: initial.rows });
  const [history, setHistory] = useState<Step[]>([]);
  const [standardOn, setStandardOn] = useState(true);
  const [typeOverrides, setTypeOverrides] = useState<Record<string, ColumnType>>({});
  const [dateOrders, setDateOrders] = useState<Record<string, DateOrder>>({});
  const [valueMaps, setValueMaps] = useState<Record<string, Record<string, string>>>({});
  const [rules, setRules] = useState<CleanRules>(DEFAULT_RULES);
  const [exact, setExact] = useState(true);
  const [keyChoice, setKeyChoice] = useState<string | null | undefined>(undefined);
  const [keyStrategy, setKeyStrategy] = useState<KeyStrategy>("report");
  const [applied, setApplied] = useState<CleanResult | null>(null);

  const detected = useMemo(
    () =>
      Object.fromEntries(
        table.headers.map((h) => [h, detectType(h, table.rows.map((r) => r[h] ?? ""))]),
      ) as Record<string, ColumnType>,
    [table],
  );
  const types = useMemo(() => {
    const out: Record<string, ColumnType> = {};
    for (const h of table.headers) out[h] = typeOverrides[h] ?? detected[h] ?? "text";
    return out;
  }, [table.headers, detected, typeOverrides]);

  const keyColumn =
    keyChoice === undefined || (keyChoice !== null && !table.headers.includes(keyChoice))
      ? suggestKeyColumn(table.headers, types)
      : keyChoice;

  const standard = useMemo(
    () =>
      cleanTable(table, {
        rules: { ...rules, exactDuplicates: false },
        types,
        dateOrders,
        valueMaps,
        keyColumn: null,
        keyStrategy: "report",
      }),
    [table, rules, types, dateOrders, valueMaps],
  );
  /** What is shown and exported. */
  const view = standardOn ? standard.table : table;

  const preview = useMemo(
    () =>
      cleanTable(view, {
        rules: { ...NO_ROW_RULES, exactDuplicates: exact },
        types,
        dateOrders: {},
        keyColumn,
        keyStrategy,
      }),
    [view, exact, types, keyColumn, keyStrategy],
  );

  const commit = (next: Table, label: string) => {
    setHistory((prev) => [...prev.slice(-9), { table, label }]);
    setTable(next);
  };

  const undo = () => {
    const last = history[history.length - 1];
    if (!last) return;
    setHistory((prev) => prev.slice(0, -1));
    setTable(last.table);
    setApplied(null);
    toast.success(`Undone: ${last.label}.`);
  };

  /** Carries a column's chosen type, date order and key role over to its new name. */
  const rename = (pairs: [string, string][]) => {
    const move = <T,>(prev: Record<string, T>) => {
      const next: Record<string, T> = {};
      for (const [k, v] of Object.entries(prev)) {
        const to = pairs.find(([from]) => from === k)?.[1] ?? k;
        if (!(to in next)) next[to] = v;
      }
      return next;
    };
    setTypeOverrides(move);
    setDateOrders(move);
    setValueMaps(move);
    setKeyChoice((prev) => (prev ? (pairs.find(([from]) => from === prev)?.[1] ?? prev) : prev));
  };

  const merge = (columns: string[], target: string) => {
    const next = mergeColumns(table, columns, target);
    if (next === table) return;
    const first = table.headers.find((h) => columns.includes(h) || h === target.trim());
    if (first) rename([[first, target.trim()]]);
    commit(next, columns.length > 1 ? `merge into ${target.trim()}` : `rename to ${target.trim()}`);
    setApplied(null);
    toast.success(
      columns.length > 1
        ? `Merged ${columns.length} columns into ${target.trim()}.`
        : `Renamed ${columns[0] ?? "column"} to ${target.trim()}.`,
    );
  };

  const fixNames = () => {
    const names = fixColumnNames(table.headers);
    const pairs = table.headers.map((h, i): [string, string] => [h, names[i] ?? h]);
    rename(pairs);
    commit(
      {
        headers: names,
        rows: table.rows.map((row) => Object.fromEntries(pairs.map(([from, to]) => [to, row[from] ?? ""]))),
      },
      "fix column names",
    );
    toast.success("Column names are now unique snake_case.");
  };

  const applyClean = () => {
    const removed = view.rows.length - preview.table.rows.length;
    // With the standard on, keep exactly the rows that were previewed. Re-working the
    // standard from the original values after rows are gone could read them differently
    // (a date column can lose the one row that showed its day/month order).
    commit(standardOn ? preview.table : applyRowSources(table, preview.rowSources), "clean data");
    setApplied(preview);
    toast.success(`Removed ${removed} row${removed === 1 ? "" : "s"}.`);
  };

  const clearFlagged = () => {
    const { table: next, count } = blankUnfit(view, types, table);
    if (!count) return;
    commit(next, "blank flagged values");
    toast.success(`${count} flagged value${count === 1 ? "" : "s"} set to blank.`);
  };

  const dropColumn = (column: string) => {
    commit(
      {
        headers: table.headers.filter((h) => h !== column),
        rows: table.rows.map(({ [column]: _drop, ...rest }) => rest),
      },
      `remove ${column}`,
    );
    toast.success(`Removed ${column}.`);
  };

  const setValue = (column: string, key: string, value: string | null) =>
    setValueMaps((prev) => {
      const { [key]: _drop, ...rest } = prev[column] ?? {};
      return { ...prev, [column]: value === null ? rest : { ...rest, [key]: value } };
    });

  const exportSheet = (format: "xlsx" | "csv") => {
    const sheet = XLSX.utils.json_to_sheet(view.rows, { header: view.headers });
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, "standardized");
    XLSX.writeFile(book, `standardized.${format}`, { bookType: format });
    onExported();
  };

  const exportSql = (kind: "sql" | "csv" | "both", dialect: Dialect, tableName: string) => {
    const name = toSnakeCase(tableName) || "standardized_data";
    if (kind !== "csv") {
      downloadText(generateSql(view, types, { dialect, tableName: name, keyColumn }), `${name}.sql`, "application/sql");
    }
    if (kind !== "sql") downloadText(toCsv(view), `${name}_clean.csv`, "text/csv;charset=utf-8");
    onExported();
  };

  return (
    <>
      <section className="panel p-5">
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-semibold">Standardized table</h2>
            <p className="label-mono">
              display only · {standardOn ? "strict standard applied" : "original values"} · {view.rows.length}{" "}
              rows · {view.headers.length} columns
            </p>
          </div>
          <div className="flex flex-wrap gap-2 sm:ml-auto">
            <Button variant="ghost" onClick={undo} disabled={!history.length}>
              <Undo2 /> Undo
            </Button>
            <Button variant="secondary" onClick={() => exportSheet("csv")}>
              <Download /> CSV
            </Button>
            <Button onClick={() => exportSheet("xlsx")}>
              <Download /> Excel
            </Button>
          </div>
        </div>
        <ResultTable headers={view.headers} rows={view.rows} />
        <p className="mt-3 text-xs text-muted-foreground">
          Exporting downloads the file and immediately clears every loaded table from this page.
        </p>
      </section>

      <StandardPanel
        on={standardOn}
        onToggle={(on) => {
          setStandardOn(on);
          toast.success(on ? "Strict standard re-applied." : "Standardization undone. Original values shown.");
        }}
        headers={table.headers}
        build={initial}
        onDropOther={dropColumn}
        types={types}
        detected={detected}
        onType={(column, type) =>
          setTypeOverrides((prev) => {
            const { [column]: _drop, ...rest } = prev;
            return type ? { ...rest, [column]: type } : rest;
          })
        }
        rules={rules}
        onRules={setRules}
        dateOrders={dateOrders}
        onDateOrder={(column, order) => setDateOrders((prev) => ({ ...prev, [column]: order }))}
        valueMaps={valueMaps}
        onValue={setValue}
        report={standard}
      />

      <ColumnsPanel table={table} onMerge={merge} />

      <CleanPanel
        headers={table.headers}
        rowCount={view.rows.length}
        exact={exact}
        onExact={setExact}
        keyColumn={keyColumn}
        onKeyColumn={setKeyChoice}
        keyStrategy={keyStrategy}
        onKeyStrategy={setKeyStrategy}
        preview={preview}
        applied={applied}
        onApply={applyClean}
        flagged={standardOn ? standard.unparsed : []}
        flaggedCells={standardOn ? standard.unparsedCells : 0}
        onResolve={(column, value, replacement) => setValue(column, value.toLowerCase(), replacement)}
        onBlankAll={clearFlagged}
        onUndo={undo}
        canUndo={history.length > 0}
      />

      <SqlPanel
        table={view}
        types={types}
        keyColumn={keyColumn}
        onFixNames={fixNames}
        onClearFlagged={clearFlagged}
        onExport={exportSql}
      />
    </>
  );
}
