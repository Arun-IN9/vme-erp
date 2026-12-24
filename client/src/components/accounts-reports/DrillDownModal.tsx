import React, { useState, useMemo } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Download, Search, FileText } from "lucide-react";
import { DrillDownData } from "./types";
import { exportTransactionsToExcel } from "./exportHelpers";

interface DrillDownModalProps {
  data: DrillDownData;
  onClose: () => void;
}

export function DrillDownModal({ data, onClose }: DrillDownModalProps) {
  const [searchTerm, setSearchTerm] = useState("");

  const filteredRecords = useMemo(() => {
    if (!searchTerm.trim()) return data.records;
    const term = searchTerm.toLowerCase();
    return data.records.filter(
      (r) =>
        r.docNumber.toLowerCase().includes(term) ||
        r.partyName.toLowerCase().includes(term) ||
        r.docType.toLowerCase().includes(term) ||
        (r.category && r.category.toLowerCase().includes(term))
    );
  }, [data.records, searchTerm]);

  const totalSum = useMemo(() => {
    return filteredRecords.reduce((sum, r) => sum + r.totalAmount, 0);
  }, [filteredRecords]);

  return (
    <Dialog open={data.isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-4xl max-h-[85vh] flex flex-col bg-card border-border shadow-2xl">
        <DialogHeader className="border-b border-border pb-3">
          <div className="flex items-center justify-between pr-6">
            <div>
              <DialogTitle className="text-base font-bold flex items-center gap-2">
                <FileText className="h-4 w-4 text-primary" />
                <span>{data.title}</span>
              </DialogTitle>
              {data.subtitle && (
                <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                  {data.subtitle}
                </DialogDescription>
              )}
            </div>
            <div className="text-right">
              <span className="text-[11px] text-muted-foreground uppercase font-medium">Drill-down Total</span>
              <p className="text-base font-bold font-mono text-primary">
                ₹{Math.round(totalSum).toLocaleString("en-IN")}
              </p>
            </div>
          </div>
        </DialogHeader>

        {/* Search & Export Actions */}
        <div className="py-2.5 flex items-center justify-between gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              placeholder="Search document no, party, or category..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-8 h-8 text-xs bg-background"
            />
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground">
              Showing <strong>{filteredRecords.length}</strong> of {data.records.length} records
            </span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => exportTransactionsToExcel(filteredRecords, `${data.title.replace(/\s+/g, "_")}_drilldown`)}
              className="h-8 text-xs gap-1.5"
            >
              <Download className="h-3.5 w-3.5" /> Export Excel
            </Button>
          </div>
        </div>

        {/* Transactions Table */}
        <div className="flex-1 overflow-auto border border-border rounded-sm max-h-[50vh]">
          <Table>
            <TableHeader className="bg-muted/40 sticky top-0 z-10">
              <TableRow className="text-xs">
                <TableHead className="font-semibold w-24">Date</TableHead>
                <TableHead className="font-semibold">Doc No.</TableHead>
                <TableHead className="font-semibold">Doc Type</TableHead>
                <TableHead className="font-semibold">Party Name</TableHead>
                <TableHead className="font-semibold text-right">Taxable (₹)</TableHead>
                <TableHead className="font-semibold text-right">Total (₹)</TableHead>
                <TableHead className="font-semibold text-center w-24">Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredRecords.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center py-8 text-xs text-muted-foreground">
                    No transactions match the selected drill-down filter.
                  </TableCell>
                </TableRow>
              ) : (
                filteredRecords.map((rec) => (
                  <TableRow key={rec.id + rec.docNumber} className="text-xs hover:bg-muted/30">
                    <TableCell className="font-mono text-muted-foreground">{rec.date}</TableCell>
                    <TableCell className="font-mono font-semibold">{rec.docNumber}</TableCell>
                    <TableCell>
                      <Badge variant="outline" className="text-[10px] font-normal">
                        {rec.docType}
                      </Badge>
                    </TableCell>
                    <TableCell className="font-medium max-w-[200px] truncate" title={rec.partyName}>
                      {rec.partyName}
                    </TableCell>
                    <TableCell className="text-right font-mono text-muted-foreground">
                      ₹{Math.round(rec.taxableAmount).toLocaleString("en-IN")}
                    </TableCell>
                    <TableCell className="text-right font-mono font-bold">
                      ₹{Math.round(rec.totalAmount).toLocaleString("en-IN")}
                    </TableCell>
                    <TableCell className="text-center">
                      <span
                        className={`inline-block px-2 py-0.5 text-[10px] rounded-full font-medium ${
                          rec.status === "Approved" || rec.status === "Certified" || rec.status === "Paid"
                            ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                            : rec.status === "Overdue"
                            ? "bg-rose-500/10 text-rose-600 dark:text-rose-400"
                            : "bg-blue-500/10 text-blue-600 dark:text-blue-400"
                        }`}
                      >
                        {rec.status}
                      </span>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>

        <DialogFooter className="pt-3 border-t border-border flex items-center justify-between">
          <div className="text-xs text-muted-foreground">
            Click any row or export to examine underlying invoices.
          </div>
          <Button variant="default" size="sm" onClick={onClose} className="h-8 text-xs">
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
