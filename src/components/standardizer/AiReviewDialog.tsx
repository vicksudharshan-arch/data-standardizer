import { useState } from "react";
import { Plus, Sparkles, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { AiSuggestion } from "@/lib/ai-standardize.functions";

export type ReviewRow = AiSuggestion & { current: string | null };

export function AiReviewDialog({
  open,
  onOpenChange,
  rows,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  rows: ReviewRow[];
  onConfirm: (rows: ReviewRow[]) => void;
}) {
  const [edited, setEdited] = useState<ReviewRow[]>(rows);
  const [newSource, setNewSource] = useState("");
  const [newStandard, setNewStandard] = useState("");

  // Reset local state whenever a fresh set of suggestions arrives.
  const [seed, setSeed] = useState(rows);
  if (seed !== rows) {
    setSeed(rows);
    setEdited(rows);
  }

  const addRow = () => {
    const source = newSource.trim();
    const standard = newStandard.trim();
    if (!source || !standard) return;
    setEdited((prev) => [
      ...prev.filter((r) => r.source !== source),
      { source, standard, is_new_keyword: true, reason: "added manually", current: null },
    ]);
    setNewSource("");
    setNewStandard("");
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl">
        <DialogHeader className="shrink-0 border-b border-border p-5">
          <DialogTitle className="flex items-center gap-2 font-display">
            <Sparkles className="size-4 text-primary" /> Confirm AI standardization
          </DialogTitle>
          <DialogDescription>
            Only column wording was analysed — no row data left this tab. Remove anything you
            disagree with, or add your own pairing before applying.
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="px-5">
            {edited.length === 0 ? (
              <p className="py-6 text-sm text-muted-foreground">No changes queued.</p>
            ) : (
              <ul className="divide-y divide-border">
                {edited.map((r) => (
                  <li key={r.source} className="flex items-center gap-3 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-mono text-sm">
                        {r.source} <span className="text-muted-foreground">→</span>{" "}
                        <span className="text-primary">{r.standard}</span>
                      </p>
                      <p className="label-mono truncate">
                        {r.current ? `was ${r.current}` : "was unmapped"}
                        {r.is_new_keyword ? " · new keyword" : ""} · {r.reason}
                      </p>
                    </div>
                    <button
                      aria-label={`Remove ${r.source}`}
                      onClick={() => setEdited((prev) => prev.filter((x) => x.source !== r.source))}
                      className="text-muted-foreground transition-colors hover:text-destructive"
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="flex flex-col gap-2 border-t border-border p-5 sm:flex-row">
            <Input
              value={newSource}
              onChange={(e) => setNewSource(e.target.value)}
              placeholder="column wording"
              className="font-mono"
            />
            <Input
              value={newStandard}
              onChange={(e) => setNewStandard(e.target.value)}
              placeholder="standard_keyword"
              className="font-mono"
              onKeyDown={(e) => e.key === "Enter" && addRow()}
            />
            <Button variant="secondary" onClick={addRow}>
              <Plus /> Add
            </Button>
          </div>
        </div>

        <DialogFooter className="shrink-0 border-t border-border p-5">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={() => onConfirm(edited)} disabled={!edited.length}>
            Apply {edited.length} change{edited.length === 1 ? "" : "s"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
