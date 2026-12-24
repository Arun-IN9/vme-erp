import React, { useState, useMemo } from "react";
import { toast } from "sonner";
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
  FileSpreadsheet,
  Download,
  BadgeIndianRupee,
  Users,
  ShieldCheck,
  AlertCircle,
  Loader2,
  FileText,
} from "lucide-react";
import { fmtINR } from "@/lib/hr-utils";
import {
  DEDUCTION_CATEGORIES,
  exportDeductionToExcel,
  exportDeductionToPdf,
  type DeductionCategoryDef,
} from "@/lib/deduction-report-export";

interface DeductionReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  rows: any[];
  monthName: string;
  year: number;
}

export function DeductionReportModal({
  isOpen,
  onClose,
  rows,
  monthName,
  year,
}: DeductionReportModalProps) {
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);

  // Calculate statistics for each category
  const categoryStats = useMemo(() => {
    return DEDUCTION_CATEGORIES.map((cat) => {
      const matchingRows = rows.filter((r) => cat.getValue(r) > 0);
      const totalAmount = matchingRows.reduce((sum, r) => sum + cat.getValue(r), 0);
      return {
        ...cat,
        matchingCount: matchingRows.length,
        totalAmount,
      };
    });
  }, [rows]);

  // Overall deductions summary
  const summaryStats = useMemo(() => {
    const allCategory = categoryStats.find((c) => c.key === "all");
    const totalDeductionsAmount = allCategory?.totalAmount || 0;
    const totalDeductedCount = allCategory?.matchingCount || 0;
    return { totalDeductionsAmount, totalDeductedCount };
  }, [categoryStats]);

  const handleExportExcel = async (cat: DeductionCategoryDef, count: number) => {
    if (count === 0) {
      toast.error(`No employee deduction records found for ${cat.label} in ${monthName} ${year}`);
      return;
    }
    const key = `excel-${cat.key}`;
    setDownloadingKey(key);
    try {
      exportDeductionToExcel({
        rows,
        category: cat,
        monthName,
        year,
      });
      toast.success(`${cat.label} Excel report generated and downloaded successfully!`);
    } catch (err: any) {
      toast.error(err.message || "Failed to generate Excel report");
    } finally {
      setDownloadingKey(null);
    }
  };

  const handleExportPdf = async (cat: DeductionCategoryDef, count: number) => {
    if (count === 0) {
      toast.error(`No employee deduction records found for ${cat.label} in ${monthName} ${year}`);
      return;
    }
    const key = `pdf-${cat.key}`;
    setDownloadingKey(key);
    try {
      await exportDeductionToPdf({
        rows,
        category: cat,
        monthName,
        year,
      });
      toast.success(`${cat.label} PDF statement generated and downloaded successfully!`);
    } catch (err: any) {
      toast.error(err.message || "Failed to generate PDF statement");
    } finally {
      setDownloadingKey(null);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-4xl max-h-[90vh] flex flex-col p-0 overflow-hidden bg-background">
        {/* Header */}
        <DialogHeader className="p-5 pb-3 border-b border-border bg-muted/20">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
                <BadgeIndianRupee className="w-5 h-5" />
              </div>
              <div>
                <DialogTitle className="text-base font-bold text-foreground flex items-center gap-2">
                  Payroll Deduction Reports
                  <Badge variant="outline" className="text-xs bg-primary/10 text-primary border-primary/20">
                    {monthName} {year}
                  </Badge>
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                  Select a deduction type to export deducted employee records in Excel (.xlsx) or PDF format with corporate styling.
                </DialogDescription>
              </div>
            </div>
          </div>

          {/* KPI Strip in Dialog */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3 pt-3 border-t border-border/60">
            <div className="bg-card border border-border rounded-lg p-3 flex items-center justify-between">
              <div>
                <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
                  Total Deductions Disbursed
                </p>
                <p className="text-xl font-bold text-foreground">
                  {fmtINR(summaryStats.totalDeductionsAmount)}
                </p>
              </div>
              <div className="p-2 rounded-full bg-rose-500/10 text-rose-600 dark:text-rose-400">
                <BadgeIndianRupee className="w-4 h-4" />
              </div>
            </div>

            <div className="bg-card border border-border rounded-lg p-3 flex items-center justify-between">
              <div>
                <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
                  Workforce Deducted (Total)
                </p>
                <p className="text-xl font-bold text-foreground">
                  {summaryStats.totalDeductedCount} Employees
                </p>
              </div>
              <div className="p-2 rounded-full bg-blue-500/10 text-blue-600 dark:text-blue-400">
                <Users className="w-4 h-4" />
              </div>
            </div>
          </div>
        </DialogHeader>

        {/* Content - Deduction Categories List */}
        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          <div className="grid grid-cols-1 gap-2.5">
            {categoryStats.map((cat) => {
              const hasRecords = cat.matchingCount > 0;
              const isExcelLoading = downloadingKey === `excel-${cat.key}`;
              const isPdfLoading = downloadingKey === `pdf-${cat.key}`;
              const isConsolidated = cat.key === "all";

              return (
                <div
                  key={cat.key}
                  className={`border rounded-xl p-3.5 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    isConsolidated
                      ? "bg-primary/5 border-primary/30 shadow-xs"
                      : hasRecords
                      ? "bg-card border-border hover:border-border/80"
                      : "bg-muted/30 border-border/60 opacity-75"
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <div
                      className={`p-2 rounded-lg shrink-0 mt-0.5 ${
                        isConsolidated
                          ? "bg-primary/10 text-primary border border-primary/20"
                          : hasRecords
                          ? "bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20"
                          : "bg-muted text-muted-foreground"
                      }`}
                    >
                      {isConsolidated ? (
                        <ShieldCheck className="w-4 h-4" />
                      ) : (
                        <FileText className="w-4 h-4" />
                      )}
                    </div>

                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-semibold text-foreground">
                          {cat.label}
                        </span>
                        {isConsolidated && (
                          <Badge variant="outline" className="text-[10px] bg-primary/10 text-primary border-primary/20">
                            Master Register
                          </Badge>
                        )}
                        {!hasRecords && (
                          <Badge variant="outline" className="text-[10px] bg-muted text-muted-foreground">
                            No Deductions
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {cat.description}
                      </p>
                      <div className="flex items-center gap-3 mt-1.5 text-xs">
                        <span className="font-semibold text-foreground flex items-center gap-1">
                          <Users className="w-3.5 h-3.5 text-muted-foreground" />
                          <strong className={hasRecords ? "text-primary" : "text-muted-foreground"}>
                            {cat.matchingCount}
                          </strong>{" "}
                          employees
                        </span>
                        <span className="text-muted-foreground">•</span>
                        <span className="font-semibold text-foreground">
                          Total:{" "}
                          <strong className={hasRecords ? "text-rose-600 dark:text-rose-400" : "text-muted-foreground"}>
                            {fmtINR(cat.totalAmount)}
                          </strong>
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Actions: Export Excel and Download PDF */}
                  <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={!hasRecords || downloadingKey !== null}
                      onClick={() => handleExportExcel(cat, cat.matchingCount)}
                      className="h-8 text-xs gap-1.5 font-medium border-emerald-600/30 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/10"
                    >
                      {isExcelLoading ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                      )}
                      <span>Export as Excel</span>
                    </Button>

                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={!hasRecords || downloadingKey !== null}
                      onClick={() => handleExportPdf(cat, cat.matchingCount)}
                      className="h-8 text-xs gap-1.5 font-medium border-rose-600/30 text-rose-700 dark:text-rose-400 hover:bg-rose-500/10"
                    >
                      {isPdfLoading ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Download className="w-3.5 h-3.5 text-rose-600" />
                      )}
                      <span>Download as PDF</span>
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Footer */}
        <div className="p-3 bg-muted/40 border-t border-border flex items-center justify-between text-xs text-muted-foreground">
          <div className="flex items-center gap-1.5">
            <AlertCircle className="w-3.5 h-3.5" />
            <span>Exports use official corporate formatting & include only deducted workforce members</span>
          </div>
          <Button variant="ghost" size="sm" onClick={onClose} className="h-7 text-xs">
            Close
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
