import { AlertTriangle, Sparkles, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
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
  type KeyStrategy,
  type RuleId,
} from "@/lib/cleaning";

const TYPE_LABELS: Record<ColumnType, string> = {
  text: "Text",
  integer: "Integer",
  decimal: "Decimal",
  date: "Date",
  id: "ID / SKU",
};
const AUTO = "__auto__";
const NO_KEY = "__none__";
const ASK = "__ask__";

const STRATEGY_LABELS: Record<KeyStrategy, string> = {
  report: "Only show them, keep every row",
  first: "Keep the first row",
  last: "Keep the last row",
  merge: "Merge non-blank values into one row",
};

const RULE_ORDER: RuleId[] = [
  "whitespace",
  "blanks",
  "numbers",
  "dates",
  "ids",
  "casing",
  "exactDuplicates",
  "keyDuplicates",
];

const show = (v: string) => (v === "" ? "(blank)" : v);

export function CleanPanel({
  headers,
  rowCount,
  types,
  detected,
  onType,
  rules,
  onRules,
  dateOrders,
  onDateOrder,
  keyColumn,
  onKeyColumn,
  keyStrategy,
  onKeyStrategy,
  preview,
  applied,
  onApply,
  onUndo,
  canUndo,
}: {
  headers: string[];
  rowCount: number;
  types: Record<string, ColumnType>;
  detected: Record<string, ColumnType>;
  onType: (column: string, type: ColumnType | null) => void;
  rules: CleanRules;
  onRules: (rules: CleanRules) => void;
  dateOrders: Record<string, DateOrder>;
  onDateOrder: (column: string, order: DateOrder) => void;
  keyColumn: string | null;
  onKeyColumn: (column: string | null) => void;
  keyStrategy: KeyStrategy;
  onKeyStrategy: (strategy: KeyStrategy) => void;
  preview: CleanResult;
  applied: CleanResult | null;
  onApply: () => void;
  onUndo: () => void;
  canUndo: boolean;
}) {
  const rowsRemoved = rowCount - preview.table.rows.length;
  const pending = preview.changedCells + rowsRemoved;
  // Once applied there is nothing left to preview, so show what was just done.
  const report = pending === 0 && applied ? applied : preview;
  const isApplied = report !== preview;
  const dup = preview.duplicates;
  const conflicted = dup.groups.filter((g) => g.conflicts.length > 0);

  return (
    <section className="panel p-5">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-display text-lg font-semibold">Clean data</h2>
        <span className="label-mono">optional</span>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">
        Nothing changes until you press Apply. Values that cannot be read are kept as they are and
        listed below. Blank cells stay blank (NULL), never 0.
      </p>

      <h3 className="mt-5 font-display text-base font-semibold">Rules</h3>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {RULE_ORDER.filter((r): r is keyof CleanRules => r !== "keyDuplicates").map((rule) => (
          <div key={rule} className="flex items-center gap-2">
            <Switch
              id={`rule-${rule}`}
              checked={rules[rule]}
              onCheckedChange={(on) => onRules({ ...rules, [rule]: on })}
            />
            <Label htmlFor={`rule-${rule}`} className="leading-snug">
              {RULE_LABELS[rule]}
            </Label>
          </div>
        ))}
      </div>

      <h3 className="mt-6 font-display text-base font-semibold">Column types</h3>
      <p className="mt-1 text-sm text-muted-foreground">
        Detected from the values. Change any that look wrong.
      </p>
      <div className="mt-2 divide-y divide-border">
        {headers.map((h) => {
          const finding = preview.dateFindings[h];
          const order = dateOrders[h] ?? (finding === "dmy" || finding === "mdy" ? finding : null);
          const asks = preview.needsDateOrder.includes(h);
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

      <h3 className="mt-6 font-display text-base font-semibold">Duplicates</h3>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="key-column">Key column</Label>
          <Select value={keyColumn ?? NO_KEY} onValueChange={(v) => onKeyColumn(v === NO_KEY ? null : v)}>
            <SelectTrigger id="key-column" className="font-mono">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NO_KEY}>No key column</SelectItem>
              {headers.map((h) => (
                <SelectItem key={h} value={h} className="font-mono">
                  {h}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="key-strategy">When a key repeats</Label>
          <Select value={keyStrategy} onValueChange={(v) => onKeyStrategy(v as KeyStrategy)} disabled={!keyColumn}>
            <SelectTrigger id="key-strategy">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(STRATEGY_LABELS) as KeyStrategy[]).map((s) => (
                <SelectItem key={s} value={s}>
                  {STRATEGY_LABELS[s]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      <p className="mt-3 text-sm text-muted-foreground" data-testid="duplicate-summary">
        {rules.exactDuplicates
          ? `${dup.exactRemoved} exact duplicate row${dup.exactRemoved === 1 ? "" : "s"} found. `
          : ""}
        {dup.keyColumn
          ? dup.groupCount === 0
            ? `No repeated values in ${dup.keyColumn}.`
            : `${dup.groupCount} value${dup.groupCount === 1 ? "" : "s"} of ${dup.keyColumn} appear more than once (${dup.repeatedRows} rows); ${dup.conflictGroups} with conflicting values.`
          : "Choose a key column to look for repeated keys."}
      </p>
      {conflicted.length > 0 && (
        <div className="mt-2">
          <p className="text-sm text-warn">
            {keyStrategy === "merge"
              ? "These rows disagree. Merging keeps the first non-blank value shown for each column."
              : keyStrategy === "report"
                ? "These rows disagree. They are all kept until you choose what to do."
                : `These rows disagree. Only the ${keyStrategy} row of each is kept.`}
          </p>
          <ul className="mt-2 max-h-56 space-y-2 overflow-auto rounded-md border border-border p-3 font-mono text-xs">
            {conflicted.slice(0, 50).map((g) => (
              <li key={g.key}>
                <span className="text-primary">{g.key}</span>{" "}
                <span className="text-muted-foreground">· {g.rows} rows</span>
                {g.conflicts.map((c) => (
                  <p key={c.column} className="break-words pl-3">
                    <span className="text-muted-foreground">{c.column}:</span> {c.values.join("  |  ")}
                  </p>
                ))}
              </li>
            ))}
          </ul>
        </div>
      )}

      {preview.warnings.length > 0 && (
        <ul className="mt-5 space-y-2">
          {preview.warnings.map((w) => (
            <li key={w} className="flex gap-2 rounded-md border border-warn p-3 text-sm text-warn">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              <span className="min-w-0 break-words">{w}</span>
            </li>
          ))}
        </ul>
      )}

      <h3 className="mt-6 font-display text-base font-semibold">
        {isApplied ? "Change report · applied" : "Change report · preview"}
      </h3>
      <ul className="mt-2 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2" data-testid="change-report">
        {RULE_ORDER.map((rule) => (
          <li key={rule} className="flex justify-between gap-3 border-b border-border py-1">
            <span className="min-w-0 text-muted-foreground">{RULE_LABELS[rule]}</span>
            <span className="shrink-0 font-mono">
              {report.counts[rule]} {rule === "exactDuplicates" || rule === "keyDuplicates" ? "rows" : "cells"}
            </span>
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

      <div className="mt-4" data-testid="unparsed">
        <p className="label-mono">
          could not be parsed · {preview.unparsedCells} value{preview.unparsedCells === 1 ? "" : "s"} kept unchanged
        </p>
        {preview.unparsed.length > 0 && (
          <ul className="mt-1 max-h-56 divide-y divide-border overflow-auto rounded-md border border-border font-mono text-xs">
            {preview.unparsed.slice(0, 100).map((u) => (
              <li key={`${u.column}|${u.value}|${u.reason}`} className="flex flex-wrap gap-x-3 px-3 py-1.5">
                <span className="text-muted-foreground">{u.column}</span>
                <span className="min-w-0 break-all text-warn">{u.value}</span>
                <span className="text-muted-foreground">
                  {u.reason}
                  {u.count > 1 ? ` · ×${u.count}` : ""}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:items-center">
        <Button onClick={onApply} disabled={pending === 0}>
          <Sparkles />
          {pending === 0
            ? "Nothing to clean"
            : `Apply cleaning · ${preview.changedCells} cells, ${rowsRemoved} rows removed`}
        </Button>
        <Button variant="ghost" onClick={onUndo} disabled={!canUndo}>
          <Undo2 /> Undo last change
        </Button>
      </div>
    </section>
  );
}
