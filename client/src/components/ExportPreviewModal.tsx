import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Download, Eye, FileSpreadsheet, FileText } from "lucide-react";

type TablePreviewSheet = {
  sheetName: string;
  headers: string[];
  rows: (string | number | null | undefined)[][];
  totalRows: number;
};

type ExportPreviewRequest =
  | {
      kind: "table";
      title: string;
      filename: string;
      sheets: TablePreviewSheet[];
      onConfirm: () => void;
    }
  | {
      kind: "pdf";
      title: string;
      filename: string;
      blob: Blob;
      onConfirm: () => void;
    };

type Listener = (req: ExportPreviewRequest | null) => void;

let currentRequest: ExportPreviewRequest | null = null;
const listeners = new Set<Listener>();

function emit(req: ExportPreviewRequest | null) {
  currentRequest = req;
  listeners.forEach((fn) => fn(req));
}

const MAX_PREVIEW_ROWS = 100;

export function requestTableExportPreview(opts: {
  title?: string;
  filename: string;
  sheets: Array<{
    sheetName?: string;
    headers: string[];
    rows: (string | number | null | undefined)[][];
  }>;
  onConfirm: () => void;
}) {
  if (typeof window === "undefined") {
    opts.onConfirm();
    return;
  }
  emit({
    kind: "table",
    title: opts.title || "Export Preview",
    filename: opts.filename,
    sheets: opts.sheets.map((s, idx) => ({
      sheetName: s.sheetName || `Sheet ${idx + 1}`,
      headers: s.headers,
      rows: s.rows.slice(0, MAX_PREVIEW_ROWS),
      totalRows: s.rows.length,
    })),
    onConfirm: opts.onConfirm,
  });
}

export function requestPdfExportPreview(opts: {
  title?: string;
  filename: string;
  blob: Blob;
  onConfirm: () => void;
}) {
  if (typeof window === "undefined") {
    opts.onConfirm();
    return;
  }
  emit({
    kind: "pdf",
    title: opts.title || "PDF Preview",
    filename: opts.filename,
    blob: opts.blob,
    onConfirm: opts.onConfirm,
  });
}

export function ExportPreviewModal() {
  const [req, setReq] = useState<ExportPreviewRequest | null>(currentRequest);
  const [activeSheet, setActiveSheet] = useState(0);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);

  useEffect(() => {
    const listener: Listener = (next) => {
      setReq(next);
      setActiveSheet(0);
    };
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  useEffect(() => {
    if (req?.kind === "pdf") {
      const url = URL.createObjectURL(req.blob);
      setPdfUrl(url);
      return () => URL.revokeObjectURL(url);
    }
    setPdfUrl(null);
  }, [req]);

  const close = () => emit(null);

  const handleDownload = () => {
    const r = req;
    emit(null);
    if (r) r.onConfirm();
  };

  if (!req) return null;

  const sheet = req.kind === "table" ? req.sheets[activeSheet] || req.sheets[0] : null;

  return (
    <Dialog open={true} onOpenChange={(open) => !open && close()}>
      <DialogContent className="w-[95vw] max-w-[95vw] h-[90vh] max-h-[90vh] flex flex-col p-0 gap-0">
        <DialogHeader className="px-5 py-3.5 border-b border-border bg-muted/20 shrink-0">
          <DialogTitle className="flex items-center gap-2 text-base font-bold text-foreground">
            {req.kind === "pdf" ? (
              <FileText className="h-4 w-4 text-rose-600" />
            ) : (
              <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
            )}
            <span>{req.title}</span>
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground flex flex-wrap items-center gap-2 pt-0.5">
            <Eye className="h-3.5 w-3.5" />
            <span className="font-mono text-foreground">{req.filename}</span>
            {sheet && (
              <span>
                · {sheet.totalRows.toLocaleString("en-IN")} row{sheet.totalRows === 1 ? "" : "s"} · {sheet.headers.length} columns
                {sheet.totalRows > MAX_PREVIEW_ROWS ? ` (showing first ${MAX_PREVIEW_ROWS})` : ""}
              </span>
            )}
          </DialogDescription>
        </DialogHeader>

        {req.kind === "table" && req.sheets.length > 1 && (
          <div className="px-5 py-2 border-b border-border bg-muted/10 flex items-center gap-1.5 overflow-x-auto shrink-0">
            {req.sheets.map((s, idx) => (
              <button
                key={s.sheetName + idx}
                type="button"
                onClick={() => setActiveSheet(idx)}
                className={`px-3 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap ${
                  idx === activeSheet
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted text-muted-foreground hover:text-foreground"
                }`}
              >
                {s.sheetName} ({s.totalRows})
              </button>
            ))}
          </div>
        )}

        <div className="flex-1 overflow-auto bg-background">
          {req.kind === "pdf" && pdfUrl ? (
            <iframe
              src={pdfUrl}
              title={req.filename}
              className="w-full h-full border-0"
            />
          ) : sheet ? (
            <table className="w-full text-xs border-collapse">
              <thead className="sticky top-0 bg-muted border-b border-border z-10">
                <tr>
                  <th className="py-2 px-3 text-center text-[10px] uppercase tracking-wider font-bold text-muted-foreground border-r border-border/60 w-10">
                    #
                  </th>
                  {sheet.headers.map((h, i) => (
                    <th
                      key={i}
                      className="py-2 px-3 text-left text-[10px] uppercase tracking-wider font-bold text-foreground border-r border-border/60 whitespace-nowrap"
                    >
                      {h || `Col ${i + 1}`}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {sheet.rows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={Math.max(sheet.headers.length, 1) + 1}
                      className="py-12 text-center text-muted-foreground"
                    >
                      No rows to export.
                    </td>
                  </tr>
                ) : (
                  sheet.rows.map((row, rIdx) => (
                    <tr key={rIdx} className="hover:bg-muted/30">
                      <td className="py-1.5 px-3 text-center text-muted-foreground font-mono border-r border-border/40">
                        {rIdx + 1}
                      </td>
                      {sheet.headers.map((_, cIdx) => {
                        const val = row[cIdx];
                        return (
                          <td
                            key={cIdx}
                            className="py-1.5 px-3 border-r border-border/40 whitespace-nowrap text-foreground"
                          >
                            {val == null || val === "" ? "—" : String(val)}
                          </td>
                        );
                      })}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          ) : null}
        </div>

        <DialogFooter className="px-5 py-3 border-t border-border bg-muted/20 flex items-center justify-end gap-2 shrink-0">
          <Button variant="outline" size="sm" onClick={close}>
            Cancel
          </Button>
          <Button size="sm" onClick={handleDownload} className="gap-1.5 font-semibold">
            <Download className="h-3.5 w-3.5" /> Download
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
