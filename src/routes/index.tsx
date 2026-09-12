import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  Download,
  Keyboard,
  Layers,
  Loader2,
  ShieldCheck,
  Sparkles,
  Table2,
} from "lucide-react";
import * as XLSX from "xlsx";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { ImportBar } from "@/components/standardizer/ImportBar";
import { KeywordEditor, MappingPanel } from "@/components/standardizer/MappingPanel";
import { ResultTable } from "@/components/standardizer/ResultTable";
import { AiReviewDialog, type ReviewRow } from "@/components/standardizer/AiReviewDialog";
import { suggestMappings } from "@/lib/ai-standardize.functions";
import {
  DEFAULT_KEYWORDS,
  buildMappings,
  matchHeader,
  parseSqlDump,
  standardizeAndMerge,
  type Dataset,
  type HeaderMapping,
  type KeywordRule,
  type Row,
} from "@/lib/standardizer";


export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Schema Forge — Excel & SQL Keyword Standardizer" },
      {
        name: "description",
        content:
          "Merge spreadsheets and SQL dumps, snap loose column wording to standard keywords, and export a clean table. Fully in-browser, nothing stored.",
      },
      { property: "og:title", content: "Schema Forge — Excel & SQL Keyword Standardizer" },
      {
        property: "og:description",
        content:
          "Merge spreadsheets and SQL dumps, snap loose column wording to standard keywords, and export a clean table. Fully in-browser, nothing stored.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

type Mode = "manual" | "ai";

function Index() {
  const [mode, setMode] = useState<Mode>("manual");
  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const [keywords, setKeywords] = useState<KeywordRule[]>(DEFAULT_KEYWORDS);
  const [overrides, setOverrides] = useState<Record<string, string | null>>({});
  const [dropUnmapped, setDropUnmapped] = useState(false);
  const [dedupe, setDedupe] = useState(true);
  const [built, setBuilt] = useState<{ headers: string[]; rows: Row[] } | null>(null);
  const [aiRows, setAiRows] = useState<ReviewRow[]>([]);
  const [aiOpen, setAiOpen] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const runSuggest = useServerFn(suggestMappings);


  const sourceHeaders = useMemo(() => {
    const all: string[] = [];
    for (const ds of datasets) for (const h of ds.headers) if (!all.includes(h)) all.push(h);
    return all;
  }, [datasets]);

  const mappings = useMemo<HeaderMapping[]>(() => {
    return buildMappings(sourceHeaders, keywords).map((m) =>
      m.source in overrides
        ? { ...m, standard: overrides[m.source] ?? null, confidence: 1, method: "manual" as const }
        : m,
    );
  }, [sourceHeaders, keywords, overrides]);

  const mappingIndex = useMemo(
    () => Object.fromEntries(mappings.map((m) => [m.source, m])),
    [mappings],
  );

  const totalRows = datasets.reduce((n, d) => n + d.rows.length, 0);
  const matched = mappings.filter((m) => m.standard).length;

  const addDatasets = (next: Dataset[]) => {
    if (!next.length) {
      toast.error("Nothing readable found in that file.");
      return;
    }
    setDatasets((prev) => [...prev, ...next]);
    setBuilt(null);
    toast.success(`Loaded ${next.length} table${next.length > 1 ? "s" : ""} into memory.`);
  };

  const handleSpreadsheet = async (files: FileList) => {
    const next: Dataset[] = [];
    for (const file of Array.from(files)) {
      try {
        const book = XLSX.read(await file.arrayBuffer(), { type: "array" });
        for (const name of book.SheetNames) {
          const sheet = book.Sheets[name];
          if (!sheet) continue;
          const raw = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
            defval: "",
            raw: false,
          });
          const firstRow = raw[0];
          if (!firstRow) continue;
          const headers = Object.keys(firstRow).filter((h) => h.trim() !== "");
          next.push({
            id: `xl-${name}-${Math.random().toString(36).slice(2, 8)}`,
            origin: "spreadsheet",
            label: book.SheetNames.length > 1 ? `${file.name} · ${name}` : file.name,
            headers,
            rows: raw.map((r) => {
              const row: Row = {};
              for (const h of headers) row[h] = String(r[h] ?? "").trim();
              return row;
            }),
          });
        }
      } catch {
        toast.error(`Could not read ${file.name}.`);
      }
    }
    addDatasets(next);
  };

  const handleSql = (text: string, label: string) => {
    const parsed = parseSqlDump(text).map((ds) => ({ ...ds, label: `${label} · ${ds.label}` }));
    addDatasets(parsed);
  };

  const purge = () => {
    setDatasets([]);
    setOverrides({});
    setBuilt(null);
    toast.success("Session wiped. No copy of that data remains.");
  };

  const askAi = async () => {
    if (!sourceHeaders.length) return;
    setAiBusy(true);
    try {
      const { suggestions } = await runSuggest({
        data: { headers: sourceHeaders, keywords: keywords.map((k) => k.standard) },
      });
      const rows: ReviewRow[] = suggestions
        .map((s) => ({ ...s, current: mappingIndex[s.source]?.standard ?? null }))
        .filter((s) => s.standard !== s.current);
      if (!rows.length) {
        toast.success("AI agrees with every current mapping.");
        return;
      }
      setAiRows(rows);
      setAiOpen(true);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "AI mapping failed.");
    } finally {
      setAiBusy(false);
    }
  };

  const applyAi = (rows: ReviewRow[]) => {
    setKeywords((prev) => {
      const next = [...prev];
      for (const r of rows) {
        if (!next.some((k) => k.standard === r.standard)) {
          next.push({ standard: r.standard, synonyms: [r.source] });
        }
      }
      return next;
    });
    setOverrides((prev) => {
      const next = { ...prev };
      for (const r of rows) next[r.source] = r.standard;
      return next;
    });
    setBuilt(null);
    setAiOpen(false);
    toast.success(`Applied ${rows.length} AI mapping${rows.length === 1 ? "" : "s"}.`);
  };


  const build = () => {
    const result = standardizeAndMerge(datasets, mappingIndex, { dropUnmapped, dedupe });
    setBuilt(result);
    toast.success(`Standardized table built · ${result.rows.length} rows.`);
  };

  const exportFile = (format: "xlsx" | "csv") => {
    if (!built) return;
    const sheet = XLSX.utils.json_to_sheet(built.rows, { header: built.headers });
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, "standardized");
    XLSX.writeFile(book, `standardized.${format}`, { bookType: format });
    purge();
  };

  return (
    <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6 sm:py-14">
      <header className="panel p-6">
        <p className="label-mono">in-browser · zero retention</p>
        <h1 className="mt-2 font-display text-3xl font-bold tracking-tight sm:text-4xl">
          Schema Forge
        </h1>
        <p className="mt-3 max-w-2xl text-muted-foreground">
          Drop in spreadsheets and SQL dumps, let loose column wording snap to your standard
          keywords, merge everything into one table, then export. The moment you export, the
          session is wiped.
        </p>
        <div className="mt-5 flex flex-wrap gap-3">
          <Stat icon={<Layers className="size-4" />} label="tables" value={datasets.length} />
          <Stat icon={<Table2 className="size-4" />} label="rows in memory" value={totalRows} />
          <Stat
            icon={<ShieldCheck className="size-4" />}
            label="columns matched"
            value={`${matched}/${sourceHeaders.length}`}
          />
        </div>
      </header>

      <div className="mt-6 space-y-6">
        <div className="panel flex gap-2 p-2">
          <button
            type="button"
            onClick={() => setMode("manual")}
            className={`flex flex-1 items-center justify-center gap-2 rounded-md px-4 py-2.5 font-display text-sm font-semibold transition-colors ${
              mode === "manual"
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:bg-surface-raised"
            }`}
          >
            <Keyboard className="size-4" /> Manual conversion
          </button>
          <button
            type="button"
            onClick={() => setMode("ai")}
            className={`flex flex-1 items-center justify-center gap-2 rounded-md px-4 py-2.5 font-display text-sm font-semibold transition-colors ${
              mode === "ai"
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:bg-surface-raised"
            }`}
          >
            <Sparkles className="size-4" /> AI assisted conformity
          </button>
        </div>

        {mode === "manual" ? (
          <section className="panel p-5">
            <h2 className="font-display text-lg font-semibold">Manual keyword conversion</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Import your sources, then snap loose column wording to the standard keywords below.
              {datasets.length === 0 && " Import or paste a source first to enable apply."}
            </p>
            <div className="mt-4 space-y-4">
              <ImportBar
                datasets={datasets}
                onSpreadsheet={handleSpreadsheet}
                onSql={handleSql}
                onRemove={(id) => {
                  setDatasets((prev) => prev.filter((d) => d.id !== id));
                  setBuilt(null);
                }}
                onPurge={purge}
              />
              <KeywordEditor
                keywords={keywords}
                onAdd={(rule) => {
                  setKeywords((prev) => [...prev.filter((k) => k.standard !== rule.standard), rule]);
                  setBuilt(null);
                }}
                onRemove={(standard) => {
                  setKeywords((prev) => prev.filter((k) => k.standard !== standard));
                  setOverrides((prev) =>
                    Object.fromEntries(Object.entries(prev).filter(([, v]) => v !== standard)),
                  );
                  setBuilt(null);
                }}
              />
              <Button onClick={build} disabled={datasets.length === 0}>
                <Table2 /> Apply manual standardization
              </Button>
            </div>
          </section>
        ) : (
          <section className="panel p-5">
            <h2 className="font-display text-lg font-semibold">AI assisted data conformity</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Import your sources, then let AI propose a standard keyword for every column. Only
              column wording is sent — never row data — and you confirm every change.
              {sourceHeaders.length === 0 && " Import a source first to enable the AI pass."}
            </p>
            <div className="mt-4 space-y-4">
              <ImportBar
                datasets={datasets}
                onSpreadsheet={handleSpreadsheet}
                onSql={handleSql}
                onRemove={(id) => {
                  setDatasets((prev) => prev.filter((d) => d.id !== id));
                  setBuilt(null);
                }}
                onPurge={purge}
              />
              <Button
                onClick={askAi}
                disabled={aiBusy || sourceHeaders.length === 0}
              >
                {aiBusy ? <Loader2 className="animate-spin" /> : <Sparkles />}
                {aiBusy ? "Analysing…" : "AI standardize columns"}
              </Button>
            </div>
          </section>
        )}

        <AiReviewDialog open={aiOpen} onOpenChange={setAiOpen} rows={aiRows} onConfirm={applyAi} />


        <MappingPanel
          mappings={mappings}
          keywords={keywords}
          onChange={(source, standard) => {
            setOverrides((prev) => {
              const auto = matchHeader(source, keywords);
              if (auto.standard === standard) {
                const { [source]: _drop, ...rest } = prev;
                return rest;
              }
              return { ...prev, [source]: standard };
            });
            setBuilt(null);
          }}
        />

        {datasets.length > 0 && (
          <section className="panel p-5">
            <div className="flex flex-wrap items-center gap-6">
              <div className="flex items-center gap-2">
                <Switch id="dedupe" checked={dedupe} onCheckedChange={setDedupe} />
                <Label htmlFor="dedupe">Remove duplicate rows on merge</Label>
              </div>
              <div className="flex items-center gap-2">
                <Switch id="drop" checked={dropUnmapped} onCheckedChange={setDropUnmapped} />
                <Label htmlFor="drop">Drop columns with no standard keyword</Label>
              </div>
              <Button className="ml-auto" onClick={build}>
                <Table2 /> Build standardized table
              </Button>
            </div>
          </section>
        )}

        {built && (
          <section className="panel p-5">
            <div className="mb-4 flex flex-wrap items-center gap-3">
              <div>
                <h2 className="font-display text-lg font-semibold">Standardized table</h2>
                <p className="label-mono">
                  display only · {built.rows.length} rows · {built.headers.length} columns
                </p>
              </div>
              <div className="ml-auto flex gap-2">
                <Button variant="secondary" onClick={() => exportFile("csv")}>
                  <Download /> CSV
                </Button>
                <Button onClick={() => exportFile("xlsx")}>
                  <Download /> Excel
                </Button>
              </div>
            </div>
            <ResultTable headers={built.headers} rows={built.rows} />
            <p className="mt-3 text-xs text-muted-foreground">
              Exporting downloads the file and immediately clears every loaded table from this
              page.
            </p>
          </section>
        )}

        <footer className="panel p-5">
          <p className="label-mono">privacy model</p>
          <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
            <li>· Files are parsed in your browser tab; no server, no upload, no database.</li>
            <li>· Nothing is written to local storage, cookies or any cache.</li>
            <li>· The built table is display-only state that dies with the tab.</li>
            <li>· Export wipes the session, leaving no record anywhere but your download.</li>
          </ul>
        </footer>
      </div>
    </main>
  );
}

function Stat({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: number | string;
}) {
  return (
    <div className="flex items-center gap-2 rounded-md border border-border bg-surface-raised px-3 py-2">
      <span className="text-primary">{icon}</span>
      <span className="font-mono text-sm">{value}</span>
      <span className="label-mono">{label}</span>
    </div>
  );
}
