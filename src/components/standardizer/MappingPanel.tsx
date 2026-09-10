import { useState } from "react";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { HeaderMapping, KeywordRule } from "@/lib/standardizer";

const UNMAPPED = "__unmapped__";

const methodTone: Record<HeaderMapping["method"], string> = {
  exact: "text-signal",
  synonym: "text-signal",
  fuzzy: "text-warn",
  manual: "text-primary",
  unmatched: "text-destructive",
};

export function MappingPanel({
  mappings,
  keywords,
  onChange,
}: {
  mappings: HeaderMapping[];
  keywords: KeywordRule[];
  onChange: (source: string, standard: string | null) => void;
}) {
  if (!mappings.length) return null;
  return (
    <section className="panel p-5">
      <h2 className="font-display text-lg font-semibold">Keyword mapping</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Flexible column wording resolved to the standard keywords. Override anything that
        looks wrong.
      </p>
      <div className="mt-4 divide-y divide-border">
        {mappings.map((m) => (
          <div key={m.source} className="grid grid-cols-1 gap-2 py-3 sm:grid-cols-[1fr_auto_1fr]">
            <div className="min-w-0">
              <p className="truncate font-mono text-sm">{m.source}</p>
              <p className={`label-mono ${methodTone[m.method]}`}>
                {m.method}
                {m.method === "fuzzy" ? ` · ${Math.round(m.confidence * 100)}%` : ""}
              </p>
            </div>
            <span className="hidden self-center text-muted-foreground sm:block">→</span>
            <Select
              value={m.standard ?? UNMAPPED}
              onValueChange={(v) => onChange(m.source, v === UNMAPPED ? null : v)}
            >
              <SelectTrigger className="font-mono">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={UNMAPPED}>— keep original / skip —</SelectItem>
                {keywords.map((k) => (
                  <SelectItem key={k.standard} value={k.standard} className="font-mono">
                    {k.standard}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ))}
      </div>
    </section>
  );
}

export function KeywordEditor({
  keywords,
  onAdd,
  onRemove,
}: {
  keywords: KeywordRule[];
  onAdd: (rule: KeywordRule) => void;
  onRemove: (standard: string) => void;
}) {
  const [standard, setStandard] = useState("");
  const [synonyms, setSynonyms] = useState("");

  const submit = () => {
    const name = standard.trim();
    if (!name) return;
    onAdd({
      standard: name,
      synonyms: synonyms
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    });
    setStandard("");
    setSynonyms("");
  };

  return (
    <section className="panel p-5">
      <h2 className="font-display text-lg font-semibold">Standard keywords</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        The vocabulary every import is snapped to. Add your own with comma-separated
        alternatives.
      </p>
      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        <Input
          value={standard}
          onChange={(e) => setStandard(e.target.value)}
          placeholder="standard_keyword"
          className="font-mono sm:max-w-56"
        />
        <Input
          value={synonyms}
          onChange={(e) => setSynonyms(e.target.value)}
          placeholder="alt wording, another one"
          onKeyDown={(e) => e.key === "Enter" && submit()}
        />
        <Button onClick={submit} variant="secondary">
          <Plus /> Add
        </Button>
      </div>
      <ul className="mt-4 flex flex-wrap gap-2">
        {keywords.map((k) => (
          <li
            key={k.standard}
            className="group flex items-center gap-2 rounded-md border border-border bg-surface-raised px-2.5 py-1"
            title={k.synonyms.join(", ")}
          >
            <span className="font-mono text-xs">{k.standard}</span>
            <span className="label-mono">{k.synonyms.length}</span>
            <button
              onClick={() => onRemove(k.standard)}
              aria-label={`Remove ${k.standard}`}
              className="text-muted-foreground transition-colors hover:text-destructive"
            >
              <X className="size-3" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
