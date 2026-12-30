import { useState } from "react";
import { AlertTriangle, Plus, RotateCcw, ShieldCheck, Trash2, Undo2 } from "lucide-react";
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
import { Switch } from "@/components/ui/switch";
import {
  RULE_LABELS,
  type CleanResult,
  type CleanRules,
  type ColumnType,
  type DateOrder,
  type RuleId,
} from "@/lib/cleaning";
import type { BuildResult } from "@/lib/standardizer";
import { CommitInput } from "./CommitInput";

export const TYPE_LABELS: Record<ColumnType, string> = {
  text: "Text",
  integer: "Integer",
  decimal: "Decimal",
  date: "Date",
  id: "ID / SKU",
  boolean: "Yes / No",
};
const AUTO = "__auto__";
const ASK = "__ask__";

const RULES: (keyof CleanRules)[] = ["whitespace", "blanks", "casing", "dates", "numbers", "ids", "booleans"];
const REPORT: RuleId[] = [...RULES, "mapped"];

const show = (v: string) => (v === "" ? "(blank)" : v);

export function StandardPanel({
  on,
  onToggle,
  headers,
  build,
  onDropOther,
  types,
  detected,
  onType,
  rules,
  onRules,
  dateOrders,
  onDateOrder,
  valueMaps,
  onValue,
  report,
}: {
  on: boolean;
  onToggle: (on: boolean) => void;
  headers: string[];
  build: BuildResult;
  onDropOther: (column: string) => void;
  types: Record<string, ColumnType>;
  detected: Record<string, ColumnType>;
  onType: (column: string, type: ColumnType | null) => void;
  rules: CleanRules;
  onRules: (rules: CleanRules) => void;
  dateOrders: Record<string, DateOrder>;
  onDateOrder: (column: string, order: DateOrder) => void;
  valueMaps: Record<string, Record<string, string>>;
  onValue: (column: string, key: string, value: string | null) => void;
  report: CleanResult;
}) {
  const [addColumn, setAddColumn] = useState("");
  const [addFrom, setAddFrom] = useState("");
  const [addTo, setAddTo] = useState("");

  const groups = new Map<string, string[]>();
  for (const r of build.renames) groups.set(r.column, [...(groups.get(r.column) ?? []), r.source]);
  const others = Object.entries(build.otherColumns).filter(([, other]) => headers.includes(other));
  const variantKeys = new Set(report.variants.map((v) => `${v.column}\u0001${v.key}`));
  const custom = Object.entries(valueMaps).flatMap(([column, map]) =>
    Object.entries(map)
      .filter(([key]) => !variantKeys.has(`${column}\u0001${key}`))
      .map(([key, to]) => ({ column, key, to })),
  );
  const column = headers.includes(addColumn) ? addColumn : (headers[0] ?? "");

  return (
    <section className="panel p-5">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
        <div className="min-w-0">
          <h2 className="font-display text-lg font-semibold">Strict SQL standard</h2>
          <p className="label-mono" data-testid="standard-status">
            {on
              ? `applied automatically · ${report.changedCells} cells changed`
              : "undone · the table shows the original values"}
          </p>
        </div>
        <Button variant={on ? "secondary" : "default"} onClick={() => onToggle(!on)} className="shrink-0">
          {on ? <Undo2 /> : <RotateCcw />}
          {on ? "Undo" : "Re-apply"}
        </Button>
      </div>
      <p className="mt-2 text-sm text-muted-foreground">
        Every loose wording and format is turned into one strict form as the table is built. The
        list below is exactly what changed. Values that cannot be read are kept as they are and
        flagged, and blank cells stay blank (NULL), never 0.
      </p>

      <h3 className="mt-5 font-display text-base font-semibold">Column names</h3>
      <p className="mt-1 text-sm text-muted-foreground">
        Unique snake_case, no reserved SQL words. Every wording for the same field is in one column.
      </p>
      <ul className="mt-2 max-h-56 divide-y divide-border overflow-auto rounded-md border border-border font-mono text-xs" data-testid="column-names">
        {[...groups].map(([name, sources]) => (
          <li key={name} className="flex flex-wrap gap-x-2 px-3 py-1.5">
            <span className="text-primary">{name}</span>
            <span className="text-muted-foreground">←</span>
            <span className="min-w-0 break-words">{sources.join(", ")}</span>
          </li>
        ))}
      </ul>

      {others.length > 0 && (
        <div className="mt-4 rounded-md border border-warn p-3" data-testid="build-conflicts">
          <p className="flex gap-2 text-sm text-warn">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            <span className="min-w-0">
              {build.conflictTotal} value{build.conflictTotal === 1 ? "" : "s"} disagreed when columns
              were folded together. The first value was kept and the other is saved next to it, so
              nothing was overwritten.
            </span>
          </p>
          <ul className="mt-2 max-h-48 space-y-1 overflow-auto font-mono text-xs">
            {build.conflicts
              .filter((c) => others.some(([col]) => col === c.column))
              .slice(0, 50)
              .map((c, i) => (
                <li key={i} className="break-words">
                  <span className="text-muted-foreground">
                    {c.table} · row {c.row} · {c.column}:
                  </span>{" "}
                  {c.kept.value} <span className="text-muted-foreground">({c.kept.source})</span>
                  {c.others.map((o) => (
                    <span key={o.source}>
                      {"  |  "}
                      <span className="text-warn">{o.value}</span>{" "}
                      <span className="text-muted-foreground">({o.source})</span>
                    </span>
                  ))}
                </li>
              ))}
          </ul>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            {others.map(([col, other]) => (
              <Button key={other} variant="secondary" size="sm" onClick={() => onDropOther(other)}>
                <Trash2 /> Keep {col}, remove {other}
              </Button>
            ))}
          </div>
        </div>
      )}

      <h3 className="mt-6 font-display text-base font-semibold">Rules</h3>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {RULES.map((rule) => (
          <div key={rule} className="flex items-center gap-2">
            <Switch
              id={`rule-${rule}`}
              checked={rules[rule]}
              disabled={!on}
              onCheckedChange={(checked) => onRules({ ...rules, [rule]: checked })}
            />
            <Label htmlFor={`rule-${rule}`} className="leading-snug">
              {RULE_LABELS[rule]}
            </Label>
          </div>
        ))}
      </div>

      <h3 className="mt-6 font-display text-base font-semibold">Column types</h3>
      <p className="mt-1 text-sm text-muted-foreground">
        Detected from the values. ZIP codes, phone numbers and IDs with leading zeros stay text.
        Change any that look wrong.
      </p>
      <div className="mt-2 divide-y divide-border">
        {headers.map((h) => {
          const finding = report.dateFindings[h];
          const order = dateOrders[h] ?? (finding === "dmy" || finding === "mdy" ? finding : null);
          const asks = report.needsDateOrder.includes(h);
          const showOrder = types[h] === "date" && finding !== undefined && finding !== "none";
          return (
            <div key={h} className="grid grid-cols-1 gap-2 py-3 sm:grid-cols-[minmax(0,1fr)_11rem_17rem] sm:items-center">
              <p className="min-w-0 font-mono text-sm break-all">{h}</p>
              <Select
                value={types[h] === detected[h] ? AUTO : (types[h] ?? AUTO)}
                onValueChange={(v) => onType(h, v === AUTO ? null : (v as ColumnType))}
              >
                <SelectTrigger aria-label={`Type of ${h}`}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={AUTO}>{TYPE_LABELS[detected[h] ?? "text"]} (detected)</SelectItem>
                  {(Object.keys(TYPE_LABELS) as ColumnType[])
                    .filter((t) => t !== detected[h])
                    .map((t) => (
                      <SelectItem key={t} value={t}>
                        {TYPE_LABELS[t]}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
              {showOrder ? (
                <Select value={order ?? ASK} onValueChange={(v) => v !== ASK && onDateOrder(h, v as DateOrder)}>
                  <SelectTrigger
                    aria-label={`Day and month order of ${h}`}
                    className={asks ? "border-warn text-warn" : ""}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {asks && (
                      <SelectItem value={ASK} disabled>
                        Day or month first? Choose
                      </SelectItem>
                    )}
                    <SelectItem value="dmy">
                      Day first (26/03/2026){!dateOrders[h] && finding === "dmy" ? " · detected" : ""}
                    </SelectItem>
                    <SelectItem value="mdy">
                      Month first (03/26/2026){!dateOrders[h] && finding === "mdy" ? " · detected" : ""}
                    </SelectItem>
                  </SelectContent>
                </Select>
              ) : (
                <span className="hidden sm:block" />
              )}
            </div>
          );
        })}
      </div>

      {report.warnings.length > 0 && (
        <ul className="mt-5 space-y-2" data-testid="standard-warnings">
          {report.warnings.map((w) => (
            <li key={w} className="flex gap-2 rounded-md border border-warn p-3 text-sm text-warn">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              <span className="min-w-0 break-words">{w}</span>
            </li>
          ))}
        </ul>
      )}

      <h3 className="mt-6 font-display text-base font-semibold">Text values that should match</h3>
      <p className="mt-1 text-sm text-muted-foreground">
        Spellings that differ only in capitals become one. Acronyms and codes keep their capitals.
        Edit any result, or add your own replacement.
      </p>
      {report.variants.length > 0 && (
        <ul className="mt-2 max-h-72 divide-y divide-border overflow-auto rounded-md border border-border" data-testid="value-mapping">
          {report.variants.map((v) => (
            <li
              key={`${v.column}|${v.key}`}
              className="grid grid-cols-1 gap-2 px-3 py-2 sm:grid-cols-[minmax(0,1fr)_14rem] sm:items-center"
            >
              <p className="min-w-0 font-mono text-xs break-words">
                <span className="text-muted-foreground">{v.column}:</span> {v.variants.join("  |  ")}
              </p>
              <CommitInput
                aria-label={`Standard value for ${v.variants.join(", ")} in ${v.column}`}
                className="h-8 font-mono text-xs"
                value={v.target}
                onCommit={(next) => onValue(v.column, v.key, next.trim() && next.trim() !== v.auto ? next.trim() : null)}
              />
            </li>
          ))}
        </ul>
      )}
      {custom.length > 0 && (
        <ul className="mt-2 divide-y divide-border rounded-md border border-border font-mono text-xs" data-testid="replacements">
          {custom.map((c) => (
            <li key={`${c.column}|${c.key}`} className="flex items-center gap-2 px-3 py-1.5">
              <span className="min-w-0 flex-1 break-words">
                <span className="text-muted-foreground">{c.column}:</span> {c.key}{" "}
                <span className="text-muted-foreground">→</span>{" "}
                <span className="text-signal">{show(c.to)}</span>
              </span>
              <button
                type="button"
                aria-label={`Remove replacement for ${c.key} in ${c.column}`}
                className="shrink-0 text-muted-foreground hover:text-destructive"
                onClick={() => onValue(c.column, c.key, null)}
              >
                <Trash2 className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-[11rem_minmax(0,1fr)_minmax(0,1fr)_auto]">
        <Select value={column} onValueChange={setAddColumn}>
          <SelectTrigger aria-label="Column for the replacement" className="font-mono">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {headers.map((h) => (
              <SelectItem key={h} value={h} className="font-mono">
                {h}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Input
          aria-label="Value to replace"
          placeholder="value as written"
          className="font-mono"
          value={addFrom}
          onChange={(e) => setAddFrom(e.target.value)}
        />
        <Input
          aria-label="Replace with"
          placeholder="standard value"
          className="font-mono"
          value={addTo}
          onChange={(e) => setAddTo(e.target.value)}
        />
        <Button
          variant="secondary"
          disabled={!column || !addFrom.trim() || !addTo.trim()}
          onClick={() => {
            onValue(column, addFrom.trim().toLowerCase(), addTo.trim());
            setAddFrom("");
            setAddTo("");
          }}
        >
          <Plus /> Add replacement
        </Button>
      </div>

      <h3 className="mt-6 font-display text-base font-semibold">Change report</h3>
      <ul className="mt-2 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2" data-testid="change-report">
        {REPORT.map((rule) => (
          <li key={rule} className="flex justify-between gap-3 border-b border-border py-1">
            <span className="min-w-0 text-muted-foreground">{RULE_LABELS[rule]}</span>
            <span className="shrink-0 font-mono">{report.counts[rule]} cells</span>
          </li>
        ))}
      </ul>

      {report.changes.length > 0 && (
        <div className="mt-4">
          <p className="label-mono">before → after</p>
          <div className="mt-1 max-h-72 overflow-auto rounded-md border border-border">
            <table className="w-full border-collapse text-left font-mono text-xs">
              <thead className="sticky top-0 bg-surface-raised">
                <tr>
                  <th className="border-b border-border px-3 py-2 text-primary">column</th>
                  <th className="border-b border-l border-border px-3 py-2">before</th>
                  <th className="border-b border-l border-border px-3 py-2">after</th>
                  <th className="border-b border-l border-border px-3 py-2">cells</th>
                </tr>
              </thead>
              <tbody>
                {report.changes.slice(0, 100).map((c) => (
                  <tr key={`${c.column}|${c.before}|${c.after}`}>
                    <td className="border-b border-border px-3 py-1.5 whitespace-nowrap text-muted-foreground">
                      {c.column}
                    </td>
                    <td className="border-b border-l border-border px-3 py-1.5 whitespace-pre-wrap">{show(c.before)}</td>
                    <td className="border-b border-l border-border px-3 py-1.5 text-signal">{show(c.after)}</td>
                    <td className="border-b border-l border-border px-3 py-1.5">{c.count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {report.changes.length > 100 && (
            <p className="label-mono mt-1">showing 100 kinds of change · {report.changedCells} cells in total</p>
          )}
        </div>
      )}

      <p className="mt-4 flex gap-2 text-sm" data-testid="flagged-summary">
        <ShieldCheck className={`mt-0.5 size-4 shrink-0 ${report.unparsedCells ? "text-warn" : "text-signal"}`} />
        <span className="min-w-0">
          {report.unparsedCells
            ? `${report.unparsedCells} value${report.unparsedCells === 1 ? "" : "s"} could not be read and ${report.unparsedCells === 1 ? "was" : "were"} kept unchanged and flagged. Resolve them under Clean data.`
            : "Nothing flagged: every value fits its column."}
        </span>
      </p>
    </section>
  );
}
