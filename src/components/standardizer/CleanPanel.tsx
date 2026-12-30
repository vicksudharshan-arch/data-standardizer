import { Eraser, Sparkles, Undo2 } from "lucide-react";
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
import type { CleanResult, KeyStrategy, Unparsed } from "@/lib/cleaning";
import { CommitInput } from "./CommitInput";

const NO_KEY = "__none__";

const STRATEGY_LABELS: Record<KeyStrategy, string> = {
  report: "Only show them, keep every row",
  first: "Keep the first row",
  last: "Keep the last row",
  merge: "Merge non-blank values into one record",
};

/** The optional second step: duplicates, repeated records and flagged values. */
export function CleanPanel({
  headers,
  rowCount,
  exact,
  onExact,
  keyColumn,
  onKeyColumn,
  keyStrategy,
  onKeyStrategy,
  preview,
  applied,
  onApply,
  flagged,
  flaggedCells,
  onResolve,
  onBlankAll,
  onUndo,
  canUndo,
}: {
  headers: string[];
  rowCount: number;
  exact: boolean;
  onExact: (on: boolean) => void;
  keyColumn: string | null;
  onKeyColumn: (column: string | null) => void;
  keyStrategy: KeyStrategy;
  onKeyStrategy: (strategy: KeyStrategy) => void;
  preview: CleanResult;
  applied: CleanResult | null;
  onApply: () => void;
  flagged: Unparsed[];
  flaggedCells: number;
  onResolve: (column: string, value: string, replacement: string) => void;
  onBlankAll: () => void;
  onUndo: () => void;
  canUndo: boolean;
}) {
  const rowsRemoved = rowCount - preview.table.rows.length;
  const dup = preview.duplicates;
  const conflicted = dup.groups.filter((g) => g.conflicts.length > 0);
  const done = rowsRemoved === 0 && applied;

  return (
    <section className="panel p-5">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-display text-lg font-semibold">Clean data</h2>
        <span className="label-mono">optional second step</span>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">
        Remove duplicates, merge repeated records and resolve flagged values. No row is removed
        until you press Apply, and every step can be undone.
      </p>

      <h3 className="mt-5 font-display text-base font-semibold">Duplicates and repeated records</h3>
      <div className="mt-3 flex items-center gap-2">
        <Switch id="exact-duplicates" checked={exact} onCheckedChange={onExact} />
        <Label htmlFor="exact-duplicates">Remove exact duplicate rows</Label>
      </div>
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
        {exact ? `${dup.exactRemoved} exact duplicate row${dup.exactRemoved === 1 ? "" : "s"} found. ` : ""}
        {dup.keyColumn
          ? dup.groupCount === 0
            ? `No repeated values in ${dup.keyColumn}.`
            : `${dup.groupCount} value${dup.groupCount === 1 ? "" : "s"} of ${dup.keyColumn} appear more than once (${dup.repeatedRows} rows); ${dup.conflictGroups} with conflicting values.`
          : "Choose a key column to look for repeated records."}
        {done ? ` Last applied: ${applied.counts.exactDuplicates + applied.counts.keyDuplicates} rows removed.` : ""}
      </p>
      {conflicted.length > 0 && (
        <div className="mt-2">
          <p className="text-sm text-warn">
            {keyStrategy === "merge"
              ? "These records disagree. Merging keeps the first non-blank value shown for each column."
              : keyStrategy === "report"
                ? "These records disagree. They are all kept until you choose what to do."
                : `These records disagree. Only the ${keyStrategy} row of each is kept.`}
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
      <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center">
        <Button onClick={onApply} disabled={rowsRemoved === 0}>
          <Sparkles />
          {rowsRemoved === 0 ? "No rows to remove" : `Apply · remove ${rowsRemoved} row${rowsRemoved === 1 ? "" : "s"}`}
        </Button>
        <Button variant="ghost" onClick={onUndo} disabled={!canUndo}>
          <Undo2 /> Undo last change
        </Button>
      </div>

      <h3 className="mt-6 font-display text-base font-semibold">Flagged values</h3>
      <div data-testid="unparsed">
        <p className="mt-1 text-sm text-muted-foreground">
          {flaggedCells === 0
            ? "Nothing is flagged."
            : `${flaggedCells} value${flaggedCells === 1 ? "" : "s"} could not be read. They stay in the table as written until you type a replacement or make them blank.`}
        </p>
        {flagged.length > 0 && (
          <ul className="mt-2 max-h-80 divide-y divide-border overflow-auto rounded-md border border-border">
            {flagged.slice(0, 100).map((u) => (
              <li
                key={`${u.column}|${u.value}|${u.reason}`}
                className="grid grid-cols-1 gap-2 px-3 py-2 sm:grid-cols-[minmax(0,1fr)_12rem_auto] sm:items-center"
              >
                <p className="min-w-0 font-mono text-xs break-words">
                  <span className="text-muted-foreground">{u.column}:</span>{" "}
                  <span className="text-warn">{u.value}</span>{" "}
                  <span className="text-muted-foreground">
                    · {u.reason}
                    {u.count > 1 ? ` · ×${u.count}` : ""}
                  </span>
                </p>
                <CommitInput
                  aria-label={`Replacement for ${u.value} in ${u.column}`}
                  placeholder="replace with…"
                  className="h-8 font-mono text-xs"
                  value=""
                  onCommit={(next) => next.trim() && onResolve(u.column, u.value, next.trim())}
                />
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={`Make ${u.value} in ${u.column} blank`}
                  onClick={() => onResolve(u.column, u.value, "")}
                >
                  <Eraser /> Blank
                </Button>
              </li>
            ))}
          </ul>
        )}
        {flaggedCells > 0 && (
          <Button variant="secondary" size="sm" className="mt-3 max-w-full" onClick={onBlankAll}>
            <Eraser /> Blank flagged numbers and dates
          </Button>
        )}
      </div>
    </section>
  );
}
