import React, { useState, useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  FileText,
  Download,
  ExternalLink,
  Printer,
  Maximize2,
  ZoomIn,
  ZoomOut,
  Layers,
  Box,
  FileSpreadsheet,
  CheckCircle2,
  Share2,
} from "lucide-react";
import { toast } from "sonner";

export interface DrawingItem {
  id?: string;
  title: string;
  fileName?: string;
  fileUrl: string;
  type?: string;
  fileSize?: string;
  elementMark?: string;
  drawingNo?: string;
}

interface DrawingViewerModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: string;
  productCode?: string;
  productName?: string;
  drawings: DrawingItem[];
  initialActiveIndex?: number;
}

export function DrawingViewerModal({
  open,
  onOpenChange,
  title,
  productCode,
  productName,
  drawings,
  initialActiveIndex = 0,
}: DrawingViewerModalProps) {
  const [activeIndex, setActiveIndex] = useState(initialActiveIndex);
  const [zoomLevel, setZoomLevel] = useState(100);

  useEffect(() => {
    if (open) {
      setActiveIndex(Math.max(0, Math.min(initialActiveIndex, drawings.length - 1)));
      setZoomLevel(100);
    }
  }, [open, initialActiveIndex, drawings]);

  const activeDrawing = drawings[activeIndex] || drawings[0];

  const handleDownload = () => {
    if (!activeDrawing?.fileUrl) {
      toast.error("No drawing file available to download");
      return;
    }

    try {
      const link = document.createElement("a");
      link.href = activeDrawing.fileUrl;
      link.download = activeDrawing.fileName || `${productCode || "Drawing"}_${activeDrawing.title || "spec"}.pdf`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      toast.success(`Downloading ${activeDrawing.fileName || "Drawing PDF"}`);
    } catch (err: any) {
      toast.error("Failed to download drawing: " + err.message);
    }
  };

  const handleOpenNewTab = () => {
    if (!activeDrawing?.fileUrl) {
      toast.error("No drawing file available to open");
      return;
    }

    // For data URI or standard URL
    if (activeDrawing.fileUrl.startsWith("data:application/pdf")) {
      const win = window.open();
      if (win) {
        win.document.write(
          `<iframe src="${activeDrawing.fileUrl}" frameborder="0" style="border:0; top:0px; left:0px; bottom:0px; right:0px; width:100%; height:100%;" allowfullscreen></iframe>`
        );
        win.document.title = activeDrawing.title || "Precast Drawing PDF";
      } else {
        toast.info("Pop-up blocked. Please allow pop-ups to open drawing.");
      }
    } else {
      window.open(activeDrawing.fileUrl, "_blank");
    }
  };

  const handlePrint = () => {
    if (!activeDrawing?.fileUrl) return;
    const iframe = document.getElementById("drawing-pdf-iframe") as HTMLIFrameElement;
    if (iframe && iframe.contentWindow) {
      iframe.contentWindow.focus();
      iframe.contentWindow.print();
    } else {
      handleOpenNewTab();
    }
  };

  const isPdf =
    activeDrawing?.fileUrl?.startsWith("data:application/pdf") ||
    activeDrawing?.fileUrl?.toLowerCase().includes(".pdf") ||
    activeDrawing?.fileName?.toLowerCase().endsWith(".pdf") ||
    true;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-6xl w-[96vw] h-[92vh] max-h-[95vh] p-0 flex flex-col bg-background overflow-hidden border-border shadow-2xl">
        {/* Header Banner */}
        <div className="p-4 border-b border-border bg-card flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-mono text-xs font-bold text-primary bg-primary/10 px-2 py-0.5 rounded border border-primary/20">
                {productCode || "PRECAST-DWG"}
              </span>
              <Badge variant="outline" className="text-xs font-semibold bg-rose-500/10 text-rose-600 border-rose-500/30 flex items-center gap-1">
                <FileText className="h-3 w-3" />
                Technical Drawing PDF
              </Badge>
              {activeDrawing?.drawingNo && (
                <span className="text-xs font-mono text-muted-foreground font-semibold">
                  No: {activeDrawing.drawingNo}
                </span>
              )}
              {activeDrawing?.elementMark && (
                <Badge variant="secondary" className="text-xs font-mono">
                  Mark: {activeDrawing.elementMark}
                </Badge>
              )}
            </div>
            <DialogTitle className="text-base font-bold text-foreground">
              {title || activeDrawing?.title || productName || "Technical Drawing Viewer"}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground truncate max-w-xl">
              {productName ? `${productName} · ` : ""}
              {activeDrawing?.fileName ? `File: ${activeDrawing.fileName}` : "Fabrication Drawing PDF"}
              {activeDrawing?.fileSize ? ` (${activeDrawing.fileSize})` : ""}
            </DialogDescription>
          </div>

          {/* Action Toolbar */}
          <div className="flex items-center gap-2 flex-wrap">
            <Button
              variant="outline"
              size="sm"
              onClick={handleOpenNewTab}
              className="h-8 text-xs gap-1.5 border-border hover:border-primary"
            >
              <ExternalLink className="h-3.5 w-3.5 text-primary" />
              Open in Tab
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={handleDownload}
              className="h-8 text-xs gap-1.5 border-border hover:border-emerald-500 hover:text-emerald-600"
            >
              <Download className="h-3.5 w-3.5 text-emerald-600" />
              Download PDF
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={handlePrint}
              className="h-8 text-xs gap-1.5 border-border"
            >
              <Printer className="h-3.5 w-3.5" />
              Print
            </Button>
          </div>
        </div>

        {/* Multi-Drawing Tabs Selector (if multiple drawings exist) */}
        {drawings.length > 1 && (
          <div className="px-4 py-2 bg-muted/40 border-b border-border flex items-center gap-2 overflow-x-auto shrink-0">
            <span className="text-xs font-semibold text-muted-foreground whitespace-nowrap flex items-center gap-1">
              <Layers className="h-3.5 w-3.5" /> Available Sheets ({drawings.length}):
            </span>
            {drawings.map((dwg, idx) => {
              const isActive = idx === activeIndex;
              return (
                <button
                  key={dwg.id || idx}
                  onClick={() => setActiveIndex(idx)}
                  className={`text-xs px-3 py-1 rounded-sm font-medium transition-all whitespace-nowrap flex items-center gap-1.5 border ${isActive
                      ? "bg-primary text-primary-foreground border-primary shadow-xs font-bold"
                      : "bg-card text-foreground hover:bg-muted border-border hover:border-primary/50"
                    }`}
                >
                  <FileText className={`h-3 w-3 ${isActive ? "text-white" : "text-primary"}`} />
                  <span>{dwg.title || dwg.fileName || `Sheet ${idx + 1}`}</span>
                  {dwg.elementMark && (
                    <span className="text-[10px] opacity-80 font-mono">[{dwg.elementMark}]</span>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {/* PDF Viewer Container */}
        <div className="flex-1 bg-slate-900/95 dark:bg-slate-950 p-2 sm:p-4 overflow-hidden relative flex flex-col items-center justify-center">
          {activeDrawing?.fileUrl ? (
            <div className="w-full h-full rounded-sm overflow-hidden bg-white shadow-lg border border-slate-700/50 flex flex-col">
              <iframe
                id="drawing-pdf-iframe"
                src={activeDrawing.fileUrl}
                title={activeDrawing.title || "Drawing PDF"}
                className="w-full h-full border-0 rounded-sm"
              />
            </div>
          ) : (
            <div className="text-center p-8 bg-card border border-border rounded-md max-w-md space-y-3">
              <FileText className="h-10 w-10 text-muted-foreground/40 mx-auto" />
              <div className="font-semibold text-sm">No Drawing File Attached</div>
              <p className="text-xs text-muted-foreground">
                This item does not have a drawing PDF uploaded yet. Click "Edit" on the product to upload or generate a technical drawing PDF.
              </p>
            </div>
          )}
        </div>

        {/* Footer info strip */}
        <div className="px-4 py-2 bg-card border-t border-border flex items-center justify-between text-[11px] text-muted-foreground shrink-0">
          <div className="flex items-center gap-2">
            <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold">
              <CheckCircle2 className="h-3.5 w-3.5" /> High Resolution PDF Ready
            </span>
            <span>·</span>
            <span>Sheet {activeIndex + 1} of {Math.max(1, drawings.length)}</span>
          </div>
          <div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onOpenChange(false)}
              className="h-7 text-xs"
            >
              Close Viewer
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
