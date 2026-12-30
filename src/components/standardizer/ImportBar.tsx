import { useId, useMemo, useRef, useState } from "react";
import {
  ClipboardPaste,
  Database,
  Download,
  FileSpreadsheet,
  FlaskConical,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import * as XLSX from "xlsx";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ResultTable } from "@/components/standardizer/ResultTable";
import { parseDelimited } from "@/lib/importers";
import { GENERAL_OPTIONS, PRESETS, PRESET_TOOLS, presetHints } from "@/lib/presets";
import { SAMPLE_OPTIONS, presetSample } from "@/lib/samples";
import type { Dataset, KeywordRule, Row } from "@/lib/standardizer";

type Props = {
  datasets: Dataset[];
  keywords: KeywordRule[];
  presetId: string;
  onSpreadsheet: (files: FileList) => void;
  onSql: (text: string, label: string) => void;
  onTable: (headers: string[], rows: Row[]) => void;
  onPreset: (id: string) => void;
  onSample: () => void;
  onRemove: (id: string) => void;
  onPurge: () => void;
};

// Builds the file in memory and hands it to the browser's download. Nothing is kept.
function downloadSheet(headers: string[], rows: string[][], name: string, format: "csv" | "xlsx") {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([headers, ...rows]), "template");
  XLSX.writeFile(book, name, { bookType: format });
}

export function ImportBar({
  datasets,
  keywords,
  presetId,
  onSpreadsheet,
  onSql,
  onTable,
  onPreset,
  onSample,
  onRemove,
  onPurge,
}: Props) {
  const xlsxInput = useRef<HTMLInputElement>(null);
  const sqlInput = useRef<HTMLInputElement>(null);
  const presetField = useId();
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasted, setPasted] = useState("");
  const [tableOpen, setTableOpen] = useState(false);
  const [tableText, setTableText] = useState("");

  const table = useMemo(() => parseDelimited(tableText), [tableText]);
  const hints = useMemo(() => presetHints(presetId), [presetId]);
  const standards = keywords.map((k) => k.standard);

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={() => xlsxInput.current?.click()}>
          <FileSpreadsheet /> Import spreadsheet or JSON
        </Button>
        <Button variant="secondary" onClick={() => sqlInput.current?.click()}>
          <Database /> Import SQL file
        </Button>
        <Button variant="outline" onClick={() => setPasteOpen(true)}>
          Paste SQL
        </Button>
        <Button variant="outline" onClick={() => setTableOpen(true)}>
          <ClipboardPaste /> Paste table
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline">
              <Download /> Download template
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="max-h-96 overflow-y-auto">
            <DropdownMenuLabel>Blank, with your standard keywords</DropdownMenuLabel>
            <DropdownMenuItem onSelect={() => downloadSheet(standards, [], "template.csv", "csv")}>
              Blank template (CSV)
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={() => downloadSheet(standards, [], "template.xlsx", "xlsx")}
            >
              Blank template (Excel)
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>Sample files · made-up data</DropdownMenuLabel>
            {SAMPLE_OPTIONS.map((s) => (
              <DropdownMenuItem
                key={s.id}
                onSelect={() => {
                  const sample = presetSample(s.id);
                  downloadSheet(sample.headers, sample.rows, `sample-${s.id}.csv`, "csv");
                }}
              >
                {s.label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        {datasets.length > 0 && (
          <Button variant="ghost" className="ml-auto text-destructive" onClick={onPurge}>
            <Trash2 /> Purge session
          </Button>
        )}
      </div>

      <p className="mt-3 flex items-center gap-2 text-sm text-muted-foreground">
        <ShieldCheck className="size-4 shrink-0 text-signal" />
        Your data never leaves this browser. AI mode sees column names only.
      </p>

      <div className="mt-4 rounded-md border border-border bg-surface-raised p-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <Label htmlFor={presetField} className="shrink-0">
            Exported from…
          </Label>
          <Select value={presetId} onValueChange={onPreset}>
            <SelectTrigger id={presetField} className="sm:max-w-80">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PRESET_TOOLS.map((tool) => (
                <SelectGroup key={tool}>
                  <SelectLabel>{tool}</SelectLabel>
                  {PRESETS.filter((p) => p.tool === tool).map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.tool} · {p.entity}
                    </SelectItem>
                  ))}
                </SelectGroup>
              ))}
              <SelectGroup>
                <SelectLabel>General</SelectLabel>
                {GENERAL_OPTIONS.map((o) => (
                  <SelectItem key={o.id} value={o.id}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          Export a CSV from the tool, then import it here. Nothing is uploaded.
        </p>
        {hints.length > 0 && (
          <div className="mt-3">
            <p className="label-mono">suggested mappings · review and edit below once imported</p>
            <ul className="mt-2 flex flex-wrap gap-1.5">
              {hints.map((h) => (
                <li
                  key={h.standard}
                  className="rounded border border-border px-2 py-0.5 font-mono text-xs"
                >
                  {h.source} <span className="text-muted-foreground">→</span>{" "}
                  <span className="text-primary">{h.standard}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <input
        ref={xlsxInput}
        type="file"
        accept=".xlsx,.xls,.csv,.tsv,.json,.jsonl,.ndjson"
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

      {datasets.length === 0 && (
        <div className="mt-4 flex flex-col items-start gap-3 rounded-md border border-dashed border-border p-4 sm:flex-row sm:items-center">
          <p className="min-w-0 flex-1 text-sm text-muted-foreground">
            Nothing loaded yet. Import a file, paste a table, or load two made-up, mismatched
            customer lists to see how it works.
          </p>
          <Button variant="secondary" className="shrink-0" onClick={onSample}>
            <FlaskConical /> Try with sample data
          </Button>
        </div>
      )}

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
      {datasets.some((ds) => ds.notes?.length) && (
        <ul className="mt-2 space-y-1 text-xs text-muted-foreground" data-testid="import-notes">
          {datasets
            .filter((ds) => ds.notes?.length)
            .map((ds) => (
              <li key={ds.id} className="break-words">
                <span className="font-mono">{ds.label}:</span> {ds.notes?.join(" · ")}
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

      <Dialog
        open={tableOpen}
        onOpenChange={(open) => {
          setTableOpen(open);
          if (!open) setTableText("");
        }}
      >
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Paste table</DialogTitle>
            <DialogDescription>
              Paste cells copied from Excel or Google Sheets, or CSV text. The first row is used
              as the column names. Read in your browser only; nothing is uploaded or stored.
            </DialogDescription>
          </DialogHeader>
          <Textarea
            value={tableText}
            onChange={(e) => setTableText(e.target.value)}
            rows={7}
            aria-label="Pasted table"
            className="font-mono text-xs whitespace-pre"
            placeholder={"Full Name\tE-Mail\tTown\nAda Okafor\tada@example.com\tLisbon"}
          />
          {table && (
            <div className="min-w-0">
              <p className="label-mono mb-2">
                {table.delimiterName} · {table.rows.length} row{table.rows.length === 1 ? "" : "s"}{" "}
                · {table.headers.length} column{table.headers.length === 1 ? "" : "s"} · preview
                of first {Math.min(5, table.rows.length)}
              </p>
              {table.rows.length > 0 ? (
                <ResultTable headers={table.headers} rows={table.rows.slice(0, 5)} />
              ) : (
                <p className="text-sm text-muted-foreground">
                  Only a header row so far. Paste at least one row of data under it.
                </p>
              )}
            </div>
          )}
          <DialogFooter>
            <Button
              disabled={!table || table.rows.length === 0}
              onClick={() => {
                if (!table) return;
                onTable(table.headers, table.rows);
                setTableText("");
                setTableOpen(false);
              }}
            >
              Load table
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
