import { useMemo, useState } from "react";
import { Combine, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { findMergeConflicts, suggestMerges, type Table } from "@/lib/cleaning";

export function ColumnsPanel({
  table,
  onMerge,
}: {
  table: Table;
  onMerge: (columns: string[], target: string) => void;
}) {
  const [picked, setPicked] = useState<string[]>([]);
  const [name, setName] = useState("");

  const chosen = table.headers.filter((h) => picked.includes(h));
  const suggestions = useMemo(() => suggestMerges(table), [table]);
  const filled = useMemo(() => {
    const out: Record<string, number> = {};
    for (const h of table.headers) out[h] = table.rows.filter((r) => (r[h] ?? "") !== "").length;
    return out;
  }, [table]);
  const conflicts = useMemo(
    () => (chosen.length > 1 ? findMergeConflicts(table, chosen) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [table, chosen.join("\u0001")],
  );

  const target = name.trim() || chosen[0] || "";
  const taken = !!target && table.headers.includes(target) && !chosen.includes(target);

  const toggle = (h: string) =>
    setPicked((prev) => (prev.includes(h) ? prev.filter((x) => x !== h) : [...prev, h]));

  const run = (columns: string[], to: string) => {
    onMerge(columns, to);
    setPicked([]);
    setName("");
  };

  return (
    <section className="panel p-5">
      <h2 className="font-display text-lg font-semibold">Merge or rename columns</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Tick the columns that mean the same thing and give them one name. Tick a single column to
        rename it. Blank cells never overwrite a value.
      </p>

      {suggestions.length > 0 && (
        <ul className="mt-4 space-y-2">
          {suggestions.map((s) => (
            <li
              key={s.columns.join("|")}
              className="flex flex-col gap-2 rounded-md border border-border bg-surface-raised p-3 sm:flex-row sm:items-center"
            >
              <p className="min-w-0 flex-1 text-sm">
                <span className="label-mono">looks like the same thing</span>
                <br />
                <span className="font-mono break-words">
                  {s.columns.join(" + ")} <span className="text-muted-foreground">→</span>{" "}
                  <span className="text-primary">{s.target}</span>
                </span>
                <span className="text-muted-foreground">
                  {" "}
                  · {s.conflicts === 0 ? "no conflicting rows" : `${s.conflicts} conflicting rows`}
                </span>
              </p>
              {s.conflicts === 0 ? (
                <Button variant="secondary" className="shrink-0" onClick={() => run(s.columns, s.target)}>
                  <Combine /> Merge into {s.target}
                </Button>
              ) : (
                <Button
                  variant="secondary"
                  className="shrink-0"
                  onClick={() => {
                    setPicked(s.columns);
                    setName(s.target);
                  }}
                >
                  Review conflicts
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}

      <ul className="mt-4 flex flex-wrap gap-2">
        {table.headers.map((h) => (
          <li key={h}>
            <label className="flex cursor-pointer items-center gap-2 rounded-md border border-border bg-surface-raised px-2.5 py-1.5">
              <Checkbox checked={picked.includes(h)} onCheckedChange={() => toggle(h)} />
              <span className="font-mono text-xs break-all">{h}</span>
              <span className="label-mono">
                {filled[h] ?? 0}/{table.rows.length}
              </span>
            </label>
          </li>
        ))}
      </ul>

      {chosen.length > 0 && (
        <div className="mt-4 space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input
              aria-label="New column name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={chosen[0] ?? "column_name"}
              className="font-mono sm:max-w-64"
            />
            <Button
              onClick={() => run(chosen, target)}
              disabled={!target || (chosen.length === 1 && target === chosen[0])}
            >
              {chosen.length > 1 ? <Combine /> : <Pencil />}
              {chosen.length > 1 ? `Merge ${chosen.length} columns` : "Rename column"}
            </Button>
          </div>
          {taken && (
            <p className="text-sm text-warn">
              {target} already exists, so it will be merged in as well.
            </p>
          )}
          {conflicts &&
            (conflicts.total === 0 ? (
              <p className="text-sm text-muted-foreground">
                No row has different values in these columns.
              </p>
            ) : (
              <div>
                <p className="text-sm text-warn">
                  {conflicts.total} row{conflicts.total === 1 ? " has" : "s have"} different values
                  in these columns. Merging keeps the value from the left-most column ({chosen[0]}).
                </p>
                <div className="mt-2 max-h-64 overflow-auto rounded-md border border-border">
                  <table className="w-full border-collapse text-left font-mono text-xs">
                    <thead className="sticky top-0 bg-surface-raised">
                      <tr>
                        <th className="label-mono border-b border-border px-3 py-2">row</th>
                        {chosen.map((c) => (
                          <th key={c} className="border-b border-l border-border px-3 py-2 whitespace-nowrap text-primary">
                            {c}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {conflicts.rows.map((c) => (
                        <tr key={c.row}>
                          <td className="border-b border-border px-3 py-1.5 text-muted-foreground">{c.row}</td>
                          {chosen.map((col) => (
                            <td key={col} className="border-b border-l border-border px-3 py-1.5">
                              {c.values[col]}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {conflicts.total > conflicts.rows.length && (
                  <p className="label-mono mt-1">
                    showing first {conflicts.rows.length} of {conflicts.total}
                  </p>
                )}
              </div>
            ))}
        </div>
      )}
    </section>
  );
}
