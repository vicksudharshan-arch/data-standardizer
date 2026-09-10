import type { Row } from "@/lib/standardizer";

export function ResultTable({ headers, rows }: { headers: string[]; rows: Row[] }) {
  const preview = rows.slice(0, 200);
  return (
    <div className="overflow-auto rounded-md border border-border" style={{ maxHeight: 520 }}>
      <table className="w-full border-collapse text-left text-sm">
        <thead className="sticky top-0 z-10 bg-surface-raised">
          <tr>
            <th className="label-mono border-b border-border px-3 py-2">#</th>
            {headers.map((h) => (
              <th
                key={h}
                className="border-b border-l border-border px-3 py-2 font-mono text-xs font-medium whitespace-nowrap text-primary"
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="font-mono text-xs">
          {preview.map((row, i) => (
            <tr key={i} className="odd:bg-surface">
              <td className="border-b border-border px-3 py-1.5 text-muted-foreground">
                {i + 1}
              </td>
              {headers.map((h) => (
                <td
                  key={h}
                  className="max-w-72 truncate border-b border-l border-border px-3 py-1.5"
                  title={row[h]}
                >
                  {row[h]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length > preview.length && (
        <p className="label-mono bg-surface-raised px-3 py-2">
          showing first {preview.length} of {rows.length} rows · export includes all
        </p>
      )}
    </div>
  );
}
