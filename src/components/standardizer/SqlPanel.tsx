import { useMemo, useState } from "react";
import { CheckCircle2, Database, Download, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { ColumnType, Table } from "@/lib/cleaning";
import { DIALECT_LABELS, checkReadiness, type Dialect } from "@/lib/sql-export";

export function SqlPanel({
  table,
  types,
  keyColumn,
  onFixNames,
  onClearFlagged,
  onExport,
}: {
  table: Table;
  types: Record<string, ColumnType>;
  keyColumn: string | null;
  onFixNames: () => void;
  onClearFlagged: () => void;
  onExport: (kind: "sql" | "csv" | "both", dialect: Dialect, tableName: string) => void;
}) {
  const [dialect, setDialect] = useState<Dialect>("postgresql");
  const [tableName, setTableName] = useState("standardized_data");
  const checks = useMemo(() => checkReadiness(table, types, keyColumn), [table, types, keyColumn]);
  const failing = checks.filter((c) => !c.pass).length;
  const ready = failing === 0;

  return (
    <section className="panel p-5">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="font-display text-lg font-semibold">SQL-ready export</h2>
        <span
          data-testid="sql-status"
          className={`rounded-md border px-2.5 py-1 font-mono text-xs ${
            ready ? "border-signal text-signal" : "border-warn text-warn"
          }`}
        >
          {ready ? "SQL ready" : `${failing} check${failing === 1 ? "" : "s"} to fix`}
        </span>
      </div>

      <ul className="mt-4 divide-y divide-border">
        {checks.map((c) => (
          <li key={c.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center">
            <div className="flex min-w-0 flex-1 gap-2">
              {c.pass ? (
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-signal" aria-label="passed" />
              ) : (
                <XCircle className="mt-0.5 size-4 shrink-0 text-destructive" aria-label="not passed" />
              )}
              <div className="min-w-0">
                <p className="text-sm">{c.label}</p>
                <p className="font-mono text-xs break-words text-muted-foreground">{c.detail}</p>
              </div>
            </div>
            {!c.pass && c.id === "names" && (
              <Button variant="secondary" size="sm" className="shrink-0" onClick={onFixNames}>
                Fix column names
              </Button>
            )}
            {!c.pass && c.id === "unparsed" && (
              <Button variant="secondary" size="sm" className="shrink-0" onClick={onClearFlagged}>
                Make flagged values blank
              </Button>
            )}
          </li>
        ))}
      </ul>
      {!ready && (
        <p className="mt-2 text-xs text-muted-foreground">
          You can still export. Columns with mixed values are written as text and no primary key is
          added until the key column passes. Choose column types and the key column under Clean data.
        </p>
      )}

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="sql-dialect">Database</Label>
          <Select value={dialect} onValueChange={(v) => setDialect(v as Dialect)}>
            <SelectTrigger id="sql-dialect">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(DIALECT_LABELS) as Dialect[]).map((d) => (
                <SelectItem key={d} value={d}>
                  {DIALECT_LABELS[d]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="sql-table">Table name</Label>
          <Input
            id="sql-table"
            value={tableName}
            onChange={(e) => setTableName(e.target.value)}
            className="font-mono"
          />
        </div>
      </div>

      <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <Button onClick={() => onExport("sql", dialect, tableName)}>
          <Database /> Download .sql
        </Button>
        <Button variant="secondary" onClick={() => onExport("csv", dialect, tableName)}>
          <Download /> Clean CSV
        </Button>
        <Button variant="secondary" onClick={() => onExport("both", dialect, tableName)}>
          <Download /> Both files
        </Button>
      </div>
      <p className="mt-3 text-xs text-muted-foreground">
        The file is written in your browser. Exporting clears the session, so use Both files if you
        need the .sql and the CSV.
      </p>
    </section>
  );
}
