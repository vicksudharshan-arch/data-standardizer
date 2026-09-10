import { useRef, useState } from "react";
import { Database, FileSpreadsheet, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { Dataset } from "@/lib/standardizer";

type Props = {
  datasets: Dataset[];
  onSpreadsheet: (files: FileList) => void;
  onSql: (text: string, label: string) => void;
  onRemove: (id: string) => void;
  onPurge: () => void;
};

export function ImportBar({ datasets, onSpreadsheet, onSql, onRemove, onPurge }: Props) {
  const xlsxInput = useRef<HTMLInputElement>(null);
  const sqlInput = useRef<HTMLInputElement>(null);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasted, setPasted] = useState("");

  return (
    <section className="panel p-5">
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={() => xlsxInput.current?.click()}>
          <FileSpreadsheet /> Import spreadsheet
        </Button>
        <Button variant="secondary" onClick={() => sqlInput.current?.click()}>
          <Database /> Import SQL database
        </Button>
        <Button variant="outline" onClick={() => setPasteOpen(true)}>
          Paste SQL
        </Button>
        {datasets.length > 0 && (
          <Button variant="ghost" className="ml-auto text-destructive" onClick={onPurge}>
            <Trash2 /> Purge session
          </Button>
        )}
      </div>

      <input
        ref={xlsxInput}
        type="file"
        accept=".xlsx,.xls,.csv,.tsv"
        multiple
        hidden
        onChange={(e) => {
          if (e.target.files?.length) onSpreadsheet(e.target.files);
          e.target.value = "";
        }}
      />
      <input
        ref={sqlInput}
        type="file"
        accept=".sql,.txt"
        multiple
        hidden
        onChange={async (e) => {
          const files = Array.from(e.target.files ?? []);
          for (const file of files) onSql(await file.text(), file.name);
          e.target.value = "";
        }}
      />

      {datasets.length > 0 && (
        <ul className="mt-4 flex flex-wrap gap-2">
          {datasets.map((ds) => (
            <li
              key={ds.id}
              className="flex items-center gap-2 rounded-md border border-border bg-surface-raised px-3 py-1.5"
            >
              {ds.origin === "sql" ? (
                <Database className="size-3.5 text-signal" />
              ) : (
                <FileSpreadsheet className="size-3.5 text-primary" />
              )}
              <span className="font-mono text-xs">{ds.label}</span>
              <span className="label-mono">
                {ds.rows.length} rows / {ds.headers.length} cols
              </span>
              <button
                onClick={() => onRemove(ds.id)}
                aria-label={`Remove ${ds.label}`}
                className="text-muted-foreground transition-colors hover:text-destructive"
              >
                <X className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <Dialog open={pasteOpen} onOpenChange={setPasteOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Paste SQL statements</DialogTitle>
            <DialogDescription>
              CREATE TABLE and INSERT statements are read in your browser only. Nothing is
              uploaded or stored.
            </DialogDescription>
          </DialogHeader>
          <Textarea
            value={pasted}
            onChange={(e) => setPasted(e.target.value)}
            rows={10}
            className="font-mono text-xs"
            placeholder={"INSERT INTO customers (id, full_name, e-mail) VALUES (1, 'Ada', 'ada@x.io');"}
          />
          <DialogFooter>
            <Button
              onClick={() => {
                if (pasted.trim()) onSql(pasted, "pasted SQL");
                setPasted("");
                setPasteOpen(false);
              }}
            >
              Load statements
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
